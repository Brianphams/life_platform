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
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, type Request } from "./access.js";
import {
  evaluateContentSafety,
  logSafetyEvent,
  stripInvisible,
} from "./content-safety.js";
import { Identity } from "./identity.js";
const collections: Record<string, { table: string; fields: string[] }> = {
  experiences: {
    table: "work_experiences",
    fields: [
      "company",
      "position",
      "startDate",
      "endDate",
      "isCurrent",
      "description",
    ],
  },
  educations: {
    table: "educations",
    fields: ["school", "degree", "major", "gpa", "startYear", "endYear"],
  },
  certifications: {
    table: "certifications",
    fields: ["name", "issuer", "issueDate", "credentialUrl"],
  },
  projects: {
    table: "projects",
    fields: ["title", "description", "url", "skills", "startDate", "endDate"],
  },
};
export function pick(input: Row, fields: string[]) {
  return Object.fromEntries(
    fields
      .filter((key) => Object.hasOwn(input, key))
      .map((key) => [key, input[key]]),
  );
}

function sanitizeSafeExternalUrl(raw: unknown, label: string): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || raw.trim().length > 512) {
    throw new BadRequestException(`${label} không hợp lệ.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new BadRequestException(`${label} phải là liên kết HTTP(S) hợp lệ.`);
  }
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    throw new BadRequestException(`${label} chỉ chấp nhận liên kết https:// hoặc http://.`);
  }
  return parsed.href;
}

function sanitizeSocialLinks(raw: unknown): Record<string, string> | null {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new BadRequestException("Danh sách liên kết mạng xã hội không hợp lệ.");
  }
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 12);
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    const key = String(k || "").trim().slice(0, 40);
    if (!key || !/^[a-zA-Z0-9_-]+$/.test(key)) continue;
    if (v == null || v === "") continue;
    const safeUrl = sanitizeSafeExternalUrl(v, `Liên kết ${key}`);
    if (safeUrl) out[key] = safeUrl;
  }
  return out;
}

@Controller("api/v1")
export class ProfileController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get("users/me/appearance") async appearance(@Req() request: Request) {
    const user = await actor(this.db, request);
    return await this.db.one("SELECT palette,mode FROM user_appearance WHERE user_id=?", [user.id]) || { palette: "forest", mode: "system" };
  }
  @Patch("users/me/appearance") async saveAppearance(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    if (!["ocean", "forest", "violet", "sunset", "rose"].includes(input.palette) || !["light", "dark", "system"].includes(input.mode))
      throw new BadRequestException("Lựa chọn giao diện không hợp lệ.");
    await this.db.run("INSERT INTO user_appearance(user_id,palette,mode) VALUES(?,?,?) ON DUPLICATE KEY UPDATE palette=VALUES(palette),mode=VALUES(mode)", [user.id,input.palette,input.mode]);
    return { palette: input.palette, mode: input.mode };
  }
  @Get("users/me/onboarding-checklist") async checklist(
    @Req() request: Request,
  ) {
    const user = await actor(this.db, request);
    return this.checklistFor(user.id);
  }
  @Get("users/me/dashboard") async dashboard(@Req() request: Request) {
    const user = await actor(this.db, request);
    const groups = await this.db.all(
      "SELECT status,COUNT(*) AS total FROM applications WHERE candidate_id=? GROUP BY status",
      [user.id],
    );
    const applicationsByStatus = Object.fromEntries(
      groups.map((item) => [item.status, Number(item.total)]),
    );
    const [saved, recent] = await Promise.all([
      this.db.one(
        "SELECT (SELECT COUNT(*) FROM saved_jobs WHERE user_id=?)+(SELECT COUNT(*) FROM saved_external_jobs WHERE user_id=?) AS total",
        [user.id, user.id],
      ),
      this.db.all(
        "SELECT a.id,a.status,a.applied_at AS appliedAt,j.title AS jobTitle,c.name AS company FROM applications a JOIN jobs j ON j.id=a.job_id JOIN companies c ON c.id=j.company_id WHERE a.candidate_id=? ORDER BY a.applied_at DESC LIMIT 5",
        [user.id],
      ),
    ]);
    return {
      totalApplications: groups.reduce(
        (sum, item) => sum + Number(item.total),
        0,
      ),
      applicationsByStatus,
      savedJobs: Number(saved?.total || 0),
      recentApplications: recent,
    };
  }
  @Get("users/me/insights") async insights(@Req() request: Request) {
    const user = await actor(this.db, request);
    const checklist = await this.checklistFor(user.id);
    const owned = (
      await this.db.all(
        "SELECT s.name FROM skills s JOIN user_skills us ON us.skill_id=s.id WHERE us.user_id=?",
        [user.id],
      )
    ).map((row) => String(row.name).toLowerCase());
    const jobs = await this.recommendationsFor(user.id, 50);
    const demand = new Map<string, number>();
    for (const job of jobs)
      for (const skill of (job.requiredSkills as string[]) || []) {
        const name = skill.trim().toLowerCase();
        if (name) demand.set(name, (demand.get(name) || 0) + 1);
      }
    const missingSkills = [...demand]
      .filter(([skill]) => !owned.includes(skill))
      .map(([skill, count]) => ({ skill, demand: count }))
      .sort((a, b) => b.demand - a.demand);
    const matchedSkills = [...demand.keys()].filter((skill) =>
      owned.includes(skill),
    );
    const total = [...demand.values()].reduce((sum, count) => sum + count, 0);
    const covered = [...demand].reduce(
      (sum, [skill, count]) => sum + (owned.includes(skill) ? count : 0),
      0,
    );
    const skillCoverage = total ? Math.round((covered / total) * 100) : 0;
    const readiness = Math.round(
      checklist.profileCompleteness * 0.6 + skillCoverage * 0.4,
    );
    const tips: string[] = [];
    if (checklist.profileCompleteness < 80)
      tips.push(
        "Hoàn thiện các phần hồ sơ để nhà tuyển dụng hiểu rõ kinh nghiệm của bạn.",
      );
    if (owned.length < 5)
      tips.push("Thêm ít nhất 5 kỹ năng để tìm được nhiều cơ hội phù hợp hơn.");
    if (missingSkills.length)
      tips.push(
        `Kỹ năng đang được yêu cầu: ${missingSkills
          .slice(0, 3)
          .map((item) => item.skill)
          .join(", ")}.`,
      );
    const recommendedJobs = jobs.slice(0, 5).map((job) => ({
      id: job.id,
      title: job.title,
      company: job.company?.name || null,
      location: job.location,
      recommendationScore: job.recommendationScore,
      matchedSkillCount: job.matchedSkillCount,
    }));
    return {
      readiness,
      completeness: checklist.profileCompleteness,
      skillCoverage,
      matchedSkills,
      missingSkills,
      recommendedJobs,
      tips,
    };
  }
  @Get("recommendations/jobs") async recommendations(
    @Req() request: Request,
    @Query("limit") rawLimit?: string,
  ) {
    const user = await actor(this.db, request);
    const parsed = Number(rawLimit || 12);
    const limit = Number.isSafeInteger(parsed)
      ? Math.max(1, Math.min(50, parsed))
      : 12;
    return this.recommendationsFor(user.id, limit);
  }
  private async checklistFor(userId: string) {
    const profile = (await this.db.record("user_profiles", { userId })) || {};
    const values = await Promise.all(
      [
        "work_experiences",
        "educations",
        "user_skills",
        "projects",
        "certifications",
        "cv_files",
      ].map((table) =>
        this.db.one(
          `SELECT COUNT(*) AS total FROM \`${table}\` WHERE user_id=?`,
          [userId],
        ),
      ),
    );
    const [experience, education, skills, projects, certifications, cv] =
      values.map((row) => Number(row?.total || 0));
    const checks: [string, string, string, boolean, number][] = [
      ["full_name", "Thêm họ tên", "basic", !!profile.fullName, 10],
      [
        "headline",
        "Thêm chức danh chuyên môn",
        "basic",
        !!profile.headline,
        10,
      ],
      ["about", "Viết giới thiệu bản thân", "basic", !!profile.about, 10],
      ["location", "Thêm địa điểm", "basic", !!profile.location, 5],
      ["avatar", "Tải ảnh hồ sơ", "basic", !!profile.avatarUrl, 10],
      ["cover", "Thêm ảnh bìa", "basic", !!profile.coverUrl, 5],
      [
        "experience",
        "Thêm kinh nghiệm làm việc",
        "experience",
        experience > 0,
        15,
      ],
      ["education", "Thêm học vấn", "education", education > 0, 10],
      ["skills", "Thêm ít nhất 3 kỹ năng", "skills", skills >= 3, 10],
      ["projects", "Giới thiệu một dự án", "projects", projects > 0, 5],
      [
        "certifications",
        "Thêm chứng chỉ",
        "certifications",
        certifications > 0,
        5,
      ],
      [
        "languages",
        "Thêm ngôn ngữ",
        "languages",
        Array.isArray(profile.languages) && profile.languages.length > 0,
        2,
      ],
      [
        "links",
        "Thêm liên kết portfolio",
        "links",
        !!Object.values(profile.socialLinks || {}).some(Boolean),
        3,
      ],
      ["cv", "Tải CV", "cv", cv > 0, 0],
    ];
    const score = checks.reduce(
      (sum, [, , , done, weight]) => sum + (done ? weight : 0),
      0,
    );
    if (profile.userId && profile.profileCompleteness !== score)
      await this.db.write(
        "user_profiles",
        { profileCompleteness: score },
        { userId },
      );
    const items = checks.map(([key, label, section, done]) => ({
      key,
      label,
      section,
      done,
    }));
    return {
      completion: Math.round(
        (items.filter((item) => item.done).length / items.length) * 100,
      ),
      items,
      profileCompleteness: score,
    };
  }
  private async recommendationsFor(
    userId: string,
    limit: number,
  ): Promise<Row[]> {
    const owned = (
      await this.db.all(
        "SELECT s.name FROM skills s JOIN user_skills us ON us.skill_id=s.id WHERE us.user_id=?",
        [userId],
      )
    ).map((row) => String(row.name).toLowerCase());
    const jobs = await this.db.all(
      "SELECT j.*,c.id AS company_id,c.name AS company_name,(SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS application_count FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.status='ACTIVE' AND j.id NOT IN (SELECT job_id FROM applications WHERE candidate_id=?) ORDER BY j.published_at DESC LIMIT 500",
      [userId],
    );
    const ranked = jobs.map((raw) => {
      const job = this.db.map("jobs", raw),
        required = Array.isArray(job.requiredSkills)
          ? (job.requiredSkills as string[])
          : [];
      const matched = required.filter((skill) =>
        owned.includes(skill.toLowerCase()),
      );
      const applications = Number(raw.application_count || 0);
      const company = { id: raw.company_id, name: raw.company_name };
      return {
        ...job,
        company,
        _count: { applications },
        matchedSkillCount: matched.length,
        recommendationScore: matched.length * 20 + Math.min(30, applications),
      };
    });
    return ranked
      .sort((a, b) => b.recommendationScore - a.recommendationScore)
      .slice(0, limit);
  }
  @Get("users/me/profile") async profile(@Req() request: Request) {
    const user = await actor(this.db, request),
      id = user.id;
    const profile = await this.db.record("user_profiles", { userId: id });
    const entries = await Promise.all(
      Object.entries(collections).map(async ([name, value]) => [
        name,
        await this.db.records(value.table, "user_id=?", [id]),
      ]),
    );
    const [skillsRows, badgesRows, onboardings] = await Promise.all([
      this.db.all(
        "SELECT s.id, s.name, us.level, us.years_exp AS yearsExp FROM user_skills us JOIN skills s ON s.id = us.skill_id WHERE us.user_id = ? ORDER BY s.name",
        [id],
      ),
      this.db.all(
        "SELECT c.skill_name AS skillName, c.title AS courseTitle, p.quiz_score AS quizScore, p.completed_at AS completedAt FROM user_course_progress p JOIN learning_courses c ON c.id = p.course_id WHERE p.user_id = ? AND p.badge_awarded = 1",
        [id],
      ),
      this.db.all(
        "SELECT o.id, o.company_id AS companyId, c.name AS companyName, o.job_title AS jobTitle, o.status, o.progress, o.start_date AS startDate FROM employee_onboardings o JOIN companies c ON c.id = o.company_id WHERE o.user_id = ? ORDER BY o.created_at DESC",
        [id],
      ),
    ]);
    return {
      user: {
        id,
        email: user.email,
        username: user.username,
        role: user.role,
        roleLabel: user.roleLabel || null,
        isVerified: Boolean(user.isVerified),
        verificationStatus: user.verificationStatus || (user.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
        starTier: user.starTier || (user.isVerified ? "GOLD" : "NONE"),
        starTierMode: user.starTierMode || "AUTO",
        canCreateCompany: Boolean(user.canCreateCompany) || user.role === "ADMIN",
      },
      profile,
      skills: skillsRows,
      verifiedBadges: badgesRows,
      onboardings,
      ...Object.fromEntries(entries),
    };
  }
  @Patch("users/me/profile") async update(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (
      input.username !== undefined &&
      typeof input.username === "string" &&
      input.username.trim() !== ""
    ) {
      const identity = new Identity(this.db, process.env.AUTH_SECRET!);
      await identity.updateHandle(user.id, input.username);
    }
    const data = pick(input, [
      "fullName",
      "headline",
      "about",
      "location",
      "avatarUrl",
      "coverUrl",
      "socialLinks",
      "languages",
    ]);
    if (Object.hasOwn(data, "fullName")) {
      if (
        typeof data.fullName !== "string" ||
        !data.fullName.trim() ||
        data.fullName.length > 120
      ) {
        throw new BadRequestException("Họ tên không hợp lệ.");
      }
      const nameCheck = await evaluateContentSafety({
        scope: "FULL_NAME",
        text: data.fullName,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!nameCheck.allowed) {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "FULL_NAME",
          result: nameCheck,
          rawText: data.fullName,
          targetId: user.id,
        });
        throw new BadRequestException(nameCheck.reason);
      }
      data.fullName = stripInvisible(data.fullName).replace(/\s+/g, " ").trim();
      if (nameCheck.action === "FLAG" || nameCheck.action === "HOLD") {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "FULL_NAME",
          result: nameCheck,
          rawText: data.fullName,
          targetId: user.id,
        });
        await this.db
          .write("moderation_reports", {
            reporterId: user.id,
            targetType: "PROFILE",
            targetId: user.id,
            category: nameCheck.categories[0] || "SPAM",
            severity: nameCheck.severity,
            source: nameCheck.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
            reason: `Họ tên có dấu hiệu vi phạm: "${data.fullName}"`,
            details: nameCheck.aiExplanation || nameCheck.reason,
            aiTriage: nameCheck.calledAi
              ? {
                  tier: nameCheck.tier,
                  model: nameCheck.aiModel,
                  riskScore: nameCheck.riskScore,
                  explanation: nameCheck.aiExplanation,
                }
              : null,
          })
          .catch(() => {});
      }
    }
    const bioCombined = [
      typeof data.headline === "string" ? data.headline : "",
      typeof data.about === "string" ? data.about : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (bioCombined.trim()) {
      const bioCheck = await evaluateContentSafety({
        scope: "PROFILE",
        text: bioCombined,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!bioCheck.allowed) {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "PROFILE",
          result: bioCheck,
          rawText: bioCombined,
          targetId: user.id,
        });
        throw new BadRequestException(bioCheck.reason);
      }
      if (bioCheck.action === "FLAG" || bioCheck.action === "HOLD") {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "PROFILE",
          result: bioCheck,
          rawText: bioCombined,
          targetId: user.id,
        });
        await this.db
          .write("moderation_reports", {
            reporterId: user.id,
            targetType: "PROFILE",
            targetId: user.id,
            category: bioCheck.categories[0] || "INAPPROPRIATE",
            severity: bioCheck.severity,
            source: bioCheck.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
            reason: "Nội dung giới thiệu hồ sơ bị bộ lọc thông minh gắn cờ",
            details: bioCheck.aiExplanation || bioCheck.reason,
            aiTriage: bioCheck.calledAi
              ? {
                  tier: bioCheck.tier,
                  model: bioCheck.aiModel,
                  riskScore: bioCheck.riskScore,
                  explanation: bioCheck.aiExplanation,
                }
              : null,
          })
          .catch(() => {});
      }
    }
    for (const field of ["avatarUrl", "coverUrl"]) {
      if (!Object.hasOwn(data, field)) continue;
      if (data[field] === "") data[field] = null;
      if (data[field] !== null) {
        if (typeof data[field] !== "string" || data[field].length > 2048)
          throw new BadRequestException("Đường dẫn ảnh không hợp lệ.");
        const match =
          /^\/api\/v1\/files\/media\/([a-f0-9-]{36}\.(?:jpg|png|webp))$/i.exec(
            data[field],
          );
        if (match) {
          const owned = await this.db.record("stored_files", {
            storageKey: match[1],
            ownerId: user.id,
          });
          if (!owned)
            throw new BadRequestException("Bạn không sở hữu ảnh này.");
        } else {
          try {
            if (new URL(data[field]).protocol !== "https:")
              throw new Error("HTTPS required");
          } catch {
            throw new BadRequestException(
              "Ảnh hồ sơ cần tải lên hoặc dùng đường dẫn HTTPS.",
            );
          }
        }
      }
    }
    if (Object.hasOwn(data, "socialLinks")) {
      data.socialLinks = sanitizeSocialLinks(data.socialLinks);
    }
    return this.db.write("user_profiles", data, { userId: user.id });
  }
  @Get("privacy/settings") async privacy(@Req() request: Request) {
    const user = await actor(this.db, request);
    return (
      (await this.db.record("privacy_settings", { userId: user.id })) || {
        profileVisibility: "PUBLIC",
        allowMessages: "EVERYONE",
        showActivity: true,
        showConnections: true,
      }
    );
  }
  @Patch("privacy/settings") async updatePrivacy(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const data = pick(input, [
      "profileVisibility",
      "allowMessages",
      "showActivity",
      "showConnections",
    ]);
    if (
      Object.hasOwn(data, "profileVisibility") &&
      !["PUBLIC", "CONNECTIONS", "PRIVATE"].includes(data.profileVisibility)
    )
      throw new BadRequestException("Invalid visibility");
    if (
      Object.hasOwn(data, "allowMessages") &&
      !["EVERYONE", "CONNECTIONS", "NOBODY"].includes(data.allowMessages)
    )
      throw new BadRequestException("Invalid messaging preference");
    return this.db.transaction(async (db) => {
      await db.record("users", { id: user.id }, true);
      return (await db.record("privacy_settings", { userId: user.id }))
        ? db.write("privacy_settings", data, { userId: user.id })
        : db.write("privacy_settings", { ...data, userId: user.id });
    });
  }
  @Post("users/me/:collection") async add(
    @Req() request: Request,
    @Param("collection") collection: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true),
      config = this.config(collection);
    const payload = pick(input, config.fields);
    if (collection === "certifications" && Object.hasOwn(payload, "credentialUrl")) {
      payload.credentialUrl = sanitizeSafeExternalUrl(payload.credentialUrl, "Liên kết chứng chỉ");
    }
    if (collection === "projects" && Object.hasOwn(payload, "url")) {
      payload.url = sanitizeSafeExternalUrl(payload.url, "Liên kết dự án");
    }
    return this.db.write(config.table, {
      ...payload,
      userId: user.id,
    });
  }
  @Patch("users/me/:collection/:id") async edit(
    @Req() request: Request,
    @Param("collection") collection: string,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true),
      config = this.config(collection);
    if (!(await this.db.record(config.table, { id, userId: user.id })))
      throw new NotFoundException();
    const payload = pick(input, config.fields);
    if (collection === "certifications" && Object.hasOwn(payload, "credentialUrl")) {
      payload.credentialUrl = sanitizeSafeExternalUrl(payload.credentialUrl, "Liên kết chứng chỉ");
    }
    if (collection === "projects" && Object.hasOwn(payload, "url")) {
      payload.url = sanitizeSafeExternalUrl(payload.url, "Liên kết dự án");
    }
    return this.db.write(config.table, payload, {
      id,
      userId: user.id,
    });
  }
  @Delete("users/me/:collection/:id") async remove(
    @Req() request: Request,
    @Param("collection") collection: string,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true),
      config = this.config(collection);
    if (!(await this.db.record(config.table, { id, userId: user.id })))
      throw new NotFoundException();
    await this.db.delete(config.table, { id, userId: user.id });
    return { ok: true };
  }
  private config(name: string) {
    if (!Object.hasOwn(collections, name)) throw new NotFoundException();
    return collections[name];
  }
}
