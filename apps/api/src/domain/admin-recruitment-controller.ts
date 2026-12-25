import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import type { Request } from "./access.js";
import { requireRootAdmin } from "./rbac.js";
import {
  extractEmailDomain,
  isFreeWebmailDomain,
} from "./ai-guardrails.js";
import {
  getOrgRegistrationPolicy,
  saveOrgRegistrationPolicy,
} from "./org-rbac.js";
import {
  recordAdminAudit,
  requireAdminActor,
  validAdminId,
} from "./admin-shared.js";

@Controller("api/v1/admin")
export class AdminRecruitmentController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("jobs") async jobs(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["JOB_MANAGE", "CONTENT_MANAGE", "MODERATION_REPORTS"]);
    try {
      return await this.db.all(
        `SELECT j.id, j.title, j.status, j.location, j.job_type AS jobType, j.level,
                j.min_salary AS minSalary, j.max_salary AS maxSalary, j.salary_currency AS salaryCurrency,
                j.authenticity_score AS authenticityScore, j.scam_confirmed AS scamConfirmed,
                j.soft_warning_note AS softWarningNote, j.domain_id AS domainId, j.subdomain_id AS subdomainId,
                j.published_at AS publishedAt,
                c.id AS companyId, c.name AS companyName, c.is_verified AS companyVerified,
                c.verification_tier AS companyVerificationTier,
                (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicationCount,
                (SELECT COUNT(*) FROM moderation_reports mr WHERE mr.target_type='JOB' AND mr.target_id=j.id AND mr.status='PENDING') AS pendingReportCount
         FROM jobs j
         JOIN companies c ON c.id=j.company_id
         ORDER BY j.scam_confirmed DESC, pendingReportCount DESC, j.published_at DESC
         LIMIT 150`,
      );
    } catch {
      return this.db.all(
        `SELECT j.id, j.title, j.status, j.location, j.job_type AS jobType, j.level,
                j.min_salary AS minSalary, j.max_salary AS maxSalary, j.salary_currency AS salaryCurrency,
                j.published_at AS publishedAt,
                c.id AS companyId, c.name AS companyName, c.is_verified AS companyVerified,
                (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicationCount
         FROM jobs j
         JOIN companies c ON c.id=j.company_id
         ORDER BY j.published_at DESC
         LIMIT 150`,
      );
    }
  }

  @Get("jobs/:id") async jobDetail(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    await requireAdminActor(this.db, request, false, ["JOB_MANAGE", "CONTENT_MANAGE", "MODERATION_REPORTS"]);
    validAdminId(id);
    const job = await this.db.one(
      `SELECT j.*,
              c.name AS company_name, c.owner_name AS company_owner_name, c.director_name AS company_director_name,
              c.tax_code AS company_tax_code, c.business_email AS company_business_email, c.contact_phone AS company_contact_phone,
              c.size_range AS company_size_range, c.verification_tier AS company_verification_tier, c.is_verified AS company_is_verified,
              cd.name AS domain_name, cs.name AS subdomain_name,
              u.email AS poster_email, u.username AS poster_handle, up.full_name AS poster_name
       FROM jobs j
       JOIN companies c ON c.id=j.company_id
       LEFT JOIN career_domains cd ON cd.id=j.domain_id
       LEFT JOIN career_subdomains cs ON cs.id=j.subdomain_id
       LEFT JOIN users u ON u.id=j.created_by
       LEFT JOIN user_profiles up ON up.user_id=u.id
       WHERE j.id=? LIMIT 1`,
      [id],
    );
    if (!job) throw new BadRequestException("Không tìm thấy tin tuyển dụng.");
    const [appStats, reports, claims] = await Promise.all([
      this.db.one(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN cv_file_id IS NOT NULL THEN 1 ELSE 0 END) AS withCv,
                SUM(CASE WHEN cv_file_id IS NULL THEN 1 ELSE 0 END) AS infoOnly,
                SUM(CASE WHEN cv_access_revoked=1 THEN 1 ELSE 0 END) AS revokedCv
         FROM applications WHERE job_id=?`,
        [id],
      ),
      this.db.all(
        `SELECT mr.id, mr.category, mr.severity, mr.status, mr.reason, mr.details, mr.reporter_weight AS reporterWeight, mr.created_at AS createdAt,
                u.username AS reporterHandle
         FROM moderation_reports mr
         LEFT JOIN users u ON u.id=mr.reporter_id
         WHERE mr.target_type='JOB' AND mr.target_id=?
         ORDER BY mr.created_at DESC LIMIT 20`,
        [id],
      ),
      this.db
        .all(
          `SELECT ic.id, ic.impact_level AS impactLevel, ic.status, ic.description, ic.created_at AS createdAt, u.username AS claimantHandle
           FROM job_incident_claims ic
           LEFT JOIN users u ON u.id=ic.claimant_user_id
           WHERE ic.job_id=? ORDER BY ic.created_at DESC LIMIT 20`,
          [id],
        )
        .catch(() => []),
    ]);
    return {
      ...this.db.map("jobs", job),
      domainName: job.domain_name || null,
      subdomainName: job.subdomain_name || null,
      poster: {
        email: job.poster_email || null,
        username: job.poster_handle || null,
        fullName: job.poster_name || null,
      },
      company: {
        id: job.company_id,
        name: job.company_name,
        ownerName: job.company_owner_name || null,
        directorName: job.company_director_name || null,
        taxCode: job.company_tax_code || null,
        businessEmail: job.company_business_email || null,
        contactPhone: job.company_contact_phone || null,
        sizeRange: job.company_size_range || null,
        verificationTier: job.company_verification_tier || "INSTANT",
        isVerified: Boolean(job.company_is_verified),
      },
      applicationStats: {
        total: Number(appStats?.total || 0),
        withCv: Number(appStats?.withCv || 0),
        infoOnly: Number(appStats?.infoOnly || 0),
        revokedCv: Number(appStats?.revokedCv || 0),
      },
      reports,
      claims,
    };
  }

  @Patch("jobs/:id") async setJob(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["JOB_MANAGE", "CONTENT_MANAGE"]);
    validAdminId(id);
    if (!["CLOSE", "REOPEN"].includes(input.action))
      throw new BadRequestException("Hành động không hợp lệ.");
    return this.db.transaction(async (db) => {
      const target = await db.one("SELECT id FROM jobs WHERE id=? FOR UPDATE", [
        id,
      ]);
      if (!target) throw new BadRequestException("Không tìm thấy việc làm.");
      await db.run("UPDATE jobs SET status=? WHERE id=?", [
        input.action === "CLOSE" ? "CLOSED" : "ACTIVE",
        id,
      ]);
      await recordAdminAudit(db, admin.id, input.action, "JOB", id);
      return { ok: true };
    });
  }

  /**
   * 1-Click Confirmed Scam Containment:
   * Closes job, revokes recruiter CV download access, freezes company ad wallet,
   * blocklists identifiers, and notifies affected applicants cleanly (ZERO auto-credits, ZERO CV forwarding).
   */
  @Post("jobs/:id/confirm-scam") async confirmScamJob(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["JOB_MANAGE", "MODERATION_REPORTS"]);
    validAdminId(id);
    const reason =
      typeof input.reason === "string" && input.reason.trim()
        ? input.reason.trim().slice(0, 380)
        : "Tin tuyển dụng bị xác nhận lừa đảo / vi phạm an toàn tuyển dụng.";
    const suspendCompany = input.suspendCompany !== false;

    return this.db.transaction(async (db) => {
      const job = await db.one(
        "SELECT id, company_id AS companyId, title, description FROM jobs WHERE id=? FOR UPDATE",
        [id],
      );
      if (!job) throw new BadRequestException("Không tìm thấy tin tuyển dụng.");
      const company = await db.one(
        "SELECT id, name, tax_code AS taxCode, business_email AS businessEmail, contact_phone AS contactPhone FROM companies WHERE id=? LIMIT 1",
        [job.companyId],
      );

      await db.run(
        "UPDATE jobs SET status='CLOSED', scam_confirmed=1, soft_warning_note=? WHERE id=?",
        [reason, id],
      );

      const noticeText =
        "Tin tuyển dụng này đã bị gỡ bỏ do vi phạm an toàn. Quyền truy cập CV của đơn vị đăng tin đã bị thu hồi ngay lập tức. Tuyệt đối KHÔNG chuyển tiền, đặt cọc hoặc cung cấp mã OTP cho bên liên hệ.";
      await db.run(
        "UPDATE applications SET cv_access_revoked=1, job_scam_notice=? WHERE job_id=?",
        [noticeText, id],
      );

      if (company) {
        // Freeze ad wallet to prevent fund withdrawal or further promotion
        await db
          .run(
            "UPDATE company_wallets SET frozen_vnd = GREATEST(COALESCE(frozen_vnd,0), COALESCE(balance_vnd,0)) WHERE company_id=?",
            [company.id],
          )
          .catch(() => {});
        await db
          .run(
            "UPDATE ad_campaigns SET status='PAUSED' WHERE company_id=? AND status='ACTIVE'",
            [company.id],
          )
          .catch(() => {});

        if (suspendCompany) {
          await db.run(
            "UPDATE companies SET approval_status='REJECTED', is_verified=0, ai_test_privilege_blocked=1, rejection_reason=? WHERE id=?",
            [reason, company.id],
          );
        }

        // Insert scam fingerprints into scam_blocklist
        const jdHash = createHash("sha256")
          .update(`${job.title}\n${job.description}`.toLowerCase().replace(/\s+/g, " ").trim())
          .digest("hex");
        const blockEntries: [string, string][] = [["JD_HASH", jdHash]];
        if (company.taxCode) blockEntries.push(["TAX_CODE", String(company.taxCode).trim()]);
        if (company.contactPhone) {
          blockEntries.push(["PHONE", String(company.contactPhone).replace(/\s+/g, "").trim()]);
        }
        if (company.businessEmail && !isFreeWebmailDomain(String(company.businessEmail))) {
          const dom = extractEmailDomain(String(company.businessEmail));
          if (dom) blockEntries.push(["EMAIL_DOMAIN", dom]);
        }
        for (const [kind, value] of blockEntries) {
          await db
            .run(
              `INSERT IGNORE INTO scam_blocklist(id, kind, value, reason, created_by, created_at)
               VALUES(?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
              [randomUUID(), kind, value, reason, admin.id],
            )
            .catch(() => {});
        }
      }

      // Notify every affected applicant cleanly (NO auto-credits, NO unsolicited CV forwarding)
      const applicants = await db.all(
        "SELECT DISTINCT candidate_id AS candidateId FROM applications WHERE job_id=?",
        [id],
      );
      for (const a of applicants) {
        await db
          .write("notifications", {
            userId: a.candidateId,
            type: "SCAM_JOB_ALERT",
            title: `Cảnh báo an toàn: Tin "${String(job.title).slice(0, 70)}" đã bị gỡ bỏ`,
            body: `${noticeText} Bạn có thể gửi yêu cầu hỗ trợ sự cố trong mục Hồ sơ ứng tuyển nếu đã chịu ảnh hưởng.`,
            data: { jobId: id, url: "/applications" },
          })
          .catch(() => {});
      }

      await db.run(
        "UPDATE moderation_reports SET status='RESOLVED', resolved_by=?, resolved_at=UTC_TIMESTAMP(3), resolution_note=? WHERE target_type='JOB' AND target_id=? AND status='PENDING'",
        [admin.id, `Xác nhận tin giả: ${reason}`, id],
      );

      await recordAdminAudit(db, admin.id, "JOB_CONFIRM_SCAM", "JOB", id);
      return {
        ok: true,
        jobId: id,
        notifiedApplicants: applicants.length,
        companySuspended: suspendCompany,
      };
    });
  }

  @Get("companies") async companies(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["ORG_MANAGE", "CONTENT_MANAGE", "EDU_MANAGE"]);
    try {
      return await this.db.all(
        `SELECT c.id, c.name, c.logo_url AS logoUrl, c.owner_name AS ownerName, c.director_name AS directorName,
                c.size_range AS sizeRange, c.contact_phone AS contactPhone,
                c.industry, c.org_type AS orgType, c.website,
                c.is_verified AS isVerified, c.approval_status AS approvalStatus,
                c.verification_tier AS verificationTier, c.verified_domain AS verifiedDomain,
                c.max_active_jobs AS maxActiveJobs, c.ai_test_privilege_blocked AS aiTestPrivilegeBlocked,
                c.tax_code AS taxCode, c.business_email AS businessEmail,
                c.rejection_reason AS rejectionReason,
                cw.plan_tier AS planTier,
                (SELECT MIN(cm0.joined_at) FROM company_members cm0 WHERE cm0.company_id=c.id) AS createdAt,
                (SELECT u.email FROM company_members om JOIN users u ON u.id=om.user_id WHERE om.company_id=c.id AND om.role='OWNER' LIMIT 1) AS ownerEmail,
                (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id) AS jobCount,
                (SELECT COUNT(*) FROM company_members cm WHERE cm.company_id=c.id) AS memberCount,
                (SELECT COUNT(*) FROM company_knowledge_chunks kc WHERE kc.company_id=c.id) AS knowledgeCount
         FROM companies c
         LEFT JOIN company_wallets cw ON cw.company_id=c.id
         ORDER BY FIELD(COALESCE(c.approval_status,'APPROVED'),'PENDING_APPROVAL','APPROVED','REJECTED'), c.is_verified DESC, c.name ASC LIMIT 150`,
      );
    } catch {
      // Safe fallback for older schemas missing optional v4 columns (NOTE: companies table has no created_at column)
      return this.db.all(
        `SELECT c.id, c.name, c.logo_url AS logoUrl, c.size_range AS sizeRange,
                c.industry, c.website, c.is_verified AS isVerified,
                'APPROVED' AS approvalStatus, 'ENTERPRISE' AS orgType, 'STARTER' AS planTier,
                (SELECT MIN(cm0.joined_at) FROM company_members cm0 WHERE cm0.company_id=c.id) AS createdAt,
                (SELECT u.email FROM company_members om JOIN users u ON u.id=om.user_id WHERE om.company_id=c.id AND om.role='OWNER' LIMIT 1) AS ownerEmail,
                (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id) AS jobCount,
                (SELECT COUNT(*) FROM company_members cm WHERE cm.company_id=c.id) AS memberCount
         FROM companies c
         ORDER BY c.is_verified DESC, c.name ASC LIMIT 150`,
      );
    }
  }

  @Get("companies/policy")
  async getOrgPolicy(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["ORG_MANAGE", "CONTENT_MANAGE", "ROLE_GRANT", "SYSTEM_SETTINGS"]);
    return getOrgRegistrationPolicy(this.db);
  }

  @Put("companies/policy")
  async setOrgPolicy(@Req() request: Request, @Body() input: Row) {
    const admin = await requireAdminActor(this.db, request, true, ["ORG_MANAGE", "CONTENT_MANAGE", "ROLE_GRANT", "SYSTEM_SETTINGS"]);
    const next = await saveOrgRegistrationPolicy(this.db, input, admin.id);
    await recordAdminAudit(this.db, admin.id, "ORG_POLICY_UPDATE", "SYSTEM", "org-policy");
    return next;
  }

  @Get("companies/:id") async companyDetail(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    await requireAdminActor(this.db, request, false, ["ORG_MANAGE", "CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    const company = await this.db
      .one(
        `SELECT c.*,
                cd.name AS domain_name, cs.name AS subdomain_name,
                cw.balance_vnd AS wallet_balance_vnd, cw.frozen_vnd AS wallet_frozen_vnd,
                cw.total_deposited_vnd AS wallet_deposited_vnd, cw.total_spent_vnd AS wallet_spent_vnd,
                cw.plan_tier AS wallet_plan_tier
         FROM companies c
         LEFT JOIN career_domains cd ON cd.id=c.domain_id
         LEFT JOIN career_subdomains cs ON cs.id=c.subdomain_id
         LEFT JOIN company_wallets cw ON cw.company_id=c.id
         WHERE c.id=? LIMIT 1`,
        [id],
      )
      .catch(() =>
        this.db
          .one(
            `SELECT c.*,
                    cw.balance_vnd AS wallet_balance_vnd,
                    cw.total_deposited_vnd AS wallet_deposited_vnd, cw.total_spent_vnd AS wallet_spent_vnd,
                    cw.plan_tier AS wallet_plan_tier
             FROM companies c
             LEFT JOIN company_wallets cw ON cw.company_id=c.id
             WHERE c.id=? LIMIT 1`,
            [id],
          )
          .catch(() => this.db.one(`SELECT c.* FROM companies c WHERE c.id=? LIMIT 1`, [id])),
      );
    if (!company) throw new BadRequestException("Không tìm thấy tổ chức.");

    const [members, jobs, reports] = await Promise.all([
      this.db
        .all(
          `SELECT cm.user_id AS userId, cm.role, cm.department, cm.joined_at AS joinedAt,
                  u.email, u.username, up.full_name AS fullName
           FROM company_members cm
           JOIN users u ON u.id=cm.user_id
           LEFT JOIN user_profiles up ON up.user_id=u.id
           WHERE cm.company_id=?
           ORDER BY FIELD(cm.role,'OWNER','ADMIN','HR_MANAGER','RECRUITER','INTERVIEWER','TRAINER')`,
          [id],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT j.id, j.title, j.status, j.location, j.authenticity_score AS authenticityScore,
                  j.scam_confirmed AS scamConfirmed, j.published_at AS publishedAt,
                  (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicationCount
           FROM jobs j WHERE j.company_id=? ORDER BY j.published_at DESC LIMIT 25`,
          [id],
        )
        .catch(() =>
          this.db
            .all(
              `SELECT j.id, j.title, j.status, j.location, j.published_at AS publishedAt,
                      (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicationCount
               FROM jobs j WHERE j.company_id=? ORDER BY j.published_at DESC LIMIT 25`,
              [id],
            )
            .catch(() => []),
        ),
      this.db
        .all(
          `SELECT mr.id, mr.target_type AS targetType, mr.category, mr.severity, mr.status, mr.reason, mr.created_at AS createdAt
           FROM moderation_reports mr
           WHERE (mr.target_type='COMPANY' AND mr.target_id=?)
              OR (mr.target_type='JOB' AND mr.target_id IN (SELECT id FROM jobs WHERE company_id=?))
           ORDER BY mr.created_at DESC LIMIT 20`,
          [id, id],
        )
        .catch(() => []),
    ]);

    return {
      ...this.db.map("companies", company),
      domainName: company.domain_name || null,
      subdomainName: company.subdomain_name || null,
      wallet: {
        balanceVnd: Number(company.wallet_balance_vnd || 0),
        frozenVnd: Number(company.wallet_frozen_vnd || 0),
        totalDepositedVnd: Number(company.wallet_deposited_vnd || 0),
        totalSpentVnd: Number(company.wallet_spent_vnd || 0),
        planTier: company.wallet_plan_tier || "FREE",
      },
      members,
      jobs,
      reports,
    };
  }

  @Patch("companies/:id") async setCompany(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["ORG_MANAGE", "CONTENT_MANAGE"]);
    validAdminId(id);
    const action = String(input.action || "").toUpperCase();
    if (!["VERIFY", "UNVERIFY", "APPROVE_ORG", "REJECT_ORG"].includes(action)) {
      throw new BadRequestException("Hành động không hợp lệ.");
    }
    return this.db.transaction(async (db) => {
      const comp = await db.one("SELECT id, name FROM companies WHERE id=? LIMIT 1", [id]);
      if (!comp) throw new BadRequestException("Không tìm thấy tổ chức.");

      if (action === "VERIFY") {
        await db
          .run(
            "UPDATE companies SET is_verified=1, approval_status='APPROVED', verification_tier='BUSINESS_VERIFIED', max_active_jobs=GREATEST(COALESCE(max_active_jobs,2), 100) WHERE id=?",
            [id],
          )
          .catch(async () => {
            await db.run(
              "UPDATE companies SET is_verified=1, approval_status='APPROVED' WHERE id=?",
              [id],
            );
          });
      } else if (action === "UNVERIFY") {
        await db
          .run(
            "UPDATE companies SET is_verified=0, verification_tier='INSTANT' WHERE id=?",
            [id],
          )
          .catch(async () => {
            await db.run("UPDATE companies SET is_verified=0 WHERE id=?", [id]);
          });
      } else if (action === "APPROVE_ORG") {
        await db
          .run(
            "UPDATE companies SET approval_status='APPROVED', rejection_reason=NULL, approved_by=?, approved_at=UTC_TIMESTAMP(3) WHERE id=?",
            [admin.id, id],
          )
          .catch(async () => {
            await db.run(
              "UPDATE companies SET approval_status='APPROVED', rejection_reason=NULL WHERE id=?",
              [id],
            );
          });
        const owner = await db.one(
          "SELECT user_id AS userId FROM company_members WHERE company_id=? AND role='OWNER' LIMIT 1",
          [id],
        );
        if (owner?.userId) {
          await db
            .write("notifications", {
              userId: owner.userId,
              type: "ORG_APPROVED",
              title: `Tổ chức "${comp.name}" đã được phê duyệt`,
              body: "Hồ sơ đăng ký tổ chức của bạn đã được duyệt. Bạn đã có thể đăng tin tuyển dụng, mời đội ngũ và chạy quảng cáo.",
              data: { companyId: id, url: "/workspace" },
            })
            .catch(() => {});
        }
      } else if (action === "REJECT_ORG") {
        const reason =
          typeof input.reason === "string" && input.reason.trim()
            ? input.reason.trim().slice(0, 380)
            : "Thông tin đăng ký tổ chức chưa đầy đủ hoặc cần bổ sung xác thực.";
        await db
          .run(
            "UPDATE companies SET approval_status='REJECTED', rejection_reason=?, approved_by=?, approved_at=UTC_TIMESTAMP(3) WHERE id=?",
            [reason, admin.id, id],
          )
          .catch(async () => {
            await db.run(
              "UPDATE companies SET approval_status='REJECTED', rejection_reason=? WHERE id=?",
              [reason, id],
            );
          });
        const owner = await db.one(
          "SELECT user_id AS userId FROM company_members WHERE company_id=? AND role='OWNER' LIMIT 1",
          [id],
        );
        if (owner?.userId) {
          await db
            .write("notifications", {
              userId: owner.userId,
              type: "ORG_REJECTED",
              title: `Yêu cầu đăng ký tổ chức "${comp.name}" chưa được duyệt`,
              body: `Lý do: ${reason}`,
              data: { companyId: id, url: "/workspace" },
            })
            .catch(() => {});
        }
      }
      await recordAdminAudit(db, admin.id, action, "COMPANY", id);
      return { ok: true };
    });
  }

  // =========================================================================
  // 1-CLICK COMPANY AI QUARANTINE & KILL-SWITCH POLICY
  // =========================================================================

  @Post("companies/:id/ai-quarantine") async quarantineCompanyAi(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, [
      "AI_CONTENT_MANAGE",
      "ORG_MANAGE",
      "SYSTEM_SETTINGS",
    ]);
    validAdminId(id);
    const block = input.block !== false;
    return this.db.transaction(async (db) => {
      const comp = await db.one("SELECT id, name FROM companies WHERE id=? LIMIT 1", [id]);
      if (!comp) throw new BadRequestException("Không tìm thấy tổ chức.");
      await db.run(
        "UPDATE companies SET ai_test_privilege_blocked=? WHERE id=?",
        [block ? 1 : 0, id],
      );
      if (block) {
        await db.run(
          "UPDATE interview_questions SET moderation_status='QUARANTINED', is_active=0 WHERE company_id=?",
          [id],
        );
        await db.run(
          "UPDATE ai_practice_tests SET moderation_status='QUARANTINED', is_active=0 WHERE company_id=?",
          [id],
        );
      }
      await recordAdminAudit(
        db,
        admin.id,
        block ? "COMPANY_AI_QUARANTINE" : "COMPANY_AI_RESTORE",
        "COMPANY",
        id,
      );
      return { ok: true, companyId: id, aiTestPrivilegeBlocked: block };
    });
  }

  // =========================================================================
  // VICTIM INCIDENT CLAIMS & ROOT-ONLY EVIDENCE PACKAGE
  // =========================================================================

  @Get("incident-claims") async listIncidentClaims(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["MODERATION_REPORTS", "JOB_MANAGE"]);
    const rows = await this.db
      .all(
        `SELECT ic.*,
                j.title AS job_title, j.scam_confirmed AS job_scam_confirmed,
                c.name AS company_name, c.verification_tier AS company_verification_tier,
                u.email AS claimant_email, u.username AS claimant_handle, u.created_at AS claimant_created_at,
                up.full_name AS claimant_name,
                a.applied_at AS application_applied_at
         FROM job_incident_claims ic
         JOIN jobs j ON j.id = ic.job_id
         JOIN companies c ON c.id = ic.company_id
         JOIN users u ON u.id = ic.claimant_user_id
         LEFT JOIN user_profiles up ON up.user_id = u.id
         LEFT JOIN applications a ON a.id = ic.application_id
         ORDER BY FIELD(ic.status,'OPEN','UNDER_REVIEW','VERIFIED','RESOLVED','REJECTED'), ic.created_at DESC
         LIMIT 120`,
      )
      .catch(() => []);
    return rows.map((r) => ({
      ...this.db.map("job_incident_claims", r),
      jobTitle: r.job_title,
      jobScamConfirmed: Boolean(r.job_scam_confirmed),
      companyName: r.company_name,
      companyVerificationTier: r.company_verification_tier || "INSTANT",
      claimant: {
        id: r.claimant_user_id,
        email: r.claimant_email,
        username: r.claimant_handle,
        fullName: r.claimant_name || r.claimant_handle,
        createdAt: r.claimant_created_at,
      },
      applicationAppliedAt: r.application_applied_at || null,
    }));
  }

  @Patch("incident-claims/:id") async resolveIncidentClaim(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["MODERATION_REPORTS", "JOB_MANAGE"]);
    validAdminId(id);
    const status = String(input.status || "").toUpperCase();
    if (!["UNDER_REVIEW", "VERIFIED", "REJECTED", "RESOLVED"].includes(status)) {
      throw new BadRequestException("Trạng thái xử lý khiếu nại không hợp lệ.");
    }
    const existing = await this.db.record("job_incident_claims", { id });
    if (!existing) throw new BadRequestException("Không tìm thấy hồ sơ khiếu nại.");

    let goodwillGranted = existing.goodwillGranted || null;
    if (typeof input.goodwillGranted === "string" && input.goodwillGranted.trim()) {
      requireRootAdmin(admin);
      const pastGoodwill = await this.db.one(
        `SELECT COUNT(*) AS total FROM job_incident_claims
         WHERE claimant_user_id=? AND id<>? AND goodwill_granted IS NOT NULL AND resolved_at >= UTC_TIMESTAMP(3) - INTERVAL 365 DAY`,
        [existing.claimantUserId, id],
      );
      if (Number(pastGoodwill?.total || 0) >= 1) {
        throw new BadRequestException(
          "Mỗi tài khoản chỉ có thể nhận tối đa 1 lần hỗ trợ thiện chí trong vòng 12 tháng để chống trục lợi.",
        );
      }
      goodwillGranted = input.goodwillGranted.trim().slice(0, 120);
    }

    const note =
      typeof input.resolutionNote === "string" && input.resolutionNote.trim()
        ? input.resolutionNote.trim().slice(0, 600)
        : null;

    await this.db.write(
      "job_incident_claims",
      {
        status,
        goodwillGranted,
        resolutionNote: note,
        resolvedBy: admin.id,
        resolvedAt: new Date().toISOString(),
      },
      { id },
    );

    await this.db
      .write("notifications", {
        userId: existing.claimantUserId,
        type: "INCIDENT_CLAIM_UPDATE",
        title: `Cập nhật hồ sơ khiếu nại sự cố tuyển dụng (${status})`,
        body: note || "Đội ngũ An toàn HMB Life đã cập nhật trạng thái hồ sơ khiếu nại của bạn.",
        data: { claimId: id, url: "/applications" },
      })
      .catch(() => {});

    await recordAdminAudit(this.db, admin.id, `INCIDENT_CLAIM_${status}`, "INCIDENT_CLAIM", id);
    return { ok: true, id, status, goodwillGranted, resolutionNote: note };
  }

  @Get("incident-claims/:id/evidence-package") async exportEvidencePackage(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const admin = await requireAdminActor(this.db, request, false);
    requireRootAdmin(admin);
    validAdminId(id);
    const claim = await this.db.record("job_incident_claims", { id });
    if (!claim) throw new BadRequestException("Không tìm thấy hồ sơ khiếu nại.");
    const [job, company, claimant, application] = await Promise.all([
      this.db.record("jobs", { id: claim.jobId }),
      this.db.record("companies", { id: claim.companyId }),
      this.db.one(
        "SELECT u.id, u.email, u.username, u.created_at AS createdAt, p.full_name AS fullName FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? LIMIT 1",
        [claim.claimantUserId],
      ),
      claim.applicationId
        ? this.db.record("applications", { id: claim.applicationId })
        : Promise.resolve(null),
    ]);
    await recordAdminAudit(this.db, admin.id, "EXPORT_EVIDENCE_PACKAGE", "INCIDENT_CLAIM", id);
    return {
      generatedAt: new Date().toISOString(),
      generatedBy: admin.username || admin.email,
      disclaimer:
        "Tài liệu lưu vết điện tử nội bộ phục vụ phối hợp xác minh với cơ quan chức năng theo yêu cầu hợp pháp.",
      claim,
      claimant,
      application,
      job: job
        ? {
            id: job.id,
            title: job.title,
            description: job.description,
            location: job.location,
            status: job.status,
            scamConfirmed: Boolean(job.scamConfirmed),
            publishedAt: job.publishedAt,
          }
        : null,
      company: company
        ? {
            id: company.id,
            name: company.name,
            ownerName: company.ownerName,
            directorName: company.directorName,
            taxCode: company.taxCode,
            businessEmail: company.businessEmail,
            contactPhone: company.contactPhone,
            address: company.address,
            website: company.website,
            verificationTier: company.verificationTier,
          }
        : null,
    };
  }
}
