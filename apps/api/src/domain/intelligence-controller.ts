import { createHash, randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { normalizeHandle } from "@talentflow/contracts";
import { Database, type Row } from "./database.js";
import {
  actor,
  bearerToken,
  companyAccess,
  companyRole,
  found,
  role,
  type Request,
} from "./access.js";
import { Identity } from "./identity.js";
import { cookies } from "./identity-controller.js";
import {
  assertSafeCrawlUrl,
  DailyQuotaLimiter,
  inspectPromptInjection,
  scrubPii,
  TtlCache,
} from "./ai-guardrails.js";
import {
  buildOnboardingSuggestedQuestions,
  buildSuggestedQuestions,
  chunkSections,
  contentHash,
  crawlCompanyWebsite,
  htmlToCleanSections,
  jaroWinkler,
  parseInternalDocumentSections,
  retrieveCompanyKnowledge,
  retrieveInternalOnboardingKnowledge,
  stripDiacritics,
  stripLegalAffixes,
  syncCompanyInternalFacts,
  TRUST_TIER_LABELS,
  type KnowledgeTopic,
  type KnowledgeTrustTier,
  type RetrievedChunk,
} from "./knowledge-pipeline.js";
import {
  getPublicAiConfig,
  getPublicVoiceCapabilities,
  hydrateAiConfigFromDb,
  persistAiConfigToDb,
  runCompanyQaAgent,
  saveRuntimeAiConfig,
  synthesizeInterviewSpeech,
  testActiveAiConnection,
  transcribeInterviewAudio,
} from "./ai-gateway.js";
import {
  analyzeVoiceDelivery,
  buildSttIndustryPrompt,
  detectWhisperHallucination,
  MAX_VOICE_DURATION_SEC,
  validateAudioPayload,
  type VoiceMetrics,
} from "./voice-analytics.js";
import {
  INTERVIEW_INDUSTRIES,
  INTERVIEW_LEVELS,
  QUESTION_TYPES,
  type InterviewIndustryCode,
  type InterviewLevelCode,
} from "./interview-taxonomy.js";
import {
  buildHrInterviewKit,
  inferIndustryCode,
  normalizeLevelCode,
  runEduMicroLessonAgent,
  runInterviewEvaluatorAgent,
  runInterviewPrepAgent,
  runOnboardingCoachAgent,
  type RubricSpec,
} from "./interview-agents.js";

import {
  computeNextNodeState,
  explainHighlightedSnippet,
  generateCustomStudyDeck,
  generateDigDeeperAnswer,
  generateWeakSpotDrill,
  gradeQuizWithBreakdown,
  peekHighlightStreamCache,
  streamHighlightedSnippet,
  synthesizeCourseStudio,
  type CourseStudioModel,
  type EduQuizItem,
  type HighlightAskAction,
  type LearningNodeState,
  type NodeProgressAction,
  type StudyDeckSourceInput,
} from "./edu-studio.js";
import {
  computeCacheKey,
  getCachedAiResponse,
  getCourseEmbeddingSummary,
  indexCourseSlideEmbeddings,
  normalizeCacheText,
  setCachedAiResponse,
} from "./ai-cache.js";
import {
  consumeStudyStorageQuota,
  isStudyAssetOwnedBy,
  resolveSafeStudyAssetFile,
} from "./study-visual-assets.js";
import { hasAdminPermission, requireAdminPermission } from "./rbac.js";
import { extractClientIp } from "./security.js";
import { consumePersistentAiQuota } from "./monetization.js";
import {
  extractStudyFileSource,
  extractStudyUrlSource,
  MAX_STUDY_FILE_BYTES,
} from "./study-source-extractor.js";
import { evaluateContentSafety } from "./content-safety.js";

const qaQuota = new DailyQuotaLimiter(30);
const briefQuota = new DailyQuotaLimiter(10);
const mockEvalQuota = new DailyQuotaLimiter(25);
const onboardingQuota = new DailyQuotaLimiter(30);
const voiceSttQuota = new DailyQuotaLimiter(30);
const voiceTtsQuota = new DailyQuotaLimiter(60);
const eduAiQuota = new DailyQuotaLimiter(60);
const studyDeckQuota = new DailyQuotaLimiter(10);
const studySourceExtractQuota = new DailyQuotaLimiter(50);
const qaCache = new TtlCache<Row>(6 * 60 * 60 * 1000, 800);
const weakDrillCache = new TtlCache<{ userId: string; courseId: string; questions: EduQuizItem[] }>(
  2 * 60 * 60 * 1000,
  300,
);

@Controller("api/v1")
export class IntelligenceController {
  constructor(@Inject(Database) private readonly db: Database) {}

  private async optionalActor(request: Request): Promise<Row | null> {
    const token = bearerToken(request) || cookies(request).access_token || "";
    if (!token) return null;
    try {
      const secret = process.env.AUTH_SECRET || "";
      if (secret.length < 32) return null;
      return await new Identity(this.db, secret).current(token);
    } catch {
      return null;
    }
  }

  private async companyKnowledgeVersion(companyId: string): Promise<string> {
    const row = await this.db.one(
      `SELECT COUNT(*) AS cnt, MAX(crawled_at) AS latest
       FROM company_knowledge_chunks
       WHERE company_id=? AND status='ACTIVE' AND visibility='PUBLIC'`,
      [companyId],
    );
    return `${row?.cnt || 0}:${row?.latest || "none"}`;
  }

  @Get("companies/:id/intelligence") async companyIntelligence(
    @Param("id") companyId: string,
  ) {
    const company = await found(this.db, "companies", { id: companyId });
    await syncCompanyInternalFacts(this.db, company, false);

    const [chunks, reportStats] = await Promise.all([
      this.db.records(
        "company_knowledge_chunks",
        "company_id=? AND status='ACTIVE' AND visibility='PUBLIC'",
        [companyId],
        "ORDER BY crawled_at DESC LIMIT 30",
      ),
      this.db.one(
        `SELECT COUNT(*) AS total,
                ROUND(AVG(rounds_count), 1) AS avg_rounds,
                ROUND(AVG(difficulty), 1) AS avg_difficulty,
                ROUND(AVG(response_days), 0) AS avg_response_days
         FROM company_interview_reports
         WHERE company_id=? AND moderation_status='APPROVED'`,
        [companyId],
      ),
    ]);

    const topics = [...new Set(chunks.map((c) => String(c.topic)))];
    const trustBreakdown: Record<string, number> = {};
    for (const c of chunks) {
      const tier = String(c.trustTier || "OFFICIAL");
      trustBreakdown[tier] = (trustBreakdown[tier] || 0) + 1;
    }

    return {
      companyId,
      companyName: company.name,
      industry: company.industry || null,
      isVerified: Boolean(company.isVerified),
      chunkCount: chunks.length,
      lastUpdatedAt: chunks[0]?.crawledAt || null,
      topics,
      trustBreakdown,
      interviewStats: {
        reportCount: Number(reportStats?.total || 0),
        avgRounds: reportStats?.avg_rounds ? Number(reportStats.avg_rounds) : null,
        avgDifficulty: reportStats?.avg_difficulty ? Number(reportStats.avg_difficulty) : null,
        avgResponseDays: reportStats?.avg_response_days
          ? Number(reportStats.avg_response_days)
          : null,
      },
      suggestedQuestions: buildSuggestedQuestions(company, topics),
      highlights: chunks.slice(0, 5).map((c) => {
        const tier = (c.trustTier || "OFFICIAL") as KnowledgeTrustTier;
        return {
          id: c.id,
          topic: c.topic,
          trustTier: tier,
          trustTierLabel: TRUST_TIER_LABELS[tier] || "Thông tin công ty",
          title: c.title,
          content: c.content,
          sourceUrl: c.sourceUrl,
          crawledAt: c.crawledAt,
        };
      }),
    };
  }

  @Post("companies/:id/ask") async askCompanyRag(
    @Req() request: Request,
    @Param("id") companyId: string,
    @Body() input: Row,
  ) {
    const viewer = await actor(this.db, request, true);
    const company = await found(this.db, "companies", { id: companyId });
    const question =
      typeof input.question === "string" ? input.question.trim() : "";
    const mode = input.mode === "BRIEF_3MIN" ? "BRIEF_3MIN" : "QA";
    if (!question || question.length < 2 || question.length > 500) {
      throw new BadRequestException("Câu hỏi cần từ 2 đến 500 ký tự.");
    }

    // Layer 1 Guardrail: Daily per-user quota
    const quota = qaQuota.consume(String(viewer.id));
    if (!quota.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn 30 lượt hỏi đáp hôm nay. Vui lòng thử lại vào ngày mai.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    await syncCompanyInternalFacts(this.db, company, false);

    // Layer 5 Guardrail: Multi-layer Persistent Exact + Semantic Cache keyed by company + version + question
    const version = await this.companyKnowledgeVersion(companyId);
    const normQuestion = normalizeCacheText(question);
    const cacheKey = computeCacheKey(["COMPANY_QA", companyId, version, mode, normQuestion]);
    const persistentHit = await getCachedAiResponse<Row>(this.db, {
      cacheKey,
      taskType: "COMPANY_QA",
      scopeKey: `company:${companyId}:v${version}:${mode}`,
      semanticQuery: normQuestion.length >= 10 ? normQuestion : undefined,
      semanticThreshold: 0.94,
    });
    if (persistentHit?.responseJson) {
      return { ...persistentHit.responseJson, cacheHit: true, cacheLayer: persistentHit.layer };
    }
    const cached = qaCache.get(cacheKey);
    if (cached) {
      return { ...cached, cacheHit: true };
    }

    // Persistent DB quota checked only on cache miss (0-cost cache hits never burn quota)
    await consumePersistentAiQuota(this.db, viewer, "companyQaDaily");

    // Layer 2 Guardrail: Hard PUBLIC ACL retrieval + Abstain Gate
    const allPublic = await this.db.records(
      "company_knowledge_chunks",
      "company_id=? AND status='ACTIVE' AND visibility='PUBLIC'",
      [companyId],
      "ORDER BY crawled_at DESC LIMIT 80",
    );
    const availableTopics = [...new Set(allPublic.map((c) => String(c.topic)))];

    const retrieval = await retrieveCompanyKnowledge(this.db, company, question, {
      allowInternal: false,
      topK: 4,
    });

    const agentRes = await runCompanyQaAgent({
      db: this.db,
      userId: viewer?.id || null,
      companyId,
      companyName: String(company.name),
      industry: String(company.industry || ""),
      mode,
      question,
      chunks: retrieval.chunks,
      abstain: retrieval.abstain,
      abstainReason: retrieval.reason,
      availableTopics,
    });

    const response = {
      answer: agentRes.output.answer,
      grounded: !agentRes.output.abstained,
      abstained: agentRes.output.abstained,
      keyPoints: agentRes.output.keyPoints,
      questionsToAskInterviewer: agentRes.output.questionsToAskInterviewer,
      missingInfoNote: agentRes.output.missingInfoNote,
      evalLogId: agentRes.evalLogId,
      cacheHit: false,
      citations: retrieval.chunks.map((c) => ({
        id: c.id,
        sourceId: c.sourceId,
        title: c.title,
        topic: c.topic,
        trustTier: c.trustTier,
        trustTierLabel: TRUST_TIER_LABELS[c.trustTier],
        sourceUrl: c.sourceUrl || `/company/${companyId}`,
        crawledAt: c.crawledAt,
      })),
    };

    if (!agentRes.guardrailFlags.some((f) => f.startsWith("INJECTION_"))) {
      qaCache.set(cacheKey, response);
      await setCachedAiResponse(this.db, {
        cacheKey,
        taskType: "COMPANY_QA",
        scopeKey: `company:${companyId}:v${version}:${mode}`,
        provider: agentRes.provider,
        model: agentRes.model,
        queryText: normQuestion,
        responseJson: response,
        tokensIn: 650,
        tokensOut: 350,
        ttlSeconds: 24 * 3600,
        enableSemantic: true,
      });
    }
    return response;
  }

  @Get("companies/:id/brief") async companyBrief(
    @Req() request: Request,
    @Param("id") companyId: string,
  ) {
    const company = await found(this.db, "companies", { id: companyId });
    const viewer = await this.optionalActor(request);
    await syncCompanyInternalFacts(this.db, company, false);

    const version = await this.companyKnowledgeVersion(companyId);
    const cacheKey = `${companyId}:${version}:BRIEF_3MIN`;
    const cached = qaCache.get(cacheKey);
    if (cached) return { ...cached, cacheHit: true };

    const briefQuotaKey = viewer ? `u:${viewer.id}` : `ip:${extractClientIp(request)}`;
    const briefLim = briefQuota.consume(briefQuotaKey);
    if (!briefLim.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn tạo bản tóm tắt doanh nghiệp hôm nay. Vui lòng thử lại sau.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (viewer) {
      await consumePersistentAiQuota(this.db, viewer, "companyQaDaily");
    }

    const allPublic = await this.db.records(
      "company_knowledge_chunks",
      "company_id=? AND status='ACTIVE' AND visibility='PUBLIC'",
      [companyId],
      "ORDER BY crawled_at DESC LIMIT 60",
    );

    // Pick up to 1 freshest chunk per high-value topic so the 3-minute brief covers every angle
    const topicOrder = [
      "OVERVIEW",
      "PRODUCTS",
      "HIRING",
      "COMPENSATION",
      "INTERVIEW_PROCESS",
      "CULTURE",
    ];
    const picked: RetrievedChunk[] = [];
    const usedIds = new Set<string>();
    for (const t of topicOrder) {
      const hit = allPublic.find((c) => c.topic === t && !usedIds.has(c.id));
      if (hit) {
        usedIds.add(hit.id);
        picked.push({
          ...hit,
          sourceId: `S${picked.length + 1}`,
          rrfScore: 1,
          relevanceScore: 1,
          trustTier: (hit.trustTier || "OFFICIAL") as KnowledgeTrustTier,
          visibility: "PUBLIC",
        });
      }
      if (picked.length >= 5) break;
    }

    const agentRes = await runCompanyQaAgent({
      db: this.db,
      userId: viewer?.id || null,
      companyId,
      companyName: String(company.name),
      industry: String(company.industry || ""),
      mode: "BRIEF_3MIN",
      question: `Tóm tắt 3 phút những điều quan trọng nhất cần biết trước khi phỏng vấn vào ${company.name}.`,
      chunks: picked,
      abstain: picked.length === 0,
      abstainReason: picked.length === 0 ? "NO_ACTIVE_CHUNKS" : undefined,
      availableTopics: [...new Set(allPublic.map((c) => String(c.topic)))],
    });

    const response = {
      companyId,
      companyName: company.name,
      industry: company.industry || null,
      abstained: agentRes.output.abstained,
      summary: agentRes.output.answer,
      keyPoints: agentRes.output.keyPoints,
      questionsToAskInterviewer: agentRes.output.questionsToAskInterviewer,
      evalLogId: agentRes.evalLogId,
      cacheHit: false,
      citations: picked.map((c) => ({
        id: c.id,
        sourceId: c.sourceId,
        title: c.title,
        topic: c.topic,
        trustTier: c.trustTier,
        trustTierLabel: TRUST_TIER_LABELS[c.trustTier],
        sourceUrl: c.sourceUrl || `/company/${companyId}`,
        crawledAt: c.crawledAt,
      })),
    };

    qaCache.set(cacheKey, response);
    return response;
  }

  @Get("companies/:id/interview-reports") async listCompanyInterviewReports(
    @Param("id") companyId: string,
  ) {
    await found(this.db, "companies", { id: companyId });
    const rows = await this.db.records(
      "company_interview_reports",
      "company_id=? AND moderation_status='APPROVED'",
      [companyId],
      "ORDER BY created_at DESC LIMIT 30",
    );
    return rows.map((r) => ({
      id: r.id,
      roleTitle: r.roleTitle,
      industry: r.industry,
      level: r.level,
      roundsCount: r.roundsCount,
      difficulty: r.difficulty,
      responseDays: r.responseDays,
      outcome: r.outcome,
      processSummary: r.processSummary,
      sampleQuestions: Array.isArray(r.sampleQuestions) ? r.sampleQuestions : [],
      tips: r.tips,
      createdAt: r.createdAt,
    }));
  }

  @Post("companies/:id/interview-reports") async submitInterviewReport(
    @Req() request: Request,
    @Param("id") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "companies", { id: companyId });

    const roleTitle = typeof input.roleTitle === "string" ? input.roleTitle.trim() : "";
    const processSummary =
      typeof input.processSummary === "string" ? input.processSummary.trim() : "";
    const tips = typeof input.tips === "string" ? input.tips.trim() : "";
    const level = ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(
      String(input.level || "").toUpperCase(),
    )
      ? String(input.level).toUpperCase()
      : "MID";
    const outcome = ["OFFER", "REJECTED", "PENDING", "UNKNOWN"].includes(
      String(input.outcome || "").toUpperCase(),
    )
      ? String(input.outcome).toUpperCase()
      : "UNKNOWN";
    const roundsCount = Math.max(1, Math.min(8, Math.round(Number(input.roundsCount || 2))));
    const difficulty = Math.max(1, Math.min(5, Math.round(Number(input.difficulty || 3))));
    const responseDays =
      input.responseDays != null && Number.isFinite(Number(input.responseDays))
        ? Math.max(0, Math.min(90, Math.round(Number(input.responseDays))))
        : null;
    const rawQuestions = Array.isArray(input.sampleQuestions)
      ? input.sampleQuestions
          .filter((q: unknown): q is string => typeof q === "string" && q.trim().length >= 5)
          .map((q) => scrubPii(q.trim()).scrubbed.slice(0, 260))
          .slice(0, 8)
      : [];

    if (!roleTitle || roleTitle.length > 160 || processSummary.length < 20 || processSummary.length > 2500) {
      throw new BadRequestException(
        "Vui lòng nhập tên vị trí và mô tả quy trình phỏng vấn (tối thiểu 20 ký tự).",
      );
    }

    const cleanSummary = scrubPii(processSummary).scrubbed;
    const cleanTips = tips ? scrubPii(tips).scrubbed.slice(0, 1200) : null;
    if (
      inspectPromptInjection(cleanSummary).detected ||
      (cleanTips && inspectPromptInjection(cleanTips).detected)
    ) {
      throw new BadRequestException("Nội dung chứa cú pháp không hợp lệ.");
    }

    const created = await this.db.write("company_interview_reports", {
      companyId,
      userId: user.id,
      roleTitle,
      industry: String(input.industry || "BUSINESS").slice(0, 64),
      level,
      roundsCount,
      difficulty,
      responseDays,
      outcome,
      processSummary: cleanSummary,
      sampleQuestions: rawQuestions,
      tips: cleanTips,
      moderationStatus: "PENDING",
    });

    return {
      ...created,
      message: "Cảm ơn bạn đã chia sẻ! Bài đóng góp đang chờ kiểm duyệt trước khi hiển thị công khai.",
    };
  }

  @Get("admin/interview-reports") async adminListInterviewReports(
    @Req() request: Request,
    @Query() query: Record<string, string>,
  ) {
    const admin = await actor(this.db, request);
    requireAdminPermission(admin, ["EDU_MANAGE", "MODERATION_REPORTS"]);
    const status = ["PENDING", "APPROVED", "REJECTED"].includes(
      String(query.status || "").toUpperCase(),
    )
      ? String(query.status).toUpperCase()
      : null;

    const rows = await this.db.all(
      `SELECT r.*, c.name AS company_name
       FROM company_interview_reports r
       JOIN companies c ON c.id = r.company_id
       ${status ? "WHERE r.moderation_status = ?" : ""}
       ORDER BY r.created_at DESC
       LIMIT 100`,
      status ? [status] : [],
    );
    return rows.map((r) => ({
      ...this.db.map("company_interview_reports", r),
      companyName: r.company_name,
    }));
  }

  @Patch("admin/interview-reports/:id") async adminModerateInterviewReport(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, ["EDU_MANAGE", "MODERATION_REPORTS"]);
    const report = await found(this.db, "company_interview_reports", { id });
    const company = await found(this.db, "companies", { id: report.companyId });
    const nextStatus = String(input.status || "").toUpperCase();
    if (!["APPROVED", "REJECTED"].includes(nextStatus)) {
      throw new BadRequestException("Trạng thái duyệt phải là APPROVED hoặc REJECTED.");
    }

    const updated = await this.db.transaction(async (db) => {
      const saved = await db.write(
        "company_interview_reports",
        {
          moderationStatus: nextStatus,
          moderatedBy: admin.id,
          moderatedAt: new Date().toISOString(),
        },
        { id },
      );

      if (nextStatus === "APPROVED") {
        const qs = Array.isArray(report.sampleQuestions)
          ? (report.sampleQuestions as string[])
          : [];
        const chunkContent = [
          `Vị trí ${report.roleTitle} (cấp bậc ${report.level}) tại ${company.name}: quy trình ${report.roundsCount} vòng, độ khó ${report.difficulty}/5${report.responseDays ? `, phản hồi sau khoảng ${report.responseDays} ngày` : ""}.`,
          report.processSummary,
          qs.length ? `Câu hỏi thường gặp: ${qs.join(" | ")}.` : "",
          report.tips ? `Lưu ý chuẩn bị: ${report.tips}` : "",
        ]
          .filter(Boolean)
          .join(" ");

        await db.run(
          `INSERT INTO company_knowledge_chunks
           (id, company_id, topic, title, content, source_url, content_hash, verified, visibility, trust_tier, status)
           VALUES (?, ?, 'INTERVIEW_PROCESS', ?, ?, ?, ?, 1, 'PUBLIC', 'COMMUNITY_VERIFIED', 'ACTIVE')
           ON DUPLICATE KEY UPDATE status='ACTIVE', crawled_at=UTC_TIMESTAMP(3)`,
          [
            randomUUID(),
            company.id,
            `Quy trình phỏng vấn ${report.roleTitle} (${report.level})`,
            chunkContent,
            `/company/${company.id}#interview-reports`,
            contentHash(chunkContent),
          ],
        );
      }

      await db.run(
        "INSERT INTO admin_audit_log(id, actor_id, action, target_type, target_id) VALUES(?,?,?,?,?)",
        [
          randomUUID(),
          admin.id,
          `INTERVIEW_REPORT_${nextStatus}`,
          "INTERVIEW_REPORT",
          id,
        ],
      );
      return saved;
    });

    qaCache.invalidatePrefix(`${company.id}:`);
    return updated;
  }

  @Post("ai/feedback") async submitAiFeedback(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const viewer = await actor(this.db, request, true);
    const evalLogId = typeof input.evalLogId === "string" ? input.evalLogId.trim() : "";
    const rating = Number(input.rating);
    if (!evalLogId || ![1, -1].includes(rating)) {
      throw new BadRequestException("Đánh giá không hợp lệ.");
    }
    const existing = await this.db.record("ai_eval_logs", { id: evalLogId });
    if (!existing) throw new BadRequestException("Không tìm thấy phiên trả lời.");
    if (existing.userId !== viewer.id && viewer.role !== "ADMIN") {
      throw new ForbiddenException("Không có quyền đánh giá phiên này.");
    }
    await this.db.write("ai_eval_logs", { userRating: rating }, { id: evalLogId });
    return { ok: true, evalLogId, rating };
  }

  @Get("admin/ai-telemetry") async adminAiTelemetry(@Req() request: Request) {
    const admin = await actor(this.db, request);
    requireAdminPermission(admin, "AI_CONFIG");
    const [summary, recent] = await Promise.all([
      this.db.one(
        `SELECT COUNT(*) AS total,
                ROUND(AVG(latency_ms), 0) AS avg_latency_ms,
                SUM(CASE WHEN citation_valid=1 THEN 1 ELSE 0 END) AS citation_ok,
                SUM(CASE WHEN abstained=1 THEN 1 ELSE 0 END) AS abstained_count,
                SUM(CASE WHEN cache_hit=1 THEN 1 ELSE 0 END) AS cache_hits,
                SUM(CASE WHEN user_rating=1 THEN 1 ELSE 0 END) AS thumbs_up,
                SUM(CASE WHEN user_rating=-1 THEN 1 ELSE 0 END) AS thumbs_down,
                COALESCE(SUM(tokens_in), 0) AS tokens_in,
                COALESCE(SUM(tokens_out), 0) AS tokens_out
         FROM ai_eval_logs`,
      ),
      this.db.records("ai_eval_logs", "1", [], "ORDER BY created_at DESC LIMIT 20"),
    ]);
    const total = Number(summary?.total || 0);
    const rated = Number(summary?.thumbs_up || 0) + Number(summary?.thumbs_down || 0);
    const cfg = getPublicAiConfig();
    return {
      totalCalls: total,
      avgLatencyMs: Number(summary?.avg_latency_ms || 0),
      citationValidityPct: total ? Math.round((Number(summary?.citation_ok || 0) / total) * 100) : 100,
      abstainRatePct: total ? Math.round((Number(summary?.abstained_count || 0) / total) * 100) : 0,
      cacheHitPct: total ? Math.round((Number(summary?.cache_hits || 0) / total) * 100) : 0,
      helpfulPct: rated ? Math.round((Number(summary?.thumbs_up || 0) / rated) * 100) : null,
      totalTokensIn: Number(summary?.tokens_in || 0),
      totalTokensOut: Number(summary?.tokens_out || 0),
      activeProvider: cfg.provider,
      activeFastModel: cfg.activeFastModel,
      activeBalancedModel: cfg.activeBalancedModel,
      recent,
    };
  }

  @Get("admin/ai-config") async adminGetAiConfig(@Req() request: Request) {
    const admin = await actor(this.db, request);
    requireAdminPermission(admin, "AI_CONFIG");
    await hydrateAiConfigFromDb(this.db);
    return getPublicAiConfig();
  }

  @Put("admin/ai-config") async adminUpdateAiConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");
    try {
      const updated = saveRuntimeAiConfig({
        provider: typeof input.provider === "string" ? input.provider : undefined,
        geminiApiKey:
          typeof input.geminiApiKey === "string" ? input.geminiApiKey : undefined,
        clearGeminiKey: input.clearGeminiKey === true,
        geminiModelFast:
          typeof input.geminiModelFast === "string"
            ? input.geminiModelFast
            : undefined,
        geminiModelBalanced:
          typeof input.geminiModelBalanced === "string"
            ? input.geminiModelBalanced
            : undefined,
        geminiModelStt:
          typeof input.geminiModelStt === "string"
            ? input.geminiModelStt
            : undefined,
        geminiModelTts:
          typeof input.geminiModelTts === "string"
            ? input.geminiModelTts
            : undefined,
        openaiApiKey:
          typeof input.openaiApiKey === "string" ? input.openaiApiKey : undefined,
        clearOpenAiKey: input.clearOpenAiKey === true,
        openaiModelFast:
          typeof input.openaiModelFast === "string"
            ? input.openaiModelFast
            : undefined,
        openaiModelBalanced:
          typeof input.openaiModelBalanced === "string"
            ? input.openaiModelBalanced
            : undefined,
        openaiModelStt:
          typeof input.openaiModelStt === "string"
            ? input.openaiModelStt
            : undefined,
        openaiModelTts:
          typeof input.openaiModelTts === "string"
            ? input.openaiModelTts
            : undefined,
        ttsProvider:
          typeof input.ttsProvider === "string"
            ? input.ttsProvider
            : undefined,
      });
      qaCache.invalidatePrefix("");
      await persistAiConfigToDb(this.db, admin.id);
      await this.db.run(
        "INSERT INTO admin_audit_log(id, actor_id, action, target_type, target_id) VALUES(?,?,?,?,?)",
        [randomUUID(), admin.id, "AI_CONFIG_UPDATE", "SYSTEM", admin.id],
      );
      return updated;
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : "Cấu hình AI không hợp lệ.",
      );
    }
  }

  @Post("admin/ai-config/test") async adminTestAiConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");
    const tier = input?.tier === "balanced" ? "balanced" : "fast";
    return testActiveAiConnection(tier);
  }

  @Post("admin/pipeline/crawl-company") async runCompanyPipeline(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "EDU_MANAGE");

    const companyNameHint =
      typeof input.companyName === "string" ? input.companyName.trim() : "";
    const sourceUrl =
      typeof input.sourceUrl === "string" ? input.sourceUrl.trim() : "";
    const manualContent =
      typeof input.content === "string" ? input.content.trim() : "";
    const visibility = input.visibility === "INTERNAL" ? "INTERNAL" : "PUBLIC";
    const trustTier =
      visibility === "INTERNAL"
        ? "INTERNAL_ONBOARDING"
        : (["OFFICIAL", "JOB_AGGREGATED", "COMMUNITY_VERIFIED"].includes(
            String(input.trustTier || ""),
          )
            ? String(input.trustTier)
            : "OFFICIAL") as KnowledgeTrustTier;

    // Layer 2 SSRF Guardrail BEFORE any network request
    if (sourceUrl) {
      try {
        await assertSafeCrawlUrl(sourceUrl);
      } catch (err) {
        await this.db.write("company_crawl_runs", {
          companyId: input.companyId || null,
          sourceUrl: sourceUrl.slice(0, 512),
          status: "FAILED",
          chunksIndexed: 0,
          errorMessage: err instanceof Error ? err.message : "SSRF blocked",
          completedAt: new Date().toISOString(),
        });
        throw new BadRequestException(
          err instanceof Error ? err.message : "URL không an toàn để thu thập.",
        );
      }
    }

    // Entity Resolution across existing companies (Domain exact match + Jaro-Winkler)
    const allCompanies = await this.db.records("companies", "1", [], "LIMIT 200");
    let matchedCompany: Row | null = null;
    let bestScore = 0;

    if (input.companyId) {
      matchedCompany = await this.db.record("companies", { id: input.companyId });
      bestScore = matchedCompany ? 1.0 : 0;
    } else if (companyNameHint || sourceUrl) {
      const strippedTarget = stripLegalAffixes(companyNameHint);
      let hostHint = "";
      try {
        if (sourceUrl) hostHint = new URL(sourceUrl).hostname.replace(/^www\./, "");
      } catch {
        hostHint = "";
      }
      for (const comp of allCompanies) {
        let score = strippedTarget
          ? jaroWinkler(strippedTarget, stripLegalAffixes(comp.name))
          : 0;
        if (hostHint && comp.website && String(comp.website).includes(hostHint)) {
          score = 1.0;
        }
        if (score > bestScore) {
          bestScore = score;
          matchedCompany = comp;
        }
      }
    }

    if (!matchedCompany || bestScore < 0.78) {
      if (!companyNameHint) {
        throw new BadRequestException(
          "Không khớp được công ty hiện có. Hãy chọn công ty hoặc nhập tên công ty để khởi tạo.",
        );
      }
      matchedCompany = await this.db.write("companies", {
        name: companyNameHint.slice(0, 200),
        slug: `company-${randomUUID().slice(0, 8)}`,
        website: sourceUrl || null,
        description: manualContent ? manualContent.slice(0, 500) : null,
      });
      bestScore = 1.0;
    }

    const syncedInternal = await syncCompanyInternalFacts(this.db, matchedCompany, true);
    let indexedCount = syncedInternal;
    let pagesCrawled: string[] = [];
    const crawlErrors: string[] = [];

    const chunksToUpsert = [];
    if (manualContent) {
      const isHtml = /<[a-z][\s\S]*>/i.test(manualContent);
      const sections = isHtml
        ? htmlToCleanSections(manualContent, sourceUrl)
        : [
            {
              heading: String(input.title || "Thông tin bổ sung"),
              text: manualContent,
              topic: (String(input.topic || "OVERVIEW").toUpperCase() as any),
            },
          ];
      chunksToUpsert.push(
        ...chunkSections(
          String(matchedCompany.name),
          sections,
          sourceUrl || `/company/${matchedCompany.id}`,
          { trustTier, visibility },
        ),
      );
    } else if (sourceUrl) {
      try {
        const crawled = await crawlCompanyWebsite(String(matchedCompany.name), sourceUrl, {
          maxPages: 6,
        });
        pagesCrawled = crawled.pagesCrawled;
        crawlErrors.push(...crawled.errors);
        chunksToUpsert.push(
          ...crawled.chunks.map((c) => ({ ...c, trustTier, visibility })),
        );
      } catch (err) {
        crawlErrors.push(err instanceof Error ? err.message : "Crawl failed");
      }
    }

    const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 23)
      .replace("T", " ");

    for (const c of chunksToUpsert) {
      await this.db.run(
        `INSERT INTO company_knowledge_chunks
         (id, company_id, topic, title, content, source_url, content_hash, verified, visibility, trust_tier, status, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'ACTIVE', ?)
         ON DUPLICATE KEY UPDATE
           title=VALUES(title),
           content=VALUES(content),
           status='ACTIVE',
           expires_at=VALUES(expires_at),
           crawled_at=UTC_TIMESTAMP(3)`,
        [
          randomUUID(),
          matchedCompany.id,
          c.topic,
          c.title.slice(0, 255),
          c.content,
          c.sourceUrl.slice(0, 512),
          c.contentHash,
          c.visibility,
          c.trustTier,
          expires,
        ],
      );
      indexedCount += 1;
    }

    qaCache.invalidatePrefix(`${matchedCompany.id}:`);

    const run = await this.db.write("company_crawl_runs", {
      companyId: matchedCompany.id,
      sourceUrl: sourceUrl || `internal://company/${matchedCompany.id}`,
      status: "COMPLETED",
      chunksIndexed: indexedCount,
      matchedConfidence: Math.round(bestScore * 100) / 100,
      errorMessage: crawlErrors.length ? crawlErrors.join("; ").slice(0, 1000) : null,
      completedAt: new Date().toISOString(),
    });

    return {
      run,
      company: matchedCompany,
      matchedConfidence: Math.round(bestScore * 100) / 100,
      chunksIndexed: indexedCount,
      pagesCrawled,
      warnings: crawlErrors,
    };
  }

  // --- Multi-Industry Interview Question Bank (Chặng P2) ---

  @Get("interview/catalog") async interviewCatalog() {
    const [byIndustry, byLevel, byType, courseCounts] = await Promise.all([
      this.db.all(
        "SELECT industry, COUNT(*) AS total FROM interview_questions WHERE is_active=1 GROUP BY industry",
      ),
      this.db.all(
        "SELECT level, COUNT(*) AS total FROM interview_questions WHERE is_active=1 GROUP BY level",
      ),
      this.db.all(
        "SELECT question_type, COUNT(*) AS total FROM interview_questions WHERE is_active=1 GROUP BY question_type",
      ),
      this.db.all(
        "SELECT category, COUNT(*) AS total FROM learning_courses WHERE is_public=1 AND company_id IS NULL GROUP BY category",
      ),
    ]);

    const indMap = new Map(byIndustry.map((r) => [String(r.industry), Number(r.total || 0)]));
    const lvlMap = new Map(byLevel.map((r) => [String(r.level), Number(r.total || 0)]));
    const typeMap = new Map(byType.map((r) => [String(r.question_type), Number(r.total || 0)]));
    const courseMap = new Map(courseCounts.map((r) => [String(r.category), Number(r.total || 0)]));

    const industries = INTERVIEW_INDUSTRIES.map((ind) => ({
      ...ind,
      questionCount: indMap.get(ind.code) || 0,
      courseCount: courseMap.get(ind.code) || 0,
    }));
    const totalQuestions = industries.reduce((sum, i) => sum + i.questionCount, 0);

    return {
      totalQuestions,
      industries,
      levels: INTERVIEW_LEVELS.map((l) => ({
        ...l,
        questionCount: lvlMap.get(l.code) || 0,
      })),
      questionTypes: QUESTION_TYPES.map((t) => ({
        ...t,
        questionCount: typeMap.get(t.code) || 0,
      })),
    };
  }

  @Get("interview/questions") async listInterviewQuestions(
    @Query() query: Record<string, string>,
  ) {
    const conditions: string[] = ["q.is_active = 1"];
    const args: unknown[] = [];

    const industry = String(query.industry || "").trim().toUpperCase();
    if (industry && INTERVIEW_INDUSTRIES.some((i) => i.code === industry)) {
      conditions.push("q.industry = ?");
      args.push(industry);
    }

    const level = String(query.level || "").trim().toUpperCase();
    if (level && INTERVIEW_LEVELS.some((l) => l.code === level)) {
      conditions.push("q.level = ?");
      args.push(level);
    }

    const questionType = String(query.questionType || "").trim().toUpperCase();
    if (questionType && QUESTION_TYPES.some((t) => t.code === questionType)) {
      conditions.push("q.question_type = ?");
      args.push(questionType);
    }

    const search = String(query.q || "").trim();
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(
        "(q.question_text LIKE ? OR q.role_group LIKE ? OR q.linked_skill_name LIKE ? OR q.intent LIKE ?)",
      );
      args.push(like, like, like, like);
    }

    const page = Math.max(1, Math.min(100, Number(query.page) || 1));
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 15));
    const offset = (page - 1) * limit;
    const whereSql = conditions.join(" AND ");

    const [countRow, rows] = await Promise.all([
      this.db.one(
        `SELECT COUNT(*) AS total FROM interview_questions q WHERE ${whereSql}`,
        args,
      ),
      this.db.all(
        `SELECT q.*,
                c.title AS course_title,
                c.duration_minutes AS course_duration,
                c.skill_name AS course_skill
         FROM interview_questions q
         LEFT JOIN learning_courses c ON c.id = q.linked_course_id
         WHERE ${whereSql}
         ORDER BY FIELD(q.level,'FRESHER','JUNIOR','MID','SENIOR','MANAGER'), q.industry ASC, q.id ASC
         LIMIT ? OFFSET ?`,
        [...args, limit, offset],
      ),
    ]);

    const total = Number(countRow?.total || 0);
    return {
      items: rows.map((r) => ({
        ...this.db.map("interview_questions", r),
        linkedCourse: r.linked_course_id && r.course_title
          ? {
              id: r.linked_course_id,
              title: r.course_title,
              durationMinutes: Number(r.course_duration || 20),
              skillName: r.course_skill || r.linked_skill_name,
            }
          : null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // --- Personalized Mock Interview & Closed-Loop Edu Bridge (Chặng P3) ---

  @Get("interview/context") async interviewContext(
    @Query() query: Record<string, string>,
  ) {
    const jobId = typeof query.jobId === "string" ? query.jobId.trim() : "";
    let companyId = typeof query.companyId === "string" ? query.companyId.trim() : "";
    let job: Row | null = null;
    let company: Row | null = null;

    if (jobId && /^[a-f0-9-]{36}$/i.test(jobId)) {
      job = await this.db.record("jobs", { id: jobId });
      if (job?.companyId) companyId = String(job.companyId);
    }
    if (companyId && /^[a-f0-9-]{36}$/i.test(companyId)) {
      company = await this.db.record("companies", { id: companyId });
    }

    const industry = inferIndustryCode(
      `${job?.title || ""} ${company?.industry || ""} ${job?.description || ""}`,
    );
    const level = normalizeLevelCode(String(job?.level || "MID"));

    return {
      jobId: job ? String(job.id) : null,
      companyId: company ? String(company.id) : null,
      companyName: company ? String(company.name) : null,
      roleTitle: job ? String(job.title) : "",
      industry,
      level,
    };
  }

  private async hydrateInterviewSession(sessionId: string, userId: string) {
    const session = await found(this.db, "interview_sessions", { id: sessionId });
    if (session.userId !== userId) {
      throw new ForbiddenException("Bạn không có quyền truy cập phiên luyện phỏng vấn này.");
    }
    const [company, turnsRaw] = await Promise.all([
      session.companyId
        ? this.db.record("companies", { id: session.companyId })
        : Promise.resolve(null),
      this.db.all(
        `SELECT t.*,
                c.title AS course_title,
                c.duration_minutes AS course_duration,
                c.skill_name AS course_skill
         FROM interview_turns t
         LEFT JOIN learning_courses c ON c.id = t.recommended_course_id
         WHERE t.session_id = ?
         ORDER BY t.turn_order ASC`,
        [sessionId],
      ),
    ]);

    const turns: Row[] = turnsRaw.map((r) => {
      const mapped = this.db.map("interview_turns", r);
      return {
        ...mapped,
        recommendedCourse:
          r.recommended_course_id && r.course_title
            ? {
                id: r.recommended_course_id,
                title: r.course_title,
                durationMinutes: Number(r.course_duration || 20),
                skillName: r.course_skill || mapped.skillTag,
              }
            : null,
      };
    });

    const answeredCount = turns.filter((t) => typeof t.score === "number").length;
    return {
      ...session,
      companyName: company ? String(company.name) : null,
      answeredCount,
      totalTurns: turns.length,
      turns,
    };
  }

  @Get("interview/sessions") async listInterviewSessions(@Req() request: Request) {
    const user = await actor(this.db, request);
    const rows = await this.db.all(
      `SELECT s.*,
              c.name AS company_name,
              (SELECT COUNT(*) FROM interview_turns t WHERE t.session_id = s.id) AS total_turns,
              (SELECT COUNT(*) FROM interview_turns t WHERE t.session_id = s.id AND t.score IS NOT NULL) AS answered_turns
       FROM interview_sessions s
       LEFT JOIN companies c ON c.id = s.company_id
       WHERE s.user_id = ?
       ORDER BY s.updated_at DESC
       LIMIT 20`,
      [user.id],
    );
    return rows.map((r) => ({
      ...this.db.map("interview_sessions", r),
      companyName: r.company_name || null,
      totalTurns: Number(r.total_turns || 0),
      answeredCount: Number(r.answered_turns || 0),
    }));
  }

  @Get("interview/sessions/:id") async getInterviewSession(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    return this.hydrateInterviewSession(id, user.id);
  }

  @Post("interview/sessions") async createInterviewSession(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await consumePersistentAiQuota(this.db, user, "mockEvalDaily");
    const jobId =
      typeof input.jobId === "string" && /^[a-f0-9-]{36}$/i.test(input.jobId)
        ? input.jobId
        : null;
    let companyId =
      typeof input.companyId === "string" && /^[a-f0-9-]{36}$/i.test(input.companyId)
        ? input.companyId
        : null;

    const job = jobId ? await this.db.record("jobs", { id: jobId }) : null;
    if (job?.companyId) companyId = String(job.companyId);
    const company = companyId
      ? await this.db.record("companies", { id: companyId })
      : null;

    const roleTitle = (
      (typeof input.roleTitle === "string" ? input.roleTitle.trim() : "") ||
      (job ? String(job.title) : "")
    ).slice(0, 160);
    if (!roleTitle) {
      throw new BadRequestException("Vui lòng nhập vị trí bạn muốn luyện phỏng vấn.");
    }

    const industry: InterviewIndustryCode =
      typeof input.industry === "string" &&
      INTERVIEW_INDUSTRIES.some((i) => i.code === input.industry.toUpperCase())
        ? (input.industry.toUpperCase() as InterviewIndustryCode)
        : inferIndustryCode(
            `${roleTitle} ${company?.industry || ""} ${job?.description || ""}`,
          );
    const level: InterviewLevelCode =
      typeof input.level === "string" &&
      INTERVIEW_LEVELS.some((l) => l.code === input.level.toUpperCase())
        ? (input.level.toUpperCase() as InterviewLevelCode)
        : normalizeLevelCode(String(job?.level || "MID"));
    const questionCount = Math.max(3, Math.min(8, Number(input.questionCount) || 6));

    // Load candidate's own profile/skills/experiences (PII will be scrubbed inside agent)
    const [profile, skillRows, expRows, publicCourses, bankRows] = await Promise.all([
      this.db.record("user_profiles", { userId: user.id }),
      this.db.all(
        `SELECT s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id WHERE us.user_id = ? LIMIT 30`,
        [user.id],
      ),
      this.db.records("work_experiences", "user_id=?", [user.id], "ORDER BY start_date DESC LIMIT 3"),
      this.db.records(
        "learning_courses",
        "is_public=1 AND company_id IS NULL",
        [],
        "ORDER BY created_at ASC LIMIT 40",
      ),
      this.db.all(
        `SELECT * FROM interview_questions
         WHERE is_active=1 AND industry=?
         ORDER BY CASE WHEN level=? THEN 0 ELSE 1 END, FIELD(level,'FRESHER','JUNIOR','MID','SENIOR','MANAGER'), id ASC
         LIMIT 12`,
        [industry, level],
      ),
    ]);

    const candidateSkills = skillRows.map((r) => String(r.name));
    const cvParts = [
      profile?.headline ? `Tiêu đề hồ sơ: ${profile.headline}.` : "",
      profile?.about ? `Tóm tắt: ${String(profile.about).slice(0, 450)}.` : "",
      candidateSkills.length ? `Kỹ năng hiện có: ${candidateSkills.join(", ")}.` : "",
      expRows.length
        ? `Kinh nghiệm gần đây: ${expRows
            .map((e) => `${e.position} tại ${e.company}`)
            .join("; ")}.`
        : "",
    ].filter(Boolean);

    // Optional grounded PUBLIC company brief (Hard ACL: PUBLIC only!)
    let companyBriefText = "";
    let briefPayload: Row | null = null;
    if (company) {
      await syncCompanyInternalFacts(this.db, company, false);
      const pubChunks = await this.db.records(
        "company_knowledge_chunks",
        "company_id=? AND status='ACTIVE' AND visibility='PUBLIC'",
        [company.id],
        "ORDER BY crawled_at DESC LIMIT 20",
      );
      const picked = pubChunks.slice(0, 4);
      companyBriefText = picked
        .map((c) => `${c.title}: ${String(c.content || "").slice(0, 260)}`)
        .join("\n");
      briefPayload = {
        companyName: company.name,
        industry: company.industry || null,
        keyPoints: picked.map((c) => ({
          label: String(c.title),
          detail: String(c.content || "").replace(/^\[[^\]]+\]\s*/, "").slice(0, 320),
          trustTier: c.trustTier || "OFFICIAL",
        })),
        questionsToAskInterviewer: [
          `Trong 90 ngày đầu ở vị trí ${roleTitle} tại ${company.name}, kết quả cụ thể nào được xem là hoàn thành xuất sắc?`,
          `Thách thức ưu tiên lớn nhất của bộ phận tuyển dụng trong 6 tháng tới là gì?`,
        ],
      };
    }

    const jdRequiredSkills = Array.isArray(job?.requiredSkills)
      ? (job.requiredSkills as string[]).map(String)
      : [];
    const jdText = job
      ? `${job.title}. Mô tả: ${String(job.description || "").slice(0, 1200)}. Yêu cầu kỹ năng: ${jdRequiredSkills.join(", ")}`
      : `Vị trí ${roleTitle} (${level}) trong ngành ${industry}.`;

    const bankQuestions = bankRows.map((r) => this.db.map("interview_questions", r));
    const availableSkills = [
      ...new Set([
        ...publicCourses.map((c) => String(c.skillName || "")),
        ...bankQuestions.map((b) => String(b.linkedSkillName || "")),
      ]),
    ].filter(Boolean);

    const prep = await runInterviewPrepAgent({
      db: this.db,
      userId: user.id,
      companyId: company ? String(company.id) : null,
      companyName: company ? String(company.name) : "",
      companyBrief: companyBriefText,
      industry,
      roleTitle,
      level,
      jdText,
      jdRequiredSkills,
      cvSummary: cvParts.join(" "),
      candidateSkills,
      bankQuestions,
      availableSkills,
      questionCount,
    });

    const bankCourseMap = new Map(
      bankQuestions
        .filter((b) => b.linkedCourseId)
        .map((b) => [String(b.id), String(b.linkedCourseId)]),
    );

    const sessionId = randomUUID();
    await this.db.transaction(async (db) => {
      await db.write("interview_sessions", {
        id: sessionId,
        userId: user.id,
        companyId: company ? String(company.id) : null,
        jobId: job ? String(job.id) : null,
        industry,
        roleTitle,
        level,
        status: "IN_PROGRESS",
        brief: {
          ...(briefPayload || {}),
          readinessFocus: prep.output.readinessFocus,
          provider: prep.provider,
          model: prep.model,
        },
        overallScore: null,
        diagnosedGaps: [],
      });

      for (let i = 0; i < prep.output.questions.length; i++) {
        const q = prep.output.questions[i];
        const linkedCourseId =
          (q.sourceQuestionId ? bankCourseMap.get(q.sourceQuestionId) : null) ||
          publicCourses.find((c) => c.category === industry)?.id ||
          null;
        await db.write("interview_turns", {
          id: randomUUID(),
          sessionId,
          turnOrder: i + 1,
          sourceQuestionId: q.sourceQuestionId,
          questionType: q.questionType,
          questionText: q.questionText,
          whyAsked: q.whyAsked,
          answerFramework: q.answerFramework,
          rubric: q.rubric,
          skillTag: q.skillTag,
          evaluation: q.cvGapReason ? { cvGapReason: q.cvGapReason } : null,
          recommendedCourseId: linkedCourseId ? String(linkedCourseId) : null,
          isRetryAfterEdu: false,
        });
      }
    });

    return this.hydrateInterviewSession(sessionId, user.id);
  }

  @Post("interview/sessions/:id/turns/:turnId/answer") async submitInterviewAnswer(
    @Req() request: Request,
    @Param("id") sessionId: string,
    @Param("turnId") turnId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const session = await found(this.db, "interview_sessions", { id: sessionId });
    if (session.userId !== user.id) {
      throw new ForbiddenException("Bạn không có quyền truy cập phiên luyện phỏng vấn này.");
    }

    await consumePersistentAiQuota(this.db, user, "mockEvalDaily");

    const turn = await found(this.db, "interview_turns", { id: turnId, sessionId });
    const rawAnswer = typeof input.answer === "string" ? input.answer.trim() : "";
    if (rawAnswer.length < 10 || rawAnswer.length > 4000) {
      throw new BadRequestException(
        "Câu trả lời cần dài từ 10 đến 4.000 ký tự để hệ thống đánh giá chính xác.",
      );
    }

    const inputMode = input.inputMode === "VOICE" ? "VOICE" : "TEXT";
    const answer = inputMode === "VOICE" ? scrubPii(rawAnswer).scrubbed : rawAnswer;
    const normalizedLevel = normalizeLevelCode(String(session.level));

    let voiceMetrics: VoiceMetrics | null = null;
    if (inputMode === "VOICE") {
      const meta =
        input.voiceMeta && typeof input.voiceMeta === "object"
          ? (input.voiceMeta as Row)
          : {};
      voiceMetrics = analyzeVoiceDelivery({
        transcript: answer,
        durationSec: Number(meta.durationSec || 0),
        pauseCount: Number(meta.pauseCount || 0),
        silenceRatio: Number(meta.silenceRatio || 0),
        level: normalizedLevel,
      });
    }

    const publicCourses = await this.db.records(
      "learning_courses",
      "is_public=1 AND company_id IS NULL",
      [],
      "ORDER BY created_at ASC LIMIT 40",
    );

    const rubricRaw = (turn.rubric && typeof turn.rubric === "object" ? turn.rubric : {}) as Partial<RubricSpec>;
    const evalRes = await runInterviewEvaluatorAgent({
      db: this.db,
      userId: user.id,
      companyId: session.companyId ? String(session.companyId) : null,
      industry: inferIndustryCode(String(session.industry)),
      roleTitle: String(session.roleTitle),
      level: normalizedLevel,
      questionType: String(turn.questionType || "DOMAIN"),
      questionText: String(turn.questionText),
      whyAsked: String(turn.whyAsked || ""),
      rubric: {
        below: String(rubricRaw.below || "Thiếu trọng tâm hoặc chưa đạt kỳ vọng cấp bậc."),
        meets: String(rubricRaw.meets || "Trả lời đủ ý, có cấu trúc rõ ràng."),
        exceeds: String(rubricRaw.exceeds || "Phân tích sâu, có số liệu đo lường và tư duy hệ thống."),
      },
      skillTag: String(turn.skillTag || session.industry),
      userAnswer: answer,
      availableCourses: publicCourses,
      voiceMetrics,
    });

    const prevEval = (turn.evaluation && typeof turn.evaluation === "object" ? turn.evaluation : {}) as Row;
    const previousScore = typeof turn.score === "number" ? turn.score : null;
    const previousVoiceMetrics =
      prevEval.voiceMetrics && typeof prevEval.voiceMetrics === "object"
        ? prevEval.voiceMetrics
        : null;
    const isRetryAfterEdu =
      input.isRetryAfterEdu === true ||
      Boolean(prevEval.microLessonCompleted) ||
      previousScore !== null;

    const mergedEvaluation = {
      ...evalRes.output,
      previousScore,
      inputMode,
      voiceMetrics,
      previousVoiceMetrics,
      cvGapReason: prevEval.cvGapReason || null,
      microLesson: prevEval.microLesson || null,
      microLessonCompleted: Boolean(prevEval.microLessonCompleted),
      microLessonScore: prevEval.microLessonScore ?? null,
      provider: evalRes.provider,
      model: evalRes.model,
    };

    const nextCourseId =
      evalRes.output.recommendedEdu.courseId || turn.recommendedCourseId || null;

    await this.db.write(
      "interview_turns",
      {
        userAnswer: answer,
        score: evalRes.output.score,
        band: evalRes.output.band,
        evaluation: mergedEvaluation,
        recommendedCourseId: nextCourseId,
        isRetryAfterEdu,
        answeredAt: new Date().toISOString(),
      },
      { id: turnId },
    );

    // Recalculate session overallScore, diagnosedGaps & status
    const allTurns = await this.db.records(
      "interview_turns",
      "session_id=?",
      [sessionId],
      "ORDER BY turn_order ASC",
    );
    const scoredTurns = allTurns.filter((t) => typeof t.score === "number");
    const overallScore = scoredTurns.length
      ? Math.round(
          scoredTurns.reduce((sum, t) => sum + Number(t.score || 0), 0) /
            scoredTurns.length,
        )
      : null;

    const gapsMap = new Map<string, Row>();
    for (const t of scoredTurns) {
      if (Number(t.score) < 75) {
        const tag = String(t.skillTag || "Kỹ năng chuyên môn");
        if (!gapsMap.has(tag)) {
          gapsMap.set(tag, {
            skillTag: tag,
            score: Number(t.score),
            turnId: t.id,
            courseId: t.recommendedCourseId || null,
          });
        }
      }
    }

    const nextStatus =
      scoredTurns.length >= allTurns.length && allTurns.length > 0
        ? "COMPLETED"
        : "IN_PROGRESS";

    await this.db.write(
      "interview_sessions",
      {
        overallScore,
        diagnosedGaps: [...gapsMap.values()],
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      },
      { id: sessionId },
    );

    const hydrated = await this.hydrateInterviewSession(sessionId, user.id);
    const updatedTurn = hydrated.turns.find((t: Row) => t.id === turnId) || null;
    return {
      turn: updatedTurn,
      session: hydrated,
      provider: evalRes.provider,
      model: evalRes.model,
    };
  }

  @Post("interview/sessions/:id/turns/:turnId/micro-lesson") async generateTurnMicroLesson(
    @Req() request: Request,
    @Param("id") sessionId: string,
    @Param("turnId") turnId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const session = await found(this.db, "interview_sessions", { id: sessionId });
    if (session.userId !== user.id) {
      throw new ForbiddenException("Bạn không có quyền truy cập phiên luyện phỏng vấn này.");
    }
    const turn = await found(this.db, "interview_turns", { id: turnId, sessionId });
    const prevEval = (turn.evaluation && typeof turn.evaluation === "object" ? turn.evaluation : {}) as Row;

    if (prevEval.microLesson && input?.force !== true) {
      return {
        microLesson: prevEval.microLesson,
        cached: true,
        provider: prevEval.microLessonProvider || "cache",
        model: prevEval.microLessonModel || "cached",
      };
    }

    await consumePersistentAiQuota(this.db, user, "eduAiDaily");

    const gapSummary = Array.isArray(prevEval.gaps) && prevEval.gaps.length
      ? prevEval.gaps.join("; ")
      : `Cần bổ sung cấu trúc, số liệu và chiều sâu cấp ${session.level}`;

    const lessonRes = await runEduMicroLessonAgent({
      db: this.db,
      userId: user.id,
      companyId: session.companyId ? String(session.companyId) : null,
      industry: inferIndustryCode(String(session.industry)),
      level: normalizeLevelCode(String(session.level)),
      skillTag: String(turn.skillTag || session.industry),
      diagnosedGapSummary: gapSummary,
      questionText: String(turn.questionText),
    });

    await this.db.write(
      "interview_turns",
      {
        evaluation: {
          ...prevEval,
          microLesson: lessonRes.output,
          microLessonProvider: lessonRes.provider,
          microLessonModel: lessonRes.model,
          microLessonCompleted: false,
        },
      },
      { id: turnId },
    );

    return {
      microLesson: lessonRes.output,
      cached: false,
      provider: lessonRes.provider,
      model: lessonRes.model,
    };
  }

  @Post("interview/sessions/:id/turns/:turnId/complete-micro-lesson") async completeTurnMicroLesson(
    @Req() request: Request,
    @Param("id") sessionId: string,
    @Param("turnId") turnId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const session = await found(this.db, "interview_sessions", { id: sessionId });
    if (session.userId !== user.id) {
      throw new ForbiddenException("Bạn không có quyền truy cập phiên luyện phỏng vấn này.");
    }
    const turn = await found(this.db, "interview_turns", { id: turnId, sessionId });
    const prevEval = (turn.evaluation && typeof turn.evaluation === "object" ? turn.evaluation : {}) as Row;
    const quiz = Array.isArray(prevEval.microLesson?.quiz)
      ? (prevEval.microLesson.quiz as Row[])
      : [];
    if (!quiz.length) {
      throw new BadRequestException("Chưa tạo bài học nhanh cho câu hỏi này.");
    }

    const answers = Array.isArray(input.answers) ? input.answers : [];
    let correct = 0;
    const explanations = quiz.map((q, idx) => {
      const ok = Number(answers[idx]) === Number(q.answerIndex);
      if (ok) correct += 1;
      return {
        index: idx,
        correct: ok,
        answerIndex: Number(q.answerIndex),
        explanation: String(q.explanation || ""),
      };
    });
    const quizScore = Math.round((correct / quiz.length) * 100);
    const passed = quizScore >= 67;

    await this.db.write(
      "interview_turns",
      {
        evaluation: {
          ...prevEval,
          microLessonCompleted: passed,
          microLessonScore: quizScore,
        },
      },
      { id: turnId },
    );

    return {
      passed,
      quizScore,
      correct,
      total: quiz.length,
      explanations,
      retryPromptHint: String(prevEval.microLesson?.retryPromptHint || ""),
    };
  }

  // --- Voice Mock Interview: Zero-Retention STT, Cached Question TTS & 1-Click Quick Drill ---

  @Post("interview/quick-evaluate") async quickEvaluateInterviewAnswer(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const answer = typeof input.answer === "string" ? input.answer.trim() : "";
    if (answer.length < 10 || answer.length > 4000) {
      throw new BadRequestException(
        "Câu trả lời cần dài từ 10 đến 4.000 ký tự để đánh giá chính xác.",
      );
    }

    let questionRow: Row | null = null;
    const questionId =
      typeof input.questionId === "string" ? input.questionId.trim() : "";
    if (questionId && /^[a-f0-9-]{36}$/i.test(questionId)) {
      questionRow = await this.db.record("interview_questions", { id: questionId });
    }

    const industry = inferIndustryCode(
      String(questionRow?.industry || input.industry || "SALES_RETAIL"),
    );
    const level = normalizeLevelCode(
      String(questionRow?.level || input.level || "MID"),
    );
    const questionText = String(
      questionRow?.questionText || input.questionText || "",
    ).trim();
    if (questionText.length < 10) {
      throw new BadRequestException("Thiếu nội dung câu hỏi cần chấm điểm.");
    }
    const roleTitle = String(
      questionRow?.roleGroup || input.roleTitle || "Ứng viên mục tiêu",
    )
      .trim()
      .slice(0, 140);
    const questionType = String(
      questionRow?.questionType || input.questionType || "DOMAIN",
    ).trim();
    const whyAsked = String(
      questionRow?.intent || input.whyAsked || "Đánh giá năng lực chuyên môn thực tế.",
    )
      .trim()
      .slice(0, 360);
    const skillTag = String(
      questionRow?.linkedSkillName || input.skillTag || industry,
    )
      .trim()
      .slice(0, 120);
    const rawRubric = (questionRow?.rubric || input.rubric || {}) as Record<
      string,
      unknown
    >;
    const rubric = {
      below: String(
        rawRubric.below || "Trả lời chung chung, thiếu ví dụ và số liệu đo được.",
      ).slice(0, 320),
      meets: String(
        rawRubric.meets || "Có cấu trúc rõ ràng, nêu được bước làm phù hợp cấp bậc.",
      ).slice(0, 320),
      exceeds: String(
        rawRubric.exceeds ||
          "Phân tích sắc bén, có số liệu đo lường cụ thể và xử lý rủi ro/nhượng bộ tốt.",
      ).slice(0, 320),
    };

    const inputMode = input.inputMode === "VOICE" ? "VOICE" : "TEXT";
    let voiceMetrics: VoiceMetrics | null = null;
    if (inputMode === "VOICE" && input.voiceMeta && typeof input.voiceMeta === "object") {
      const vm = input.voiceMeta as Record<string, unknown>;
      voiceMetrics = analyzeVoiceDelivery({
        transcript: answer,
        durationSec: Number(vm.durationSec || 0),
        pauseCount: Number(vm.pauseCount || 0),
        silenceRatio: Number(vm.silenceRatio || 0),
        level,
      });
    }

    const availableCourses = await this.db.records(
      "learning_courses",
      "is_public=1 AND company_id IS NULL",
      [],
      "ORDER BY created_at ASC LIMIT 40",
    );

    const evalCacheKey = computeCacheKey([
      "INTERVIEW_EVAL",
      questionRow ? String(questionRow.id) : normalizeCacheText(questionText),
      industry,
      level,
      normalizeCacheText(answer),
    ]);
    const evalHit = await getCachedAiResponse<Row>(this.db, {
      cacheKey: evalCacheKey,
      taskType: "INTERVIEW_EVAL",
      scopeKey: `iq:${questionRow ? String(questionRow.id) : industry}`,
    });
    if (evalHit?.responseJson) {
      return {
        ...evalHit.responseJson,
        evaluation: {
          ...(evalHit.responseJson.evaluation || {}),
          inputMode,
          voiceMetrics,
        },
        cached: true,
        cacheLayer: evalHit.layer,
      };
    }

    await consumePersistentAiQuota(this.db, user, "mockEvalDaily");

    const evalRes = await runInterviewEvaluatorAgent({
      db: this.db,
      userId: user.id,
      companyId: null,
      industry,
      roleTitle,
      level,
      questionType,
      questionText,
      whyAsked,
      rubric,
      skillTag,
      userAnswer: answer,
      availableCourses,
      voiceMetrics,
    });

    const courseId =
      evalRes.output.recommendedEdu?.courseId ||
      (questionRow?.linkedCourseId ? String(questionRow.linkedCourseId) : null);
    const matchedCourse = courseId
      ? availableCourses.find((c) => c.id === courseId) || null
      : null;

    const evalResponse = {
      questionId: questionRow ? String(questionRow.id) : null,
      score: evalRes.output.score,
      band: evalRes.output.band,
      evaluation: {
        ...evalRes.output,
        inputMode,
        voiceMetrics,
      },
      recommendedCourse: matchedCourse
        ? {
            id: matchedCourse.id,
            title: matchedCourse.title,
            durationMinutes: Number(matchedCourse.durationMinutes || 20),
            skillName: matchedCourse.skillName,
          }
        : null,
      provider: evalRes.provider,
      model: evalRes.model,
      cached: false,
    };

    if (evalRes.provider !== "local-fallback") {
      await setCachedAiResponse(this.db, {
        cacheKey: evalCacheKey,
        taskType: "INTERVIEW_EVAL",
        scopeKey: `iq:${questionRow ? String(questionRow.id) : industry}`,
        provider: evalRes.provider,
        model: evalRes.model,
        queryText: normalizeCacheText(answer).slice(0, 600),
        responseJson: evalResponse,
        tokensIn: 900,
        tokensOut: 550,
        ttlSeconds: 7 * 86_400,
        enableSemantic: false,
      });
    }

    return evalResponse;
  }

  @Post("interview/quick-micro-lesson") async quickMicroLesson(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const industry = inferIndustryCode(String(input.industry || "SALES_RETAIL"));
    const level = normalizeLevelCode(String(input.level || "MID"));
    const skillTag = String(input.skillTag || industry).trim().slice(0, 120);
    const questionText = String(input.questionText || "").trim().slice(0, 500);
    const gapSummary = String(
      input.gapSummary || "Cần bổ sung cấu trúc, ví dụ thực tế và số liệu đo được.",
    )
      .trim()
      .slice(0, 500);
    if (questionText.length < 10) {
      throw new BadRequestException("Thiếu nội dung câu hỏi để tạo bài học nhanh.");
    }

    const lessonCacheKey = computeCacheKey([
      "MICRO_LESSON",
      industry,
      level,
      normalizeCacheText(skillTag),
      normalizeCacheText(questionText),
      normalizeCacheText(gapSummary),
    ]);
    const lessonHit = await getCachedAiResponse<Row>(this.db, {
      cacheKey: lessonCacheKey,
      taskType: "MICRO_LESSON",
      scopeKey: `ml:${industry}:${level}`,
    });
    if (lessonHit?.responseJson) {
      return { ...lessonHit.responseJson, cached: true, cacheLayer: lessonHit.layer };
    }

    await consumePersistentAiQuota(this.db, user, "eduAiDaily");

    const lessonRes = await runEduMicroLessonAgent({
      db: this.db,
      userId: user.id,
      companyId: null,
      industry,
      level,
      skillTag,
      diagnosedGapSummary: gapSummary,
      questionText,
    });

    const lessonResponse = {
      microLesson: lessonRes.output,
      provider: lessonRes.provider,
      model: lessonRes.model,
      cached: false,
    };
    if (lessonRes.provider !== "local-fallback") {
      await setCachedAiResponse(this.db, {
        cacheKey: lessonCacheKey,
        taskType: "MICRO_LESSON",
        scopeKey: `ml:${industry}:${level}`,
        provider: lessonRes.provider,
        model: lessonRes.model,
        queryText: `${skillTag} ${questionText}`.slice(0, 500),
        responseJson: lessonResponse,
        tokensIn: 700,
        tokensOut: 600,
        ttlSeconds: 14 * 86_400,
        enableSemantic: false,
      });
    }
    return lessonResponse;
  }

  @Get("interview/voice/config")
  interviewVoiceConfig() {
    return getPublicVoiceCapabilities();
  }

  @Post("interview/voice/transcribe") async transcribeInterviewVoice(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await consumePersistentAiQuota(this.db, user, "voiceSttDaily");

    const rawDuration = Number(input.durationSec || 0);
    if (Number.isFinite(rawDuration) && rawDuration > MAX_VOICE_DURATION_SEC) {
      throw new BadRequestException(
        "Đoạn ghi âm vượt quá 3 phút. Hãy cô đọng câu trả lời dưới 3 phút để đạt hiệu quả phỏng vấn tốt nhất.",
      );
    }

    let validated;
    try {
      validated = validateAudioPayload(
        String(input.audioBase64 || ""),
        String(input.mimeType || ""),
      );
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : "Tệp âm thanh không hợp lệ.",
      );
    }

    const industry =
      typeof input.industry === "string" ? input.industry.trim() : "";
    const skillTag =
      typeof input.skillTag === "string" ? input.skillTag.trim() : "";
    const level = typeof input.level === "string" ? input.level.trim() : "";
    const pauseCount = Math.max(0, Math.min(50, Number(input.pauseCount || 0)));
    const silenceRatio = Math.max(0, Math.min(1, Number(input.silenceRatio || 0)));

    // Zero Audio Retention: audio bytes stay strictly in RAM for transcription, never persisted to disk/DB
    const stt = await transcribeInterviewAudio({
      bytes: validated.bytes,
      mimeType: validated.mimeType,
      extension: validated.extension,
      promptHint: buildSttIndustryPrompt(industry, skillTag),
      language: "vi",
      durationSec: rawDuration,
    });

    if (!stt) {
      return {
        ok: false,
        transcript: "",
        lowAudioWarning:
          "Gemini chưa phản hồi kịp lúc này. Bạn có thể bấm thử lại hoặc dùng chế độ nói trực tiếp trên trình duyệt.",
        voiceMetrics: null,
        provider: "unavailable",
        model: "none",
      };
    }

    if (!stt.transcript || stt.transcript.trim().length < 2) {
      return {
        ok: false,
        transcript: "",
        lowAudioWarning:
          "Chưa nghe rõ lời nói trong đoạn ghi âm. Hãy nói gần micro hơn rồi thử lại nhé.",
        voiceMetrics: null,
        provider: stt.provider,
        model: stt.model,
        latencyMs: stt.latencyMs,
      };
    }

    const pii = scrubPii(stt.transcript);
    const voiceMetrics = analyzeVoiceDelivery({
      transcript: pii.scrubbed,
      durationSec: rawDuration,
      pauseCount,
      silenceRatio,
      level,
    });

    try {
      await this.db.write("ai_eval_logs", {
        id: randomUUID(),
        userId: user.id,
        companyId: null,
        agentName: "VoiceTranscribeAgent",
        promptVersion: "voice-stt/v1.0.0",
        provider: stt.provider,
        model: stt.model,
        latencyMs: stt.latencyMs,
        tokensIn: Math.round(rawDuration || 1),
        tokensOut: voiceMetrics.wordCount,
        cacheHit: false,
        citationValid: true,
        abstained: false,
        guardrailFlags: pii.redacted.map((r) => `PII_MASKED_${r}`),
      });
    } catch {
      // Non-blocking telemetry
    }

    return {
      ok: true,
      transcript: pii.scrubbed,
      piiRedacted: pii.redacted,
      voiceMetrics,
      provider: stt.provider,
      model: stt.model,
      latencyMs: stt.latencyMs,
    };
  }

  @Post("interview/voice/speak")
  @HttpCode(200)
  async speakInterviewQuestion(
    @Req() request: Request,
    @Res()
    res: {
      setHeader(name: string, value: string): void;
      status(code: number): { json(body: unknown): void; send(body: unknown): void };
    },
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const text = typeof input.text === "string" ? input.text.trim() : "";
    if (text.length < 2 || text.length > 700) {
      throw new BadRequestException("Nội dung cần đọc phải từ 2 đến 700 ký tự.");
    }
    const voice = typeof input.voice === "string" ? input.voice.trim() : "nova";
    const speed = Number(input.speed ?? 1.0);

    const quota = voiceTtsQuota.consume(`tts:${user.id}`);
    if (!quota.allowed) {
      res.status(200).json({ fallback: "browser", reason: "QUOTA_REACHED" });
      return;
    }

    const synth = await synthesizeInterviewSpeech({ text, voice, speed });
    if (!synth) {
      res.status(200).json({ fallback: "browser", reason: "NO_AUDIO_PROVIDER" });
      return;
    }

    res.setHeader("Content-Type", synth.mimeType);
    res.setHeader("Content-Length", String(synth.audio.length));
    res.setHeader("X-Voice-Cache", synth.cacheHit ? "HIT" : "MISS");
    res.setHeader("X-Voice-Provider", synth.provider);
    res.setHeader("X-Voice-Model", synth.model);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.status(200).send(synth.audio);
  }

  // --- Career Edu Studio (NotebookLM Interactive Slides, Knowledge Tree & Spaced Review) ---

  private async resolveEduStudio(
    courseId: string,
    viewer: Row | null,
  ): Promise<{ studio: CourseStudioModel; rawCourse: Row; isCustomDeck: boolean }> {
    const course = await this.db.record("learning_courses", { id: courseId });
    if (course) {
      if (!course.isPublic && course.companyId) {
        if (!viewer) {
          throw new ForbiddenException("Bạn cần đăng nhập để xem khóa đào tạo nội bộ.");
        }
        const member = await this.db.one(
          `SELECT 1 AS ok FROM company_members WHERE company_id=? AND user_id=?
           UNION
           SELECT 1 AS ok FROM employee_onboardings WHERE company_id=? AND user_id=? LIMIT 1`,
          [course.companyId, viewer.id, course.companyId, viewer.id],
        );
        if (!member && viewer.role !== "ADMIN") {
          throw new ForbiddenException("Bạn không thuộc doanh nghiệp sở hữu khóa học này.");
        }
      }
      return {
        studio: synthesizeCourseStudio(course, { isCustomDeck: false }),
        rawCourse: course,
        isCustomDeck: false,
      };
    }

    const deck = await this.db.record("user_study_decks", { id: courseId });
    if (deck) {
      if (!viewer || (deck.userId !== viewer.id && viewer.role !== "ADMIN")) {
        throw new ForbiddenException("Bạn không có quyền truy cập bộ ôn tập riêng này.");
      }
      return {
        studio: synthesizeCourseStudio(deck, { isCustomDeck: true }),
        rawCourse: deck,
        isCustomDeck: true,
      };
    }

    throw new HttpException("Không tìm thấy khóa học hoặc bộ ôn tập.", HttpStatus.NOT_FOUND);
  }

  private async loadNodeStatesMap(
    userId: string,
    courseId: string,
  ): Promise<Record<string, LearningNodeState>> {
    const rows = await this.db.records(
      "user_learning_nodes",
      "user_id=? AND course_id=?",
      [userId, courseId],
    );
    const out: Record<string, LearningNodeState> = {};
    for (const r of rows) {
      out[String(r.nodeId)] = {
        nodeId: String(r.nodeId),
        slideId: r.slideId ? String(r.slideId) : null,
        masteryScore: Number(r.masteryScore || 0),
        status: (String(r.status || "UNSEEN") as LearningNodeState["status"]),
        correctCount: Number(r.correctCount || 0),
        wrongCount: Number(r.wrongCount || 0),
        streak: Number(r.streak || 0),
        isBookmarked: Boolean(r.isBookmarked),
        userMilestoneNote: r.userMilestoneNote ? String(r.userMilestoneNote) : null,
        lastReviewedAt: r.lastReviewedAt ? new Date(r.lastReviewedAt).toISOString() : null,
        nextReviewAt: r.nextReviewAt ? new Date(r.nextReviewAt).toISOString() : null,
      };
    }
    return out;
  }

  private async applyNodeOutcome(
    db: Database,
    userId: string,
    courseId: string,
    nodeId: string,
    slideId: string | null,
    action: NodeProgressAction,
    noteOverride?: string | null,
  ): Promise<LearningNodeState> {
    const existing = await db.record("user_learning_nodes", {
      userId,
      courseId,
      nodeId,
    });
    const next = computeNextNodeState(
      existing
        ? {
            nodeId: String(existing.nodeId),
            slideId: existing.slideId ? String(existing.slideId) : slideId,
            masteryScore: Number(existing.masteryScore || 0),
            status: String(existing.status || "UNSEEN") as LearningNodeState["status"],
            correctCount: Number(existing.correctCount || 0),
            wrongCount: Number(existing.wrongCount || 0),
            streak: Number(existing.streak || 0),
            isBookmarked: Boolean(existing.isBookmarked),
            userMilestoneNote: existing.userMilestoneNote
              ? String(existing.userMilestoneNote)
              : null,
            lastReviewedAt: existing.lastReviewedAt
              ? new Date(existing.lastReviewedAt).toISOString()
              : null,
            nextReviewAt: existing.nextReviewAt
              ? new Date(existing.nextReviewAt).toISOString()
              : null,
          }
        : { nodeId, slideId },
      action,
      new Date(),
      noteOverride,
    );

    const payload = {
      slideId: slideId || next.slideId,
      masteryScore: next.masteryScore,
      status: next.status,
      correctCount: next.correctCount,
      wrongCount: next.wrongCount,
      streak: next.streak,
      isBookmarked: next.isBookmarked,
      userMilestoneNote: next.userMilestoneNote,
      lastReviewedAt: next.lastReviewedAt,
      nextReviewAt: next.nextReviewAt,
    };

    if (existing) {
      await db.write("user_learning_nodes", payload, { id: existing.id });
    } else {
      await db.write("user_learning_nodes", {
        userId,
        courseId,
        nodeId,
        ...payload,
      });
    }
    return { ...next, slideId: payload.slideId };
  }

  @Get("career-edu/courses") async listCourses(@Req() request: Request) {
    const viewer = await this.optionalActor(request);
    const publicCourses = await this.db.records(
      "learning_courses",
      "is_public=1 AND company_id IS NULL",
      [],
      "ORDER BY created_at ASC LIMIT 60",
    );
    let internalCourses: Row[] = [];
    let customDecks: Row[] = [];
    const progressMap = new Map<string, Row>();
    const nodeSummaryMap = new Map<
      string,
      { weakCount: number; reviewingCount: number; masteredCount: number; dueCount: number }
    >();
    let myOnboardings: Row[] = [];

    if (viewer) {
      const [progRows, memberCompanies, onboardRows, nodeRows, deckRows] = await Promise.all([
        this.db.records("user_course_progress", "user_id=?", [viewer.id]),
        this.db.all(
          `SELECT company_id FROM company_members WHERE user_id=?
           UNION
           SELECT company_id FROM employee_onboardings WHERE user_id=?`,
          [viewer.id, viewer.id],
        ),
        this.db.all(
          `SELECT o.*, c.name AS companyName
           FROM employee_onboardings o
           JOIN companies c ON c.id = o.company_id
           WHERE o.user_id = ?
           ORDER BY o.created_at DESC`,
          [viewer.id],
        ),
        this.db.records("user_learning_nodes", "user_id=?", [viewer.id]),
        this.db.records(
          "user_study_decks",
          "user_id=?",
          [viewer.id],
          "ORDER BY created_at DESC LIMIT 20",
        ),
      ]);
      for (const p of progRows) progressMap.set(p.courseId, p);
      const nowMs = Date.now();
      for (const n of nodeRows) {
        const cid = String(n.courseId);
        const cur = nodeSummaryMap.get(cid) || {
          weakCount: 0,
          reviewingCount: 0,
          masteredCount: 0,
          dueCount: 0,
        };
        if (n.status === "WEAK") cur.weakCount += 1;
        else if (n.status === "REVIEWING") cur.reviewingCount += 1;
        else if (n.status === "MASTERED") cur.masteredCount += 1;
        if (
          n.status === "WEAK" ||
          (n.nextReviewAt && new Date(n.nextReviewAt).getTime() <= nowMs)
        ) {
          cur.dueCount += 1;
        }
        nodeSummaryMap.set(cid, cur);
      }

      const companyIds = memberCompanies.map((r) => String(r.company_id));
      if (companyIds.length > 0) {
        const placeholders = companyIds.map(() => "?").join(",");
        internalCourses = (
          await this.db.all(
            `SELECT * FROM learning_courses WHERE company_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 30`,
            companyIds,
          )
        ).map((r) => this.db.map("learning_courses", r));
      }
      myOnboardings = onboardRows.map((r) => ({
        ...this.db.map("employee_onboardings", r),
        companyName: r.companyName,
      }));
      customDecks = deckRows.map((d) => ({
        id: d.id,
        title: d.title,
        skillName: d.skillName,
        summary: d.summary,
        slideCount: Array.isArray(d.slides) ? d.slides.length : 0,
        quizCount: Array.isArray(d.quiz) ? d.quiz.length : 0,
        createdAt: d.createdAt,
        nodeSummary: nodeSummaryMap.get(String(d.id)) || {
          weakCount: 0,
          reviewingCount: 0,
          masteredCount: 0,
          dueCount: 0,
        },
      }));
    }

    const attachProgress = (course: Row) => ({
      ...course,
      userProgress: progressMap.get(course.id) || null,
      nodeSummary: nodeSummaryMap.get(String(course.id)) || {
        weakCount: 0,
        reviewingCount: 0,
        masteredCount: 0,
        dueCount: 0,
      },
    });

    return {
      publicCourses: publicCourses.map(attachProgress),
      internalCourses: internalCourses.map(attachProgress),
      customDecks,
      onboardings: myOnboardings,
    };
  }

  @Get("career-edu/courses/:id/studio") async getCourseStudio(
    @Req() request: Request,
    @Param("id") courseId: string,
  ) {
    const viewer = await this.optionalActor(request);
    const { studio, isCustomDeck } = await this.resolveEduStudio(courseId, viewer);

    let nodeStates: Record<string, LearningNodeState> = {};
    let userProgress: Row | null = null;
    let highlights: Row[] = [];
    if (viewer) {
      [nodeStates, userProgress, highlights] = await Promise.all([
        this.loadNodeStatesMap(viewer.id, courseId),
        isCustomDeck
          ? Promise.resolve(null)
          : this.db.record("user_course_progress", {
              userId: viewer.id,
              courseId,
            }),
        this.db.records(
          "user_study_highlights",
          "user_id=? AND course_id=?",
          [viewer.id, courseId],
          "ORDER BY created_at DESC LIMIT 80",
        ),
      ]);
    }

    const nowMs = Date.now();
    const dueNodeIds = Object.values(nodeStates)
      .filter(
        (n) =>
          n.status === "WEAK" ||
          n.isBookmarked ||
          (n.nextReviewAt && new Date(n.nextReviewAt).getTime() <= nowMs),
      )
      .map((n) => n.nodeId);

    // Ensure every slide has persisted embeddings for fast highlight RAG & semantic search
    let embeddingMeta = await getCourseEmbeddingSummary(this.db, courseId, studio.slides.length);
    if (embeddingMeta.indexedCount < studio.slides.length && studio.slides.length > 0) {
      embeddingMeta = await indexCourseSlideEmbeddings(this.db, courseId, studio.slides, {
        allowRemote: false,
      });
    }

    return {
      ...studio,
      quiz: studio.quiz.map(({ answerIndex: _a, optionRationales: _r, ...safeQ }) => safeQ),
      nodeStates,
      userProgress,
      highlights,
      dueNodeIds,
      embeddingMeta,
    };
  }

  @Post("career-edu/courses/:id/complete") async completeCourseQuiz(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const { studio, rawCourse, isCustomDeck } = await this.resolveEduStudio(courseId, user);
    const answers = Array.isArray(input.answers) ? input.answers.map((v) => Number(v)) : [];

    const graded = gradeQuizWithBreakdown(studio, answers);
    const moduleIds = Array.isArray(rawCourse.modules)
      ? (rawCourse.modules as Row[]).map((m) => String(m.id || ""))
      : studio.slides.map((s) => s.id);

    return this.db.transaction(async (db) => {
      // Aggregate per unique nodeId so a single attempt never double-increments streak
      // and any missed question on a node keeps that node marked WEAK.
      const nodeSlideMap = new Map<string, string>();
      for (const item of graded.breakdown) {
        if (!nodeSlideMap.has(item.nodeId)) nodeSlideMap.set(item.nodeId, item.slideId);
      }
      for (const nodeId of graded.weakNodeIds) {
        await this.applyNodeOutcome(
          db,
          user.id,
          courseId,
          nodeId,
          nodeSlideMap.get(nodeId) || null,
          "QUIZ_WRONG",
        );
      }
      for (const nodeId of graded.masteredNodeIds) {
        await this.applyNodeOutcome(
          db,
          user.id,
          courseId,
          nodeId,
          nodeSlideMap.get(nodeId) || null,
          "QUIZ_CORRECT",
        );
      }

      let progress: Row | null = null;
      if (!isCustomDeck) {
        const existing = await db.record("user_course_progress", {
          userId: user.id,
          courseId,
        });
        const bestScore = Math.max(
          Number(existing?.quizScore || 0),
          graded.quizScore,
        );
        const badgeNow = Boolean(existing?.badgeAwarded) || graded.passed;
        const payload = {
          completedModules: moduleIds,
          quizScore: bestScore,
          badgeAwarded: badgeNow,
          status: badgeNow ? "COMPLETED" : "IN_PROGRESS",
          completedAt: badgeNow
            ? existing?.completedAt || new Date().toISOString()
            : null,
        };
        progress = existing
          ? await db.write("user_course_progress", payload, {
              userId: user.id,
              courseId,
            })
          : await db.write("user_course_progress", {
              userId: user.id,
              courseId,
              ...payload,
            });

        if (graded.passed && studio.skillName) {
          let skillRow = await db.one(
            "SELECT id FROM skills WHERE LOWER(name)=LOWER(?) LIMIT 1",
            [studio.skillName],
          );
          if (!skillRow) {
            skillRow = await db.write("skills", {
              name: studio.skillName,
              category: "VERIFIED_EDU",
            });
          }
          await db.run(
            "INSERT IGNORE INTO user_skills(user_id, skill_id, level, years_exp) VALUES(?,?, 'INTERMEDIATE', 1.0)",
            [user.id, skillRow.id],
          );
        }
      }

      const nodeStates = await this.loadNodeStatesMap(user.id, courseId);

      return {
        ...(progress || {}),
        passed: graded.passed,
        quizScore: graded.quizScore,
        correctCount: graded.correctCount,
        totalCount: graded.totalCount,
        skillAwarded: !isCustomDeck && graded.passed ? studio.skillName : null,
        breakdown: graded.breakdown,
        weakNodeIds: graded.weakNodeIds,
        masteredNodeIds: graded.masteredNodeIds,
        nodeStates,
      };
    });
  }

  @Post("career-edu/courses/:id/milestones") async updateSlideMilestone(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const { studio } = await this.resolveEduStudio(courseId, user);
    const slideId = typeof input.slideId === "string" ? input.slideId.trim() : "";
    const slide = studio.slides.find((s) => s.id === slideId || s.nodeId === input.nodeId);
    if (!slide) {
      throw new BadRequestException("Không tìm thấy mốc slide hợp lệ.");
    }
    const rawAction = String(input.action || "SLIDE_MASTERED").toUpperCase();
    const allowed: NodeProgressAction[] = [
      "SLIDE_MASTERED",
      "SLIDE_MARK_WEAK",
      "FLASHCARD_KNOWN",
      "FLASHCARD_FORGOT",
    ];
    if (!allowed.includes(rawAction as NodeProgressAction)) {
      throw new BadRequestException("Trạng thái mốc không hợp lệ.");
    }
    const noteOverride =
      typeof input.note === "string" ? input.note.trim().slice(0, 400) || null : undefined;

    const updated = await this.applyNodeOutcome(
      this.db,
      user.id,
      courseId,
      slide.nodeId,
      slide.id,
      rawAction as NodeProgressAction,
      noteOverride,
    );
    const nodeStates = await this.loadNodeStatesMap(user.id, courseId);
    return { nodeState: updated, nodeStates };
  }

  @Post("career-edu/courses/:id/dig-deeper") async digDeeperOnSlide(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const quota = eduAiQuota.consume(user.id);
    if (!quota.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn 35 lượt hỏi giải thích sâu hôm nay.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { studio } = await this.resolveEduStudio(courseId, user);
    const slideId = typeof input.slideId === "string" ? input.slideId.trim() : undefined;
    const questionIndex =
      typeof input.questionIndex === "number" ? input.questionIndex : undefined;
    const userPrompt = typeof input.prompt === "string" ? input.prompt.trim().slice(0, 300) : undefined;

    return generateDigDeeperAnswer(studio, { db: this.db, slideId, questionIndex, userPrompt });
  }

  @Post("career-edu/courses/:id/highlight-ask") async askHighlightedSnippetEndpoint(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await consumePersistentAiQuota(this.db, user, "eduAiDaily");

    const selectedText = typeof input.selectedText === "string" ? input.selectedText.trim() : "";
    if (selectedText.length < 2 || selectedText.length > 550) {
      throw new BadRequestException("Vui lòng bôi đen đoạn nội dung dài từ 2 đến 550 ký tự để hỏi AI.");
    }

    const { studio } = await this.resolveEduStudio(courseId, user);
    const slideId = typeof input.slideId === "string" ? input.slideId.trim() : undefined;
    const rawAction = String(input.action || "EXPLAIN").toUpperCase();
    const allowedActions: HighlightAskAction[] = [
      "EXPLAIN",
      "EXAMPLE",
      "SIMPLIFY",
      "ASK",
      "QUIZ_CHECK",
    ];
    const action: HighlightAskAction = allowedActions.includes(rawAction as HighlightAskAction)
      ? (rawAction as HighlightAskAction)
      : "EXPLAIN";
    const userQuestion =
      typeof input.userQuestion === "string" ? input.userQuestion.trim().slice(0, 360) : undefined;
    const contextText =
      typeof input.contextText === "string" ? input.contextText.trim().slice(0, 700) : undefined;
    const history = Array.isArray(input.history)
      ? (input.history as Row[])
          .slice(-4)
          .map((h) => ({
            role: (h?.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
            text: typeof h?.text === "string" ? h.text.trim().slice(0, 300) : "",
          }))
          .filter((h) => h.text.length > 0)
      : [];

    return explainHighlightedSnippet(studio, {
      db: this.db,
      selectedText,
      action,
      userQuestion,
      slideId,
      contextText,
      history,
    });
  }

  @Post("career-edu/courses/:id/highlight-ask/stream")
  async streamHighlightedSnippetEndpoint(
    @Req() request: Request & { on?: (ev: string, fn: () => void) => void },
    @Res()
    res: {
      status(code: number): void;
      setHeader(name: string, value: string): void;
      flushHeaders?: () => void;
      write(chunk: string): boolean;
      end(): void;
      headersSent?: boolean;
      writableEnded?: boolean;
    },
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);

    const selectedText = typeof input.selectedText === "string" ? input.selectedText.trim() : "";
    const userQuestion =
      typeof input.userQuestion === "string" ? input.userQuestion.trim().slice(0, 360) : "";

    if (selectedText.length > 550) {
      throw new BadRequestException("Đoạn bôi đen tối đa 550 ký tự.");
    }
    if (selectedText.length < 2 && userQuestion.length < 2) {
      throw new BadRequestException(
        "Vui lòng bôi đen đoạn nội dung hoặc nhập câu hỏi (từ 2 ký tự trở lên).",
      );
    }

    const { studio } = await this.resolveEduStudio(courseId, user);
    const slideId = typeof input.slideId === "string" ? input.slideId.trim() : undefined;
    const matchedSlide = studio.slides.find((s) => s.id === slideId) || studio.slides[0];
    const rawAction = String(
      input.action || (selectedText ? "EXPLAIN" : "ASK"),
    ).toUpperCase();
    const allowedActions: HighlightAskAction[] = [
      "EXPLAIN",
      "EXAMPLE",
      "SIMPLIFY",
      "ASK",
      "QUIZ_CHECK",
    ];
    const action: HighlightAskAction = allowedActions.includes(rawAction as HighlightAskAction)
      ? (rawAction as HighlightAskAction)
      : selectedText
        ? "EXPLAIN"
        : "ASK";
    const contextText =
      typeof input.contextText === "string" ? input.contextText.trim().slice(0, 700) : undefined;
    const history = Array.isArray(input.history)
      ? (input.history as Row[])
          .slice(-6)
          .map((h) => ({
            role: (h?.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
            text: typeof h?.text === "string" ? h.text.trim().slice(0, 360) : "",
          }))
          .filter((h) => h.text.length > 0)
      : [];

    // Peek exact + semantic AI cache BEFORE charging daily quota (0-cost cache hits never burn quota!)
    const precheckedHit = await peekHighlightStreamCache(this.db, studio, {
      selectedText,
      action,
      userQuestion: userQuestion || undefined,
      slideId: matchedSlide.id,
      history,
    });
    if (!precheckedHit) {
      await consumePersistentAiQuota(this.db, user, "eduAiDaily");
    }

    // Open SSE stream cleanly after all validations succeed
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("X-AI-Cache", precheckedHit ? `HIT:${precheckedHit.layer}` : "MISS");
    res.flushHeaders?.();

    const writeEvent = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const controller = new AbortController();
    request.on?.("close", () => {
      if (!res.writableEnded) controller.abort();
    });

    writeEvent("meta", {
      action,
      selectedText,
      userQuestion,
      citedSlideId: matchedSlide.id,
      citedSlideTitle: matchedSlide.title,
      citedSlideOrder: matchedSlide.order,
      citedNodeId: matchedSlide.nodeId,
      cached: Boolean(precheckedHit),
      cacheLayer: precheckedHit?.layer || null,
    });

    try {
      const done = await streamHighlightedSnippet(
        studio,
        {
          db: this.db,
          selectedText,
          action,
          userQuestion: userQuestion || undefined,
          slideId: matchedSlide.id,
          contextText,
          history,
          precheckedHit,
        },
        {
          signal: controller.signal,
          onDelta: (chunk) => {
            if (!controller.signal.aborted) {
              writeEvent("delta", { text: chunk });
            }
          },
        },
      );
      writeEvent("done", done);
    } catch (err) {
      writeEvent("error", {
        message:
          err instanceof Error
            ? err.message
            : "Kết nối AI đang tạm gián đoạn. Vui lòng thử lại.",
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  @Post("career-edu/courses/:id/highlights") async saveStudyHighlightEndpoint(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const { studio } = await this.resolveEduStudio(courseId, user);

    const selectedText = typeof input.selectedText === "string" ? input.selectedText.trim() : "";
    if (selectedText.length < 2 || selectedText.length > 580) {
      throw new BadRequestException("Đoạn bôi đen cần dài từ 2 đến 580 ký tự.");
    }

    const rawColor = String(input.color || "YELLOW").toUpperCase();
    const color = ["YELLOW", "GREEN", "RED", "BLUE"].includes(rawColor) ? rawColor : "YELLOW";
    const slideId = typeof input.slideId === "string" ? input.slideId.trim().slice(0, 40) : null;
    const matchedSlide = studio.slides.find((s) => s.id === slideId) || studio.slides[0];
    const nodeId =
      (typeof input.nodeId === "string" && input.nodeId.trim().slice(0, 40)) ||
      matchedSlide?.nodeId ||
      null;
    const actionType = String(input.actionType || "HIGHLIGHT").toUpperCase().slice(0, 24);
    const userQuestion =
      typeof input.userQuestion === "string" && input.userQuestion.trim()
        ? input.userQuestion.trim().slice(0, 400)
        : null;
    const aiAnswer =
      typeof input.aiAnswer === "string" && input.aiAnswer.trim()
        ? input.aiAnswer.trim().slice(0, 4000)
        : null;
    const note =
      typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 500) : null;

    const saved = await this.db.write("user_study_highlights", {
      userId: user.id,
      courseId,
      slideId: matchedSlide?.id || slideId,
      nodeId,
      selectedText,
      color,
      actionType,
      userQuestion,
      aiAnswer,
      note,
    });

    // If learner marks a RED (needs-review) highlight, automatically sync weak milestone to Knowledge Tree!
    let nodeStates: Record<string, LearningNodeState> | undefined;
    if (color === "RED" && nodeId && input.syncWeakNode !== false) {
      await this.applyNodeOutcome(
        this.db,
        user.id,
        courseId,
        nodeId,
        matchedSlide?.id || slideId,
        "SLIDE_MARK_WEAK",
        note || `Highlight cần ôn: "${selectedText.slice(0, 140)}"`,
      );
      nodeStates = await this.loadNodeStatesMap(user.id, courseId);
    }

    const highlights = await this.db.records(
      "user_study_highlights",
      "user_id=? AND course_id=?",
      [user.id, courseId],
      "ORDER BY created_at DESC LIMIT 80",
    );

    return { highlight: saved, highlights, ...(nodeStates ? { nodeStates } : {}) };
  }

  @Delete("career-edu/courses/:id/highlights/:highlightId") async deleteStudyHighlightEndpoint(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Param("highlightId") highlightId: string,
  ) {
    const user = await actor(this.db, request, true);
    const row = await found(this.db, "user_study_highlights", { id: highlightId });
    if (row.userId !== user.id && user.role !== "ADMIN") {
      throw new ForbiddenException("Bạn không có quyền xóa đoạn highlight này.");
    }
    await this.db.run("DELETE FROM user_study_highlights WHERE id=? AND user_id=?", [
      highlightId,
      user.id,
    ]);
    const highlights = await this.db.records(
      "user_study_highlights",
      "user_id=? AND course_id=?",
      [user.id, courseId],
      "ORDER BY created_at DESC LIMIT 80",
    );
    return { deleted: true, id: highlightId, highlights };
  }

  @Post("career-edu/courses/:id/weak-drill") async createWeakSpotDrill(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const quota = eduAiQuota.consume(user.id);
    if (!quota.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn lượt tạo bài luyện AI hôm nay.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { studio } = await this.resolveEduStudio(courseId, user);
    const requestedNodes = Array.isArray(input.nodeIds)
      ? input.nodeIds.map((x) => String(x)).filter(Boolean)
      : [];

    let targetNodes = requestedNodes;
    if (targetNodes.length === 0) {
      const states = await this.loadNodeStatesMap(user.id, courseId);
      targetNodes = Object.values(states)
        .filter((n) => n.status === "WEAK" || n.status === "REVIEWING" || n.isBookmarked)
        .map((n) => n.nodeId);
    }

    const drill = await generateWeakSpotDrill(studio, targetNodes);
    const drillId = randomUUID();
    weakDrillCache.set(drillId, {
      userId: user.id,
      courseId,
      questions: drill.questions,
    });

    return {
      drillId,
      source: drill.source,
      targetNodeIds: targetNodes,
      questions: drill.questions.map(
        ({ answerIndex: _a, optionRationales: _r, ...safeQ }) => safeQ,
      ),
    };
  }

  @Post("career-edu/courses/:id/weak-drill/submit") async submitWeakSpotDrill(
    @Req() request: Request,
    @Param("id") courseId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const { studio } = await this.resolveEduStudio(courseId, user);
    const drillId = typeof input.drillId === "string" ? input.drillId.trim() : "";
    const cached = drillId ? weakDrillCache.get(drillId) : undefined;
    if (!cached || cached.userId !== user.id || cached.courseId !== courseId) {
      throw new BadRequestException("Phiên luyện điểm yếu đã hết hạn. Hãy bấm tạo bộ câu hỏi mới.");
    }
    const answers = Array.isArray(input.answers) ? input.answers.map((v) => Number(v)) : [];
    const graded = gradeQuizWithBreakdown(studio, answers, cached.questions);

    await this.db.transaction(async (db) => {
      const nodeSlideMap = new Map<string, string>();
      for (const item of graded.breakdown) {
        if (!nodeSlideMap.has(item.nodeId)) nodeSlideMap.set(item.nodeId, item.slideId);
      }
      for (const nodeId of graded.weakNodeIds) {
        await this.applyNodeOutcome(
          db,
          user.id,
          courseId,
          nodeId,
          nodeSlideMap.get(nodeId) || null,
          "QUIZ_WRONG",
        );
      }
      for (const nodeId of graded.masteredNodeIds) {
        await this.applyNodeOutcome(
          db,
          user.id,
          courseId,
          nodeId,
          nodeSlideMap.get(nodeId) || null,
          "QUIZ_CORRECT",
        );
      }
    });

    const nodeStates = await this.loadNodeStatesMap(user.id, courseId);
    return {
      ...graded,
      nodeStates,
    };
  }

  @Get("career-edu/review-queue") async getSpacedReviewQueue(@Req() request: Request) {
    const user = await actor(this.db, request);
    const [nodes, courses, decks] = await Promise.all([
      this.db.records("user_learning_nodes", "user_id=?", [user.id]),
      this.db.records("learning_courses", "1=1", [], "LIMIT 100"),
      this.db.records("user_study_decks", "user_id=?", [user.id], "ORDER BY created_at DESC LIMIT 20"),
    ]);

    const courseLookup = new Map<string, CourseStudioModel>();
    for (const c of courses) {
      courseLookup.set(String(c.id), synthesizeCourseStudio(c, { isCustomDeck: false }));
    }
    for (const d of decks) {
      courseLookup.set(String(d.id), synthesizeCourseStudio(d, { isCustomDeck: true }));
    }

    const nowMs = Date.now();
    const items = [];
    for (const n of nodes) {
      const studio = courseLookup.get(String(n.courseId));
      if (!studio) continue;
      const isDue =
        n.status === "WEAK" ||
        Boolean(n.isBookmarked) ||
        (n.nextReviewAt && new Date(n.nextReviewAt).getTime() <= nowMs);
      if (!isDue) continue;
      const slide = studio.slides.find(
        (s) => s.id === String(n.slideId || "") || s.nodeId === String(n.nodeId),
      );
      items.push({
        courseId: studio.courseId,
        courseTitle: studio.title,
        skillName: studio.skillName,
        isCustomDeck: studio.isCustomDeck,
        nodeId: String(n.nodeId),
        slideId: slide?.id || String(n.slideId || "s1"),
        slideTitle: slide?.title || studio.title,
        status: String(n.status),
        masteryScore: Number(n.masteryScore || 0),
        wrongCount: Number(n.wrongCount || 0),
        userMilestoneNote: n.userMilestoneNote ? String(n.userMilestoneNote) : null,
        nextReviewAt: n.nextReviewAt ? new Date(n.nextReviewAt).toISOString() : null,
      });
    }

    items.sort((a, b) => {
      if (a.status === "WEAK" && b.status !== "WEAK") return -1;
      if (b.status === "WEAK" && a.status !== "WEAK") return 1;
      return a.masteryScore - b.masteryScore;
    });

    return {
      dueCount: items.length,
      weakCount: items.filter((i) => i.status === "WEAK").length,
      items: items.slice(0, 20),
    };
  }

  @Post("career-edu/study-decks/extract-source") async extractStudyDeckSourceEndpoint(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const quota = studySourceExtractQuota.consume(user.id);
    if (!quota.allowed) {
      throw new HttpException(
        "Bạn đã đạt giới hạn đọc 50 tài liệu nguồn hôm nay. Vui lòng thử lại vào ngày mai.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const mode = String(input.mode || "FILE").toUpperCase();
    try {
      if (mode === "URL") {
        const rawUrl = typeof input.url === "string" ? input.url.trim() : "";
        const extracted = await extractStudyUrlSource(rawUrl);
        return extracted;
      }

      const fileName = typeof input.fileName === "string" ? input.fileName.trim() : "";
      const mimeType = typeof input.mimeType === "string" ? input.mimeType.trim() : "";
      const rawBase64 = typeof input.contentBase64 === "string" ? input.contentBase64.trim() : "";
      if (!fileName || !rawBase64) {
        throw new BadRequestException("Thiếu tên tệp hoặc dữ liệu tải lên.");
      }
      const cleanB64 = rawBase64.replace(/^data:[^;]+;base64,/, "");
      const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
      if (estimatedBytes > MAX_STUDY_FILE_BYTES + 4096) {
        throw new BadRequestException("Mỗi tệp tải lên tối đa 8 MB.");
      }
      const bytes = Buffer.from(cleanB64, "base64");
      consumeStudyStorageQuota(String(user.id), bytes.length);
      const extracted = await extractStudyFileSource({
        db: this.db,
        fileName,
        mimeType,
        bytes,
        ownerId: String(user.id),
      });
      return extracted;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new BadRequestException(
        err instanceof Error ? err.message : "Không thể đọc nội dung từ tài liệu này.",
      );
    }
  }

  @Get("career-edu/assets/:sha256/:fileName")
  async getStudyVisualAsset(
    @Req() request: Request,
    @Res()
    res: {
      status(code: number): void;
      setHeader(name: string, value: string): void;
      end(data?: Buffer | string): void;
    },
    @Param("sha256") sha256: string,
    @Param("fileName") fileName: string,
  ) {
    const user = await actor(this.db, request);
    const resolved = resolveSafeStudyAssetFile(sha256, fileName);
    if (!resolved) {
      throw new NotFoundException("Không tìm thấy tệp hình slide gốc.");
    }
    const cleanHash = sha256.toLowerCase();
    const isAdminViewer =
      user.role === "ADMIN" || hasAdminPermission(user, "EDU_MANAGE");
    let authorized = isAdminViewer || isStudyAssetOwnedBy(cleanHash, String(user.id));
    if (!authorized) {
      const deckRef = await this.db
        .one(
          "SELECT id FROM user_study_decks WHERE user_id=? AND slides LIKE ? LIMIT 1",
          [user.id, `%${cleanHash}%`],
        )
        .catch(() => null);
      authorized = Boolean(deckRef);
    }
    if (!authorized) {
      throw new NotFoundException("Không tìm thấy tệp hình slide gốc.");
    }
    const stat = statSync(resolved.absPath);
    const etag = `"${cleanHash.slice(0, 16)}-${stat.size}"`;
    if (request.headers["if-none-match"] === etag) {
      res.status(304);
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", "private, max-age=86400, immutable");
      res.end();
      return;
    }
    const bytes = readFileSync(resolved.absPath);
    res.status(200);
    res.setHeader("Content-Type", resolved.mimeType);
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, max-age=86400, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; sandbox",
    );
    res.end(bytes);
  }

  @Post("career-edu/study-decks/generate") async createCustomStudyDeckEndpoint(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const skillName = typeof input.skillName === "string" ? input.skillName.trim() : "";
    const sourceText = typeof input.sourceText === "string" ? input.sourceText.trim() : "";
    const preserveVisualSlides = true;
    const rawSources = Array.isArray(input.sources) ? (input.sources as Row[]) : [];
    const sources: StudyDeckSourceInput[] = rawSources
      .slice(0, 8)
      .map((s) => ({
        name: typeof s?.name === "string" ? s.name.trim().slice(0, 140) : "Tài liệu",
        type: typeof s?.type === "string" ? s.type.trim().slice(0, 24) : "FILE",
        text: typeof s?.text === "string" ? s.text.trim().slice(0, 28_000) : "",
        meta: typeof s?.meta === "string" ? s.meta.trim().slice(0, 80) : "",
        assetSha256:
          typeof s?.assetSha256 === "string" && /^[a-f0-9]{64}$/i.test(s.assetSha256)
            ? s.assetSha256
            : undefined,
        visualPages: Array.isArray(s?.visualPages) ? s.visualPages.slice(0, 60) : undefined,
      }))
      .filter((s) => s.text.length >= 20 || (Array.isArray(s.visualPages) && s.visualPages.length > 0));

    const slideCountRaw = Number(input.slideCount ?? 7);
    const slideCount = Number.isFinite(slideCountRaw)
      ? Math.max(5, Math.min(12, Math.round(slideCountRaw)))
      : 7;
    const style = String(input.style || "CONCISE").toUpperCase() === "PRESENTER"
      ? "PRESENTER"
      : "CONCISE";

    if (title.length < 3 || title.length > 180) {
      throw new BadRequestException("Tiêu đề bộ ôn tập cần từ 3 đến 180 ký tự.");
    }

    const hasAnyVisualPages = sources.some(
      (s) => Array.isArray(s.visualPages) && s.visualPages.length > 0,
    );
    const totalCombinedChars =
      sourceText.length + sources.reduce((acc, s) => acc + s.text.length, 0);
    if ((totalCombinedChars < 80 && !hasAnyVisualPages) || totalCombinedChars > 120_000) {
      throw new BadRequestException(
        "Tổng nội dung từ các tệp / ghi chú cần từ 80 đến 120.000 ký tự để phân tích thành bộ Slide.",
      );
    }

    const safetySample = [
      title,
      sourceText.slice(0, 1200),
      ...sources.slice(0, 4).map((s) => `${s.name}: ${s.text.slice(0, 500)}`),
    ]
      .filter(Boolean)
      .join("\n");

    const safety = await evaluateContentSafety({
      db: this.db,
      scope: "POST",
      text: safetySample,
      userId: user.id,
      skipDuplicateCheck: true,
      forceSkipAi: true,
    });
    if (!safety.allowed || safety.action === "BLOCK") {
      throw new BadRequestException(safety.reason || "Nội dung tài liệu không phù hợp.");
    }

    await consumePersistentAiQuota(this.db, user, "studyDeckMonthly");

    const generated = await generateCustomStudyDeck({
      db: this.db,
      title,
      skillName: skillName || title,
      sourceText,
      sources,
      slideCount,
      style,
      preserveVisualSlides,
    });

    const saved = await this.db.write("user_study_decks", {
      userId: user.id,
      title: generated.title,
      skillName: generated.skillName,
      summary: generated.summary,
      sourceExcerpt: generated.sourceExcerpt.slice(0, 600),
      slides: generated.slides,
      knowledgeTree: generated.knowledgeTree,
      quiz: generated.quiz,
    });

    // Immediately compute & persist per-slide embeddings in 1 batch call for highlight RAG & semantic search
    const embeddingMeta = await indexCourseSlideEmbeddings(
      this.db,
      String(saved.id),
      generated.slides,
    );

    return {
      id: saved.id,
      title: saved.title,
      skillName: saved.skillName,
      summary: saved.summary,
      slideCount: generated.slides.length,
      quizCount: generated.quiz.length,
      sourceCount: sources.length + (sourceText.length >= 20 ? 1 : 0),
      source: generated.source,
      cached: Boolean(generated.cached),
      preservedVisualCount: generated.preservedVisualCount || 0,
      embeddingMeta,
    };
  }

  @Delete("career-edu/study-decks/:id") async deleteCustomStudyDeck(
    @Req() request: Request,
    @Param("id") deckId: string,
  ) {
    const user = await actor(this.db, request, true);
    const deck = await found(this.db, "user_study_decks", { id: deckId });
    if (deck.userId !== user.id && user.role !== "ADMIN") {
      throw new ForbiddenException("Bạn không có quyền xóa bộ ôn tập này.");
    }
    await this.db.run("DELETE FROM user_learning_nodes WHERE user_id=? AND course_id=?", [
      user.id,
      deckId,
    ]);
    await this.db.run("DELETE FROM study_slide_embeddings WHERE course_id=?", [deckId]);
    await this.db.run("DELETE FROM user_study_decks WHERE id=?", [deckId]);
    return { deleted: true, id: deckId };
  }

  // --- CV Helper: Bullet Enhancer ---
  @Post("cv-studio/enhance-bullet") async enhanceCvBullet(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    await actor(this.db, request, true);
    const raw = typeof input.text === "string" ? input.text.trim() : "";
    const roleHint =
      typeof input.targetRole === "string" && input.targetRole.trim()
        ? input.targetRole.trim()
        : "chuyên môn";
    if (!raw || raw.length > 1000) {
      throw new BadRequestException("Nội dung cần tối ưu không hợp lệ.");
    }
    const clean = raw.replace(/^[•\-*]\s*/, "").replace(/\.$/, "");
    const hasMetric = /\d+\s*(%|ms|s|x|k|m|triệu|nghìn|giờ|ngày|dự án|người)/i.test(
      clean,
    );
    const suggestions = [
      hasMetric
        ? `Chủ trì tối ưu hóa và triển khai (${clean}), đảm bảo chất lượng và nâng cao hiệu suất cho vị trí ${roleHint}.`
        : `${clean} — cải thiện [X]% hiệu suất xử lý và rút ngắn thời gian hoàn thành thông qua chuẩn hóa quy trình.`,
      `Phụ trách hạng mục "${clean.slice(0, 90)}", phối hợp liên phòng ban đạt kết quả vượt [X]% mục tiêu đề ra.`,
    ];
    return { original: raw, suggestions };
  }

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
