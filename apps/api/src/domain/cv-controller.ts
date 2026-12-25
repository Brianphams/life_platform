import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, resolve, sep } from "node:path";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { requireOrgPermission } from "./org-rbac.js";
import { cookies } from "./identity-controller.js";
import { extractText as extractPdfText } from "unpdf";
import { extractZipTextEntries } from "./study-source-extractor.js";
import {
  assertUploadNotThrottled,
  inspectUploadedOoxml,
  inspectUploadedPdf,
  logUploadSecurityBlock,
  scanMaliciousLinks,
  validateUploadFilename,
} from "./upload-security.js";

// Base64 in JSON stays compact; default to MySQL blob storage when STORAGE_ROOT is not explicitly configured.
const maximum = 3 * 1024 * 1024;
const databaseFiles = () =>
  process.env.FILE_STORAGE === "database" ||
  (process.env.FILE_STORAGE !== "disk" && !process.env.STORAGE_ROOT?.trim());
const extractionTimeout = Number(process.env.AI_TIMEOUT_SECONDS || 10) * 1000;
const skillCatalog = [
  "python",
  "fastapi",
  "nestjs",
  "node.js",
  "react",
  "next.js",
  "vue",
  "angular",
  "postgresql",
  "mysql",
  "mongodb",
  "redis",
  "docker",
  "kubernetes",
  "java",
  "spring",
  "typescript",
  "javascript",
  "go",
  "rust",
  "c#",
  "c++",
  "php",
  "laravel",
  "django",
  "flask",
  "graphql",
  "rest",
  "aws",
  "gcp",
  "azure",
  "terraform",
  "machine learning",
  "deep learning",
  "nlp",
  "spacy",
  "pytorch",
  "tensorflow",
  "sql",
  "tailwind",
  "html",
  "css",
];
const languageCatalog: Record<string, string> = {
  english: "Tiếng Anh",
  "tiếng anh": "Tiếng Anh",
  vietnamese: "Tiếng Việt",
  "tiếng việt": "Tiếng Việt",
  japanese: "Tiếng Nhật",
  chinese: "Tiếng Trung",
  korean: "Tiếng Hàn",
  french: "Tiếng Pháp",
  german: "Tiếng Đức",
};
function extractFields(text: string) {
  const has = (term: string) =>
    new RegExp(
      `(^|[^a-z0-9+#.])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9+#]|$)`,
      "i",
    ).test(text);
  const skills = skillCatalog.filter(has);
  const languages = [
    ...new Set(
      Object.entries(languageCatalog)
        .filter(([key]) => text.toLowerCase().includes(key))
        .map(([, label]) => label),
    ),
  ];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const education = [
    ...new Set(
      lines
        .filter((line) =>
          /university|đại học|college|bachelor|master|phd|cử nhân|thạc sĩ/i.test(
            line,
          ),
        )
        .map((line) => line.slice(0, 160)),
    ),
  ].slice(0, 4);
  const certifications = [
    ...new Set(
      lines
        .filter((line) =>
          /certificate|certified|certification|chứng chỉ/i.test(line),
        )
        .map((line) => line.slice(0, 160)),
    ),
  ].slice(0, 5);
  const headings: [string, RegExp][] = [
    [
      "Tóm tắt",
      /^(summary|objective|profile|about|giới thiệu|tóm tắt|mục tiêu)/i,
    ],
    ["Kinh nghiệm", /^(work experience|experience|employment|kinh nghiệm)/i],
    ["Học vấn", /^(education|academic|học vấn|trình độ học vấn)/i],
    ["Kỹ năng", /^(skills|technical skills|kỹ năng)/i],
    ["Dự án", /^(projects?|dự án)/i],
    ["Chứng chỉ", /^(certifications?|chứng chỉ)/i],
  ];
  const sections: { title: string; content: string }[] = [];
  let current: { title: string; content: string } | undefined;
  for (const line of lines) {
    const heading =
      line.length <= 40
        ? headings.find(([, pattern]) => pattern.test(line))?.[0]
        : undefined;
    if (heading) {
      if (current?.content.trim()) sections.push(current);
      current = { title: heading, content: "" };
    } else if (current) current.content += `${line}\n`;
  }
  if (current?.content.trim()) sections.push(current);
  const years = [
    ...text.matchAll(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|năm)/gi),
  ].map((match) => Number(match[1]));
  return {
    hasText: Boolean(text.trim()),
    sections: sections.slice(0, 6),
    contact: {
      email:
        text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0] ||
        null,
      phone: text.match(/(?:\+?84|0)\s?\d[\d\s]{7,11}/)?.[0] || null,
      links: [...new Set(text.match(/https?:\/\/[^\s)]+/g) || [])].slice(0, 6),
    },
    skills,
    totalYears: years.length ? Math.max(...years) : 0,
    education,
    certifications,
    languages,
  };
}
function root() {
  const value = process.env.STORAGE_ROOT;
  if (!value || !isAbsolute(value))
    throw new Error("STORAGE_ROOT must be an absolute path");
  return resolve(value);
}
function diskPath(key: string) {
  if (!/^[a-f0-9-]{36}\.(pdf|docx)$/i.test(key)) throw new NotFoundException();
  const base = root(),
    path = resolve(base, key);
  if (!path.startsWith(base + sep)) throw new NotFoundException();
  return path;
}

function toSafeBuffer(value: unknown): Buffer | null {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === "string" && value.length > 0) return Buffer.from(value, "binary");
  return null;
}

/**
 * Builds an RFC 5987 Content-Disposition header whose `filename` fallback is
 * strictly printable ASCII (so Node.js `res.setHeader` can never throw
 * `ERR_INVALID_CHAR` on Vietnamese/Unicode filenames) while `filename*`
 * preserves the exact UTF-8 Vietnamese filename for modern browsers.
 */
export function buildSafeContentDisposition(
  disposition: "inline" | "attachment",
  rawName?: string | null,
  fallbackName = "CV_Ung_Vien.pdf",
): string {
  const safeFallback =
    basename(String(fallbackName || "CV_Ung_Vien.pdf")).replace(/[^A-Za-z0-9._-]/g, "_") ||
    "CV_Ung_Vien.pdf";
  const cleaned =
    basename(String(rawName || safeFallback))
      .replace(/[\x00-\x1f\x7f"\\;]/g, "")
      .trim() || safeFallback;
  const rawExt = extname(cleaned).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
  const stemRaw = rawExt ? cleaned.slice(0, -rawExt.length) : cleaned;
  const asciiStem =
    asciiFoldPdf(stemRaw)
      .replace(/[^A-Za-z0-9._ -]/g, "_")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_.-]+|[_.-]+$/g, "")
      .slice(0, 100) || "CV_Ung_Vien";
  const ext = rawExt || extname(safeFallback);
  const asciiName = `${asciiStem}${ext}`;
  const utf8Encoded = encodeURIComponent(cleaned).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${asciiName}"; filename*=UTF-8''${utf8Encoded}`;
}

async function readStoredCvBytes(db: Database, key: string): Promise<Buffer | null> {
  if (!key || !/^[a-f0-9-]{36}\.(pdf|docx)$/i.test(key)) return null;
  const readFromDb = async () => {
    const row = await db
      .one("SELECT content FROM stored_file_contents WHERE storage_key=?", [key])
      .catch(() => null);
    return toSafeBuffer(row?.content);
  };
  const readFromDisk = async () => {
    try {
      const fullPath = diskPath(key);
      return await readFile(fullPath);
    } catch {
      return null;
    }
  };
  if (databaseFiles()) {
    return (await readFromDb()) ?? (await readFromDisk());
  }
  return (await readFromDisk()) ?? (await readFromDb());
}
export async function extractCvTextNative(
  bytes: Buffer,
  isPdf: boolean,
): Promise<string> {
  if (isPdf) {
    try {
      const res = await extractPdfText(new Uint8Array(bytes), { mergePages: true });
      const raw = String(res?.text || "");
      return raw.replace(/\s+\n/g, "\n").trim().slice(0, 200_000);
    } catch {
      return "";
    }
  }
  try {
    const entries = extractZipTextEntries(
      bytes,
      (name) =>
        name === "word/document.xml" ||
        /^word\/header\d*\.xml$/i.test(name) ||
        /^word\/footer\d*\.xml$/i.test(name),
    );
    const parts: string[] = [];
    for (const xml of entries.values()) {
      const text = xml
        .replace(/<w:p\b[^>]*>/gi, "\n")
        .replace(/<w:tab\b[^>]*\/>/gi, "\t")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (text) parts.push(text);
    }
    return parts.join("\n\n").slice(0, 200_000);
  } catch {
    return "";
  }
}

@Controller("api/v1")
export class CvController {
  constructor(@Inject(Database) private readonly db: Database) {}
  private async user(request: Request, mutation = false) {
    const { actor } = await import("./access.js");
    return actor(this.db, request, mutation);
  }
  @Get("users/me/cv") async list(@Req() request: Request) {
    const user = await this.user(request);
    return this.db.records(
      "cv_files",
      "user_id=?",
      [user.id],
      "ORDER BY is_primary DESC,id LIMIT 30",
    );
  }
  private async parsedCv(userId: string, id: string) {
    const cv = await found(this.db, "cv_files", { id, userId });
    let text = typeof cv.extractedText === "string" ? cv.extractedText : "";
    if (!text.trim()) {
      const key = String(cv.fileUrl).split("/").at(-1) || "";
      const bytes = await readStoredCvBytes(this.db, key);
      if (!bytes) throw new NotFoundException();
      const isPdf = String(cv.fileName).toLowerCase().endsWith(".pdf");
      // Pure-Node native PDF/DOCX extractor (works 100% on Hostinger without external Python)
      text = await extractCvTextNative(bytes, isPdf);
      if (!text.trim() && process.env.AI_SERVICE_URL) {
        try {
          const form = new FormData();
          const mime = isPdf
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          form.append(
            "file",
            new Blob([Uint8Array.from(bytes)], { type: mime }),
            String(cv.fileName),
          );
          const response = await fetch(
            `${process.env.AI_SERVICE_URL}/extract`,
            {
              method: "POST",
              body: form,
              signal: AbortSignal.timeout(extractionTimeout),
            },
          );
          if (response.ok) {
            const result = (await response.json()) as { text?: unknown };
            if (typeof result.text === "string" && result.text.trim()) {
              text = result.text.slice(0, 200000);
            }
          }
        } catch {
          // Non-fatal fallback
        }
      }
      if (!text.trim())
        throw new BadRequestException("CV không có văn bản đọc được (hãy tải PDF văn bản hoặc DOCX).");
      await this.db.write("cv_files", { extractedText: text }, { id, userId });
    }
    return extractFields(text.slice(0, 200000));
  }
  @Get("users/me/cv/:id/parsed") async parsed(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await this.user(request);
    return this.parsedCv(user.id, id);
  }
  @Post("users/me/cv/:id/autofill") async autofill(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await this.user(request, true),
      parsed = await this.parsedCv(user.id, id);
    const selections: Record<string, string[]> = {};
    for (const key of ["skills", "languages", "certifications"] as const) {
      const value = input[key] ?? [];
      if (
        !Array.isArray(value) ||
        value.length > 50 ||
        value.some(
          (item) => typeof item !== "string" || !parsed[key].includes(item),
        )
      )
        throw new BadRequestException(
          "Chỉ có thể chọn dữ liệu được phát hiện trong CV.",
        );
      selections[key] = value;
    }
    await this.db.transaction(async (db) => {
      for (const name of selections.skills) {
        const skill = await db.one("SELECT id FROM skills WHERE name=?", [
          name,
        ]);
        const row = skill || (await db.write("skills", { name }));
        const key = { userId: user.id, skillId: row.id };
        if (!(await db.record("user_skills", key)))
          await db.write("user_skills", { ...key, level: "INTERMEDIATE" });
      }
      const profile = await db.record("user_profiles", { userId: user.id });
      const languages = Array.isArray(profile?.languages)
        ? (profile.languages as Row[])
        : [];
      const names = new Set(languages.map((item) => item.name));
      for (const name of selections.languages)
        if (!names.has(name)) languages.push({ name });
      await db.write("user_profiles", { languages }, { userId: user.id });
      for (const name of selections.certifications)
        if (
          !(await db.one(
            "SELECT id FROM certifications WHERE user_id=? AND name=?",
            [user.id, name],
          ))
        )
          await db.write("certifications", {
            userId: user.id,
            name,
            issuer: "From CV — please confirm",
          });
    });
    return { ok: true };
  }
  @Post("users/me/cv") async upload(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await this.user(request, true);
    try {
      assertUploadNotThrottled(user.id);
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : "Tạm khóa tải tệp.");
    }
    if (
      typeof input.fileName !== "string" ||
      input.fileName.length > 255 ||
      typeof input.contentBase64 !== "string" ||
      input.contentBase64.length > Math.ceil((maximum * 4) / 3) + 8
    )
      throw new BadRequestException("Tệp không hợp lệ hoặc vượt quá 3 MB.");
    const cleanFileName = basename(input.fileName).replace(/[\r\n]/g, "").slice(0, 255);
    const nameCheck = validateUploadFilename(cleanFileName, ["pdf", "docx"]);
    if (!nameCheck.ok) {
      await logUploadSecurityBlock(this.db, {
        userId: user.id,
        endpoint: "POST /api/v1/users/me/cv",
        fileName: cleanFileName,
        result: { safe: false, code: nameCheck.code, reason: nameCheck.reason, sha256: "" },
      });
      throw new BadRequestException(nameCheck.reason || "Tên tệp CV không hợp lệ.");
    }
    const match =
      /^data:(application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        input.contentBase64,
      );
    if (!match) throw new BadRequestException("Chỉ chấp nhận PDF hoặc DOCX.");
    const bytes = Buffer.from(match[2], "base64"),
      isPdf = match[1] === "application/pdf";
    if (
      !bytes.length ||
      bytes.length > maximum ||
      bytes.toString("base64") !== match[2]
    )
      throw new BadRequestException("Tệp không hợp lệ hoặc vượt quá 3 MB.");
    const inspection = isPdf
      ? await inspectUploadedPdf(bytes, { db: this.db })
      : await inspectUploadedOoxml(bytes, { db: this.db });
    if (!inspection.safe) {
      await logUploadSecurityBlock(this.db, {
        userId: user.id,
        endpoint: "POST /api/v1/users/me/cv",
        fileName: cleanFileName,
        result: inspection,
      });
      throw new BadRequestException(
        inspection.reason || "Tệp CV không hợp lệ hoặc chứa nội dung không an toàn.",
      );
    }
    // Extract plain text natively right on upload & scan embedded links inside text
    const extractedText = await extractCvTextNative(bytes, isPdf);
    if (extractedText) {
      const linkScan = await scanMaliciousLinks(extractedText, { db: this.db });
      if (!linkScan.safe) {
        await logUploadSecurityBlock(this.db, {
          userId: user.id,
          endpoint: "POST /api/v1/users/me/cv",
          fileName: cleanFileName,
          result: linkScan,
        });
        throw new BadRequestException(
          `CV chứa liên kết không an toàn: ${linkScan.reason}`,
        );
      }
    }
    const extension = isPdf ? "pdf" : "docx",
      key = `${randomUUID()}.${extension}`,
      path = databaseFiles() ? "" : diskPath(key);
    if (!databaseFiles()) {
      await mkdir(root(), { recursive: true });
      await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
    }
    try {
      return await this.db.transaction(async (db) => {
        const usage = await db.one(
          "SELECT COUNT(*) AS cnt, COALESCE(SUM(file_size), 0) AS totalBytes FROM cv_files WHERE user_id=?",
          [user.id],
        );
        if (
          Number(usage?.cnt || 0) >= 15 ||
          Number(usage?.totalBytes || 0) + bytes.length > 30 * 1024 * 1024
        ) {
          throw new BadRequestException(
            "Bạn đã đạt giới hạn lưu tối đa 15 CV / 30 MB. Hãy xóa CV cũ không sử dụng trước khi tải lên mới.",
          );
        }
        await db.write("stored_files", {
          storageKey: key,
          ownerId: user.id,
          originalName: basename(input.fileName),
          mimeType: match[1],
          sizeBytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          visibility: "PRIVATE",
        });
        if (databaseFiles())
          await db.run(
            "INSERT INTO stored_file_contents(storage_key,content) VALUES(?,?)",
            [key, bytes],
          );
        const existing = await db.one(
          "SELECT id FROM cv_files WHERE user_id=? LIMIT 1",
          [user.id],
        );
        return db.write("cv_files", {
          userId: user.id,
          fileUrl: `/api/v1/files/${key}`,
          fileName: cleanFileName,
          fileSize: bytes.length,
          extractedText: extractedText || null,
          isPrimary: !existing,
        });
      });
    } catch (error) {
      if (path) await unlink(path).catch(() => undefined);
      throw error;
    }
  }
  @Patch("users/me/cv/:id/primary") async primary(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await this.user(request, true);
    return this.db.transaction(async (db) => {
      await found(db, "cv_files", { id, userId: user.id }, true);
      await db.run("UPDATE cv_files SET is_primary=0 WHERE user_id=?", [
        user.id,
      ]);
      return db.write("cv_files", { isPrimary: true }, { id, userId: user.id });
    });
  }
  @Delete("users/me/cv/:id") async remove(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await this.user(request, true);
    const cv = await found(this.db, "cv_files", { id, userId: user.id });
    const application = await this.db.one(
      "SELECT id FROM applications WHERE cv_file_id=? LIMIT 1",
      [id],
    );
    if (application)
      throw new BadRequestException(
        "CV này được dùng trong hồ sơ ứng tuyển và không thể xóa.",
      );
    await this.db.delete("cv_files", { id, userId: user.id });
    const key =
      typeof cv.fileUrl === "string" ? cv.fileUrl.split("/").at(-1) : "";
    if (key)
      await this.db
        .transaction(async (db) => {
          await db.delete("stored_files", { storageKey: key });
        })
        .catch(() => undefined);
    if (key && !databaseFiles())
      await unlink(diskPath(key)).catch(() => undefined);
    return { ok: true };
  }
  @Get("files/:key") async file(
    @Req() request: Request,
    @Param("key") key: string,
    @Query("inline") inline = "",
    @Res({ passthrough: true })
    response: { setHeader(name: string, value: string): void },
  ) {
    const user = await this.user(request);
    const file = await found(this.db, "stored_files", { storageKey: key });
    let permitted = file.ownerId === user.id || user.role === "ADMIN";
    if (!permitted) {
      const applications = await this.db.all(
        "SELECT DISTINCT j.company_id AS companyId FROM applications a JOIN jobs j ON j.id=a.job_id JOIN cv_files c ON c.id=a.cv_file_id WHERE c.file_url=? AND a.cv_access_revoked=0",
        [`/api/v1/files/${key}`],
      );
      for (const appRow of applications) {
        try {
          await requireOrgPermission(this.db, user, String(appRow.companyId), [
            "ORG_APPLICANTS_MANAGE",
            "ORG_INTERVIEW_SCORE",
          ]);
          permitted = true;
          break;
        } catch {
          // Try next company if candidate applied to multiple companies with the same CV
        }
      }
    }
    if (!permitted) throw new NotFoundException();
    const bytes = await readStoredCvBytes(this.db, key);
    if (!bytes) throw new NotFoundException();
    const safeMime =
      String(file.mimeType || "application/octet-stream")
        .replace(/[^\x20-\x7e]/g, "")
        .trim() || "application/octet-stream";
    const isPdf = safeMime.toLowerCase() === "application/pdf";
    const wantInline = isPdf && (inline === "1" || inline === "true");
    response.setHeader("Content-Type", safeMime);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", wantInline ? "SAMEORIGIN" : "DENY");
    response.setHeader(
      "Content-Security-Policy",
      wantInline
        ? "default-src 'none'; frame-ancestors 'self'"
        : "default-src 'none'; frame-ancestors 'none'; sandbox",
    );
    response.setHeader(
      "Content-Disposition",
      buildSafeContentDisposition(
        wantInline ? "inline" : "attachment",
        typeof file.originalName === "string" ? file.originalName : null,
        isPdf ? "CV_Ung_Vien.pdf" : "CV_Ung_Vien.docx",
      ),
    );
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(bytes);
  }

  /**
   * Safe fallback PDF preview/download endpoint for any cv_files record (including seeded /demo/cv-*.pdf
   * or legacy CVs whose binary is missing), enforcing the exact same owner/Admin/HR RBAC.
   */
  @Get("cv/:id/preview-pdf") async previewCvPdf(
    @Req() request: Request,
    @Param("id") id: string,
    @Query("inline") inline = "1",
    @Res({ passthrough: true })
    response: { setHeader(name: string, value: string): void },
  ) {
    const user = await this.user(request);
    const cv = await found(this.db, "cv_files", { id });
    let permitted = cv.userId === user.id || String(user.role || "").toUpperCase() === "ADMIN";
    if (!permitted) {
      const applications = await this.db.all(
        "SELECT DISTINCT j.company_id AS companyId FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.cv_file_id=? AND a.cv_access_revoked=0",
        [id],
      );
      for (const appRow of applications) {
        try {
          await requireOrgPermission(this.db, user, String(appRow.companyId), [
            "ORG_APPLICANTS_MANAGE",
            "ORG_INTERVIEW_SCORE",
          ]);
          permitted = true;
          break;
        } catch {
          // Try next company
        }
      }
    }
    if (!permitted) throw new NotFoundException();

    const wantInline = inline === "1" || inline === "true";
    const rawFileName = String(cv.fileName || "CV_Ung_Vien.pdf");
    const pdfDownloadName = rawFileName.toLowerCase().endsWith(".pdf")
      ? rawFileName
      : `${rawFileName.replace(/\.[^.]+$/, "") || "CV_Ung_Vien"}.pdf`;
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", wantInline ? "SAMEORIGIN" : "DENY");
    response.setHeader(
      "Content-Security-Policy",
      wantInline
        ? "default-src 'none'; frame-ancestors 'self'"
        : "default-src 'none'; frame-ancestors 'none'; sandbox",
    );
    response.setHeader(
      "Content-Disposition",
      buildSafeContentDisposition(
        wantInline ? "inline" : "attachment",
        pdfDownloadName,
        "CV_Ung_Vien.pdf",
      ),
    );
    response.setHeader("Cache-Control", "private, no-store");

    // 1. If a real uploaded PDF exists in DB or disk storage, serve it
    const fileUrl = String(cv.fileUrl || "");
    const key = fileUrl.startsWith("/api/v1/files/") ? fileUrl.split("/").at(-1) || "" : "";
    if (key.toLowerCase().endsWith(".pdf")) {
      const storedBytes = await readStoredCvBytes(this.db, key);
      if (storedBytes && storedBytes.length > 0) {
        return new StreamableFile(storedBytes);
      }
    }

    // 2. If it's a seeded demo PDF (/demo/cv-*.pdf) present in apps/web/public/demo/, serve that crisp real PDF!
    const demoMatch = /^\/demo\/(cv-[a-z0-9_-]+\.pdf)$/i.exec(fileUrl);
    if (demoMatch) {
      const candidates = [
        resolve(process.cwd(), "apps", "web", "public", "demo", demoMatch[1]),
        resolve(process.cwd(), "public", "demo", demoMatch[1]),
      ];
      for (const p of candidates) {
        try {
          const buf = await readFile(p);
          if (buf.length > 100) return new StreamableFile(buf);
        } catch {
          // Try next candidate path
        }
      }
    }

    // 3. Final safety net: synthesize a clean minimal readable PDF from candidate profile & extracted text
    const [profile, works, edus] = await Promise.all([
      this.db.record("user_profiles", { userId: cv.userId }).catch(() => null),
      this.db
        .all(
          "SELECT company, position, start_date, end_date, description FROM work_experiences WHERE user_id=? ORDER BY start_date DESC LIMIT 5",
          [cv.userId],
        )
        .catch(() => []),
      this.db
        .all(
          "SELECT school, degree, major, gpa, start_year, end_year FROM educations WHERE user_id=? ORDER BY end_year DESC LIMIT 3",
          [cv.userId],
        )
        .catch(() => []),
    ]);
    const pdfBuf = buildFallbackSummaryPdf({
      fullName: String(profile?.fullName || pdfDownloadName.replace(/\.pdf$/i, "")),
      headline: String(profile?.headline || ""),
      location: String(profile?.location || ""),
      about: String(profile?.about || cv.extractedText || ""),
      works: works.map((w) => `${w.position || ""} @ ${w.company || ""}: ${w.description || ""}`),
      edus: edus.map((e) => `${e.school || ""} - ${e.degree || ""} ${e.major || ""} (${e.start_year || ""}-${e.end_year || ""})`),
    });
    return new StreamableFile(pdfBuf);
  }
}

function asciiFoldPdf(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapPdfLines(text: string, maxChars = 78): string[] {
  const clean = asciiFoldPdf(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line);
      line = w;
    } else {
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildFallbackSummaryPdf(data: {
  fullName: string;
  headline: string;
  location: string;
  about: string;
  works: string[];
  edus: string[];
}): Buffer {
  const cmds: string[] = [];
  let y = 780;
  const addLine = (txt: string, size: number, bold = false, gap = 5) => {
    if (y < 60) return;
    cmds.push(`BT /${bold ? "F2" : "F1"} ${size} Tf 50 ${y} Td (${txt}) Tj ET`);
    y -= size + gap;
  };
  addLine(asciiFoldPdf(data.fullName || "HO SO UNG VIEN"), 20, true, 8);
  if (data.headline) addLine(asciiFoldPdf(data.headline), 11, false, 6);
  if (data.location) addLine(`Dia diem: ${asciiFoldPdf(data.location)}`, 10, false, 14);
  if (data.about) {
    addLine("TOM TAT CHUYEN MON", 11, true, 6);
    for (const l of wrapPdfLines(data.about, 82).slice(0, 8)) addLine(l, 10, false, 4);
    y -= 8;
  }
  if (data.works.length) {
    addLine("KINH NGHIEM LAM VIEC", 11, true, 6);
    for (const w of data.works) {
      for (const l of wrapPdfLines(`- ${w}`, 82).slice(0, 4)) addLine(l, 10, false, 4);
    }
    y -= 8;
  }
  if (data.edus.length) {
    addLine("HOC VAN", 11, true, 6);
    for (const e of data.edus) {
      for (const l of wrapPdfLines(`- ${e}`, 82).slice(0, 3)) addLine(l, 10, false, 4);
    }
  }
  const stream = cmds.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj",
    `6 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${obj}\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}
