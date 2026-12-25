import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import {
  assertSafeCrawlUrl,
  DailyQuotaLimiter,
  inspectPromptInjection,
  scrubPii,
} from "./ai-guardrails.js";
import {
  buildSuggestedQuestions,
  chunkSections,
  contentHash,
  crawlCompanyWebsite,
  extractMeaningfulTokens,
  htmlToCleanSections,
  jaroWinkler,
  retrieveCompanyKnowledge,
  stripLegalAffixes,
  syncCompanyInternalFacts,
  TRUST_TIER_LABELS,
  type KnowledgeTopic,
  type KnowledgeTrustTier,
  type RetrievedChunk,
} from "./knowledge-pipeline.js";

export { jaroWinkler };
export function retrieveHybridRrf<T extends { id: string; title?: string; content: string }>(
  query: string,
  chunks: T[],
  topK = 3,
): Array<T & { rrfScore: number }> {
  const qTokens = extractMeaningfulTokens(query);
  if (!chunks.length || !qTokens.length) return [];
  const qSet = new Set(qTokens);
  const scored = chunks.map((chunk) => {
    const docTokens = extractMeaningfulTokens(`${chunk.title || ""} ${chunk.content}`);
    const docSet = new Set(docTokens);
    let hits = 0;
    for (const t of qSet) if (docSet.has(t)) hits += 1;
    const bm25Like = hits / Math.max(1, Math.sqrt(docTokens.length));
    const coverage = hits / Math.max(1, qSet.size);
    return { chunk, bm25Like, coverage };
  });
  const byBm25 = [...scored].sort((a, b) => b.bm25Like - a.bm25Like);
  const byCov = [...scored].sort((a, b) => b.coverage - a.coverage);
  const k = 60;
  return scored
    .map((item) => {
      const r1 = byBm25.indexOf(item) + 1;
      const r2 = byCov.indexOf(item) + 1;
      const rrfScore = 1 / (k + r1) + 1 / (k + r2) + item.coverage * 0.05;
      return { ...item.chunk, rrfScore };
    })
    .sort((a, b) => b.rrfScore - a.rrfScore)
    .slice(0, topK);
}
import {
  getPublicAiConfig,
  hydrateAiConfigFromDb,
  persistAiConfigToDb,
  runCompanyQaAgent,
  saveRuntimeAiConfig,
  testActiveAiConnection,
  testActiveTtsConnection,
} from "./ai-gateway.js";
import {
  computeCacheKey,
  getCachedAiResponse,
  normalizeCacheText,
  setCachedAiResponse,
} from "./ai-cache.js";
import { requireAdminPermission } from "./rbac.js";
import { extractClientIp } from "./security.js";
import { consumePersistentAiQuota } from "./monetization.js";
import { optionalActor, qaCache } from "./intelligence-shared.js";

const qaQuota = new DailyQuotaLimiter(30);
const briefQuota = new DailyQuotaLimiter(10);

@Controller("api/v1")
export class IntelligenceController {
  constructor(@Inject(Database) private readonly db: Database) {}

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
    const viewer = await optionalActor(this.db, request);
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

  @Post("admin/ai-config/test-tts") async adminTestTts(@Req() request: Request) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");
    await hydrateAiConfigFromDb(this.db);
    return testActiveTtsConnection();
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
}
