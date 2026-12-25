import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import { Database, type Row } from "./database.js";

type Claimed = { id: string; kind: string; payload: string; attempts: number };
const timeout = Number(process.env.AI_TIMEOUT_SECONDS || 10) * 1000;
function storageFile(fileUrl: string) {
  const configured = process.env.STORAGE_ROOT || "";
  if (!isAbsolute(configured))
    throw new Error("STORAGE_ROOT must be an absolute path");
  const root = resolve(configured),
    key = fileUrl.split("/").at(-1) || "";
  if (!/^[a-f0-9-]{36}\.(pdf|docx)$/i.test(key))
    throw new Error("CV file key is invalid");
  const path = resolve(root, key);
  if (!path.startsWith(root + sep))
    throw new Error("CV file path is outside storage root");
  return path;
}
export class Worker {
  constructor(private readonly db = new Database()) {}
  async once() {
    const task = await this.claim();
    if (!task) return false;
    try {
      const payload = JSON.parse(task.payload) as Row;
      if (task.kind === "SCREEN") await this.screen(payload);
      else if (task.kind === "CRAWL") await this.crawl(payload);
      else if (task.kind === "ALERTS") await this.alerts();
      else throw new Error(`Unsupported task kind: ${task.kind}`);
      await this.db.run(
        "UPDATE task_queue SET status='COMPLETED',locked_at=NULL,last_error=NULL WHERE id=? AND status='RUNNING'",
        [task.id],
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown worker error";
      await this.db.run(
        "UPDATE task_queue SET status=?,locked_at=NULL,last_error=?,available_at=UTC_TIMESTAMP(3)+INTERVAL 15 SECOND WHERE id=? AND status='RUNNING'",
        [
          task.attempts >= 3 ? "FAILED" : "PENDING",
          message.slice(0, 2000),
          task.id,
        ],
      );
    }
    return true;
  }
  private async claim(): Promise<Claimed | null> {
    return this.db.transaction(async (db) => {
      await db.run(
        "UPDATE task_queue SET status=IF(attempts>=3,'FAILED','PENDING'),locked_at=NULL,last_error='Worker lease expired' WHERE status='RUNNING' AND locked_at<UTC_TIMESTAMP(3)-INTERVAL 20 MINUTE",
      );
      const row = await db.one(
        "SELECT id,kind,payload,attempts FROM task_queue WHERE status='PENDING' AND available_at<=UTC_TIMESTAMP(3) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",
      );
      if (!row) return null;
      await db.run(
        "UPDATE task_queue SET status='RUNNING',attempts=attempts+1,locked_at=UTC_TIMESTAMP(3) WHERE id=?",
        [row.id],
      );
      return { ...row, attempts: Number(row.attempts) + 1 } as Claimed;
    });
  }
  private async screen(payload: Row) {
    if (typeof payload.applicationId !== "string")
      throw new Error("Screen task is missing applicationId");
    const application = await this.db.record("applications", {
      id: payload.applicationId,
    });
    if (!application) throw new Error("Application no longer exists");
    if (!["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(application.status))
      return;
    const [job, cv] = await Promise.all([
      this.db.record("jobs", { id: application.jobId }),
      this.db.record("cv_files", { id: application.cvFileId }),
    ]);
    if (!job || !cv) throw new Error("Application job or CV is unavailable");
    let text = typeof cv.extractedText === "string" ? cv.extractedText : "";
    if (!text.trim()) {
      const storageKey = String(cv.fileUrl || "").split("/").at(-1) || "";
      let bytes: Buffer | null = null;
      if (storageKey) {
        const stored = await this.db
          .one("SELECT content FROM stored_file_contents WHERE storage_key=? LIMIT 1", [storageKey])
          .catch(() => null);
        if (stored?.content) {
          bytes = Buffer.isBuffer(stored.content)
            ? stored.content
            : Buffer.from(stored.content as Uint8Array);
        }
      }
      if (!bytes) {
        bytes = await readFile(storageFile(cv.fileUrl));
      }
      const form = new FormData();
      const type = cv.fileName.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      form.append("file", new Blob([Uint8Array.from(bytes)], { type }), cv.fileName);
      const response = await fetch(
        `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/extract`,
        { method: "POST", body: form, signal: AbortSignal.timeout(timeout) },
      );
      if (!response.ok)
        throw new Error(`CV extraction service returned ${response.status}`);
      const result = (await response.json()) as { text?: unknown };
      if (typeof result.text !== "string" || !result.text.trim())
        throw new Error("CV extraction produced no readable text");
      text = result.text.slice(0, 200000);
      await this.db.write("cv_files", { extractedText: text }, { id: cv.id });
    }
    const started = Date.now();
    const description = String(job.description || "");
    const screening = await fetch(
      `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/screen`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cv_data: { raw_text: text },
          jd_text: (description.length >= 10
            ? description
            : `${description} Job description`
          ).slice(0, 50000),
          job_id: job.id,
        }),
        signal: AbortSignal.timeout(timeout),
      },
    );
    if (!screening.ok)
      throw new Error(`Screening service returned ${screening.status}`);
    const result = (await screening.json()) as Row;
    const breakdown = result.breakdown as Row;
    if (
      typeof result.overall_score !== "number" ||
      !breakdown ||
      typeof result.model_version !== "string"
    )
      throw new Error("Screening service returned an invalid result");
    await this.db.transaction(async (db) => {
      const current = await db.record(
        "applications",
        { id: application.id },
        true,
      );
      if (
        !current ||
        !["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(current.status)
      )
        return;
      const data = {
        overallScore: result.overall_score,
        skillScore: breakdown.skill_score,
        experienceScore: breakdown.experience_score,
        educationScore: breakdown.education_score,
        otherScore: breakdown.other_score,
        grade: String(result.grade || "C"),
        matchedSkills: Array.isArray(result.matched_skills)
          ? result.matched_skills
          : [],
        missingSkills: Array.isArray(result.missing_skills)
          ? result.missing_skills
          : [],
        strengths: Array.isArray(result.strengths) ? result.strengths : [],
        concerns: Array.isArray(result.concerns) ? result.concerns : [],
        explanation: String(
          result.explanation ||
            "AI screening assistance; recruiter review required.",
        ),
        modelVersion: result.model_version,
        processingTimeMs: Number(
          result.processing_time_ms || Date.now() - started,
        ),
      };
      const old = await db.record("ai_screening_results", {
        applicationId: application.id,
      });
      if (old) await db.write("ai_screening_results", data, { id: old.id });
      else
        await db.write("ai_screening_results", {
          ...data,
          applicationId: application.id,
        });
      if (current.status !== "HR_REVIEW") {
        await db.write(
          "applications",
          { status: "HR_REVIEW" },
          { id: application.id },
        );
        await db.write("application_status_history", {
          applicationId: application.id,
          fromStatus: current.status,
          toStatus: "HR_REVIEW",
          changedBy: application.candidateId,
          note: `Screening completed: ${result.model_version}`,
        });
      }
      await db.write("notifications", {
        userId: application.candidateId,
        type: "AI_SCREENING_DONE",
        title: "Đã hoàn tất phân tích hồ sơ",
        body: "Nhà tuyển dụng sẽ xem xét hồ sơ của bạn.",
        data: {
          applicationId: application.id,
          overallScore: result.overall_score,
        },
      });
    });
  }
  private async alerts() {
    const alerts = await this.db.records(
      "job_alerts",
      "is_active=1",
      [],
      "LIMIT 500",
    );
    for (const alert of alerts) {
      const intervals: Record<string, number> = {
        INSTANT: 3600,
        DAILY: 86400,
        WEEKLY: 604800,
      };
      const interval = intervals[alert.frequency] || 86400;
      const lastSent = alert.lastSentAt
        ? Date.parse(alert.lastSentAt)
        : Date.now() - interval;
      if (Date.now() - lastSent < interval) continue;
      const filters = (alert.filters || {}) as Row,
        where = ["status='ACTIVE'", "published_at>?"],
        args: unknown[] = [
          new Date(lastSent).toISOString().slice(0, 19).replace("T", " "),
        ];
      if (alert.keyword) {
        where.push("title LIKE ?");
        args.push(`%${String(alert.keyword).slice(0, 120)}%`);
      }
      for (const [key, column] of Object.entries({
        location: "location",
        jobType: "job_type",
        level: "level",
        category: "category",
        isRemote: "is_remote",
      })) {
        if (filters[key] === undefined) continue;
        if (key === "isRemote" && typeof filters[key] !== "boolean") continue;
        if (key !== "isRemote" && typeof filters[key] !== "string") continue;
        where.push(`\`${column}\`=?`);
        args.push(key === "isRemote" ? Number(filters[key]) : filters[key]);
      }
      const rows = await this.db.all(
        `SELECT id,title FROM jobs WHERE ${where.join(" AND ")} ORDER BY published_at DESC LIMIT 10`,
        args,
      );
      await this.db.transaction(async (db) => {
        if (rows.length)
          await db.write("notifications", {
            userId: alert.userId,
            type: "JOB_ALERT",
            title: `${rows.length} công việc mới phù hợp`,
            body: rows.map((row) => row.title).join(", "),
            data: { alertId: alert.id, jobIds: rows.map((row) => row.id) },
          });
        await db.write(
          "job_alerts",
          { lastSentAt: new Date().toISOString() },
          { id: alert.id },
        );
      });
    }
  }
  private async crawl(payload: Row) {
    const keywords = Array.isArray(payload.keywords)
      ? payload.keywords
          .filter((value): value is string => typeof value === "string")
          .map((value) => value.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    if (!keywords.length) throw new Error("Crawl task has no keywords");
    const sources = [
      {
        name: "topcv",
        origin: "https://www.topcv.vn",
        path: (q: string) =>
          `/tim-viec-lam-${encodeURIComponent(q)}-trang-1.html`,
        match: (path: string) => /^\/viec-lam\/.+\.html$/i.test(path),
      },
      {
        name: "vietnamworks",
        origin: "https://www.vietnamworks.com",
        path: (q: string) => `/viec-lam?q=${encodeURIComponent(q)}`,
        match: (path: string) => /-jv$/i.test(path),
      },
      {
        name: "itviec",
        origin: "https://itviec.com",
        path: (q: string) => `/it-jobs/${encodeURIComponent(q)}`,
        match: (path: string) => /^\/it-jobs\/.+-\d+$/i.test(path),
      },
      {
        name: "careerviet",
        origin: "https://careerviet.vn",
        path: (q: string) => `/viec-lam/${encodeURIComponent(q)}-k-vi.html`,
        match: (path: string) => /^\/tim-viec-lam\/.+\.html$/i.test(path),
      },
    ];
    let saved = 0;
    const errors: string[] = [];
    for (const keyword of keywords) {
      for (const source of sources) {
        try {
          const response = await fetch(
            `${source.origin}${source.path(keyword)}`,
            {
              redirect: "error",
              signal: AbortSignal.timeout(15_000),
              headers: {
                "User-Agent":
                  "TalentFlowJobIndexer/1.0 (+contact via application operator)",
                "Accept-Language": "vi,en;q=0.8",
              },
            },
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const length = Number(response.headers.get("content-length") || 0);
          if (length > 2_000_000)
            throw new Error("Source page exceeds size limit");
          const contentType = response.headers.get("content-type") || "";
          if (
            contentType &&
            !/text\/html|application\/xhtml\+xml/i.test(contentType)
          )
            throw new Error("Source did not return an HTML page");
          const reader = response.body?.getReader();
          if (!reader) throw new Error("Source returned an empty response");
          const chunks: Uint8Array[] = [];
          let size = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 2_000_000) {
              await reader.cancel();
              throw new Error("Source page exceeds size limit");
            }
            chunks.push(value);
          }
          const bytes = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
          }
          const html = new TextDecoder().decode(bytes);
          const decoded = (value: string) =>
            value
              .replace(/<[^>]*>/g, " ")
              .replace(/&nbsp;|&#160;/gi, " ")
              .replace(/&amp;/gi, "&")
              .replace(/&quot;|&#34;/gi, '"')
              .replace(/&#39;|&apos;/gi, "'")
              .replace(/&lt;/gi, "<")
              .replace(/&gt;/gi, ">")
              .replace(/&#(\d+);/g, (_, code: string) => {
                const cp = Number(code);
                return Number.isSafeInteger(cp) && cp > 0 && cp <= 0x10ffff
                  ? String.fromCodePoint(cp)
                  : "";
              })
              .replace(/\s+/g, " ")
              .trim();
          const seen = new Set<string>();
          for (const match of html.matchAll(
            /<a\b([^>]*?)href=(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>([\s\S]*?)<\/a>/gi,
          )) {
            const href = match[2] || match[3] || match[4] || "";
            let url: URL;
            try {
              url = new URL(href, source.origin);
            } catch {
              continue;
            }
            if (url.origin !== source.origin || !source.match(url.pathname))
              continue;
            url.hash = "";
            url.search = "";
            const canonical = url.toString();
            if (seen.has(canonical)) continue;
            seen.add(canonical);
            const title = decoded(match[6] || "").slice(0, 300);
            if (title.length < 5) continue;
            const start = Math.max(0, (match.index || 0) - 1200);
            const context = decoded(
              html.slice(start, (match.index || 0) + match[0].length + 1200),
            );
            const companyMarkup = html
              .slice(start, (match.index || 0) + match[0].length + 1200)
              .match(
                /<(?:span|div|a)\b[^>]*class=["'][^"']*(?:company-name|employer-name|companyName)[^"']*["'][^>]*>([\s\S]{1,300}?)<\/(?:span|div|a)>/i,
              )?.[1];
            const company = companyMarkup
              ? decoded(companyMarkup).slice(0, 180)
              : "";
            const job = {
              source: source.name,
              title,
              company:
                company ||
                `Nhà tuyển dụng trên ${({ topcv: "TopCV", vietnamworks: "VietnamWorks", itviec: "ITviec", careerviet: "CareerViet" } as Record<string, string>)[source.name] || source.name}`,
              salary:
                context
                  .match(
                    /(?:\d[\d.,]*\s*(?:-|–|đến)\s*)?\d[\d.,]*\s*(?:triệu|million|USD|VNĐ)[^|]{0,40}/i,
                  )?.[0]
                  ?.slice(0, 100) || null,
              location:
                context
                  .match(
                    /(?:Hà Nội|TP\.?\s*Hồ Chí Minh|Đà Nẵng|Cần Thơ|Bình Dương|Remote)[^|,;]{0,40}/i,
                  )?.[0]
                  ?.slice(0, 100) || null,
              url: canonical,
              jd: null,
              skills: [keyword],
              isActive: true,
              crawledAt: new Date().toISOString(),
            };
            const existing = await this.db.one(
              "SELECT id FROM external_jobs WHERE url=?",
              [canonical],
            );
            if (existing)
              await this.db.write("external_jobs", job, { id: existing.id });
            else
              await this.db.write("external_jobs", {
                ...job,
                id: randomUUID(),
              });
            saved++;
            if (saved >= 300) return;
          }
        } catch (error) {
          errors.push(
            `${source.name}: ${error instanceof Error ? error.message : "source unavailable"}`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    }
    if (!saved && errors.length) throw new Error(errors.slice(0, 4).join("; "));
  }
}
export function alertTaskId(hour = new Date().toISOString().slice(0, 13)) {
  const hash = createHash("sha256")
    .update(`alerts-${hour}`)
    .digest("hex")
    .slice(0, 32);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20)}`;
}
export function crawlTaskId(hour = new Date().toISOString().slice(0, 13)) {
  const hash = createHash("sha256")
    .update(`crawl-${hour}`)
    .digest("hex")
    .slice(0, 32);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20)}`;
}
