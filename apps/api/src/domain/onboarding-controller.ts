import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { normalizeHandle } from "@talentflow/contracts";
import { Database, type Row } from "./database.js";
import { actor, companyAccess, companyRole, found, type Request } from "./access.js";
import {
  DailyQuotaLimiter,
  inspectPromptInjection,
  scrubPii,
} from "./ai-guardrails.js";
import {
  buildOnboardingSuggestedQuestions,
  chunkSections,
  contentHash,
  parseInternalDocumentSections,
  retrieveInternalOnboardingKnowledge,
  TRUST_TIER_LABELS,
  type KnowledgeTopic,
} from "./knowledge-pipeline.js";
import {
  INTERVIEW_INDUSTRIES,
  INTERVIEW_LEVELS,
  type InterviewIndustryCode,
  type InterviewLevelCode,
} from "./interview-taxonomy.js";
import {
  buildHrInterviewKit,
  inferIndustryCode,
  normalizeLevelCode,
  runOnboardingCoachAgent,
} from "./interview-agents.js";
import { consumePersistentAiQuota } from "./monetization.js";

const onboardingQuota = new DailyQuotaLimiter(30);

@Controller("api/v1")
export class OnboardingController {
  constructor(@Inject(Database) private readonly db: Database) {}

  // ============================================================================
  // CHẶNG P4 — ENTERPRISE INTERNAL ONBOARDING DOCS, ONBOARDING_COACH & HR KIT
  // ============================================================================

  private async assertOnboardingAccess(user: Row, onboardingId: string): Promise<{
    onboarding: Row;
    company: Row;
  }> {
    const onboarding = await found(this.db, "employee_onboardings", {
      id: onboardingId,
    });
    const isAssignee = String(onboarding.userId) === String(user.id);
    const isAdmin = user.role === "ADMIN";
    if (!isAssignee && !isAdmin) {
      const member = await this.db.record("company_members", {
        companyId: onboarding.companyId,
        userId: user.id,
      });
      if (!member) {
        throw new ForbiddenException(
          "Bạn không có quyền truy cập tài liệu hội nhập nội bộ của doanh nghiệp này.",
        );
      }
    }
    const company = await found(this.db, "companies", {
      id: onboarding.companyId,
    });
    return { onboarding, company };
  }

  @Get("workspace/companies/:companyId/internal-docs")
  async listInternalDocs(
    @Req() request: Request,
    @Param("companyId") companyId: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, companyId);
    const rows = await this.db.records(
      "company_knowledge_chunks",
      "company_id=? AND status='ACTIVE' AND visibility='INTERNAL' AND trust_tier='INTERNAL_ONBOARDING'",
      [companyId],
      "ORDER BY crawled_at DESC LIMIT 80",
    );
    return {
      companyId,
      total: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        topic: r.topic,
        title: r.title,
        content: r.content,
        sourceUrl: r.sourceUrl,
        crawledAt: r.crawledAt,
      })),
    };
  }

  @Post("workspace/companies/:companyId/internal-docs")
  async uploadInternalDoc(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyRole(this.db, user, companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "TRAINER",
    ]);
    const company = await found(this.db, "companies", { id: companyId });

    const title = typeof input.title === "string" ? input.title.trim() : "";
    const content = typeof input.content === "string" ? input.content.trim() : "";
    if (title.length < 3 || title.length > 160) {
      throw new BadRequestException("Tiêu đề tài liệu nội bộ cần từ 3 đến 160 ký tự.");
    }
    if (content.length < 30 || content.length > 30_000) {
      throw new BadRequestException("Nội dung tài liệu nội bộ cần từ 30 đến 30.000 ký tự.");
    }

    const validTopics: KnowledgeTopic[] = [
      "ONBOARDING",
      "CULTURE",
      "COMPENSATION",
      "PRODUCTS",
      "OVERVIEW",
    ];
    const topic: KnowledgeTopic = validTopics.includes(String(input.topic) as KnowledgeTopic)
      ? (String(input.topic) as KnowledgeTopic)
      : "ONBOARDING";

    const parsed = parseInternalDocumentSections(title, content, topic);
    if (!parsed.sections.length) {
      throw new BadRequestException(
        "Không thể trích xuất nội dung hợp lệ từ tài liệu. Hãy kiểm tra lại văn bản.",
      );
    }

    const sourceTag = `internal://workspace/${companyId}/${randomUUID().slice(0, 8)}`;
    const chunks = chunkSections(String(company.name), parsed.sections, sourceTag, {
      maxChars: 650,
      overlapChars: 80,
      maxChunks: 20,
      trustTier: "INTERNAL_ONBOARDING",
      visibility: "INTERNAL",
    });

    const createdIds: string[] = [];
    for (const chunk of chunks) {
      const id = randomUUID();
      await this.db.run(
        `INSERT INTO company_knowledge_chunks
         (id, company_id, topic, title, content, source_url, content_hash, verified, visibility, trust_tier, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'INTERNAL', 'INTERNAL_ONBOARDING', 'ACTIVE')
         ON DUPLICATE KEY UPDATE
           title=VALUES(title),
           content=VALUES(content),
           topic=VALUES(topic),
           visibility='INTERNAL',
           trust_tier='INTERNAL_ONBOARDING',
           status='ACTIVE',
           crawled_at=UTC_TIMESTAMP(3)`,
        [
          id,
          companyId,
          chunk.topic,
          chunk.title,
          chunk.content,
          chunk.sourceUrl,
          chunk.contentHash,
        ],
      );
      createdIds.push(id);
    }

    return {
      ok: true,
      chunksIndexed: chunks.length,
      injectionLinesRemoved: parsed.injectionLinesRemoved,
      chunkIds: createdIds,
    };
  }

  @Delete("workspace/companies/:companyId/internal-docs/:docId")
  async archiveInternalDoc(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("docId") docId: string,
  ) {
    const user = await actor(this.db, request, true);
    await companyRole(this.db, user, companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "TRAINER",
    ]);
    await this.db.run(
      `UPDATE company_knowledge_chunks
       SET status='ARCHIVED'
       WHERE id=? AND company_id=? AND visibility='INTERNAL' AND trust_tier='INTERNAL_ONBOARDING'`,
      [docId, companyId],
    );
    return { ok: true, id: docId };
  }

  @Post("workspace/companies/:companyId/onboardings")
  async createEmployeeOnboarding(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyRole(this.db, user, companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "TRAINER",
    ]);
    await found(this.db, "companies", { id: companyId });

    const jobTitle =
      typeof input.jobTitle === "string" && input.jobTitle.trim()
        ? input.jobTitle.trim().slice(0, 180)
        : "Nhân sự mới";

    let targetUser: Row | null = null;
    if (typeof input.userId === "string" && input.userId.trim()) {
      targetUser = await this.db.one(
        "SELECT id, email, username FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
        [input.userId.trim()],
      );
    } else if (typeof input.identifier === "string" && input.identifier.trim()) {
      const raw = input.identifier.trim();
      if (raw.includes("@") && !raw.startsWith("@")) {
        targetUser = await this.db.one(
          "SELECT id, email, username FROM users WHERE email=? AND deleted_at IS NULL LIMIT 1",
          [raw.toLowerCase()],
        );
      } else {
        const handle = normalizeHandle(raw);
        targetUser = await this.db.one(
          "SELECT id, email, username FROM users WHERE username=? AND deleted_at IS NULL LIMIT 1",
          [handle],
        );
      }
    }
    if (!targetUser) {
      throw new BadRequestException(
        "Không tìm thấy tài khoản nhân sự theo Email hoặc @tên người dùng.",
      );
    }

    const existing = await this.db.one(
      "SELECT id FROM employee_onboardings WHERE company_id=? AND user_id=? LIMIT 1",
      [companyId, targetUser.id],
    );
    if (existing) {
      return this.db.record("employee_onboardings", { id: existing.id });
    }

    const checklist = [
      { id: "c1", label: "Hoàn thiện hồ sơ nhân sự, hợp đồng thử việc & tài khoản nội bộ", done: false },
      { id: "c2", label: "Nhận bàn giao thiết bị làm việc và đọc Sổ tay Hội nhập nội bộ", done: false },
      { id: "c3", label: "Gặp gỡ Quản lý trực tiếp & Buddy hướng dẫn tuần đầu tiên", done: false },
    ];
    const milestones306090 = [
      {
        phase: "30",
        title: "30 ngày đầu — Nắm vững quy trình & văn hóa",
        goal: "Hoàn thành đọc tài liệu nội bộ, hiểu rõ mục tiêu phòng ban và quy trình phối hợp.",
        completed: false,
      },
      {
        phase: "60",
        title: "60 ngày — Tự chủ đầu việc cốt lõi",
        goal: "Thực thi độc lập các đầu việc chính của vị trí và nhận phản hồi định kỳ cùng Quản lý.",
        completed: false,
      },
      {
        phase: "90",
        title: "90 ngày — Đánh giá thử việc & tạo tác động đo lường",
        goal: "Đạt các chỉ tiêu KPI thử việc và đề xuất ít nhất 1 cải tiến quy trình cho đội ngũ.",
        completed: false,
      },
    ];

    return this.db.write("employee_onboardings", {
      companyId,
      userId: targetUser.id,
      jobTitle,
      managerId: user.id,
      trainerId: user.id,
      status: "PRE_BOARDING",
      checklist,
      milestones306090,
      progress: 0,
    });
  }

  @Post("workspace/companies/:companyId/interview-kit")
  async generateHrInterviewKit(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyRole(this.db, user, companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "RECRUITER",
      "INTERVIEWER",
    ]);
    const company = await found(this.db, "companies", { id: companyId });

    let job: Row | null = null;
    if (typeof input.jobId === "string" && input.jobId.trim()) {
      job = await found(this.db, "jobs", { id: input.jobId.trim() });
      if (String(job.companyId) !== String(companyId)) {
        throw new ForbiddenException("Tin tuyển dụng không thuộc doanh nghiệp này.");
      }
    }

    const bankQuestions = await this.db.records(
      "interview_questions",
      "is_active=1",
      [],
      "ORDER BY created_at ASC LIMIT 200",
    );

    return buildHrInterviewKit({
      companyId: String(company.id),
      companyName: String(company.name),
      job,
      industryOverride:
        typeof input.industry === "string" && input.industry.trim()
          ? input.industry.trim()
          : undefined,
      levelOverride:
        typeof input.level === "string" && input.level.trim()
          ? input.level.trim()
          : undefined,
      roleTitleOverride:
        typeof input.roleTitle === "string" && input.roleTitle.trim()
          ? input.roleTitle.trim()
          : undefined,
      roundName:
        typeof input.roundName === "string" && input.roundName.trim()
          ? input.roundName.trim()
          : undefined,
      questionCount: Number(input.questionCount || 5),
      bankQuestions,
    });
  }

  @Get("onboarding/:onboardingId/coach-meta")
  async onboardingCoachMeta(
    @Req() request: Request,
    @Param("onboardingId") onboardingId: string,
  ) {
    const user = await actor(this.db, request);
    const { onboarding, company } = await this.assertOnboardingAccess(user, onboardingId);
    const docs = await this.db.records(
      "company_knowledge_chunks",
      "company_id=? AND status='ACTIVE' AND visibility='INTERNAL' AND trust_tier='INTERNAL_ONBOARDING'",
      [company.id],
      "ORDER BY crawled_at DESC LIMIT 40",
    );
    return {
      onboardingId: onboarding.id,
      companyId: company.id,
      companyName: company.name,
      jobTitle: onboarding.jobTitle,
      internalDocCount: docs.length,
      suggestedQuestions: buildOnboardingSuggestedQuestions(company, docs),
    };
  }

  @Post("onboarding/:onboardingId/ask")
  async askOnboardingCoach(
    @Req() request: Request,
    @Param("onboardingId") onboardingId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const { onboarding, company } = await this.assertOnboardingAccess(user, onboardingId);

    const question =
      typeof input.question === "string" ? input.question.trim() : "";
    if (!question || question.length < 2 || question.length > 500) {
      throw new BadRequestException("Câu hỏi hội nhập cần từ 2 đến 500 ký tự.");
    }

    const quota = onboardingQuota.consume(String(user.id));
    if (!quota.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn 30 lượt hỏi trợ lý hội nhập hôm nay. Vui lòng thử lại vào ngày mai.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const internalCountRow = await this.db.one(
      `SELECT COUNT(*) AS cnt
       FROM company_knowledge_chunks
       WHERE company_id=? AND status='ACTIVE' AND visibility='INTERNAL' AND trust_tier='INTERNAL_ONBOARDING'`,
      [company.id],
    );
    const hasAnyInternalDocs = Number(internalCountRow?.cnt || 0) > 0;

    const retrieval = await retrieveInternalOnboardingKnowledge(
      this.db,
      company,
      question,
      4,
    );

    const agentRes = await runOnboardingCoachAgent({
      db: this.db,
      userId: String(user.id),
      companyId: String(company.id),
      companyName: String(company.name),
      jobTitle: String(onboarding.jobTitle || "Nhân sự mới"),
      question,
      chunks: retrieval.chunks,
      abstain: retrieval.abstain,
      abstainReason: retrieval.reason,
      hasAnyInternalDocs,
    });

    return {
      answer: agentRes.output.answer,
      grounded: !agentRes.output.abstained,
      abstained: agentRes.output.abstained,
      keyPoints: agentRes.output.keyPoints,
      nextSteps: agentRes.output.nextSteps,
      missingInfoNote: agentRes.output.missingInfoNote,
      contactHint: agentRes.output.contactHint,
      provider: agentRes.provider,
      model: agentRes.model,
      evalLogId: agentRes.evalLogId,
      citations: retrieval.chunks.map((c) => ({
        id: c.id,
        sourceId: c.sourceId,
        title: c.title,
        topic: c.topic,
        trustTier: c.trustTier,
        trustTierLabel: TRUST_TIER_LABELS.INTERNAL_ONBOARDING,
        crawledAt: c.crawledAt,
      })),
    };
  }
}
