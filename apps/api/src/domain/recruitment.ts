import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { companyAccess, found } from "./access.js";
import { pick } from "./profile-controller.js";
import { syncUserStarTier } from "./user-tiers.js";

const transitions: Record<string, string[]> = {
  APPLIED: ["HR_REVIEW", "INTERVIEW", "REJECTED", "WITHDRAWN"],
  AI_SCREENING: ["HR_REVIEW", "REJECTED", "WITHDRAWN"],
  HR_REVIEW: ["INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN"],
  INTERVIEW: ["HR_REVIEW", "OFFER", "REJECTED", "WITHDRAWN"],
  OFFER: ["HIRED", "REJECTED", "WITHDRAWN"],
  WITHDRAWN: ["APPLIED"],
  HIRED: [],
  REJECTED: [],
};
export function acceptingJob(job: Row, now = Date.now()) {
  return (
    job.status === "ACTIVE" &&
    typeof job.publishedAt === "string" &&
    Date.parse(job.publishedAt) <= now &&
    (job.expiresAt == null || Date.parse(job.expiresAt) > now)
  );
}
export function canTransition(from: string, to: string) {
  return (transitions[from] || []).includes(to);
}

export function buildDefaultOnboarding(jobTitle: string) {
  return {
    checklist: [
      { id: "c1", label: "Hoàn tất hồ sơ nhân sự điện tử & thông tin nhận lương", done: false },
      { id: "c2", label: "Đọc Sổ tay Văn hóa Doanh nghiệp & Quy định Bảo mật", done: false },
      { id: "c3", label: "Nhận tài khoản làm việc & kết nối cùng Buddy / Quản lý trực tiếp", done: false },
      { id: "c4", label: "Hoàn thành khóa đào tạo định hướng cho vị trí " + jobTitle, done: false },
    ],
    milestones306090: [
      {
        phase: "30_DAYS",
        title: "30 Ngày đầu: Hội nhập & Nắm vững hệ thống",
        goal: "Làm quen quy trình làm việc, công cụ nội bộ và hoàn thành nhiệm vụ thực tế đầu tiên.",
        completed: false,
      },
      {
        phase: "60_DAYS",
        title: "60 Ngày: Tự chủ công việc & Đóng góp chuyên môn",
        goal: "Chủ động xử lý các đầu việc cốt lõi của vị trí " + jobTitle + " đúng tiến độ SLA.",
        completed: false,
      },
      {
        phase: "90_DAYS",
        title: "90 Ngày: Tổng kết thử việc & Lộ trình phát triển",
        goal: "Đánh giá kết quả thử việc cùng Hiring Manager và thiết lập OKR quý tiếp theo.",
        completed: false,
      },
    ],
  };
}

function sanitizeCandidateSnapshot(raw: unknown): Row | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const cleanStr = (v: unknown, max: number) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const fullName = cleanStr(src.fullName, 120);
  const phone = cleanStr(src.phone, 32);
  const email = cleanStr(src.email, 160);
  const headline = cleanStr(src.headline, 160);
  const yearsExperience = cleanStr(src.yearsExperience, 40);
  const expectedSalary = cleanStr(src.expectedSalary, 80);
  const notes =
    typeof src.notes === "string" ? src.notes.trim().slice(0, 2000) : "";
  let portfolioUrl = "";
  const rawUrl = cleanStr(src.portfolioUrl, 400);
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        portfolioUrl = parsed.href;
      } else {
        throw new BadRequestException("Liên kết Portfolio/LinkedIn chỉ hỗ trợ http:// hoặc https://.");
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException("Liên kết Portfolio/LinkedIn không hợp lệ.");
    }
  }
  if (!fullName && !phone && !email && !headline && !portfolioUrl && !notes) {
    return null;
  }
  return {
    fullName: fullName || null,
    phone: phone || null,
    email: email || null,
    headline: headline || null,
    yearsExperience: yearsExperience || null,
    expectedSalary: expectedSalary || null,
    portfolioUrl: portfolioUrl || null,
    notes: notes || null,
  };
}

function maskPhone(phone: unknown): string | null {
  if (phone == null) return null;
  const text = String(phone).trim();
  if (!text) return null;
  const digits = text.replace(/\s+/g, "");
  if (digits.length < 7) return "***";
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

function maskEmail(email: unknown): string | null {
  if (email == null) return null;
  const text = String(email).trim();
  if (!text || !text.includes("@")) return null;
  const [local, domain] = text.split("@");
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

const STATUS_NOTIF_COPY: Record<string, string> = {
  HR_REVIEW: "Nhà tuyển dụng đã tiếp nhận và đang xem xét hồ sơ của bạn.",
  INTERVIEW: "Bạn có cập nhật mời phỏng vấn mới từ nhà tuyển dụng.",
  OFFER: "Chúc mừng! Bạn vừa nhận được đề nghị tuyển dụng (Offer).",
  HIRED: "Chúc mừng bạn đã trúng tuyển! Lộ trình hội nhập đã sẵn sàng.",
  REJECTED: "Nhà tuyển dụng đã cập nhật kết quả vòng xét duyệt hồ sơ.",
  WITHDRAWN: "Bạn đã rút hồ sơ ứng tuyển.",
  APPLIED: "Hồ sơ ứng tuyển của bạn đã được gửi lại thành công.",
};

export class Recruitment {
  constructor(readonly db: Database) {}
  async application(
    user: Row,
    id: string,
    recruiter = false,
    db = this.db,
    lock = false,
  ) {
    const application = await found(db, "applications", { id }, lock);
    if (!recruiter && user.id === application.candidateId) return application;
    const job = await found(db, "jobs", { id: application.jobId });
    await companyAccess(db, user, job.companyId);
    return application;
  }
  async queue(db: Database, kind: string, payload: Row) {
    const id = randomUUID();
    await db.run("INSERT INTO task_queue(id,kind,payload) VALUES(?,?,?)", [
      id,
      kind,
      JSON.stringify(payload),
    ]);
    return id;
  }
  private async pickLeastLoadedHr(db: Database, companyId: string, fallbackId: string) {
    const row = await db.one(
      `SELECT cm.user_id AS userId,
              (SELECT COUNT(*) FROM applications a JOIN jobs j ON j.id = a.job_id
               WHERE j.company_id = cm.company_id AND a.assigned_hr_id = cm.user_id
               AND a.status IN ('APPLIED', 'AI_SCREENING', 'HR_REVIEW', 'INTERVIEW')) AS activeLoad
       FROM company_members cm
       WHERE cm.company_id = ? AND cm.role IN ('RECRUITER', 'HR_MANAGER', 'ADMIN', 'OWNER')
       ORDER BY FIELD(cm.role, 'RECRUITER', 'HR_MANAGER', 'ADMIN', 'OWNER'), activeLoad ASC
       LIMIT 1`,
      [companyId],
    );
    return row?.userId || fallbackId;
  }
  async apply(user: Row, input: Row) {
    return this.db.transaction(async (db) => {
      const job = await found(db, "jobs", { id: input.jobId }, true);
      if (!acceptingJob(job) || job.scamConfirmed)
        throw new ConflictException("Vị trí này đã ngừng nhận hồ sơ.");

      const rawCvId =
        typeof input.cvFileId === "string" && input.cvFileId.trim()
          ? input.cvFileId.trim()
          : null;
      const snapshot = sanitizeCandidateSnapshot(input.candidateSnapshot);

      if (!rawCvId && !snapshot) {
        throw new BadRequestException(
          "Vui lòng chọn/tải lên CV hoặc điền thông tin ứng viên để nộp hồ sơ.",
        );
      }
      if (!rawCvId && snapshot) {
        if (!snapshot.fullName || (!snapshot.phone && !snapshot.email)) {
          throw new BadRequestException(
            "Khi nộp trực tiếp bằng thông tin, vui lòng nhập Họ tên và ít nhất Số điện thoại hoặc Email liên hệ.",
          );
        }
      }
      if (rawCvId) {
        await found(db, "cv_files", { id: rawCvId, userId: user.id });
      }
      if (
        await db.record("applications", { jobId: job.id, candidateId: user.id })
      )
        throw new ConflictException("Bạn đã ứng tuyển vị trí này.");

      const applicationMode =
        rawCvId && snapshot
          ? "CV_AND_INFO"
          : rawCvId
            ? "CV_ONLY"
            : "INFO_ONLY";

      const assignedHrId = await this.pickLeastLoadedHr(
        db,
        job.companyId,
        job.createdBy,
      );
      const slaDueAt = new Date(Date.now() + 48 * 3_600_000).toISOString();
      const application = await db.write("applications", {
        jobId: job.id,
        candidateId: user.id,
        cvFileId: rawCvId,
        applicationMode,
        coverLetter:
          typeof input.coverLetter === "string" && input.coverLetter.trim()
            ? input.coverLetter.trim().slice(0, 5000)
            : null,
        candidateSnapshot: snapshot,
        assignedHrId,
        slaDueAt,
      });
      await db.write("application_status_history", {
        applicationId: application.id,
        toStatus: "APPLIED",
        changedBy: user.id,
      });
      if (rawCvId) {
        await this.queue(db, "SCREEN", { applicationId: application.id });
      }
      // Track conversion if this job is actively boosted by an ad campaign
      const activeAd = await db
        .one(
          "SELECT id FROM ad_campaigns WHERE target_job_id=? AND status='ACTIVE' ORDER BY created_at DESC LIMIT 1",
          [job.id],
        )
        .catch(() => null);
      if (activeAd?.id) {
        await db
          .run(
            "UPDATE ad_campaigns SET conversions_count = conversions_count + 1 WHERE id=?",
            [activeAd.id],
          )
          .catch(() => {});
        await db
          .run(
            `INSERT INTO ad_campaign_daily_stats (id, campaign_id, stat_date, conversions)
             VALUES (UUID(), ?, UTC_DATE(), 1)
             ON DUPLICATE KEY UPDATE conversions = conversions + 1`,
            [activeAd.id],
          )
          .catch(() => {});
      }
      return application;
    }).then((app) => {
      void syncUserStarTier(this.db, String(user.id)).catch(() => {});
      return app;
    });
  }
  private async ensurePostHireOnboarding(
    db: Database,
    application: Row,
    actorId: string,
  ) {
    const existing = await db.one(
      "SELECT id FROM employee_onboardings WHERE application_id=? LIMIT 1",
      [application.id],
    );
    if (existing) return;
    const job = await db.record("jobs", { id: application.jobId });
    if (!job) return;
    const offer = await db.record("offers", { applicationId: application.id });
    const defaults = buildDefaultOnboarding(job.title);
    await db.write("employee_onboardings", {
      companyId: job.companyId,
      userId: application.candidateId,
      applicationId: application.id,
      jobTitle: job.title,
      managerId: application.assignedHrId || actorId,
      startDate: offer?.startDate || new Date().toISOString(),
      status: "PRE_BOARDING",
      checklist: defaults.checklist,
      milestones306090: defaults.milestones306090,
      progress: 0,
    });
    await db.write("notifications", {
      userId: application.candidateId,
      type: "ONBOARDING_READY",
      title: "Chào mừng gia nhập! Lộ trình hội nhập 30-60-90 ngày đã sẵn sàng",
      body: `Hồ sơ hội nhập & đào tạo cho vị trí ${job.title} đã được khởi tạo trong mục Phát triển sự nghiệp.`,
      data: { url: "/career-growth" },
    });
  }
  private async transition(
    db: Database,
    application: Row,
    status: string,
    actorId: string,
    note: unknown = null,
    extraPatch: Row = {},
  ) {
    if (!canTransition(application.status, status))
      throw new ConflictException(
        "Không thể chuyển trạng thái hồ sơ. Vui lòng tải lại.",
      );
    const patch: Row = { status, ...extraPatch };
    if (
      actorId !== application.candidateId &&
      !application.firstContactedAt &&
      ["HR_REVIEW", "INTERVIEW", "OFFER", "REJECTED"].includes(status)
    ) {
      patch.firstContactedAt = new Date().toISOString();
    }
    if (actorId !== application.candidateId && !application.assignedHrId) {
      patch.assignedHrId = actorId;
    }
    const updated = await db.write("applications", patch, {
      id: application.id,
    });
    await db.write("application_status_history", {
      applicationId: application.id,
      fromStatus: application.status,
      toStatus: status,
      changedBy: actorId,
      note,
    });
    await db.write("notifications", {
      userId: application.candidateId,
      type: "APPLICATION_STATUS",
      title: "Cập nhật hồ sơ ứng tuyển",
      body: STATUS_NOTIF_COPY[status] || status,
      data: { applicationId: application.id, url: `/applications/${application.id}` },
    });
    if (status === "HIRED") {
      await this.ensurePostHireOnboarding(db, updated, actorId);
    }
    if (["INTERVIEW", "OFFER", "HIRED", "WITHDRAWN"].includes(status)) {
      void syncUserStarTier(this.db, String(application.candidateId)).catch(() => {});
    }
    // Behavioral Auto-Upgrade: INSTANT -> TRUSTED_RECRUITER after >=3 timely responses & 0 confirmed scam reports
    if (
      actorId !== application.candidateId &&
      ["HR_REVIEW", "INTERVIEW", "OFFER", "HIRED", "REJECTED"].includes(status)
    ) {
      void this.tryBehavioralRecruiterUpgrade(String(application.jobId)).catch(
        () => {},
      );
    }
    return updated;
  }
  private async tryBehavioralRecruiterUpgrade(jobId: string) {
    const job = await this.db.record("jobs", { id: jobId });
    if (!job?.companyId) return;
    const company = await this.db.record("companies", { id: job.companyId });
    if (!company || company.verificationTier !== "INSTANT") return;
    const stats = await this.db.one(
      `SELECT
         SUM(CASE WHEN a.first_contacted_at IS NOT NULL AND (a.sla_due_at IS NULL OR a.first_contacted_at <= a.sla_due_at) THEN 1 ELSE 0 END) AS timelyCount,
         (SELECT COUNT(*) FROM jobs j2 WHERE j2.company_id=? AND j2.scam_confirmed=1) AS scamCount
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE j.company_id = ?`,
      [company.id, company.id],
    );
    if (Number(stats?.timelyCount || 0) >= 3 && Number(stats?.scamCount || 0) === 0) {
      await this.db.write(
        "companies",
        {
          verificationTier: "TRUSTED_RECRUITER",
          maxActiveJobs: Math.max(Number(company.maxActiveJobs || 2), 6),
        },
        { id: company.id },
      );
    }
  }
  async change(
    user: Row,
    id: string,
    status: string,
    note?: unknown,
    extraPatch: Row = {},
  ) {
    if (!["HR_REVIEW", "INTERVIEW", "REJECTED"].includes(status))
      throw new BadRequestException(
        "Dùng thao tác gửi hoặc phản hồi offer để chuyển trạng thái offer.",
      );
    return this.db.transaction(async (db) => {
      const application = await this.application(user, id, true, db, true);
      return this.transition(db, application, status, user.id, note, extraPatch);
    });
  }
  async withdraw(user: Row, id: string) {
    return this.db.transaction(async (db) => {
      const application = await found(
        db,
        "applications",
        { id, candidateId: user.id },
        true,
      );
      const updated = await this.transition(
        db,
        application,
        "WITHDRAWN",
        user.id,
      );
      await db.run(
        "UPDATE offers SET status='DECLINED',responded_at=UTC_TIMESTAMP(3) WHERE application_id=? AND status='PENDING'",
        [id],
      );
      return updated;
    });
  }
  async reapply(user: Row, id: string) {
    return this.db.transaction(async (db) => {
      const application = await found(
        db,
        "applications",
        { id, candidateId: user.id },
        true,
      );
      const job = await found(db, "jobs", { id: application.jobId }, true);
      if (!acceptingJob(job))
        throw new ConflictException("Vị trí này đã ngừng nhận hồ sơ.");
      const updated = await this.transition(
        db,
        application,
        "APPLIED",
        user.id,
        null,
        { slaDueAt: new Date(Date.now() + 48 * 3_600_000).toISOString() },
      );
      await this.queue(db, "SCREEN", { applicationId: id });
      return updated;
    });
  }
  async offer(user: Row, id: string, input: Row) {
    if (
      typeof input.salaryAmount !== "number" ||
      input.salaryAmount < 0 ||
      !Number.isFinite(input.salaryAmount)
    )
      throw new BadRequestException("Mức lương không hợp lệ.");
    if (
      typeof input.responseDeadline !== "string" ||
      !(Date.parse(input.responseDeadline) > Date.now())
    )
      throw new BadRequestException("Hạn phản hồi phải ở tương lai.");
    return this.db.transaction(async (db) => {
      const application = await this.application(user, id, true, db, true);
      if (!canTransition(application.status, "OFFER"))
        throw new ConflictException(
          "Hồ sơ chưa ở trạng thái có thể gửi offer.",
        );
      const old = await db.record("offers", { applicationId: id });
      const data = {
        ...pick(input, [
          "salaryAmount",
          "salaryCurrency",
          "startDate",
          "responseDeadline",
          "note",
        ]),
        status: "PENDING",
        createdBy: user.id,
        respondedAt: null,
        declineReason: null,
      };
      const offer = old
        ? await db.write("offers", data, { id: old.id })
        : await db.write("offers", { ...data, applicationId: id });
      await this.transition(db, application, "OFFER", user.id);
      return offer;
    });
  }
  async respond(user: Row, id: string, input: Row) {
    if (!["accept", "decline"].includes(input.action))
      throw new BadRequestException("Phản hồi không hợp lệ.");
    return this.db.transaction(async (db) => {
      const application = await found(
        db,
        "applications",
        { id, candidateId: user.id },
        true,
      );
      const offer = await found(db, "offers", { applicationId: id }, true);
      if (
        application.status !== "OFFER" ||
        offer.status !== "PENDING" ||
        (offer.responseDeadline &&
          Date.parse(offer.responseDeadline) <= Date.now())
      )
        throw new ConflictException("Offer không còn hiệu lực.");
      const accepted = input.action === "accept";
      const updated = await db.write(
        "offers",
        {
          status: accepted ? "ACCEPTED" : "DECLINED",
          respondedAt: new Date().toISOString(),
          declineReason: accepted ? null : input.reason || null,
        },
        { id: offer.id },
      );
      await this.transition(
        db,
        application,
        accepted ? "HIRED" : "REJECTED",
        user.id,
        null,
        accepted
          ? {}
          : {
              rejectionReason:
                typeof input.reason === "string"
                  ? input.reason.slice(0, 120)
                  : "OFFER_DECLINED",
            },
      );
      return updated;
    });
  }
  async details(user: Row, id: string) {
    const application = await this.application(user, id);
    const job = await found(this.db, "jobs", { id: application.jobId });
    const company = await this.db.record("companies", { id: job.companyId });
    const isAdmin = String(user.role || "").toUpperCase() === "ADMIN";
    const isCandidate = user.id === application.candidateId;
    const isCompanyStaff =
      isAdmin ||
      !isCandidate ||
      Boolean(
        await this.db.record("company_members", {
          companyId: job.companyId,
          userId: user.id,
        }),
      );
    const cvRevokedForViewer = Boolean(application.cvAccessRevoked) && !isCandidate && !isAdmin;
    const [cvFileRaw, profile, candidateUser, offer, history, scores, scorecards, assignedHrProfile] =
      await Promise.all([
        application.cvFileId && !cvRevokedForViewer
          ? this.db.record("cv_files", { id: application.cvFileId }).catch(() => null)
          : Promise.resolve(null),
        this.db.record("user_profiles", { userId: application.candidateId }).catch(() => null),
        this.db.record("users", { id: application.candidateId }).catch(() => null),
        this.db.record("offers", { applicationId: id }).catch(() => null),
        this.db
          .records(
            "application_status_history",
            "application_id=?",
            [id],
            "ORDER BY changed_at ASC, to_status ASC LIMIT 100",
          )
          .catch(() => []),
        this.db
          .records("ai_screening_results", "application_id=?", [id])
          .catch(() => []),
        isCompanyStaff
          ? this.db
              .records(
                "interview_scorecards",
                "application_id=?",
                [id],
                "ORDER BY created_at DESC LIMIT 20",
              )
              .catch(() => [])
          : Promise.resolve([]),
        application.assignedHrId
          ? this.db
              .record("user_profiles", { userId: application.assignedHrId })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

    // Anti-CV-Harvesting: mask direct phone/email for Cấp 0 (INSTANT) unverified employers
    const shouldMaskContacts =
      !isCandidate &&
      !isAdmin &&
      company &&
      !company.isVerified &&
      String(company.verificationTier || "INSTANT") === "INSTANT";

    let safeSnapshot =
      application.candidateSnapshot &&
      typeof application.candidateSnapshot === "object" &&
      !Array.isArray(application.candidateSnapshot)
        ? application.candidateSnapshot
        : null;
    if (safeSnapshot && shouldMaskContacts) {
      safeSnapshot = {
        ...safeSnapshot,
        phone: maskPhone(safeSnapshot.phone),
        email: maskEmail(safeSnapshot.email),
      };
    }

    const safeHistory = isCompanyStaff
      ? history
      : history.map((entry) => ({
          ...entry,
          note:
            typeof entry.note === "string" && entry.note.startsWith("Interview:")
              ? entry.note
              : null,
        }));
    return {
      ...application,
      candidateSnapshot: safeSnapshot,
      contactMasked: Boolean(shouldMaskContacts),
      job: {
        ...job,
        companyName: company?.name || null,
        companyVerificationTier: company?.verificationTier || "INSTANT",
        company: company
          ? {
              id: company.id,
              name: company.name,
              logoUrl: company.logoUrl || null,
              isVerified: Boolean(company.isVerified),
              verificationTier: company.verificationTier || "INSTANT",
            }
          : null,
      },
      cvFile: cvFileRaw,
      candidate: {
        id: application.candidateId,
        username: candidateUser?.username || null,
        profile,
      },
      assignedHr: application.assignedHrId
        ? { id: application.assignedHrId, fullName: assignedHrProfile?.fullName || "HR" }
        : null,
      offer,
      statusHistory: safeHistory,
      aiResult: scores[0] || null,
      scorecards,
    };
  }

  /**
   * Loads details for multiple applications with bounded concurrency so large lists
   * never saturate Hostinger MySQL pool queueLimit (60).
   */
  async detailsMany(user: Row, ids: string[], concurrency = 4) {
    if (!ids.length) return [];
    const results: Row[] = new Array(ids.length);
    const workerCount = Math.max(1, Math.min(concurrency, ids.length));
    let cursor = 0;
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < ids.length) {
          const index = cursor++;
          results[index] = await this.details(user, ids[index]);
        }
      }),
    );
    return results;
  }
}
