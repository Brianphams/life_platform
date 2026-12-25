import { createHash, randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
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
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import {
  DailyQuotaLimiter,
  inspectPromptInjection,
  TtlCache,
} from "./ai-guardrails.js";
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
  getCourseEmbeddingSummary,
  indexCourseSlideEmbeddings,
} from "./ai-cache.js";
import {
  consumeStudyStorageQuota,
  isStudyAssetOwnedBy,
  resolveSafeStudyAssetFile,
} from "./study-visual-assets.js";
import { consumePersistentAiQuota } from "./monetization.js";
import {
  formatLlmMessageForActor,
  LLM_USER_MAINTENANCE_MESSAGE,
  recordPlatformError,
} from "./platform-errors.js";
import {
  extractStudyFileSource,
  extractStudyUrlSource,
  MAX_STUDY_FILE_BYTES,
} from "./study-source-extractor.js";
import { optionalActor } from "./intelligence-shared.js";
import { hasAdminPermission } from "./rbac.js";
import { evaluateContentSafety } from "./content-safety.js";

const eduAiQuota = new DailyQuotaLimiter(60);
const studyDeckQuota = new DailyQuotaLimiter(10);
const studySourceExtractQuota = new DailyQuotaLimiter(50);
const weakDrillCache = new TtlCache<{
  userId: string;
  courseId: string;
  questions: EduQuizItem[];
}>(2 * 60 * 60 * 1000, 300);

@Controller("api/v1")
export class EduStudioController {
  constructor(@Inject(Database) private readonly db: Database) {}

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
    const viewer = await optionalActor(this.db, request);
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
    const viewer = await optionalActor(this.db, request);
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
      const rawErr = err instanceof Error ? err.message : "Edu highlight AI stream failed";
      void recordPlatformError(
        {
          source: "LLM_ERROR",
          severity: "HIGH",
          errorCode: "EDU_AI_STREAM_ERROR",
          title: "Lỗi luồng AI giải thích slide (Career Edu)",
          message: rawErr,
          routePath: `/api/v1/career-edu/courses/${courseId}/highlight-ask/stream`,
          httpMethod: "POST",
          userId: String(user.id),
          userEmail: String(user.email || ""),
        },
        this.db,
      );
      writeEvent("error", {
        code: "AI_MAINTENANCE",
        message: formatLlmMessageForActor(user, rawErr, LLM_USER_MAINTENANCE_MESSAGE),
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
        const extracted = await extractStudyUrlSource(rawUrl, {
          db: this.db,
          userId: user.id,
        });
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
    let stat: ReturnType<typeof statSync>;
    try {
      stat = statSync(resolved.absPath);
    } catch {
      throw new NotFoundException("Không tìm thấy tệp hình slide gốc.");
    }
    const etag = `"${cleanHash.slice(0, 16)}-${stat.size}"`;
    if (request.headers["if-none-match"] === etag) {
      res.status(304);
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", "private, max-age=86400, immutable");
      res.end();
      return;
    }
    let bytes: Buffer;
    try {
      bytes = readFileSync(resolved.absPath);
    } catch {
      throw new NotFoundException("Không tìm thấy tệp hình slide gốc.");
    }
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
}
