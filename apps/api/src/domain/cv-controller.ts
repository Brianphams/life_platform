import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve, sep } from "node:path";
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
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { requireOrgPermission } from "./org-rbac.js";
import { cookies } from "./identity-controller.js";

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
      const bytes = databaseFiles()
        ? await this.db
            .one(
              "SELECT content FROM stored_file_contents WHERE storage_key=?",
              [key],
            )
            .then((row) => {
              if (!row) throw new NotFoundException();
              return row.content as Buffer;
            })
        : await import("node:fs/promises").then(({ readFile }) =>
            readFile(diskPath(key)),
          );
      const form = new FormData();
      const mime = String(cv.fileName).toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      form.append(
        "file",
        new Blob([Uint8Array.from(bytes)], { type: mime }),
        String(cv.fileName),
      );
      const response = await fetch(
        `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/extract`,
        {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(extractionTimeout),
        },
      );
      if (!response.ok)
        throw new BadRequestException("Không thể trích xuất nội dung CV.");
      const result = (await response.json()) as { text?: unknown };
      if (typeof result.text !== "string" || !result.text.trim())
        throw new BadRequestException("CV không có văn bản để phân tích.");
      text = result.text.slice(0, 200000);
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
    if (user.role !== "CANDIDATE")
      throw new BadRequestException("Chỉ ứng viên có thể tải CV.");
    if (
      typeof input.fileName !== "string" ||
      input.fileName.length > 255 ||
      typeof input.contentBase64 !== "string" ||
      input.contentBase64.length > Math.ceil((maximum * 4) / 3) + 8
    )
      throw new BadRequestException("Tệp không hợp lệ hoặc vượt quá 3 MB.");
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
    if (
      isPdf
        ? bytes.subarray(0, 5).toString() !== "%PDF-"
        : bytes.subarray(0, 4).toString("hex") !== "504b0304"
    )
      throw new BadRequestException("Nội dung tệp không khớp định dạng.");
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
          fileName: basename(input.fileName)
            .replace(/[\r\n]/g, "")
            .slice(0, 255),
          fileSize: bytes.length,
          isPrimary: !existing,
          extractedText: null,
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
    @Res({ passthrough: true })
    response: { setHeader(name: string, value: string): void },
  ) {
    const user = await this.user(request);
    const file = await found(this.db, "stored_files", { storageKey: key });
    let permitted = file.ownerId === user.id || user.role === "ADMIN";
    if (!permitted) {
      const applications = await this.db.all(
        "SELECT DISTINCT j.company_id AS companyId FROM applications a JOIN jobs j ON j.id=a.job_id JOIN cv_files c ON c.id=a.cv_file_id WHERE c.file_url=?",
        [`/api/v1/files/${key}`],
      );
      for (const appRow of applications) {
        try {
          await requireOrgPermission(
            this.db,
            user,
            String(appRow.companyId),
            "ORG_APPLICANTS_MANAGE",
          );
          permitted = true;
          break;
        } catch {
          // Try next company if candidate applied to multiple companies with the same CV
        }
      }
    }
    if (!permitted) throw new NotFoundException();
    response.setHeader("Content-Type", file.mimeType);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; sandbox",
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${basename(file.originalName).replace(/["\r\n]/g, "")}"`,
    );
    response.setHeader("Cache-Control", "private, no-store");
    if (databaseFiles()) {
      const stored = await this.db.one(
        "SELECT content FROM stored_file_contents WHERE storage_key=?",
        [key],
      );
      if (!stored) throw new NotFoundException();
      return new StreamableFile(stored.content as Buffer);
    }
    return new StreamableFile(createReadStream(diskPath(key)));
  }
}
