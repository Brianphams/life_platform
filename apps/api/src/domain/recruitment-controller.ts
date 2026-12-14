import { randomUUID } from "node:crypto";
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
import { actor, companyAccess, found, type Request } from "./access.js";
import {
  evaluateContentSafety,
  logSafetyEvent,
  stripInvisible,
} from "./content-safety.js";
import { Recruitment } from "./recruitment.js";
import { pick } from "./profile-controller.js";
import {
  getOrgRegistrationPolicy,
  requireOrgPermission,
} from "./org-rbac.js";
import { resolveEffectiveVerificationStatus } from "./user-tiers.js";

const companyFields = [
  "name",
  "website",
  "industry",
  "orgType",
  "sizeRange",
  "foundedYear",
  "address",
  "description",
  "taxCode",
  "businessEmail",
];
const jobFields = [
  "title",
  "description",
  "jobType",
  "level",
  "experienceLevel",
  "category",
  "isRemote",
  "minSalary",
  "maxSalary",
  "salaryCurrency",
  "location",
  "requiredSkills",
  "status",
  "expiresAt",
];
function validateJob(input: Row) {
  for (const name of ["title", "description"])
    if (
      Object.hasOwn(input, name) &&
      (typeof input[name] !== "string" || !input[name].trim())
    )
      throw new BadRequestException(`Missing ${name}`);
  if (
    Object.hasOwn(input, "requiredSkills") &&
    (!Array.isArray(input.requiredSkills) ||
      input.requiredSkills.length > 50 ||
      input.requiredSkills.some(
        (skill: unknown) => typeof skill !== "string" || skill.length > 100,
      ))
  )
    throw new BadRequestException("Invalid skills");
  if (
    input.minSalary != null &&
    input.maxSalary != null &&
    input.minSalary > input.maxSalary
  )
    throw new BadRequestException("Invalid salary range");
  if (input.status && !["DRAFT", "ACTIVE", "CLOSED"].includes(input.status))
    throw new BadRequestException("Invalid job status");
}
function sanitizeSafeWebsite(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || raw.trim().length > 512) {
    throw new BadRequestException("Website công ty không hợp lệ.");
  }
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException("Website công ty phải là liên kết HTTP(S) hợp lệ.");
  }
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    throw new BadRequestException("Website công ty chỉ chấp nhận giao thức http:// hoặc https://.");
  }
  return parsed.href;
}

function sanitizePublicCompany(value: Row): Row {
  const {
    slug: _slug,
    taxCode: _taxCode,
    businessEmail: _businessEmail,
    rejectionReason: _rejectionReason,
    approvedBy: _approvedBy,
    ...publicCompany
  } = value;
  let safeWebsite: string | null = null;
  if (typeof publicCompany.website === "string" && publicCompany.website.trim()) {
    try {
      const u = new URL(publicCompany.website.trim());
      if (["https:", "http:"].includes(u.protocol) && !u.username && !u.password) {
        safeWebsite = u.href;
      }
    } catch {
      safeWebsite = null;
    }
  }
  return { ...publicCompany, website: safeWebsite };
}

@Controller("api/v1")
export class RecruitmentController {
  constructor(@Inject(Database) private readonly db: Database) {}
  private service() {
    return new Recruitment(this.db);
  }
  @Get("companies/:id") async company(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const value = await found(this.db, "companies", { id });
    if (value.approvalStatus && value.approvalStatus !== "APPROVED") {
      const user = await actor(this.db, request).catch(() => null);
      if (!user) throw new NotFoundException();
      await companyAccess(this.db, user, id).catch(() => {
        throw new NotFoundException();
      });
    }
    const [jobs, follower] = await Promise.all([
      this.db.all(
        "SELECT id,title,location,job_type,level,is_remote,min_salary,max_salary,salary_currency,status,published_at,expires_at FROM jobs WHERE company_id=? AND status='ACTIVE' AND published_at<=UTC_TIMESTAMP(3) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3)) ORDER BY published_at DESC,id DESC LIMIT 100",
        [id],
      ),
      this.db.one(
        "SELECT COUNT(*) total FROM company_followers WHERE company_id=?",
        [id],
      ),
    ]);
    return {
      ...sanitizePublicCompany(value),
      jobs: jobs.map((job) => this.db.map("jobs", job)),
      jobsCount: jobs.length,
      followerCount: Number(follower?.total || 0),
    };
  }
  @Get("jobs/:id") async job(@Req() request: Request, @Param("id") id: string) {
    const job = await found(this.db, "jobs", { id }),
      user = await actor(this.db, request).catch(() => null);
    if (
      job.status !== "ACTIVE" ||
      !job.publishedAt ||
      Date.parse(job.publishedAt) > Date.now()
    ) {
      if (!user)
        throw new BadRequestException(
          "Tin tuyển dụng không còn được công khai.",
        );
      await companyAccess(this.db, user, job.companyId);
    }
    const company = await found(this.db, "companies", { id: job.companyId });
    return {
      ...job,
      company: {
        id: company.id,
        name: company.name,
        website: company.website,
        industry: company.industry,
        address: company.address,
        description: company.description,
      },
    };
  }
  @Get("companies") async companies(
    @Req() request: Request,
    @Query("mine") mine?: string,
  ) {
    if (mine === "true") {
      const user = await actor(this.db, request);
      if (user.role === "ADMIN") return this.db.records("companies");
      return this.db.records(
        "companies",
        "id IN (SELECT company_id FROM company_members WHERE user_id=?)",
        [user.id],
      );
    }
    const rows = await this.db.records(
      "companies",
      "approval_status='APPROVED'",
      [],
      "ORDER BY is_verified DESC, name ASC LIMIT 100",
    );
    return rows.map((row) => sanitizePublicCompany(row));
  }
  @Post("companies") async createCompany(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (typeof input.name !== "string" || !input.name.trim())
      throw new BadRequestException("Tên công ty là bắt buộc.");
    const companyText = [input.name, typeof input.description === "string" ? input.description : ""]
      .filter(Boolean)
      .join("\n");
    const safety = await evaluateContentSafety({
      scope: "COMPANY",
      text: companyText,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
    });
    if (!safety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMPANY",
        result: safety,
        rawText: companyText,
      });
      throw new BadRequestException(safety.reason);
    }
    const cleanName = stripInvisible(input.name).replace(/\s+/g, " ").trim();
    const policy = await getOrgRegistrationPolicy(this.db);
    const verStatus = resolveEffectiveVerificationStatus(user);
    const hasInstantOrgGrant =
      user.role === "ADMIN" ||
      Boolean(user.canCreateCompany) ||
      !policy.requireAdminApproval ||
      (policy.autoApproveFullVerified && verStatus === "FULL_VERIFIED");
    const approvalStatus = hasInstantOrgGrant ? "APPROVED" : "PENDING_APPROVAL";

    const rawOrgType = String(input.orgType || "ENTERPRISE").toUpperCase();
    const orgType = ["ENTERPRISE", "AGENCY", "SCHOOL_ORG", "STARTUP"].includes(
      rawOrgType,
    )
      ? rawOrgType
      : "ENTERPRISE";

    const pickedCompany = pick(input, companyFields);
    if (Object.hasOwn(pickedCompany, "website")) {
      pickedCompany.website = sanitizeSafeWebsite(pickedCompany.website);
    }

    const created = await this.db.transaction(async (db) => {
      const slugBase = cleanName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
      const company = await db.write("companies", {
        ...pickedCompany,
        name: cleanName,
        orgType,
        approvalStatus,
        approvedBy: hasInstantOrgGrant ? user.id : null,
        approvedAt: hasInstantOrgGrant ? new Date().toISOString() : null,
        slug: `${slugBase || "company"}-${randomUUID().slice(0, 8)}`,
      });
      await db.write("company_members", {
        companyId: company.id,
        userId: user.id,
        role: "OWNER",
        department: "Ban Điều hành",
      });
      await db.write("company_wallets", {
        companyId: company.id,
        balanceVnd: 0,
        totalDepositedVnd: 0,
        totalSpentVnd: 0,
        planTier: "STARTER",
        cvCredits: 10,
      });
      return company;
    });
    if (!hasInstantOrgGrant) {
      const admins = await this.db
        .all("SELECT id FROM users WHERE role='ADMIN' AND deleted_at IS NULL LIMIT 10")
        .catch(() => []);
      for (const a of admins) {
        await this.db
          .write("notifications", {
            userId: a.id,
            type: "ORG_APPROVAL_REQUEST",
            title: `Yêu cầu đăng ký tổ chức mới: ${cleanName}`,
            body: `Tổ chức "${cleanName}" (${orgType}) đang chờ Quản trị viên phê duyệt hoạt động.`,
            data: { companyId: created.id, url: "/admin" },
          })
          .catch(() => {});
      }
    }
    if (safety.action === "FLAG" || safety.action === "HOLD") {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMPANY",
        result: safety,
        rawText: companyText,
        targetId: created.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "COMPANY",
          targetId: created.id,
          category: safety.categories[0] || "SPAM",
          severity: safety.severity,
          source: safety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          reason: `Thông tin doanh nghiệp "${cleanName}" bị gắn cờ tự động`,
          details: safety.aiExplanation || safety.reason,
          aiTriage: safety.calledAi
            ? {
                tier: safety.tier,
                model: safety.aiModel,
                riskScore: safety.riskScore,
                explanation: safety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    return created;
  }
  @Patch("companies/:id") async updateCompany(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, id, "ORG_PROFILE_EDIT");
    const data = pick(input, companyFields);
    if (Object.hasOwn(data, "website")) {
      data.website = sanitizeSafeWebsite(data.website);
    }
    const text = [
      typeof data.name === "string" ? data.name : "",
      typeof data.description === "string" ? data.description : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (text.trim()) {
      const safety = await evaluateContentSafety({
        scope: "COMPANY",
        text,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!safety.allowed) {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "COMPANY",
          result: safety,
          rawText: text,
          targetId: id,
        });
        throw new BadRequestException(safety.reason);
      }
    }
    return this.db.write("companies", data, { id });
  }
  @Get("companies/:id/members") async members(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, id);
    return this.db.all(
      "SELECT cm.company_id AS companyId, cm.user_id AS userId, cm.role, cm.department, cm.joined_at AS joinedAt, u.email, u.username, p.full_name AS fullName, p.headline, p.avatar_url AS avatarUrl FROM company_members cm JOIN users u ON u.id = cm.user_id LEFT JOIN user_profiles p ON p.user_id = u.id WHERE cm.company_id = ? ORDER BY FIELD(cm.role, 'OWNER', 'ADMIN', 'HR_MANAGER', 'RECRUITER', 'INTERVIEWER', 'TRAINER'), p.full_name",
      [id],
    );
  }
  @Post("companies/:id/members") async addMember(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyAccess(this.db, user, id, true);
    const member = await found(this.db, "users", { id: input.userId });
    const nextRole = input.role || "RECRUITER";
    if (
      member.deletedAt ||
      !["ADMIN", "HR_MANAGER", "RECRUITER", "INTERVIEWER", "TRAINER"].includes(
        nextRole,
      )
    )
      throw new BadRequestException("Vai trò thành viên công ty không hợp lệ.");
    return this.db.write("company_members", {
      companyId: id,
      userId: member.id,
      role: nextRole,
      department:
        typeof input.department === "string"
          ? input.department.slice(0, 120)
          : null,
    });
  }
  @Get("companies/:id/analytics") async analytics(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, id);
    const [jobs, applications, scores] = await Promise.all([
      this.db.all(
        "SELECT status,COUNT(*) total FROM jobs WHERE company_id=? GROUP BY status",
        [id],
      ),
      this.db.all(
        "SELECT a.status,COUNT(*) total FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.company_id=? GROUP BY a.status",
        [id],
      ),
      this.db.one(
        "SELECT AVG(s.overall_score) averageScore FROM ai_screening_results s JOIN applications a ON a.id=s.application_id JOIN jobs j ON j.id=a.job_id WHERE j.company_id=?",
        [id],
      ),
    ]);
    return { jobs, applications, scores };
  }
  @Get("recruiter/jobs") async ownJobs(@Req() request: Request) {
    const user = await actor(this.db, request);
    if (user.role === "ADMIN") {
      return this.db.records(
        "jobs",
        "1",
        [],
        "ORDER BY published_at DESC,id LIMIT 100",
      );
    }
    return this.db.records(
      "jobs",
      "company_id IN (SELECT company_id FROM company_members WHERE user_id=?)",
      [user.id],
      "ORDER BY published_at DESC,id LIMIT 100",
    );
  }
  @Post("jobs/:id/save") async saveJob(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "jobs", { id });
    return (
      (await this.db.record("saved_jobs", { userId: user.id, jobId: id })) ||
      this.db.write("saved_jobs", { userId: user.id, jobId: id })
    );
  }
  @Delete("jobs/:id/save") async unsaveJob(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await this.db.delete("saved_jobs", { userId: user.id, jobId: id });
    return { ok: true };
  }
  @Post("jobs") async createJob(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, input.companyId, "ORG_JOBS_MANAGE");
    const company = await found(this.db, "companies", { id: input.companyId });
    if (company.approvalStatus && company.approvalStatus !== "APPROVED") {
      throw new BadRequestException(
        company.approvalStatus === "REJECTED"
          ? "Hồ sơ đăng ký tổ chức này đã bị từ chối. Vui lòng liên hệ Quản trị viên."
          : "Hồ sơ đăng ký tổ chức đang chờ Quản trị viên phê duyệt trước khi đăng tin tuyển dụng.",
      );
    }
    validateJob(input);
    const jobText = `${String(input.title || "")}\n${String(input.description || "")}`;
    const safety = await evaluateContentSafety({
      scope: "JOB",
      text: jobText,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
    });
    if (!safety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "JOB",
        result: safety,
        rawText: jobText,
      });
      throw new BadRequestException(safety.reason);
    }
    const autoHeld = safety.action === "HOLD";
    const created = await this.db.write("jobs", {
      ...pick(input, jobFields),
      status: autoHeld ? "DRAFT" : input.status || "ACTIVE",
      companyId: input.companyId,
      createdBy: user.id,
      requiredSkills: input.requiredSkills || [],
      publishedAt:
        !autoHeld && input.status === "ACTIVE" ? new Date().toISOString() : null,
    });
    if (safety.action === "FLAG" || safety.action === "HOLD") {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "JOB",
        result: safety,
        rawText: jobText,
        targetId: created.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "JOB",
          targetId: created.id,
          category: safety.categories[0] || "SCAM_JOB",
          severity: safety.severity,
          source: safety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          autoHidden: autoHeld,
          reason: `Tin tuyển dụng "${String(input.title || "").slice(0, 80)}" bị bộ lọc gắn cờ`,
          details: safety.aiExplanation || safety.reason,
          aiTriage: safety.calledAi
            ? {
                tier: safety.tier,
                model: safety.aiModel,
                riskScore: safety.riskScore,
                explanation: safety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    return created;
  }
  @Patch("jobs/:id") async updateJob(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const data = pick(input, jobFields);
    const existingJob = await found(this.db, "jobs", { id });
    await requireOrgPermission(this.db, user, existingJob.companyId, "ORG_JOBS_MANAGE");
    const company = await found(this.db, "companies", { id: existingJob.companyId });
    if (
      data.status === "ACTIVE" &&
      company.approvalStatus &&
      company.approvalStatus !== "APPROVED"
    ) {
      throw new BadRequestException(
        "Hồ sơ tổ chức cần được Quản trị viên phê duyệt trước khi công khai tin tuyển dụng.",
      );
    }

    const activatingFromNonActive =
      data.status === "ACTIVE" && existingJob.status !== "ACTIVE";
    if (activatingFromNonActive && user.role !== "ADMIN") {
      const pendingHold = await this.db.one(
        "SELECT id FROM moderation_reports WHERE target_type='JOB' AND target_id=? AND status='PENDING' AND auto_hidden=1 LIMIT 1",
        [id],
      );
      if (pendingHold) {
        throw new BadRequestException(
          "Tin tuyển dụng đang được đội ngũ kiểm duyệt rà soát, chưa thể tự mở công khai.",
        );
      }
    }

    if (
      typeof data.title === "string" ||
      typeof data.description === "string" ||
      activatingFromNonActive
    ) {
      const checkText = `${String(data.title ?? existingJob.title ?? "")}\n${String(data.description ?? existingJob.description ?? "")}`;
      const safety = await evaluateContentSafety({
        scope: "JOB",
        text: checkText,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!safety.allowed || safety.action === "HOLD") {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "JOB",
          result: safety,
          rawText: checkText,
          targetId: id,
        });
        throw new BadRequestException(
          safety.reason || "Tin tuyển dụng không đạt tiêu chuẩn an toàn để hiển thị công khai.",
        );
      }
    }
    return this.db.transaction(async (db) => {
      const job = await found(db, "jobs", { id }, true);
      await requireOrgPermission(db, user, job.companyId, "ORG_JOBS_MANAGE");
      validateJob({ ...job, ...data });
      if (data.status === "ACTIVE" && !job.publishedAt)
        data.publishedAt = new Date().toISOString();
      return db.write("jobs", data, { id });
    });
  }
  @Get("applications/me") async mine(@Req() request: Request) {
    const user = await actor(this.db, request);
    const rows = await this.db.records(
      "applications",
      "candidate_id=?",
      [user.id],
      "ORDER BY applied_at DESC,id LIMIT 100",
    );
    return Promise.all(
      rows.map((application) => this.service().details(user, application.id)),
    );
  }
  @Get("applications/job/:id") async applicants(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request),
      job = await found(this.db, "jobs", { id });
    await companyAccess(this.db, user, job.companyId);
    const rows = await this.db.records(
      "applications",
      "job_id=?",
      [id],
      "ORDER BY applied_at DESC,id LIMIT 100",
    );
    return Promise.all(
      rows.map((application) => this.service().details(user, application.id)),
    );
  }
  @Get("applications/:id") async details(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().details(await actor(this.db, request), id);
  }
  @Post("applications") async apply(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    return this.service().apply(await actor(this.db, request, true), input);
  }
  @Delete("applications/:id") async withdraw(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().withdraw(await actor(this.db, request, true), id);
  }
  @Post("applications/:id/reapply") async reapply(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().reapply(await actor(this.db, request, true), id);
  }
  @Patch("applications/:id/status") async status(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const extra: Row = {};
    if (
      input.status === "REJECTED" &&
      typeof input.rejectionReason === "string"
    ) {
      extra.rejectionReason = input.rejectionReason.slice(0, 120);
    }
    return this.service().change(
      await actor(this.db, request, true),
      id,
      input.status,
      input.note,
      extra,
    );
  }
  @Post("applications/:id/offer") async offer(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.service().offer(await actor(this.db, request, true), id, input);
  }
  @Post("applications/:id/offer/respond") async respond(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.service().respond(
      await actor(this.db, request, true),
      id,
      input,
    );
  }
  @Post("applications/:id/schedule-interview") async interview(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    if (
      typeof input.interviewAt !== "string" ||
      !(Date.parse(input.interviewAt) > Date.now())
    )
      throw new BadRequestException("Lịch phỏng vấn phải ở tương lai.");
    const iso = new Date(input.interviewAt).toISOString();
    return this.service().change(
      await actor(this.db, request, true),
      id,
      "INTERVIEW",
      "Interview: " + iso + " " + String(input.note || "").slice(0, 2000),
      { interviewScheduledAt: iso },
    );
  }
  @Post("applications/:id/rescreen") async rescreen(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true),
      application = await this.service().application(user, id, true);
    if (!["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(application.status))
      throw new BadRequestException("Hồ sơ đã qua giai đoạn sàng lọc.");
    return {
      taskId: await this.service().queue(this.db, "SCREEN", {
        applicationId: id,
        rescreen: true,
      }),
    };
  }
}
