import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, companyAccess, found, type Request } from "./access.js";
import {
  DailyQuotaLimiter,
  inspectPromptInjection,
  scrubPii,
} from "./ai-guardrails.js";
import {
  getLastTtsDiagnostic,
  getPublicVoiceCapabilities,
  splitVietnameseSpeechChunks,
  synthesizeInterviewSpeech,
  synthesizeInterviewSpeechBatch,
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
  inferIndustryCode,
  normalizeLevelCode,
  runEduMicroLessonAgent,
  runInterviewEvaluatorAgent,
} from "./interview-agents.js";
import {
  awardCompanionPracticeReward,
  buildPersonaPromptGuidance,
  buildQuickFollowUpQuestion,
} from "./ai-companion-catalog.js";
import {
  computeCacheKey,
  getCachedAiResponse,
  normalizeCacheText,
  setCachedAiResponse,
} from "./ai-cache.js";
import { consumePersistentAiQuota } from "./monetization.js";
import {
  formatLlmMessageForActor,
  isAdminActorLike,
  LLM_USER_MAINTENANCE_MESSAGE,
  recordPlatformError,
} from "./platform-errors.js";
import { evaluateContentSafety } from "./content-safety.js";
import { requireOrgPermission } from "./org-rbac.js";
import {
  getAiGovernancePolicy,
  shouldUseOfflineEval,
} from "./intelligence-shared.js";

const voiceSttQuota = new DailyQuotaLimiter(30);
const voiceTtsQuota = new DailyQuotaLimiter(60);

@Controller("api/v1")
export class InterviewQuickVoiceController {
  constructor(@Inject(Database) private readonly db: Database) {}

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
    if (questionId && /^[a-z0-9-]{36}$/i.test(questionId)) {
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
    const coachPersona =
      typeof input.coachPersona === "string" &&
      ["friendly", "strict", "concise"].includes(input.coachPersona)
        ? input.coachPersona
        : "friendly";
    const isFollowUp = Boolean(input.isFollowUp);
    const rewardRefId = `${questionRow ? String(questionRow.id) : normalizeCacheText(questionText).slice(0, 48)}${isFollowUp ? ":followup" : ""}`;

    if (evalHit?.responseJson) {
      const cachedScore = Number(evalHit.responseJson.score ?? 0);
      const cachedInj = Boolean(evalHit.responseJson.evaluation?.injectionAttempt);
      const reward = await awardCompanionPracticeReward(this.db, user.id, {
        eventType: isFollowUp ? "FOLLOW_UP" : "QUICK_DRILL",
        refId: rewardRefId,
        score: cachedScore,
        injectionAttempt: cachedInj,
      });
      const followUpQuestion =
        !isFollowUp && !cachedInj && cachedScore >= 50
          ? buildQuickFollowUpQuestion({
              questionType,
              skillTag,
              score: cachedScore,
              gaps: evalHit.responseJson.evaluation?.gaps,
              persona: coachPersona,
            })
          : null;
      return {
        ...evalHit.responseJson,
        evaluation: {
          ...(evalHit.responseJson.evaluation || {}),
          inputMode,
          voiceMetrics,
        },
        followUpQuestion,
        reward,
        cached: true,
        cacheLayer: evalHit.layer,
      };
    }

    await consumePersistentAiQuota(this.db, user, "mockEvalDaily");
    const offlineGate = await shouldUseOfflineEval(this.db, user);
    const elapsedMs =
      input.elapsedMs != null && Number.isFinite(Number(input.elapsedMs))
        ? Math.max(0, Math.round(Number(input.elapsedMs)))
        : undefined;

    const personaHint = buildPersonaPromptGuidance(coachPersona);
    const evalRes = await runInterviewEvaluatorAgent({
      db: this.db,
      userId: user.id,
      companyId: null,
      industry,
      roleTitle,
      level,
      questionType,
      questionText,
      whyAsked: `${whyAsked}\n[Phong cách phản hồi: ${personaHint}]`,
      rubric,
      skillTag,
      userAnswer: answer,
      availableCourses,
      voiceMetrics,
      offline: offlineGate.offline,
      elapsedMs,
    });

    const courseId =
      evalRes.output.recommendedEdu?.courseId ||
      (questionRow?.linkedCourseId ? String(questionRow.linkedCourseId) : null);
    const matchedCourse = courseId
      ? availableCourses.find((c) => c.id === courseId) || null
      : null;

    const reward = await awardCompanionPracticeReward(this.db, user.id, {
      eventType: isFollowUp ? "FOLLOW_UP" : "QUICK_DRILL",
      refId: rewardRefId,
      score: Number(evalRes.output.score || 0),
      injectionAttempt: Boolean(evalRes.output.injectionAttempt),
    });

    const followUpQuestion =
      !isFollowUp && !evalRes.output.injectionAttempt && Number(evalRes.output.score || 0) >= 50
        ? buildQuickFollowUpQuestion({
            questionType,
            skillTag,
            score: Number(evalRes.output.score || 0),
            gaps: evalRes.output.gaps,
            persona: coachPersona,
          })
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
      followUpQuestion,
      reward,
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
      void recordPlatformError(
        {
          source: "LLM_ERROR",
          severity: "HIGH",
          errorCode: "LLM_STT_UNAVAILABLE",
          title: "Voice STT không phản hồi (Interview Voice)",
          message: "STT provider không khả dụng hoặc chưa cấu hình khóa.",
          routePath: "/api/v1/interview/voice/transcribe",
          userId: String(user.id),
          userEmail: String(user.email || ""),
        },
        this.db,
      );
      return {
        ok: false,
        transcript: "",
        lowAudioWarning: formatLlmMessageForActor(
          user,
          "STT provider chưa phản hồi kịp lúc này (kiểm tra Gemini API key hoặc kết nối).",
          LLM_USER_MAINTENANCE_MESSAGE,
        ),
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
    const voice = "male";
    const speed = Number(input.speed ?? 1.0);

    // Enforce real subscription-plan daily TTS quota (Admins & unlimited plans pass automatically)
    try {
      await consumePersistentAiQuota(this.db, user, "voiceTtsDaily");
    } catch (err) {
      res.status(200).json({
        fallback: "browser",
        reason: "PLAN_QUOTA_REACHED",
        message:
          err instanceof Error
            ? err.message
            : "Bạn đã dùng hết lượt đọc giọng AI hôm nay của gói hiện tại.",
      });
      return;
    }

    const quota = voiceTtsQuota.consume(`tts:${user.id}`);
    if (!quota.allowed) {
      res.status(200).json({
        fallback: "browser",
        reason: "QUOTA_REACHED",
        message: "Bạn đang gửi yêu cầu đọc quá nhanh, chuyển tạm sang giọng trình duyệt.",
      });
      return;
    }

    const synth = await synthesizeInterviewSpeech({ text, voice, speed });
    if (!synth) {
      const diag = getLastTtsDiagnostic();
      const adminViewer = isAdminActorLike(user);
      res.status(200).json({
        fallback: "browser",
        reason: adminViewer ? diag.code || "NO_AUDIO_PROVIDER" : "AI_MAINTENANCE",
        message: formatLlmMessageForActor(
          user,
          diag.message || "Chưa cấu hình khóa AI cho giọng đọc — chuyển sang giọng trình duyệt.",
          LLM_USER_MAINTENANCE_MESSAGE,
        ),
      });
      return;
    }

    const safeHeaderToken = (v: unknown) =>
      String(v || "")
        .replace(/[^\x20-\x7e]/g, "")
        .trim()
        .slice(0, 80);
    res.setHeader("Content-Type", safeHeaderToken(synth.mimeType) || "audio/mpeg");
    res.setHeader("Content-Length", String(synth.audio.length));
    res.setHeader("X-Voice-Cache", synth.cacheHit ? "HIT" : "MISS");
    res.setHeader("X-Voice-Provider", safeHeaderToken(synth.provider));
    res.setHeader("X-Voice-Model", safeHeaderToken(synth.model));
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.status(200).send(synth.audio);
  }

  /**
   * Pipelined Sentence-Chunked TTS Batch endpoint for ultra-low TTFA (< 0.9s):
   * - Accepts either { text } (auto-split into fast Chunk 0 <= 95 chars + Chunks 1..N)
   *   OR { texts: string[] } (explicit batch)
   * - Supports { turnKey, chunkIndex } so pipelined client calls for Chunk 0 & Chunks 1..N
   *   of the SAME question only consume 1 voiceTtsDaily quota unit!
   */
  private readonly chargedTtsTurns = new Map<string, number>();

  private consumeTtsTurnOnce(userId: string, turnKey: string): boolean {
    const now = Date.now();
    if (this.chargedTtsTurns.size > 2000) {
      for (const [k, exp] of this.chargedTtsTurns.entries()) {
        if (exp <= now) this.chargedTtsTurns.delete(k);
      }
    }
    const key = `${userId}:${turnKey.slice(0, 64)}`;
    const existing = this.chargedTtsTurns.get(key);
    if (existing && existing > now) return false;
    this.chargedTtsTurns.set(key, now + 15 * 60_000);
    return true;
  }

  @Post("interview/voice/speak-batch")
  @HttpCode(200)
  async speakInterviewBatch(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    const voice = "male";
    const speed = Number(input.speed ?? 1.0);
    const turnKey =
      typeof input.turnKey === "string" && input.turnKey.trim()
        ? input.turnKey.trim().slice(0, 64)
        : "";

    // Synthesize each question as a single continuous natural utterance (<= 700 chars)
    // to prevent choppy prosody/pitch resets between segments.
    let texts: string[] = [];
    if (Array.isArray(input.texts)) {
      texts = input.texts
        .map((t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 700))
        .filter((t) => t.length >= 2)
        .slice(0, 4);
    } else if (typeof input.text === "string" && input.text.trim().length >= 2) {
      const clean = input.text.replace(/\s+/g, " ").trim().slice(0, 700);
      texts = clean ? [clean] : [];
    }
    if (!texts.length) {
      throw new BadRequestException("Vui lòng cung cấp nội dung cần đọc.");
    }

    // Deduct at most 1 voiceTtsDaily unit per logical question/turn
    const shouldCharge = !turnKey || this.consumeTtsTurnOnce(user.id, turnKey);
    if (shouldCharge) {
      try {
        await consumePersistentAiQuota(this.db, user, "voiceTtsDaily");
      } catch (err) {
        return {
          fallback: "browser",
          reason: "PLAN_QUOTA_REACHED",
          message:
            err instanceof Error
              ? err.message
              : "Bạn đã dùng hết lượt đọc giọng AI hôm nay của gói hiện tại.",
          chunks: [],
        };
      }
    }

    const batch = await synthesizeInterviewSpeechBatch({
      texts,
      voice,
      speed,
      concurrency: 2,
    });

    const readyChunks = batch.chunks
      .filter((c) => Boolean(c.result))
      .map((c) => ({
        index: c.index,
        text: c.text,
        mimeType: c.result!.mimeType,
        audioBase64: c.result!.audio.toString("base64"),
        provider: c.result!.provider,
        model: c.result!.model,
        cacheHit: c.result!.cacheHit,
        latencyMs: c.result!.latencyMs,
      }));

    if (!readyChunks.length) {
      const diag = getLastTtsDiagnostic();
      const adminViewer = isAdminActorLike(user);
      return {
        fallback: "browser",
        reason: adminViewer ? diag.code || "NO_AUDIO_PROVIDER" : "AI_MAINTENANCE",
        message: formatLlmMessageForActor(
          user,
          diag.message || "Chưa cấu hình khóa AI cho giọng đọc — chuyển sang giọng trình duyệt.",
          LLM_USER_MAINTENANCE_MESSAGE,
        ),
        chunks: [],
      };
    }

    return {
      ok: true,
      chunks: readyChunks,
      chunkCount: readyChunks.length,
      totalLatencyMs: batch.totalLatencyMs,
    };
  }

  /**
   * Low-priority Lookahead Prefetch: warms next question (N+1) into server disk cache
   * in background so switching to the next question achieves < 50ms TTFA.
   */
  @Post("interview/voice/prefetch")
  @HttpCode(200)
  async prefetchInterviewSpeech(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    const quota = voiceTtsQuota.consume(`tts-prefetch:${user.id}`);
    if (!quota.allowed) {
      return { ok: true, queued: 0, throttled: true };
    }
    const voice = "male";
    const speed = Number(input.speed ?? 1.0);
    const rawTexts = Array.isArray(input.texts) ? input.texts.slice(0, 3) : [];
    const clipsToWarm: string[] = [];
    for (const raw of rawTexts) {
      const t = String(raw || "").replace(/\s+/g, " ").trim().slice(0, 700);
      if (t.length >= 4) {
        clipsToWarm.push(t);
      }
    }
    const capped = clipsToWarm.slice(0, 3);
    if (capped.length > 0) {
      // Fire-and-forget background warming of complete continuous clips
      void synthesizeInterviewSpeechBatch({
        texts: capped,
        voice,
        speed,
        concurrency: 2,
      }).catch(() => {});
    }
    return { ok: true, queued: capped.length };
  }

  // =========================================================================
  // AI QUESTION BANK & PRACTICE TESTS POLICY: ADMIN-ONLY AUTHORING
  // Companies cannot self-publish AI questions/tests; requires official
  // verification & partnership agreement with HMB Life.
  // =========================================================================

  @Get("workspace/companies/:companyId/ai-tests") async listCompanyAiTests(
    @Req() request: Request,
    @Param("companyId") companyId: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, companyId);
    const [company, tests] = await Promise.all([
      found(this.db, "companies", { id: companyId }),
      this.db.all(
        `SELECT t.*,
                (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id=t.id AND q.is_active=1) AS question_count
         FROM ai_practice_tests t
         WHERE t.company_id=?
         ORDER BY t.created_at DESC LIMIT 50`,
        [companyId],
      ),
    ]);
    const isVerified =
      Boolean(company.isVerified) ||
      ["DOMAIN_VERIFIED", "BUSINESS_VERIFIED"].includes(String(company.verificationTier || ""));
    return {
      featureEnabled: false,
      eligible: false,
      adminOnlyPolicy: true,
      partnershipRequired: true,
      policyMessage:
        "Bộ câu hỏi và Bài kiểm tra Luyện AI chỉ do Quản trị viên HMB Life biên soạn và phát hành. Doanh nghiệp muốn tích hợp bộ đề riêng cần xác thực pháp lý và hợp tác chính thức với HMB Life.",
      blocked: Boolean(company.aiTestPrivilegeBlocked),
      isVerified,
      items: tests.map((r) => ({
        ...this.db.map("ai_practice_tests", r),
        questionCount: Number(r.question_count || 0),
      })),
    };
  }

  @Post("workspace/companies/:companyId/ai-tests") async createCompanyAiTest(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (user.role !== "ADMIN") {
      throw new ForbiddenException(
        "Chỉ Quản trị viên HMB Life mới có quyền thêm Bài kiểm tra Luyện AI. Doanh nghiệp không thể tự đăng tải — vui lòng xác thực tổ chức và liên hệ hợp tác chính thức với HMB Life.",
      );
    }
    const company = await found(this.db, "companies", { id: companyId });
    const title = String(input.title || "").trim().slice(0, 180);
    const description =
      typeof input.description === "string" ? input.description.trim().slice(0, 1200) : "";
    if (title.length < 4) {
      throw new BadRequestException("Tên bài kiểm tra cần tối thiểu 4 ký tự.");
    }
    if (inspectPromptInjection(`${title}\n${description}`).detected) {
      throw new BadRequestException("Nội dung bài kiểm tra chứa cú pháp không hợp lệ.");
    }
    const safety = await evaluateContentSafety({
      scope: "COMPANY",
      text: `${title}\n${description}`,
      db: this.db,
      userId: user.id,
    });
    if (!safety.allowed) throw new BadRequestException(safety.reason);

    const requestPublic = String(input.visibility || "").toUpperCase() === "PUBLIC";
    const visibility = requestPublic ? "PUBLIC" : "COMPANY_APPLICANTS_ONLY";
    const moderationStatus = requestPublic ? "PENDING_REVIEW" : "APPROVED";

    return this.db.write("ai_practice_tests", {
      title,
      description: description || null,
      domainId:
        typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId)
          ? input.domainId
          : company.domainId || null,
      subdomainId:
        typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId)
          ? input.subdomainId
          : company.subdomainId || null,
      industry: String(input.industry || "TECH_PRODUCT").toUpperCase().slice(0, 40),
      level: ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(
        String(input.level || "MID").toUpperCase(),
      )
        ? String(input.level || "MID").toUpperCase()
        : "MID",
      durationMinutes: Math.max(5, Math.min(120, Math.round(Number(input.durationMinutes || 20)))),
      passScore: Math.max(40, Math.min(100, Math.round(Number(input.passScore || 70)))),
      questionLimit: Math.max(2, Math.min(15, Math.round(Number(input.questionLimit || 5)))),
      sourceType: "COMPANY_CUSTOM",
      companyId,
      visibility,
      moderationStatus,
      isActive: true,
      createdBy: user.id,
    });
  }

  @Post("workspace/companies/:companyId/ai-questions") async createCompanyAiQuestion(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (user.role !== "ADMIN") {
      throw new ForbiddenException(
        "Chỉ Quản trị viên HMB Life mới có quyền thêm câu hỏi vào Ngân hàng Luyện AI. Doanh nghiệp muốn tích hợp bộ câu hỏi riêng cần xác thực và ký hợp tác chính thức cùng HMB Life.",
      );
    }
    const company = await found(this.db, "companies", { id: companyId });
    const questionText = String(input.questionText || "").trim().slice(0, 1500);
    if (questionText.length < 10) {
      throw new BadRequestException("Nội dung câu hỏi cần tối thiểu 10 ký tự.");
    }
    const rubricText = JSON.stringify(input.rubric || {});
    if (inspectPromptInjection(`${questionText}\n${rubricText}`).detected) {
      throw new BadRequestException("Câu hỏi hoặc rubric chứa cú pháp không được phép.");
    }
    const safety = await evaluateContentSafety({
      scope: "JOB",
      text: `${questionText}\n${String(input.intent || "")}`,
      db: this.db,
      userId: user.id,
    });
    if (!safety.allowed) throw new BadRequestException(safety.reason);

    const testId =
      typeof input.testId === "string" && /^[a-z0-9-]{36}$/i.test(input.testId)
        ? input.testId
        : null;
    let moderationStatus = "PENDING_REVIEW";
    if (testId) {
      const test = await this.db.record("ai_practice_tests", { id: testId, companyId });
      if (!test) throw new BadRequestException("Không tìm thấy bài kiểm tra thuộc tổ chức.");
      if (test.visibility === "COMPANY_APPLICANTS_ONLY") moderationStatus = "APPROVED";
    }

    const rawRubric = (input.rubric && typeof input.rubric === "object" ? input.rubric : {}) as Row;
    return this.db.write("interview_questions", {
      industry: String(input.industry || "TECH_PRODUCT").toUpperCase().slice(0, 40),
      roleGroup: String(input.roleGroup || company.name).trim().slice(0, 120),
      level: ["FRESHER", "JUNIOR", "MID", "SENIOR", "MANAGER"].includes(
        String(input.level || "MID").toUpperCase(),
      )
        ? String(input.level || "MID").toUpperCase()
        : "MID",
      questionType: ["DOMAIN", "BEHAVIORAL", "CASE", "ROLEPLAY", "CULTURE"].includes(
        String(input.questionType || "DOMAIN").toUpperCase(),
      )
        ? String(input.questionType || "DOMAIN").toUpperCase()
        : "DOMAIN",
      questionText,
      intent: String(input.intent || "Đánh giá phù hợp thực tế với vị trí tuyển dụng.").trim().slice(0, 500),
      answerFramework: String(input.answerFramework || "STAR").trim().slice(0, 800),
      rubric: {
        below: String(rawRubric.below || "Thiếu trọng tâm.").slice(0, 320),
        meets: String(rawRubric.meets || "Trả lời đủ ý, có cấu trúc.").slice(0, 320),
        exceeds: String(rawRubric.exceeds || "Phân tích sâu, có ví dụ và số liệu thực tế.").slice(0, 320),
      },
      commonPitfalls: [],
      linkedSkillName: String(input.linkedSkillName || "Chuyên môn").trim().slice(0, 120),
      domainId: company.domainId || null,
      subdomainId: company.subdomainId || null,
      testId,
      sourceType: "COMPANY_CUSTOM",
      companyId,
      moderationStatus,
      isActive: true,
      createdBy: user.id,
    });
  }
}
