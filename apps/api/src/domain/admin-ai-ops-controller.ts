import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import type { Request } from "./access.js";
import { hasAdminPermission, isRootAdmin } from "./rbac.js";
import { globalLlmBudget, inspectPromptInjection } from "./ai-guardrails.js";
import { getOrgRegistrationPolicy } from "./org-rbac.js";
import { getAiCacheStats, purgeAiCache } from "./ai-cache.js";
import {
  getPublicLangfuseConfig,
  hydrateLangfuseConfigFromDb,
  testLangfuseConnection,
  updateLangfuseConfig,
} from "./langfuse.js";
import {
  recordAdminAudit,
  requireAdminActor,
  validAdminId,
} from "./admin-shared.js";
import {
  normalizeTestFormat,
  sanitizeMcqPayload,
} from "./mcq-utils.js";
import {
  getPublicAiConfig,
  hydrateAiConfigFromDb,
  persistAiConfigToDb,
  saveRuntimeAiConfig,
  splitVietnameseSpeechChunks,
  synthesizeInterviewSpeechBatch,
  testActiveAiConnection,
} from "./ai-gateway.js";
import {
  getPublicMailConfig,
  renderHmbLifeEmailHtml,
  resolveMailConfig,
  saveMailSettingsToDb,
  sendRealEmail,
} from "./mailer.js";
import {
  getPublicGoogleOAuthConfig,
  saveGoogleOAuthConfig,
} from "./google-oauth.js";
import { issueEmailOtp, verifyAndConsumeEmailOtp } from "./otp.js";
import { extractClientIp } from "./security.js";
import { invalidateInterviewBankCaches } from "./interview-coach-controller.js";

@Controller("api/v1/admin")
export class AdminAiOpsController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("pipeline") async pipeline(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "EDU_MANAGE");
    const [runs, chunks] = await Promise.all([
      this.db.all(
        `SELECT r.id, r.source_url AS sourceUrl, r.status, r.chunks_indexed AS chunksIndexed,
                r.matched_confidence AS matchedConfidence, r.created_at AS createdAt,
                c.name AS companyName
         FROM company_crawl_runs r LEFT JOIN companies c ON c.id=r.company_id
         ORDER BY r.created_at DESC LIMIT 60`,
      ),
      this.db.all(
        `SELECT kc.id, kc.topic, kc.title, kc.content, kc.source_url AS sourceUrl, kc.crawled_at AS crawledAt,
                c.name AS companyName
         FROM company_knowledge_chunks kc JOIN companies c ON c.id=kc.company_id
         ORDER BY kc.crawled_at DESC LIMIT 80`,
      ),
    ]);
    return { runs, chunks };
  }

  @Get("ai-cache") async aiCacheStats(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "AI_CONFIG");
    return getAiCacheStats(this.db);
  }

  @Post("ai-cache/purge") async purgeAiCacheEndpoint(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const adminUser = await requireAdminActor(this.db, request, true, "AI_CONFIG");
    const mode = String(input.mode || "EXPIRED").toUpperCase() === "ALL" ? "ALL" : "EXPIRED";
    const result = await purgeAiCache(this.db, mode);
    await recordAdminAudit(this.db, adminUser.id, `AI_CACHE_PURGE_${mode}`, "AI_CACHE", mode);
    const stats = await getAiCacheStats(this.db);
    return { ...result, stats };
  }

  @Get("langfuse") async getLangfuseSettings(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "AI_CONFIG");
    await hydrateLangfuseConfigFromDb(this.db);
    const pub = getPublicLangfuseConfig();
    return {
      ...pub,
      publicKeyMasked: "",
      secretKeyMasked: "",
    };
  }

  @Put("langfuse") async saveLangfuseSettings(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const adminUser = await requireAdminActor(this.db, request, true, "AI_CONFIG");
    const saved = await updateLangfuseConfig(
      this.db,
      {
        enabled: input.enabled !== undefined ? Boolean(input.enabled) : undefined,
        publicKey: typeof input.publicKey === "string" ? input.publicKey : undefined,
        secretKey: typeof input.secretKey === "string" ? input.secretKey : undefined,
        clearSecretKey: Boolean(input.clearSecretKey),
        baseUrl: typeof input.baseUrl === "string" ? input.baseUrl : undefined,
        environment: typeof input.environment === "string" ? input.environment : undefined,
        sampleCacheHits:
          input.sampleCacheHits !== undefined
            ? Boolean(input.sampleCacheHits)
            : undefined,
      },
      adminUser.id,
    );
    await recordAdminAudit(this.db, adminUser.id, "LANGFUSE_CONFIG_UPDATE", "SYSTEM", "langfuse");
    return saved;
  }

  @Post("langfuse/test") async testLangfuseSettings(@Req() request: Request) {
    const adminUser = await requireAdminActor(this.db, request, true, "AI_CONFIG");
    return testLangfuseConnection(this.db, adminUser.id);
  }

  @Get("ai-governance") async getAiGovernance(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request, false, [
      "SYSTEM_SETTINGS",
      "AI_CONTENT_MANAGE",
      "AI_CONFIG",
      "OVERVIEW_VIEW",
    ]);
    const [row, orgPolicy] = await Promise.all([
      this.db
        .one(
          "SELECT setting_value AS val FROM platform_settings WHERE setting_key='ai_governance_policy' LIMIT 1",
        )
        .catch(() => null),
      getOrgRegistrationPolicy(this.db),
    ]);
    let parsed: Row = {};
    try {
      parsed =
        typeof row?.val === "string" ? JSON.parse(row.val) : row?.val || {};
    } catch {
      parsed = {};
    }
    return {
      allowCompanyAiTests: false,
      aiQuestionsAdminOnly: true,
      aiEmergencyFallback: Boolean(parsed.aiEmergencyFallback),
      maxDailyLlmCalls: Number(parsed.maxDailyLlmCalls || 1500),
      maxHourlyLlmCalls: Number(parsed.maxHourlyLlmCalls || 180),
      requireEmailVerifiedForLlm: parsed.requireEmailVerifiedForLlm !== false,
      strictManualOrgApproval: Boolean(parsed.strictManualOrgApproval),
      orgPolicy,
      budgetLive: globalLlmBudget.snapshot(),
      canEdit:
        isRootAdmin(admin) ||
        hasAdminPermission(admin, "SYSTEM_SETTINGS") ||
        hasAdminPermission(admin, "AI_CONFIG"),
    };
  }

  @Put("ai-governance") async updateAiGovernance(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const current = await this.getAiGovernance(request);
    const next = {
      allowCompanyAiTests: false,
      aiEmergencyFallback:
        input.aiEmergencyFallback !== undefined
          ? Boolean(input.aiEmergencyFallback)
          : current.aiEmergencyFallback,
      maxDailyLlmCalls: Math.max(
        50,
        Math.min(100_000, Math.round(Number(input.maxDailyLlmCalls ?? current.maxDailyLlmCalls))),
      ),
      maxHourlyLlmCalls: Math.max(
        10,
        Math.min(10_000, Math.round(Number(input.maxHourlyLlmCalls ?? current.maxHourlyLlmCalls))),
      ),
      requireEmailVerifiedForLlm:
        input.requireEmailVerifiedForLlm !== undefined
          ? Boolean(input.requireEmailVerifiedForLlm)
          : current.requireEmailVerifiedForLlm,
      strictManualOrgApproval:
        input.strictManualOrgApproval !== undefined
          ? Boolean(input.strictManualOrgApproval)
          : current.strictManualOrgApproval,
    };
    await this.db.run(
      `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
       VALUES ('ai_governance_policy', ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
      [JSON.stringify(next), admin.id],
    );
    await recordAdminAudit(this.db, admin.id, "AI_GOVERNANCE_UPDATE", "SYSTEM", "ai_governance_policy");
    return { ok: true, ...next };
  }

  // =========================================================================
  // 2-TIER CAREER TAXONOMY CRUD (Ngành lớn -> Đầu mục nhỏ)
  // =========================================================================

  @Get("taxonomy") async adminGetTaxonomy(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["TAXONOMY_MANAGE", "EDU_MANAGE", "AI_CONTENT_MANAGE"]);
    const [domains, subdomains, jobCounts, qCounts] = await Promise.all([
      this.db.all(
        "SELECT id, code, name, short_label AS shortLabel, description, sort_order AS sortOrder, is_active AS isActive FROM career_domains ORDER BY sort_order ASC, name ASC",
      ),
      this.db.all(
        "SELECT id, domain_id AS domainId, code, name, description, sort_order AS sortOrder, is_active AS isActive FROM career_subdomains ORDER BY sort_order ASC, name ASC",
      ),
      this.db
        .all("SELECT domain_id AS domainId, COUNT(*) AS total FROM jobs WHERE domain_id IS NOT NULL GROUP BY domain_id")
        .catch(() => []),
      this.db
        .all("SELECT domain_id AS domainId, COUNT(*) AS total FROM interview_questions WHERE domain_id IS NOT NULL AND is_active=1 GROUP BY domain_id")
        .catch(() => []),
    ]);
    const jcMap = new Map(jobCounts.map((r) => [String(r.domainId), Number(r.total || 0)]));
    const qcMap = new Map(qCounts.map((r) => [String(r.domainId), Number(r.total || 0)]));
    const subMap = new Map<string, Row[]>();
    for (const s of subdomains) {
      const list = subMap.get(String(s.domainId)) || [];
      list.push({ ...s, isActive: Boolean(s.isActive) });
      subMap.set(String(s.domainId), list);
    }
    return domains.map((d) => ({
      ...d,
      isActive: Boolean(d.isActive),
      jobCount: jcMap.get(String(d.id)) || 0,
      questionCount: qcMap.get(String(d.id)) || 0,
      subdomains: subMap.get(String(d.id)) || [],
    }));
  }

  @Post("taxonomy/domains") async createDomain(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["TAXONOMY_MANAGE", "EDU_MANAGE"]);
    const name = String(input.name || "").trim().slice(0, 120);
    const code = String(input.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_")
      .slice(0, 48);
    if (!name || !code) {
      throw new BadRequestException("Vui lòng nhập Mã lĩnh vực (VD: IT_TECH) và Tên lĩnh vực.");
    }
    const created = await this.db.write("career_domains", {
      code,
      name,
      shortLabel: String(input.shortLabel || name).trim().slice(0, 64),
      description: typeof input.description === "string" ? input.description.trim().slice(0, 400) : null,
      sortOrder: Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 50,
      isActive: input.isActive !== false,
    });
    await recordAdminAudit(this.db, admin.id, "TAXONOMY_DOMAIN_CREATE", "CAREER_DOMAIN", created.id);
    invalidateInterviewBankCaches();
    return created;
  }

  @Patch("taxonomy/domains/:id") async updateDomain(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["TAXONOMY_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    const patch: Row = {};
    if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim().slice(0, 120);
    if (typeof input.shortLabel === "string") patch.shortLabel = input.shortLabel.trim().slice(0, 64) || null;
    if (typeof input.description === "string") patch.description = input.description.trim().slice(0, 400) || null;
    if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
      patch.sortOrder = Number(input.sortOrder);
    }
    if (input.isActive !== undefined) patch.isActive = Boolean(input.isActive);
    const updated = await this.db.write("career_domains", patch, { id });
    await recordAdminAudit(this.db, admin.id, "TAXONOMY_DOMAIN_UPDATE", "CAREER_DOMAIN", id);
    invalidateInterviewBankCaches();
    return updated;
  }

  @Post("taxonomy/subdomains") async createSubdomain(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["TAXONOMY_MANAGE", "EDU_MANAGE"]);
    const domainId = validAdminId(String(input.domainId || ""));
    const name = String(input.name || "").trim().slice(0, 120);
    const code = String(input.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_")
      .slice(0, 64);
    if (!name || !code) {
      throw new BadRequestException("Vui lòng nhập Mã đầu mục (VD: DEV_BE, BA) và Tên chuyên môn.");
    }
    const created = await this.db.write("career_subdomains", {
      domainId,
      code,
      name,
      description: typeof input.description === "string" ? input.description.trim().slice(0, 400) : null,
      sortOrder: Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 50,
      isActive: input.isActive !== false,
    });
    await recordAdminAudit(this.db, admin.id, "TAXONOMY_SUBDOMAIN_CREATE", "CAREER_SUBDOMAIN", created.id);
    invalidateInterviewBankCaches();
    return created;
  }

  @Patch("taxonomy/subdomains/:id") async updateSubdomain(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["TAXONOMY_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    const patch: Row = {};
    if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim().slice(0, 120);
    if (typeof input.description === "string") patch.description = input.description.trim().slice(0, 400) || null;
    if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
      patch.sortOrder = Number(input.sortOrder);
    }
    if (input.isActive !== undefined) patch.isActive = Boolean(input.isActive);
    const updated = await this.db.write("career_subdomains", patch, { id });
    await recordAdminAudit(this.db, admin.id, "TAXONOMY_SUBDOMAIN_UPDATE", "CAREER_SUBDOMAIN", id);
    invalidateInterviewBankCaches();
    return updated;
  }

  // =========================================================================
  // AI PRACTICE TESTS & QUESTION BANK CRUD (Admin Ops)
  // =========================================================================

  @Get("ai-tests") async listAiTests(
    @Req() request: Request,
    @Query("status") status = "",
  ) {
    await requireAdminActor(this.db, request, false, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    const where = status
      ? "WHERE t.moderation_status=?"
      : "";
    const params = status ? [status.toUpperCase()] : [];
    const rows = await this.db
      .all(
        `SELECT t.*,
                cd.name AS domain_name, cs.name AS subdomain_name,
                c.name AS company_name,
                (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id=t.id AND q.is_active=1) AS question_count,
                (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id=t.id AND q.is_active=1 AND q.question_format IN ('MCQ_SINGLE','MCQ_MULTI')) AS mcq_question_count,
                (SELECT COUNT(*) FROM interview_sessions s WHERE s.test_id=t.id AND s.session_mode='TEST_MODE') AS attempt_count,
                (SELECT COUNT(*) FROM interview_sessions s WHERE s.test_id=t.id AND s.session_mode='TEST_MODE' AND s.status='COMPLETED' AND COALESCE(s.overall_score,0) >= COALESCE(t.pass_score,70)) AS passed_count
         FROM ai_practice_tests t
         LEFT JOIN career_domains cd ON cd.id=t.domain_id
         LEFT JOIN career_subdomains cs ON cs.id=t.subdomain_id
         LEFT JOIN companies c ON c.id=t.company_id
         ${where}
         ORDER BY FIELD(t.moderation_status,'PENDING_REVIEW','APPROVED','QUARANTINED','REJECTED'), t.created_at DESC
         LIMIT 120`,
        params,
      )
      .catch(() =>
        this.db.all(
          `SELECT t.*,
                  cd.name AS domain_name, cs.name AS subdomain_name,
                  c.name AS company_name,
                  (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id=t.id AND q.is_active=1) AS question_count
           FROM ai_practice_tests t
           LEFT JOIN career_domains cd ON cd.id=t.domain_id
           LEFT JOIN career_subdomains cs ON cs.id=t.subdomain_id
           LEFT JOIN companies c ON c.id=t.company_id
           ${where}
           ORDER BY FIELD(t.moderation_status,'PENDING_REVIEW','APPROVED','QUARANTINED','REJECTED'), t.created_at DESC
           LIMIT 120`,
          params,
        ),
      );
    return rows.map((r) => {
      const mapped = this.db.map("ai_practice_tests", r);
      const attemptCount = Number(r.attempt_count || 0);
      const passedCount = Number(r.passed_count || 0);
      return {
        ...mapped,
        testFormat: normalizeTestFormat(mapped.testFormat || r.test_format),
        domainName: r.domain_name || null,
        subdomainName: r.subdomain_name || null,
        companyName: r.company_name || null,
        questionCount: Number(r.question_count || 0),
        mcqQuestionCount: Number(r.mcq_question_count || 0),
        attemptCount,
        passedCount,
        passRatePct: attemptCount > 0 ? Math.round((passedCount / attemptCount) * 1000) / 10 : 0,
      };
    });
  }

  @Get("ai-tests/candidates") async searchTestAssignCandidates(
    @Req() request: Request,
    @Query("q") q = "",
  ) {
    await requireAdminActor(this.db, request, false, ["AI_CONTENT_MANAGE", "EDU_MANAGE", "USER_MANAGE"]);
    const trimmed = String(q || "").trim();
    const args: unknown[] = [];
    let filterSql = "u.deleted_at IS NULL AND u.suspended_at IS NULL";
    if (trimmed) {
      const like = `%${trimmed.replace(/[\\%_]/g, "\\$&")}%`;
      filterSql += " AND (u.email LIKE ? OR u.username LIKE ? OR p.full_name LIKE ?)";
      args.push(like, like, like);
    }
    const rows = await this.db.all(
      `SELECT u.id, u.email, u.username, u.star_tier AS starTier, p.full_name AS fullName
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE ${filterSql}
       ORDER BY u.created_at DESC
       LIMIT 40`,
      args,
    );
    return rows.map((r) => ({
      id: String(r.id),
      email: String(r.email || ""),
      username: r.username ? String(r.username) : null,
      fullName: String(r.fullName || r.username || r.email || "Thành viên"),
      starTier: String(r.starTier || "NONE"),
    }));
  }

  @Post("ai-tests") async createAiTest(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    const title = String(input.title || "").trim().slice(0, 180);
    if (title.length < 4) {
      throw new BadRequestException("Tên bài kiểm tra Luyện AI cần tối thiểu 4 ký tự.");
    }
    const level = ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(
      String(input.level || "MID").toUpperCase(),
    )
      ? String(input.level || "MID").toUpperCase()
      : "MID";
    const testFormat = normalizeTestFormat(input.testFormat);
    const domainId =
      typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId)
        ? input.domainId
        : null;
    const subdomainId =
      typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId)
        ? input.subdomainId
        : null;
    const industry = String(input.industry || "TECH_PRODUCT").toUpperCase().slice(0, 40);

    // Optional inline manual questions (zero AI generation — Admin types questions directly with the test)
    const rawManual = Array.isArray(input.manualQuestions) ? input.manualQuestions.slice(0, 30) : [];
    const preparedManual: Array<{
      questionText: string;
      questionType: string;
      roleGroup: string;
      intent: string;
      answerFramework: string;
      rubric: Row;
      questionFormat: "ESSAY" | "MCQ_SINGLE" | "MCQ_MULTI";
      mcqOptions: Array<{ id: string; text: string }> | null;
      mcqCorrectOptions: string[] | null;
      mcqExplanation: string | null;
    }> = [];

    for (let idx = 0; idx < rawManual.length; idx++) {
      const item = rawManual[idx];
      const qObj: Row =
        typeof item === "string"
          ? { questionText: item, questionFormat: "ESSAY" }
          : item && typeof item === "object"
            ? (item as Row)
            : {};
      const mcqRes = sanitizeMcqPayload({
        questionFormat: qObj.questionFormat || (testFormat === "MCQ" ? "MCQ_SINGLE" : "ESSAY"),
        mcqOptions: qObj.mcqOptions,
        mcqCorrectOptions: qObj.mcqCorrectOptions,
        mcqExplanation: qObj.mcqExplanation,
      });
      if (!mcqRes.ok) {
        throw new BadRequestException(`Câu hỏi thủ công #${idx + 1}: ${mcqRes.error}`);
      }
      const minLen = mcqRes.data.questionFormat === "ESSAY" ? 6 : 4;
      const qText = String(qObj.questionText || "").trim().slice(0, 1500);
      if (qText.length < minLen) {
        throw new BadRequestException(
          `Câu hỏi thủ công #${idx + 1} cần tối thiểu ${minLen} ký tự.`,
        );
      }
      if (inspectPromptInjection(qText).detected) {
        throw new BadRequestException(
          `Câu hỏi thủ công #${idx + 1} chứa mẫu cú pháp bị chặn để bảo vệ hệ thống.`,
        );
      }
      const qType = ["DOMAIN", "BEHAVIORAL", "CASE", "ROLEPLAY", "CULTURE"].includes(
        String(qObj.questionType || "DOMAIN").toUpperCase(),
      )
        ? String(qObj.questionType || "DOMAIN").toUpperCase()
        : "DOMAIN";
      preparedManual.push({
        questionText: qText,
        questionType: qType,
        roleGroup: String(qObj.roleGroup || title).trim().slice(0, 120),
        intent: String(
          qObj.intent ||
            (mcqRes.data.questionFormat === "ESSAY"
              ? "Đánh giá năng lực chuyên môn theo đề tự soạn."
              : "Kiểm tra nắm vững kiến thức chuyên môn qua trắc nghiệm."),
        )
          .trim()
          .slice(0, 500),
        answerFramework: String(
          qObj.answerFramework ||
            (mcqRes.data.questionFormat === "ESSAY"
              ? "Trả lời rõ ràng, có bối cảnh, phương án giải quyết và kết quả."
              : "Trắc nghiệm chọn đáp án đúng."),
        )
          .trim()
          .slice(0, 800),
        rubric: {
          below: "Thiếu trọng tâm hoặc chưa đạt yêu cầu câu hỏi.",
          meets: "Trả lời đúng trọng tâm và đầy đủ ý chính.",
          exceeds: "Phân tích sâu sắc, có dẫn chứng thực tế và đề xuất tối ưu.",
        },
        questionFormat: mcqRes.data.questionFormat,
        mcqOptions: mcqRes.data.mcqOptions,
        mcqCorrectOptions: mcqRes.data.mcqCorrectOptions,
        mcqExplanation: mcqRes.data.mcqExplanation,
      });
    }

    const questionLimit = preparedManual.length > 0
      ? Math.max(1, Math.min(30, preparedManual.length))
      : Math.max(1, Math.min(30, Math.round(Number(input.questionLimit || 5))));

    const effectiveTestFormat =
      preparedManual.length > 0
        ? preparedManual.every((q) => q.questionFormat !== "ESSAY")
          ? "MCQ"
          : preparedManual.some((q) => q.questionFormat !== "ESSAY")
            ? "MIXED"
            : "ESSAY"
        : testFormat;

    const created = await this.db.transaction(async (db) => {
      const test = await db.write("ai_practice_tests", {
        title,
        description:
          typeof input.description === "string"
            ? input.description.trim().slice(0, 1200) || null
            : null,
        domainId,
        subdomainId,
        industry,
        level,
        testFormat: effectiveTestFormat,
        durationMinutes: Math.max(5, Math.min(180, Math.round(Number(input.durationMinutes || 20)))),
        passScore: Math.max(30, Math.min(100, Math.round(Number(input.passScore || 70)))),
        questionLimit,
        sourceType: "ADMIN_OFFICIAL",
        visibility: "PUBLIC",
        moderationStatus: "APPROVED",
        isActive: true,
        createdBy: admin.id,
      });

      for (const mq of preparedManual) {
        await db.write("interview_questions", {
          industry,
          roleGroup: mq.roleGroup,
          level,
          questionType: mq.questionType,
          questionFormat: mq.questionFormat,
          mcqOptions: mq.mcqOptions,
          mcqCorrectOptions: mq.mcqCorrectOptions,
          mcqExplanation: mq.mcqExplanation,
          questionText: mq.questionText,
          intent: mq.intent,
          answerFramework: mq.answerFramework,
          rubric: mq.rubric,
          commonPitfalls: [],
          linkedSkillName: mq.roleGroup,
          domainId,
          subdomainId,
          testId: test.id,
          sourceType: "ADMIN_OFFICIAL",
          moderationStatus: "APPROVED",
          isActive: true,
          createdBy: admin.id,
        });
      }
      await recordAdminAudit(db, admin.id, "AI_TEST_CREATE", "AI_PRACTICE_TEST", test.id);
      return { ...test, manualQuestionCount: preparedManual.length };
    });

    invalidateInterviewBankCaches();
    return created;
  }

  @Post("ai-tests/:id/assign") async assignAiTestToUsers(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE", "USER_MANAGE"]);
    validAdminId(id);
    const test = await this.db.record("ai_practice_tests", { id });
    if (!test || !test.isActive) {
      throw new BadRequestException("Bài kiểm tra không tồn tại hoặc đang bị tạm ẩn.");
    }

    const rawList: string[] = Array.isArray(input.recipients)
      ? input.recipients.map((x) => String(x || "").trim()).filter(Boolean)
      : typeof input.recipients === "string"
        ? input.recipients
            .split(/[\n,;]+/)
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
    const tokens = [...new Set(rawList)].slice(0, 50);
    if (!tokens.length) {
      throw new BadRequestException("Vui lòng chọn hoặc nhập ít nhất 1 thành viên để giao đề.");
    }

    const note =
      typeof input.note === "string" && input.note.trim()
        ? input.note.trim().slice(0, 320)
        : "";
    const dueDate =
      typeof input.dueDate === "string" && input.dueDate.trim()
        ? input.dueDate.trim().slice(0, 40)
        : "";

    const matchedUsers = new Map<string, Row>();
    const notFound: string[] = [];

    for (const token of tokens) {
      const clean = token.replace(/^@/, "").trim();
      let foundUser: Row | null = null;
      if (/^[a-z0-9-]{36}$/i.test(clean)) {
        foundUser = await this.db.one(
          "SELECT id, email, username FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
          [clean],
        );
      }
      if (!foundUser) {
        foundUser = await this.db.one(
          "SELECT id, email, username FROM users WHERE (LOWER(email)=LOWER(?) OR LOWER(username)=LOWER(?)) AND deleted_at IS NULL LIMIT 1",
          [clean, clean],
        );
      }
      if (foundUser?.id) {
        matchedUsers.set(String(foundUser.id), foundUser);
      } else {
        notFound.push(token);
      }
    }

    if (!matchedUsers.size) {
      throw new BadRequestException(
        "Không tìm thấy tài khoản hợp lệ nào khớp với danh sách người nhận.",
      );
    }

    const targetUrl = `/ai-coach?tab=tests&testId=${encodeURIComponent(id)}`;
    const bodyParts = [
      `Bạn vừa được giao bài kiểm tra "${test.title}" (${test.durationMinutes} phút · đạt ≥ ${test.passScore}/100).`,
      dueDate ? `Hạn hoàn thành: ${dueDate}.` : "",
      note ? `Ghi chú: ${note}` : "",
      "Nhấn vào thông báo để vào làm bài ngay.",
    ].filter(Boolean);

    for (const userId of matchedUsers.keys()) {
      await this.db
        .write("notifications", {
          userId,
          type: "TEST_ASSIGNED",
          title: `Bạn được giao đề kiểm tra: ${String(test.title).slice(0, 90)}`,
          body: bodyParts.join(" "),
          data: {
            testId: id,
            testTitle: test.title,
            dueDate: dueDate || null,
            note: note || null,
            url: targetUrl,
          },
        })
        .catch(() => {});
    }

    await recordAdminAudit(this.db, admin.id, "AI_TEST_ASSIGN", "AI_PRACTICE_TEST", id);
    return {
      ok: true,
      testId: id,
      assignedCount: matchedUsers.size,
      notFound,
    };
  }

  @Patch("ai-tests/:id") async updateAiTest(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    const patch: Row = {};
    if (typeof input.title === "string" && input.title.trim().length >= 4) {
      patch.title = input.title.trim().slice(0, 180);
    }
    if (typeof input.description === "string") {
      patch.description = input.description.trim().slice(0, 1200) || null;
    }
    if (input.domainId !== undefined) {
      patch.domainId =
        typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId)
          ? input.domainId
          : null;
    }
    if (input.subdomainId !== undefined) {
      patch.subdomainId =
        typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId)
          ? input.subdomainId
          : null;
    }
    if (typeof input.level === "string" && ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(input.level.toUpperCase())) {
      patch.level = input.level.toUpperCase();
    }
    if (typeof input.testFormat === "string") {
      patch.testFormat = normalizeTestFormat(input.testFormat);
    }
    if (input.durationMinutes !== undefined) {
      patch.durationMinutes = Math.max(5, Math.min(180, Math.round(Number(input.durationMinutes || 20))));
    }
    if (input.passScore !== undefined) {
      patch.passScore = Math.max(30, Math.min(100, Math.round(Number(input.passScore || 70))));
    }
    if (input.questionLimit !== undefined) {
      patch.questionLimit = Math.max(2, Math.min(30, Math.round(Number(input.questionLimit || 5))));
    }
    if (typeof input.moderationStatus === "string" && ["APPROVED", "PENDING_REVIEW", "QUARANTINED", "REJECTED"].includes(input.moderationStatus.toUpperCase())) {
      patch.moderationStatus = input.moderationStatus.toUpperCase();
    }
    if (input.isActive !== undefined) patch.isActive = Boolean(input.isActive);
    const updated = await this.db.write("ai_practice_tests", patch, { id });
    await recordAdminAudit(this.db, admin.id, "AI_TEST_UPDATE", "AI_PRACTICE_TEST", id);
    invalidateInterviewBankCaches();
    return updated;
  }

  @Delete("ai-tests/:id") async deleteAiTest(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    await this.db.write("ai_practice_tests", { isActive: false }, { id });
    await recordAdminAudit(this.db, admin.id, "AI_TEST_DISABLE", "AI_PRACTICE_TEST", id);
    invalidateInterviewBankCaches();
    return { ok: true };
  }

  @Get("ai-questions") async listAdminAiQuestions(
    @Req() request: Request,
    @Query("domainId") domainId = "",
    @Query("subdomainId") subdomainId = "",
    @Query("testId") testId = "",
    @Query("status") status = "",
    @Query("q") q = "",
  ) {
    await requireAdminActor(this.db, request, false, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    const conds: string[] = ["1=1"];
    const args: unknown[] = [];
    if (domainId && /^[a-z0-9-]{36}$/i.test(domainId)) {
      conds.push("q.domain_id=?");
      args.push(domainId);
    }
    if (subdomainId && /^[a-z0-9-]{36}$/i.test(subdomainId)) {
      conds.push("q.subdomain_id=?");
      args.push(subdomainId);
    }
    if (testId && /^[a-z0-9-]{36}$/i.test(testId)) {
      conds.push("q.test_id=?");
      args.push(testId);
    }
    if (status) {
      conds.push("q.moderation_status=?");
      args.push(status.toUpperCase());
    }
    if (q.trim()) {
      const like = `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;
      conds.push("(q.question_text LIKE ? OR q.role_group LIKE ? OR q.linked_skill_name LIKE ?)");
      args.push(like, like, like);
    }
    const rows = await this.db.all(
      `SELECT q.*, cd.name AS domain_name, cs.name AS subdomain_name, t.title AS test_title, c.name AS company_name
       FROM interview_questions q
       LEFT JOIN career_domains cd ON cd.id=q.domain_id
       LEFT JOIN career_subdomains cs ON cs.id=q.subdomain_id
       LEFT JOIN ai_practice_tests t ON t.id=q.test_id
       LEFT JOIN companies c ON c.id=q.company_id
       WHERE ${conds.join(" AND ")}
       ORDER BY FIELD(q.moderation_status,'PENDING_REVIEW','QUARANTINED','APPROVED','REJECTED'), q.created_at DESC
       LIMIT 150`,
      args,
    );
    return rows.map((r) => ({
      ...this.db.map("interview_questions", r),
      domainName: r.domain_name || null,
      subdomainName: r.subdomain_name || null,
      testTitle: r.test_title || null,
      companyName: r.company_name || null,
    }));
  }

  @Post("ai-questions") async createAdminAiQuestion(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    const mcqCheck = sanitizeMcqPayload(input);
    if (!mcqCheck.ok) {
      throw new BadRequestException(mcqCheck.error);
    }
    const mcq = mcqCheck.data;
    const minLen = mcq.questionFormat === "ESSAY" ? 10 : 6;
    const questionText = String(input.questionText || "").trim().slice(0, 1500);
    if (questionText.length < minLen) {
      throw new BadRequestException(`Nội dung câu hỏi cần tối thiểu ${minLen} ký tự.`);
    }
    const inj = inspectPromptInjection(questionText);
    if (inj.detected) {
      throw new BadRequestException("Nội dung câu hỏi chứa mẫu cú pháp bị chặn để bảo vệ AI.");
    }
    const level = ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(
      String(input.level || "MID").toUpperCase(),
    )
      ? String(input.level || "MID").toUpperCase()
      : "MID";
    const questionType = ["DOMAIN", "BEHAVIORAL", "CASE", "ROLEPLAY", "CULTURE"].includes(
      String(input.questionType || "DOMAIN").toUpperCase(),
    )
      ? String(input.questionType || "DOMAIN").toUpperCase()
      : "DOMAIN";
    const rawRubric = (input.rubric && typeof input.rubric === "object" ? input.rubric : {}) as Row;
    const rubric = {
      below: String(
        rawRubric.below ||
          (mcq.questionFormat === "ESSAY"
            ? "Trả lời chung chung, thiếu ví dụ thực tế và tiêu chí đo lường."
            : "Chọn sai đáp án hoặc bỏ trống."),
      ).slice(0, 320),
      meets: String(
        rawRubric.meets ||
          (mcq.questionFormat === "ESSAY"
            ? "Trả lời rõ cấu trúc, bám sát nghiệp vụ và nêu được cách xử lý."
            : "Chọn chính xác đáp án chuẩn theo kiến thức chuyên môn."),
      ).slice(0, 320),
      exceeds: String(
        rawRubric.exceeds ||
          (mcq.questionFormat === "ESSAY"
            ? "Phân tích sâu trade-off, có số liệu kiểm chứng và phòng ngừa rủi ro."
            : "Chọn chính xác toàn bộ đáp án đúng ngay lần đầu."),
      ).slice(0, 320),
    };
    const commonPitfalls = Array.isArray(input.commonPitfalls)
      ? input.commonPitfalls.map((x) => String(x).trim()).filter(Boolean).slice(0, 5)
      : typeof input.commonPitfalls === "string" && input.commonPitfalls.trim()
        ? input.commonPitfalls.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 5)
        : [];

    const created = await this.db.write("interview_questions", {
      industry: String(input.industry || "TECH_PRODUCT").toUpperCase().slice(0, 40),
      roleGroup: String(input.roleGroup || "Chuyên môn").trim().slice(0, 120),
      level,
      questionType,
      questionFormat: mcq.questionFormat,
      mcqOptions: mcq.mcqOptions,
      mcqCorrectOptions: mcq.mcqCorrectOptions,
      mcqExplanation: mcq.mcqExplanation,
      questionText,
      intent: String(
        input.intent ||
          (mcq.questionFormat === "ESSAY"
            ? "Đánh giá tư duy giải quyết vấn đề và năng lực thực chiến."
            : "Kiểm tra nắm vững kiến thức chuyên môn qua trắc nghiệm."),
      )
        .trim()
        .slice(0, 500),
      answerFramework: String(
        input.answerFramework ||
          (mcq.questionFormat === "ESSAY"
            ? "STAR (Bối cảnh - Nhiệm vụ - Hành động - Kết quả đo lường)."
            : "Trắc nghiệm chọn đáp án đúng."),
      )
        .trim()
        .slice(0, 800),
      rubric,
      commonPitfalls,
      linkedSkillName: String(input.linkedSkillName || input.roleGroup || "Chuyên môn").trim().slice(0, 120),
      domainId:
        typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId)
          ? input.domainId
          : null,
      subdomainId:
        typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId)
          ? input.subdomainId
          : null,
      testId:
        typeof input.testId === "string" && /^[a-z0-9-]{36}$/i.test(input.testId)
          ? input.testId
          : null,
      sourceType: "ADMIN_OFFICIAL",
      moderationStatus: "APPROVED",
      isActive: true,
      createdBy: admin.id,
    });
    await recordAdminAudit(this.db, admin.id, "AI_QUESTION_CREATE", "INTERVIEW_QUESTION", created.id);
    invalidateInterviewBankCaches();
    return created;
  }

  @Patch("ai-questions/:id") async updateAdminAiQuestion(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    const patch: Row = {};
    if (
      input.questionFormat !== undefined ||
      input.mcqOptions !== undefined ||
      input.mcqCorrectOptions !== undefined ||
      input.mcqExplanation !== undefined
    ) {
      const existing = await this.db.record("interview_questions", { id });
      const mcqCheck = sanitizeMcqPayload({
        questionFormat: input.questionFormat ?? existing?.questionFormat ?? "ESSAY",
        mcqOptions: input.mcqOptions ?? existing?.mcqOptions,
        mcqCorrectOptions: input.mcqCorrectOptions ?? existing?.mcqCorrectOptions,
        mcqExplanation: input.mcqExplanation ?? existing?.mcqExplanation,
      });
      if (!mcqCheck.ok) {
        throw new BadRequestException(mcqCheck.error);
      }
      patch.questionFormat = mcqCheck.data.questionFormat;
      patch.mcqOptions = mcqCheck.data.mcqOptions;
      patch.mcqCorrectOptions = mcqCheck.data.mcqCorrectOptions;
      patch.mcqExplanation = mcqCheck.data.mcqExplanation;
    }
    if (typeof input.questionText === "string" && input.questionText.trim().length >= 6) {
      patch.questionText = input.questionText.trim().slice(0, 1500);
    }
    if (typeof input.roleGroup === "string" && input.roleGroup.trim()) {
      patch.roleGroup = input.roleGroup.trim().slice(0, 120);
    }
    if (typeof input.intent === "string") patch.intent = input.intent.trim().slice(0, 500);
    if (typeof input.answerFramework === "string") patch.answerFramework = input.answerFramework.trim().slice(0, 800);
    if (input.rubric && typeof input.rubric === "object") patch.rubric = input.rubric;
    if (typeof input.level === "string" && ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(input.level.toUpperCase())) {
      patch.level = input.level.toUpperCase();
    }
    if (typeof input.questionType === "string" && ["DOMAIN", "BEHAVIORAL", "CASE", "ROLEPLAY", "CULTURE"].includes(input.questionType.toUpperCase())) {
      patch.questionType = input.questionType.toUpperCase();
    }
    if (input.domainId !== undefined) {
      patch.domainId = typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId) ? input.domainId : null;
    }
    if (input.subdomainId !== undefined) {
      patch.subdomainId = typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId) ? input.subdomainId : null;
    }
    if (input.testId !== undefined) {
      patch.testId = typeof input.testId === "string" && /^[a-z0-9-]{36}$/i.test(input.testId) ? input.testId : null;
    }
    if (typeof input.moderationStatus === "string" && ["APPROVED", "PENDING_REVIEW", "QUARANTINED", "REJECTED"].includes(input.moderationStatus.toUpperCase())) {
      patch.moderationStatus = input.moderationStatus.toUpperCase();
    }
    if (input.isActive !== undefined) patch.isActive = Boolean(input.isActive);
    const updated = await this.db.write("interview_questions", patch, { id });
    await recordAdminAudit(this.db, admin.id, "AI_QUESTION_UPDATE", "INTERVIEW_QUESTION", id);
    invalidateInterviewBankCaches();
    return updated;
  }

  @Delete("ai-questions/:id") async deleteAdminAiQuestion(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(id);
    await this.db.write("interview_questions", { isActive: false }, { id });
    await recordAdminAudit(this.db, admin.id, "AI_QUESTION_DISABLE", "INTERVIEW_QUESTION", id);
    invalidateInterviewBankCaches();
    return { ok: true };
  }

  // =========================================================================
  // ADMIN TEST ATTEMPTS HISTORY & SUBMISSION REVIEW (REQ-02)
  // =========================================================================

  @Get("ai-test-attempts") async listAdminAiTestAttempts(
    @Req() request: Request,
    @Query("testId") testId = "",
    @Query("result") result = "",
    @Query("q") q = "",
  ) {
    await requireAdminActor(this.db, request, false, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);

    const rows = await this.db
      .all(
        `SELECT s.id, s.user_id, s.test_id, s.role_title, s.industry, s.level,
                s.status, s.overall_score, s.created_at, s.updated_at, s.expires_at,
                u.email, u.username, u.star_tier, u.verification_status,
                p.full_name,
                t.title AS test_title, t.pass_score AS test_pass_score, t.test_format AS test_format,
                (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id) AS total_turns,
                (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id AND it.score IS NOT NULL) AS answered_turns,
                (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id AND it.score >= 100) AS perfect_turns
         FROM interview_sessions s
         JOIN users u ON u.id=s.user_id
         LEFT JOIN user_profiles p ON p.user_id=u.id
         LEFT JOIN ai_practice_tests t ON t.id=s.test_id
         WHERE s.session_mode='TEST_MODE'
         ORDER BY s.created_at ASC
         LIMIT 500`,
      )
      .catch(() =>
        this.db.all(
          `SELECT s.id, s.user_id, s.test_id, s.role_title, s.industry, s.level,
                  s.status, s.overall_score, s.created_at, s.updated_at, s.expires_at,
                  u.email, u.username, u.star_tier, u.verification_status,
                  p.full_name,
                  t.title AS test_title, t.pass_score AS test_pass_score,
                  (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id) AS total_turns,
                  (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id AND it.score IS NOT NULL) AS answered_turns,
                  (SELECT COUNT(*) FROM interview_turns it WHERE it.session_id=s.id AND it.score >= 100) AS perfect_turns
           FROM interview_sessions s
           JOIN users u ON u.id=s.user_id
           LEFT JOIN user_profiles p ON p.user_id=u.id
           LEFT JOIN ai_practice_tests t ON t.id=s.test_id
           WHERE s.session_mode='TEST_MODE'
           ORDER BY s.created_at ASC
           LIMIT 500`,
        ),
      );

    // Compute chronological attempt number per (user_id, test_id)
    const attemptCounter = new Map<string, number>();
    const enriched = rows.map((r) => {
      const uid = String(r.user_id);
      const tid = String(r.test_id || r.role_title || "unknown");
      const key = `${uid}::${tid}`;
      const attemptNumber = (attemptCounter.get(key) || 0) + 1;
      attemptCounter.set(key, attemptNumber);

      const passScore = Math.max(30, Math.min(100, Number(r.test_pass_score || 70)));
      const score = r.overall_score !== null && r.overall_score !== undefined ? Number(r.overall_score) : null;
      const status = String(r.status || "IN_PROGRESS").toUpperCase();
      const passed = status === "COMPLETED" && score !== null && score >= passScore;
      const createdMs = Date.parse(String(r.created_at || "")) || 0;
      const updatedMs = Date.parse(String(r.updated_at || "")) || createdMs;
      const durationSeconds = createdMs && updatedMs >= createdMs ? Math.round((updatedMs - createdMs) / 1000) : 0;

      return {
        id: String(r.id),
        userId: uid,
        fullName: String(r.full_name || r.username || r.email || "Thành viên"),
        email: String(r.email || ""),
        username: String(r.username || ""),
        starTier: String(r.star_tier || "NONE"),
        verificationStatus: String(r.verification_status || "UNVERIFIED"),
        testId: r.test_id ? String(r.test_id) : null,
        testTitle: String(r.test_title || r.role_title || "Bài kiểm tra chuyên môn"),
        testFormat: normalizeTestFormat(r.test_format),
        level: String(r.level || "MID"),
        industry: String(r.industry || "TECH_PRODUCT"),
        attemptNumber,
        status,
        overallScore: score,
        passScore,
        passed,
        resultCode: status !== "COMPLETED" ? "IN_PROGRESS" : passed ? "PASS" : "FAIL",
        totalTurns: Number(r.total_turns || 0),
        answeredTurns: Number(r.answered_turns || 0),
        perfectTurns: Number(r.perfect_turns || 0),
        durationSeconds,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    // Apply optional filters
    const filterTestId = /^[a-z0-9-]{36}$/i.test(testId) ? testId : "";
    const filterResult = String(result || "").trim().toUpperCase();
    const filterSearch = String(q || "").trim().toLowerCase();

    const filtered = enriched.filter((item) => {
      if (filterTestId && item.testId !== filterTestId) return false;
      if (filterResult && ["PASS", "FAIL", "IN_PROGRESS"].includes(filterResult) && item.resultCode !== filterResult) {
        return false;
      }
      if (filterSearch) {
        const hay = `${item.fullName} ${item.email} ${item.username} ${item.testTitle}`.toLowerCase();
        if (!hay.includes(filterSearch)) return false;
      }
      return true;
    });

    // Sort newest first for display
    filtered.sort((a, b) => Date.parse(String(b.createdAt || "")) - Date.parse(String(a.createdAt || "")));

    // Aggregate KPI summary & per-user leaderboard over filtered results
    const uniqueUsers = new Set<string>();
    let completedAttempts = 0;
    let passedAttempts = 0;
    let inProgressAttempts = 0;
    let scoreSum = 0;
    let scoredCount = 0;

    const userAgg = new Map<
      string,
      {
        userId: string;
        fullName: string;
        email: string;
        username: string;
        starTier: string;
        totalAttempts: number;
        completedAttempts: number;
        passedAttempts: number;
        testsAttempted: Set<string>;
        testsPassed: Set<string>;
        scoreSum: number;
        scoredCount: number;
        bestScore: number;
        lastAttemptAt: string;
      }
    >();

    for (const item of filtered) {
      uniqueUsers.add(item.userId);
      if (item.status === "COMPLETED") {
        completedAttempts++;
        if (item.passed) passedAttempts++;
        if (item.overallScore !== null) {
          scoreSum += item.overallScore;
          scoredCount++;
        }
      } else {
        inProgressAttempts++;
      }

      let u = userAgg.get(item.userId);
      if (!u) {
        u = {
          userId: item.userId,
          fullName: item.fullName,
          email: item.email,
          username: item.username,
          starTier: item.starTier,
          totalAttempts: 0,
          completedAttempts: 0,
          passedAttempts: 0,
          testsAttempted: new Set<string>(),
          testsPassed: new Set<string>(),
          scoreSum: 0,
          scoredCount: 0,
          bestScore: 0,
          lastAttemptAt: String(item.createdAt || ""),
        };
        userAgg.set(item.userId, u);
      }
      u.totalAttempts++;
      if (item.testId) u.testsAttempted.add(item.testId);
      if (item.status === "COMPLETED") {
        u.completedAttempts++;
        if (item.passed) {
          u.passedAttempts++;
          if (item.testId) u.testsPassed.add(item.testId);
        }
        if (item.overallScore !== null) {
          u.scoreSum += item.overallScore;
          u.scoredCount++;
          if (item.overallScore > u.bestScore) u.bestScore = item.overallScore;
        }
      }
      if (Date.parse(String(item.createdAt || "")) > Date.parse(u.lastAttemptAt || "")) {
        u.lastAttemptAt = String(item.createdAt || "");
      }
    }

    const userLeaderboard = [...userAgg.values()]
      .map((u) => ({
        userId: u.userId,
        fullName: u.fullName,
        email: u.email,
        username: u.username,
        starTier: u.starTier,
        totalAttempts: u.totalAttempts,
        completedAttempts: u.completedAttempts,
        passedAttempts: u.passedAttempts,
        distinctTestsAttempted: u.testsAttempted.size,
        distinctTestsPassed: u.testsPassed.size,
        avgScore: u.scoredCount > 0 ? Math.round((u.scoreSum / u.scoredCount) * 10) / 10 : 0,
        bestScore: u.bestScore,
        lastAttemptAt: u.lastAttemptAt,
      }))
      .sort(
        (a, b) =>
          b.distinctTestsPassed - a.distinctTestsPassed ||
          b.avgScore - a.avgScore ||
          b.totalAttempts - a.totalAttempts,
      );

    return {
      summary: {
        totalAttempts: filtered.length,
        completedAttempts,
        inProgressAttempts,
        passedAttempts,
        uniqueUsers: uniqueUsers.size,
        avgScore: scoredCount > 0 ? Math.round((scoreSum / scoredCount) * 10) / 10 : 0,
        passRatePct:
          completedAttempts > 0
            ? Math.round((passedAttempts / completedAttempts) * 1000) / 10
            : 0,
      },
      items: filtered.slice(0, 200),
      userLeaderboard,
    };
  }

  @Get("ai-test-attempts/:sessionId") async getAdminAiTestAttemptDetail(
    @Req() request: Request,
    @Param("sessionId") sessionId: string,
  ) {
    await requireAdminActor(this.db, request, false, ["AI_CONTENT_MANAGE", "EDU_MANAGE"]);
    validAdminId(sessionId);

    const sessionRow = await this.db.one(
      `SELECT s.*,
              u.email, u.username, u.star_tier, u.verification_status,
              p.full_name,
              t.title AS test_title, t.pass_score AS test_pass_score
       FROM interview_sessions s
       JOIN users u ON u.id=s.user_id
       LEFT JOIN user_profiles p ON p.user_id=u.id
       LEFT JOIN ai_practice_tests t ON t.id=s.test_id
       WHERE s.id=? LIMIT 1`,
      [sessionId],
    );
    if (!sessionRow) {
      throw new BadRequestException("Không tìm thấy bài làm kiểm tra này.");
    }
    const turnsRaw = await this.db.all(
      `SELECT * FROM interview_turns WHERE session_id=? ORDER BY turn_order ASC`,
      [sessionId],
    );

    const mappedSession = this.db.map("interview_sessions", sessionRow);
    const passScore = Math.max(30, Math.min(100, Number(sessionRow.test_pass_score || 70)));
    const overallScore =
      mappedSession.overallScore !== null && mappedSession.overallScore !== undefined
        ? Number(mappedSession.overallScore)
        : null;
    const passed =
      String(mappedSession.status || "").toUpperCase() === "COMPLETED" &&
      overallScore !== null &&
      overallScore >= passScore;

    return {
      session: {
        ...mappedSession,
        fullName: String(sessionRow.full_name || sessionRow.username || sessionRow.email || "Thành viên"),
        email: String(sessionRow.email || ""),
        username: String(sessionRow.username || ""),
        starTier: String(sessionRow.star_tier || "NONE"),
        testTitle: String(sessionRow.test_title || mappedSession.roleTitle || "Bài kiểm tra chuyên môn"),
        passScore,
        passed,
      },
      turns: turnsRaw.map((r) => this.db.map("interview_turns", r)),
    };
  }

  /**
   * Admin 1-Click Batch Pre-Warm: synthesizes top active bank questions into persistent disk cache
   * so learners experience < 50ms TTFA & $0 repeated API costs.
   */
  @Post("tts/prewarm") async prewarmTtsCache(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONFIG", "AI_CONTENT_MANAGE"]);
    const limit = Math.max(3, Math.min(30, Math.round(Number(input.limit || 12))));
    const voice = "male";
    const rows = await this.db.all(
      `SELECT id, question_text AS questionText
       FROM interview_questions
       WHERE is_active=1 AND COALESCE(moderation_status,'APPROVED')='APPROVED'
       ORDER BY FIELD(level,'MID','JUNIOR','FRESHER','SENIOR','MANAGER'), id ASC
       LIMIT ?`,
      [limit],
    );
    const allChunks: string[] = [];
    for (const r of rows) {
      const text = String(r.questionText || "").replace(/\s+/g, " ").trim().slice(0, 700);
      if (text.length >= 6) {
        allChunks.push(text);
      }
    }
    const startedAt = Date.now();
    let cacheHits = 0;
    let newlySynthesized = 0;
    let failed = 0;

    // Warm in bounded waves of 8 chunks to stay respectful of provider rate limits
    for (let i = 0; i < allChunks.length; i += 8) {
      const wave = allChunks.slice(i, i + 8);
      const res = await synthesizeInterviewSpeechBatch({
        texts: wave,
        voice,
        speed: 1.0,
        concurrency: 2,
      });
      for (const item of res.chunks) {
        if (!item.result) failed++;
        else if (item.result.cacheHit) cacheHits++;
        else newlySynthesized++;
      }
    }

    await recordAdminAudit(this.db, admin.id, "TTS_CACHE_PREWARM", "SYSTEM", `questions:${rows.length}`);
    return {
      ok: true,
      questionsWarmed: rows.length,
      chunksTotal: allChunks.length,
      cacheHits,
      newlySynthesized,
      failed,
      totalLatencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  // =========================================================================
  // SECRET VAULT (2FA KEY ROTATION / REVOCATION), MAIL (SMTP/RESEND) & GOOGLE OAUTH
  // =========================================================================

  @Get("security/vault") async getSecurityVault(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request, false, ["AI_CONFIG", "SYSTEM_SETTINGS"]);
    await Promise.all([
      hydrateAiConfigFromDb(this.db),
      hydrateLangfuseConfigFromDb(this.db),
    ]);
    const [aiCfg, lfCfg, mailCfg, googleCfg, auditRows] = await Promise.all([
      Promise.resolve(getPublicAiConfig()),
      Promise.resolve(getPublicLangfuseConfig()),
      getPublicMailConfig(this.db),
      getPublicGoogleOAuthConfig(this.db),
      this.db
        .all(
          `SELECT a.id, a.action, a.target_type AS targetType, a.target_id AS targetId,
                  a.created_at AS createdAt, u.email AS actorEmail, u.username AS actorHandle
           FROM admin_audit_log a
           LEFT JOIN users u ON u.id = a.actor_id
           WHERE a.action LIKE 'VAULT_%' OR a.action LIKE 'AI_CONFIG_%' OR a.action LIKE 'LANGFUSE_%'
                 OR a.action LIKE 'MAIL_%' OR a.action LIKE 'GOOGLE_OAUTH_%' OR a.action LIKE 'TTS_%'
           ORDER BY a.created_at DESC LIMIT 20`,
        )
        .catch(() => []),
    ]);

    return {
      encryption: "AES-256-GCM",
      adminEmailMasked: String(admin.email || "").replace(/(^..).*(@.*$)/, "$1***$2"),
      twoFactorAvailable: mailCfg.configured,
      ai: {
        ...aiCfg,
        maskedOpenAiKey: "",
        maskedGeminiKey: "",
      },
      langfuse: {
        ...lfCfg,
        publicKeyMasked: "",
        secretKeyMasked: "",
      },
      mail: {
        ...mailCfg,
        smtpPassMasked: "",
        resendKeyMasked: "",
      },
      googleOAuth: {
        ...googleCfg,
        clientSecretMasked: "",
      },
      auditLog: auditRows,
    };
  }

  @Post("security/2fa/request") async requestAdmin2faOtp(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONFIG", "SYSTEM_SETTINGS"]);
    const adminEmail = String(admin.email || "").trim().toLowerCase();
    if (!adminEmail || !adminEmail.includes("@")) {
      throw new BadRequestException("Tài khoản Admin chưa có địa chỉ email hợp lệ để nhận mã 2FA.");
    }
    const res = await issueEmailOtp(this.db, {
      email: adminEmail,
      purpose: "ADMIN_2FA",
      userId: String(admin.id),
      ipAddress: extractClientIp(request),
    });
    await recordAdminAudit(this.db, admin.id, "VAULT_2FA_OTP_SENT", "SYSTEM", res.maskedEmail);
    return {
      ...res,
      message: `Đã gửi mã xác thực 2FA (6 số) tới ${res.maskedEmail}.`,
    };
  }

  @Post("security/vault/rotate") async rotateVaultKey(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONFIG", "SYSTEM_SETTINGS"]);
    const target = String(input.target || "").trim().toLowerCase();
    if (!["openai", "gemini", "langfuse", "google_oauth", "mail"].includes(target)) {
      throw new BadRequestException("Khóa mục tiêu không hợp lệ.");
    }

    const mailResolved = await resolveMailConfig(this.db);
    // Require 2FA email OTP for rotating AI/OAuth secrets whenever real Mailer is already configured.
    // (Configuring mail itself is allowed without 2FA so admin is never locked out of fixing SMTP.)
    const require2fa = mailResolved.provider !== "none" && target !== "mail";
    if (require2fa || (typeof input.otpCode === "string" && input.otpCode.trim())) {
      await verifyAndConsumeEmailOtp(this.db, {
        email: String(admin.email || ""),
        purpose: "ADMIN_2FA",
        code: input.otpCode,
      });
    }

    if (target === "openai") {
      const secret = String(input.secretValue || "").trim();
      if (!secret) throw new BadRequestException("Vui lòng nhập OpenAI API Key mới.");
      await hydrateAiConfigFromDb(this.db);
      saveRuntimeAiConfig({ openaiApiKey: secret });
      await persistAiConfigToDb(this.db, admin.id);
      await recordAdminAudit(this.db, admin.id, "VAULT_ROTATE_OPENAI_KEY", "SECRET_VAULT", "openai");
    } else if (target === "gemini") {
      const secret = String(input.secretValue || "").trim();
      if (!secret) throw new BadRequestException("Vui lòng nhập Google Gemini API Key mới.");
      await hydrateAiConfigFromDb(this.db);
      saveRuntimeAiConfig({ geminiApiKey: secret });
      await persistAiConfigToDb(this.db, admin.id);
      await recordAdminAudit(this.db, admin.id, "VAULT_ROTATE_GEMINI_KEY", "SECRET_VAULT", "gemini");
    } else if (target === "langfuse") {
      await updateLangfuseConfig(
        this.db,
        {
          publicKey: typeof input.publicKey === "string" ? input.publicKey : undefined,
          secretKey: typeof input.secretValue === "string" ? input.secretValue : undefined,
          baseUrl: typeof input.baseUrl === "string" ? input.baseUrl : undefined,
          enabled: input.enabled !== undefined ? Boolean(input.enabled) : undefined,
        },
        admin.id,
      );
      await recordAdminAudit(this.db, admin.id, "VAULT_ROTATE_LANGFUSE_KEY", "SECRET_VAULT", "langfuse");
    } else if (target === "google_oauth") {
      await saveGoogleOAuthConfig(
        this.db,
        {
          enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
          clientId: typeof input.clientId === "string" ? input.clientId : undefined,
          clientSecret: typeof input.secretValue === "string" ? input.secretValue : undefined,
        },
        admin.id,
      );
      await recordAdminAudit(this.db, admin.id, "GOOGLE_OAUTH_CONFIG_UPDATE", "SECRET_VAULT", "google_oauth");
    } else if (target === "mail") {
      await saveMailSettingsToDb(
        this.db,
        {
          provider: input.provider,
          fromName: input.fromName,
          fromEmail: input.fromEmail,
          smtpHost: input.smtpHost,
          smtpPort: input.smtpPort !== undefined ? Number(input.smtpPort) : undefined,
          smtpSecure: input.smtpSecure !== undefined ? Boolean(input.smtpSecure) : undefined,
          smtpUser: input.smtpUser,
          smtpPass: typeof input.smtpPass === "string" ? input.smtpPass : undefined,
          resendApiKey: typeof input.resendApiKey === "string" ? input.resendApiKey : undefined,
        },
        admin.id,
      );
      await recordAdminAudit(this.db, admin.id, "MAIL_CONFIG_UPDATE", "SECRET_VAULT", "mail");
    }

    return { ok: true, vault: await this.getSecurityVault(request) };
  }

  @Post("security/vault/revoke") async revokeVaultKey(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONFIG", "SYSTEM_SETTINGS"]);
    const target = String(input.target || "").trim().toLowerCase();
    if (!["openai", "gemini", "langfuse", "google_oauth", "smtp", "resend"].includes(target)) {
      throw new BadRequestException("Khóa mục tiêu không hợp lệ.");
    }
    const mailResolved = await resolveMailConfig(this.db);
    if (mailResolved.provider !== "none" && !["smtp", "resend"].includes(target)) {
      await verifyAndConsumeEmailOtp(this.db, {
        email: String(admin.email || ""),
        purpose: "ADMIN_2FA",
        code: input.otpCode,
      });
    }

    if (target === "openai") {
      await hydrateAiConfigFromDb(this.db);
      saveRuntimeAiConfig({ clearOpenAiKey: true });
      await persistAiConfigToDb(this.db, admin.id);
    } else if (target === "gemini") {
      await hydrateAiConfigFromDb(this.db);
      saveRuntimeAiConfig({ clearGeminiKey: true });
      await persistAiConfigToDb(this.db, admin.id);
    } else if (target === "langfuse") {
      await updateLangfuseConfig(this.db, { clearSecretKey: true, enabled: false }, admin.id);
    } else if (target === "google_oauth") {
      await saveGoogleOAuthConfig(this.db, { clearClientSecret: true, enabled: false }, admin.id);
    } else if (target === "smtp") {
      await saveMailSettingsToDb(this.db, { clearSmtpPass: true }, admin.id);
    } else if (target === "resend") {
      await saveMailSettingsToDb(this.db, { clearResendKey: true }, admin.id);
    }
    await recordAdminAudit(this.db, admin.id, `VAULT_REVOKE_${target.toUpperCase()}`, "SECRET_VAULT", target);
    return { ok: true, vault: await this.getSecurityVault(request) };
  }

  @Post("security/vault/test-all") async testAllVaultConnections(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request, true, ["AI_CONFIG", "SYSTEM_SETTINGS"]);
    await hydrateAiConfigFromDb(this.db);
    const [aiResult, mailCfg, googleCfg] = await Promise.all([
      testActiveAiConnection("fast").catch((e) => ({
        ok: false,
        message: e instanceof Error ? e.message : "AI chưa sẵn sàng",
      })),
      getPublicMailConfig(this.db),
      getPublicGoogleOAuthConfig(this.db),
    ]);
    await recordAdminAudit(this.db, admin.id, "VAULT_TEST_ALL", "SECRET_VAULT", "all");
    return {
      ok: true,
      ai: aiResult,
      mail: { configured: mailCfg.configured, provider: mailCfg.activeProvider },
      googleOAuth: { configured: googleCfg.configured, callbackUrl: googleCfg.callbackUrl },
    };
  }

  @Get("mail-config") async adminGetMailConfig(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const cfg = await getPublicMailConfig(this.db);
    return { ...cfg, smtpPassMasked: "", resendKeyMasked: "" };
  }

  @Put("mail-config") async adminSaveMailConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const saved = await saveMailSettingsToDb(
      this.db,
      {
        provider: input.provider,
        fromName: input.fromName,
        fromEmail: input.fromEmail,
        smtpHost: input.smtpHost,
        smtpPort: input.smtpPort !== undefined ? Number(input.smtpPort) : undefined,
        smtpSecure: input.smtpSecure !== undefined ? Boolean(input.smtpSecure) : undefined,
        smtpUser: input.smtpUser,
        smtpPass: typeof input.smtpPass === "string" ? input.smtpPass : undefined,
        clearSmtpPass: Boolean(input.clearSmtpPass),
        resendApiKey: typeof input.resendApiKey === "string" ? input.resendApiKey : undefined,
        clearResendKey: Boolean(input.clearResendKey),
      },
      admin.id,
    );
    await recordAdminAudit(this.db, admin.id, "MAIL_CONFIG_UPDATE", "SYSTEM", saved.activeProvider);
    return saved;
  }

  @Post("mail-config/test") async adminTestMail(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const recipient = String(input.to || admin.email || "").trim().toLowerCase();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      throw new BadRequestException("Vui lòng nhập email người nhận thử nghiệm hợp lệ.");
    }
    const rendered = renderHmbLifeEmailHtml({
      eyebrow: "Kiểm tra kết nối SMTP / Email",
      heading: "Kết nối dịch vụ Email HMB Life hoạt động ổn định",
      intro: `Email thử nghiệm này xác nhận hệ thống HMB Life có thể gửi mã OTP 6 số, thông báo tuyển dụng và xác thực tên miền doanh nghiệp tới hộp thư của bạn.`,
      otpCode: "886622",
      expiryMinutes: 10,
      footnote: "Đây là email kiểm tra kỹ thuật được khởi tạo từ Bảng quản trị HMB Life.",
    });
    const result = await sendRealEmail(this.db, {
      to: recipient,
      subject: "[HMB Life] Email kiểm tra kết nối SMTP/OTP thành công",
      html: rendered.html,
      text: rendered.text,
      template: "ADMIN_MAIL_TEST",
      meta: { adminId: admin.id },
    });
    await recordAdminAudit(
      this.db,
      admin.id,
      result.delivered ? "MAIL_TEST_OK" : "MAIL_TEST_FAIL",
      "SYSTEM",
      result.provider,
    );
    return result;
  }

  @Get("google-oauth") async adminGetGoogleOAuth(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const cfg = await getPublicGoogleOAuthConfig(this.db);
    return { ...cfg, clientSecretMasked: "" };
  }

  @Put("google-oauth") async adminSaveGoogleOAuth(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["SYSTEM_SETTINGS", "AI_CONFIG"]);
    const saved = await saveGoogleOAuthConfig(
      this.db,
      {
        enabled: input.enabled !== undefined ? Boolean(input.enabled) : undefined,
        clientId: typeof input.clientId === "string" ? input.clientId : undefined,
        clientSecret: typeof input.clientSecret === "string" ? input.clientSecret : undefined,
        clearClientSecret: Boolean(input.clearClientSecret),
      },
      admin.id,
    );
    await recordAdminAudit(this.db, admin.id, "GOOGLE_OAUTH_CONFIG_UPDATE", "SYSTEM", "google");
    return saved;
  }
}
