import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { inspectPromptInjection, scrubPii } from "./ai-guardrails.js";
import { syncCompanyInternalFacts } from "./knowledge-pipeline.js";
import {
  analyzeVoiceDelivery,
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
  inferIndustryCode,
  normalizeLevelCode,
  runEduMicroLessonAgent,
  runInterviewEvaluatorAgent,
  runInterviewPrepAgent,
  type RubricSpec,
} from "./interview-agents.js";
import { consumePersistentAiQuota } from "./monetization.js";
import { shouldUseOfflineEval } from "./intelligence-shared.js";
import {
  awardCompanionPracticeReward,
  buildPersonaPromptGuidance,
} from "./ai-companion-catalog.js";
import {
  splitVietnameseSpeechChunks,
  synthesizeInterviewSpeechBatch,
} from "./ai-gateway.js";
import {
  gradeMcqAnswer,
  isMcqFormat,
  normalizeQuestionFormat,
  normalizeTestFormat,
  sanitizeMcqPayload,
  stripHiddenTestTurnFields,
  type McqOption,
} from "./mcq-utils.js";
import { syncUserStarTier } from "./user-tiers.js";
import {
  buildAzotaSampleDocx,
  buildAzotaSampleTxt,
  parseAzotaInput,
} from "./azota-parser.js";

type BinaryResponse = {
  setHeader(name: string, value: string): void;
  send(body: Buffer | string): void;
};

class BoundedTtlCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

const catalogCache = new BoundedTtlCache<Row>(180_000, 8);
const testsCache = new BoundedTtlCache<Row[]>(90_000, 80);
const questionsCache = new BoundedTtlCache<Row>(120_000, 220);
const domainCodeCache = new BoundedTtlCache<{ id: string; code: string } | null>(300_000, 64);

export function invalidateInterviewBankCaches(): void {
  catalogCache.clear();
  testsCache.clear();
  questionsCache.clear();
  domainCodeCache.clear();
}

@Controller("api/v1")
export class InterviewCoachController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("interview/azota-template") downloadAzotaTemplate(
    @Query("format") format = "docx",
    @Res() res: BinaryResponse,
  ) {
    const clean = String(format || "docx").trim().toLowerCase();
    if (clean === "txt") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="mau-de-azota-hmb-life.txt"',
      );
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(buildAzotaSampleTxt());
      return;
    }
    const docxBuf = buildAzotaSampleDocx();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="mau-de-azota-hmb-life.docx"',
    );
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(docxBuf);
  }

  @Post("interview/import-azota") async importAzotaQuestions(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    await actor(this.db, request, true);
    try {
      const parsed = parseAzotaInput({
        fileName: typeof input.fileName === "string" ? input.fileName : undefined,
        contentBase64:
          typeof input.contentBase64 === "string" ? input.contentBase64 : undefined,
        rawText: typeof input.rawText === "string" ? input.rawText : undefined,
      });
      if (!parsed.questions.length) {
        throw new BadRequestException(
          "Không nhận diện được câu hỏi nào từ tệp này. Hãy tải File mẫu Word (.docx) hoặc TXT để xem đúng định dạng.",
        );
      }
      return parsed;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        err instanceof Error ? err.message : "Không thể đọc tệp bộ đề tải lên.",
      );
    }
  }

  @Get("interview/catalog") async interviewCatalog() {
    const cached = catalogCache.get("default");
    if (cached) return cached;

    // Single lightweight scan on interview_questions instead of 5 separate full-table GROUP BY queries
    const [qRows, courseCounts, domains, subdomains, testCountRow] =
      await Promise.all([
        this.db.all(
          `SELECT industry, level, question_type, domain_id, subdomain_id
           FROM interview_questions
           WHERE is_active=1 AND (moderation_status IS NULL OR moderation_status='APPROVED')`,
        ),
        this.db.all(
          "SELECT category, COUNT(*) AS total FROM learning_courses WHERE is_public=1 AND company_id IS NULL GROUP BY category",
        ),
        this.db
          .all(
            "SELECT id, code, name, short_label AS shortLabel, description, sort_order AS sortOrder FROM career_domains WHERE is_active=1 ORDER BY sort_order ASC, name ASC",
          )
          .catch(() => []),
        this.db
          .all(
            "SELECT id, domain_id AS domainId, code, name, description, sort_order AS sortOrder FROM career_subdomains WHERE is_active=1 ORDER BY sort_order ASC, name ASC",
          )
          .catch(() => []),
        this.db
          .one(
            "SELECT COUNT(*) AS total FROM ai_practice_tests WHERE is_active=1 AND moderation_status='APPROVED' AND visibility='PUBLIC'",
          )
          .catch(() => null),
      ]);

    const indMap = new Map<string, number>();
    const lvlMap = new Map<string, number>();
    const typeMap = new Map<string, number>();
    const domCountMap = new Map<string, number>();
    const subCountMap = new Map<string, number>();

    for (const r of qRows) {
      const ind = String(r.industry || "");
      if (ind) indMap.set(ind, (indMap.get(ind) || 0) + 1);
      const lvl = String(r.level || "");
      if (lvl) lvlMap.set(lvl, (lvlMap.get(lvl) || 0) + 1);
      const qt = String(r.question_type || "");
      if (qt) typeMap.set(qt, (typeMap.get(qt) || 0) + 1);
      if (r.domain_id) {
        const dId = String(r.domain_id);
        domCountMap.set(dId, (domCountMap.get(dId) || 0) + 1);
      }
      if (r.subdomain_id) {
        const sId = String(r.subdomain_id);
        subCountMap.set(sId, (subCountMap.get(sId) || 0) + 1);
      }
    }

    const courseMap = new Map(courseCounts.map((r) => [String(r.category), Number(r.total || 0)]));

    const subsByDom = new Map<string, Row[]>();
    for (const s of subdomains) {
      const list = subsByDom.get(String(s.domainId)) || [];
      list.push({
        ...s,
        questionCount: subCountMap.get(String(s.id)) || 0,
      });
      subsByDom.set(String(s.domainId), list);
    }

    const industries = INTERVIEW_INDUSTRIES.map((ind) => ({
      ...ind,
      questionCount: indMap.get(ind.code) || 0,
      courseCount: courseMap.get(ind.code) || 0,
    }));
    const totalQuestions = industries.reduce((sum, i) => sum + i.questionCount, 0);

    const payload = {
      totalQuestions,
      totalTests: Number(testCountRow?.total || 0),
      domains: domains.map((d) => ({
        ...d,
        questionCount: domCountMap.get(String(d.id)) || indMap.get(String(d.code)) || 0,
        subdomains: subsByDom.get(String(d.id)) || [],
      })),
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

    catalogCache.set("default", payload);
    return payload;
  }

  @Get("interview/tests") async listPublicInterviewTests(
    @Query() query: Record<string, string>,
  ) {
    const cacheKey = `${query.domainId || ""}|${query.subdomainId || ""}|${String(query.level || "").trim().toUpperCase()}|${String(query.q || "").trim().toLowerCase()}`;
    const cached = testsCache.get(cacheKey);
    if (cached) return cached;

    const conds: string[] = [
      "t.is_active = 1",
      "t.moderation_status = 'APPROVED'",
      "t.visibility = 'PUBLIC'",
    ];
    const args: unknown[] = [];
    if (query.domainId && /^[a-z0-9-]{36}$/i.test(query.domainId)) {
      conds.push("t.domain_id = ?");
      args.push(query.domainId);
    }
    if (query.subdomainId && /^[a-z0-9-]{36}$/i.test(query.subdomainId)) {
      conds.push("t.subdomain_id = ?");
      args.push(query.subdomainId);
    }
    const level = String(query.level || "").trim().toUpperCase();
    if (level && INTERVIEW_LEVELS.some((l) => l.code === level)) {
      conds.push("t.level = ?");
      args.push(level);
    }
    const search = String(query.q || "").trim();
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      conds.push("(t.title LIKE ? OR t.description LIKE ?)");
      args.push(like, like);
    }

    const rows = await this.db
      .all(
        `SELECT t.*,
                cd.name AS domain_name, cd.code AS domain_code,
                cs.name AS subdomain_name, cs.code AS subdomain_code,
                c.name AS company_name,
                (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id = t.id AND q.is_active=1 AND (q.moderation_status IS NULL OR q.moderation_status='APPROVED')) AS linked_question_count,
                (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id = t.id AND q.is_active=1 AND (q.moderation_status IS NULL OR q.moderation_status='APPROVED') AND q.question_format IN ('MCQ_SINGLE','MCQ_MULTI')) AS mcq_question_count
         FROM ai_practice_tests t
         LEFT JOIN career_domains cd ON cd.id = t.domain_id
         LEFT JOIN career_subdomains cs ON cs.id = t.subdomain_id
         LEFT JOIN companies c ON c.id = t.company_id
         WHERE ${conds.join(" AND ")}
         ORDER BY FIELD(t.source_type,'ADMIN_OFFICIAL','COMPANY_CUSTOM'), t.created_at DESC
         LIMIT 60`,
        args,
      )
      .catch(() =>
        this.db
          .all(
            `SELECT t.*,
                    cd.name AS domain_name, cd.code AS domain_code,
                    cs.name AS subdomain_name, cs.code AS subdomain_code,
                    c.name AS company_name,
                    (SELECT COUNT(*) FROM interview_questions q WHERE q.test_id = t.id AND q.is_active=1 AND (q.moderation_status IS NULL OR q.moderation_status='APPROVED')) AS linked_question_count
             FROM ai_practice_tests t
             LEFT JOIN career_domains cd ON cd.id = t.domain_id
             LEFT JOIN career_subdomains cs ON cs.id = t.subdomain_id
             LEFT JOIN companies c ON c.id = t.company_id
             WHERE ${conds.join(" AND ")}
             ORDER BY FIELD(t.source_type,'ADMIN_OFFICIAL','COMPANY_CUSTOM'), t.created_at DESC
             LIMIT 60`,
            args,
          )
          .catch(() => []),
      );

    const mappedList = rows.map((r) => {
      const mapped = this.db.map("ai_practice_tests", r);
      const mcqCount = Number(r.mcq_question_count || 0);
      const linkedCount = Number(r.linked_question_count || 0);
      let inferredFormat = normalizeTestFormat(mapped.testFormat || r.test_format);
      if (!mapped.testFormat && mcqCount > 0) {
        inferredFormat = mcqCount >= linkedCount ? "MCQ" : "MIXED";
      }
      return {
        ...mapped,
        testFormat: inferredFormat,
        domainName: r.domain_name || null,
        domainCode: r.domain_code || null,
        subdomainName: r.subdomain_name || null,
        subdomainCode: r.subdomain_code || null,
        companyName: r.company_name || null,
        linkedQuestionCount: linkedCount,
        mcqQuestionCount: mcqCount,
      };
    });

    testsCache.set(cacheKey, mappedList);
    return mappedList;
  }

  @Get("interview/questions") async listInterviewQuestions(
    @Query() query: Record<string, string>,
  ) {
    const page = Math.max(1, Math.min(100, Number(query.page) || 1));
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 15));
    const industry = String(query.industry || "").trim().toUpperCase();
    const level = String(query.level || "").trim().toUpperCase();
    const questionType = String(query.questionType || "").trim().toUpperCase();
    const search = String(query.q || "").trim();

    const cacheKey = `${query.domainId || ""}|${query.subdomainId || ""}|${query.testId || ""}|${industry}|${level}|${questionType}|${search.toLowerCase()}|${page}|${limit}`;
    const cached = questionsCache.get(cacheKey);
    if (cached) return cached;

    const conditions: string[] = [
      "q.is_active = 1",
      "(q.moderation_status IS NULL OR q.moderation_status = 'APPROVED')",
      "(q.company_id IS NULL OR q.source_type = 'ADMIN_OFFICIAL')",
    ];
    const args: unknown[] = [];

    if (query.domainId && /^[a-z0-9-]{36}$/i.test(query.domainId)) {
      let dom = domainCodeCache.get(query.domainId);
      if (dom === undefined) {
        const fetched = await this.db
          .one("SELECT id, code FROM career_domains WHERE id=? LIMIT 1", [query.domainId])
          .catch(() => null);
        dom = fetched ? { id: String(fetched.id), code: String(fetched.code) } : null;
        domainCodeCache.set(query.domainId, dom);
      }
      if (dom) {
        conditions.push("(q.domain_id = ? OR (q.domain_id IS NULL AND q.industry = ?))");
        args.push(dom.id, dom.code);
      } else {
        conditions.push("q.domain_id = ?");
        args.push(query.domainId);
      }
    }
    if (query.subdomainId && /^[a-z0-9-]{36}$/i.test(query.subdomainId)) {
      conditions.push("q.subdomain_id = ?");
      args.push(query.subdomainId);
    }
    if (query.testId && /^[a-z0-9-]{36}$/i.test(query.testId)) {
      conditions.push("q.test_id = ?");
      args.push(query.testId);
    }

    if (industry && INTERVIEW_INDUSTRIES.some((i) => i.code === industry)) {
      conditions.push("q.industry = ?");
      args.push(industry);
    }

    if (level && INTERVIEW_LEVELS.some((l) => l.code === level)) {
      conditions.push("q.level = ?");
      args.push(level);
    }

    if (questionType && QUESTION_TYPES.some((t) => t.code === questionType)) {
      conditions.push("q.question_type = ?");
      args.push(questionType);
    }

    if (search) {
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(
        "(q.question_text LIKE ? OR q.role_group LIKE ? OR q.linked_skill_name LIKE ? OR q.intent LIKE ?)",
      );
      args.push(like, like, like, like);
    }

    const offset = (page - 1) * limit;
    const whereSql = conditions.join(" AND ");

    const [countRow, rows] = await Promise.all([
      this.db.one(
        `SELECT COUNT(*) AS total FROM interview_questions q WHERE ${whereSql}`,
        args,
      ),
      this.db.all(
        `SELECT q.id, q.industry, q.role_group, q.level, q.question_type, q.question_format,
                q.question_text, q.intent, q.answer_framework, q.rubric, q.common_pitfalls,
                q.linked_skill_name, q.linked_course_id, q.domain_id, q.subdomain_id, q.test_id,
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
    const result = {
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

    questionsCache.set(cacheKey, result);
    return result;
  }

  // --- Personalized Mock Interview & Closed-Loop Edu Bridge (Chặng P3) ---

  @Get("interview/context") async interviewContext(
    @Query() query: Record<string, string>,
  ) {
    const jobId = typeof query.jobId === "string" ? query.jobId.trim() : "";
    let companyId = typeof query.companyId === "string" ? query.companyId.trim() : "";
    let job: Row | null = null;
    let company: Row | null = null;

    if (jobId && /^[a-z0-9-]{36}$/i.test(jobId)) {
      job = await this.db.record("jobs", { id: jobId });
      if (job?.companyId) companyId = String(job.companyId);
    }
    if (companyId && /^[a-z0-9-]{36}$/i.test(companyId)) {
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

    const isTestInProgress =
      String(session.sessionMode || "PRACTICE") === "TEST_MODE" &&
      String(session.status || "IN_PROGRESS") === "IN_PROGRESS";

    const turns: Row[] = turnsRaw.map((r) => {
      const mapped = this.db.map("interview_turns", r);
      const answered = typeof mapped.score === "number";
      const hideRubric = isTestInProgress && !answered;
      const safeTurn = stripHiddenTestTurnFields(mapped, hideRubric);
      return {
        ...safeTurn,
        questionFormat: normalizeQuestionFormat(safeTurn.questionFormat),
        rubricHidden: hideRubric,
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
    const remainingSeconds =
      session.expiresAt && String(session.status) === "IN_PROGRESS"
        ? Math.max(0, Math.floor((Date.parse(String(session.expiresAt)) - Date.now()) / 1000))
        : null;
    return {
      ...session,
      companyName: company ? String(company.name) : null,
      answeredCount,
      totalTurns: turns.length,
      remainingSeconds,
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

    // --- Curated Timed Test Mode (TEST_MODE) ---
    const testId =
      typeof input.testId === "string" && /^[a-z0-9-]{36}$/i.test(input.testId)
        ? input.testId
        : null;
    if (testId) {
      const test = await this.db.record("ai_practice_tests", { id: testId });
      if (!test || !test.isActive || test.moderationStatus !== "APPROVED") {
        throw new BadRequestException("Bài kiểm tra Luyện AI không tồn tại hoặc đang tạm khóa.");
      }
      const testFormat = normalizeTestFormat(test.testFormat);
      // Pure MCQ tests use 0 LLM cost; only deduct LLM session quota for ESSAY/MIXED tests
      if (testFormat !== "MCQ") {
        await consumePersistentAiQuota(this.db, user, "mockSessionDaily");
      }
      if (test.visibility === "COMPANY_APPLICANTS_ONLY" && test.companyId && user.role !== "ADMIN") {
        const [isMember, hasApplied] = await Promise.all([
          this.db.record("company_members", { companyId: test.companyId, userId: user.id }),
          this.db.one(
            "SELECT a.id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.candidate_id=? AND j.company_id=? LIMIT 1",
            [user.id, test.companyId],
          ),
        ]);
        if (!isMember && !hasApplied) {
          throw new ForbiddenException("Bài kiểm tra này chỉ dành cho ứng viên đã ứng tuyển vào doanh nghiệp.");
        }
      }

      const limit = Math.max(1, Math.min(30, Number(test.questionLimit || 5)));
      let qRows = await this.db.all(
        `SELECT * FROM interview_questions
         WHERE test_id=? AND is_active=1 AND COALESCE(moderation_status,'APPROVED')='APPROVED'
         ORDER BY created_at ASC LIMIT ?`,
        [testId, limit],
      );
      if (qRows.length < limit) {
        const padConds: string[] = [
          "is_active=1",
          "COALESCE(moderation_status,'APPROVED')='APPROVED'",
          "(company_id IS NULL OR company_id=?)",
        ];
        const padArgs: unknown[] = [test.companyId || ""];
        if (testFormat === "MCQ") {
          padConds.push("question_format IN ('MCQ_SINGLE','MCQ_MULTI')");
        } else if (testFormat === "ESSAY") {
          padConds.push("COALESCE(question_format,'ESSAY')='ESSAY'");
        }
        if (test.subdomainId) {
          padConds.push("(subdomain_id=? OR domain_id=? OR industry=?)");
          padArgs.push(test.subdomainId, test.domainId || "", test.industry || "TECH_PRODUCT");
        } else if (test.domainId) {
          padConds.push("(domain_id=? OR industry=?)");
          padArgs.push(test.domainId, test.industry || "TECH_PRODUCT");
        } else {
          padConds.push("industry=?");
          padArgs.push(test.industry || "TECH_PRODUCT");
        }
        const existingIds = new Set(qRows.map((r) => String(r.id)));
        const extra = await this.db
          .all(
            `SELECT * FROM interview_questions WHERE ${padConds.join(" AND ")}
             ORDER BY CASE WHEN subdomain_id=? THEN 0 WHEN domain_id=? THEN 1 ELSE 2 END, RAND()
             LIMIT ?`,
            [...padArgs, test.subdomainId || "", test.domainId || "", limit * 2],
          )
          .catch(() => []);
        for (const r of extra) {
          if (!existingIds.has(String(r.id))) {
            qRows.push(r);
            existingIds.add(String(r.id));
            if (qRows.length >= limit) break;
          }
        }
      }
      if (!qRows.length) {
        throw new BadRequestException("Bài kiểm tra này chưa có câu hỏi khả dụng. Vui lòng thử bài khác.");
      }

      const durationMin = Math.max(5, Math.min(180, Number(test.durationMinutes || 20)));
      const expiresAt = new Date(Date.now() + durationMin * 60_000).toISOString();
      const sessionId = randomUUID();
      const mappedQs = qRows.map((r) => this.db.map("interview_questions", r));
      const mcqCount = mappedQs.filter((q) => isMcqFormat(q.questionFormat)).length;
      const effectiveTestFormat =
        mcqCount === mappedQs.length
          ? "MCQ"
          : mcqCount > 0
            ? "MIXED"
            : testFormat;

      await this.db.transaction(async (db) => {
        await db.write("interview_sessions", {
          id: sessionId,
          userId: user.id,
          companyId: test.companyId || null,
          jobId: null,
          industry: String(test.industry || "TECH_PRODUCT"),
          roleTitle: String(test.title).slice(0, 160),
          level: String(test.level || "MID"),
          status: "IN_PROGRESS",
          sessionMode: "TEST_MODE",
          testId: test.id,
          expiresAt,
          brief: {
            testTitle: test.title,
            description: test.description || null,
            durationMinutes: durationMin,
            passScore: Number(test.passScore || 70),
            testFormat: effectiveTestFormat,
            readinessFocus: [
              effectiveTestFormat === "MCQ"
                ? `Đề trắc nghiệm tính giờ (${durationMin} phút) — tích chọn đáp án và nhấn Nộp bài để chấm điểm tức thì.`
                : `Chế độ Kiểm tra tính giờ (${durationMin} phút) — đáp án gợi ý và rubric sẽ mở sau khi bạn nộp câu trả lời.`,
            ],
          },
          overallScore: null,
          diagnosedGaps: [],
        });

        for (let i = 0; i < mappedQs.length; i++) {
          const q = mappedQs[i];
          await db.write("interview_turns", {
            id: randomUUID(),
            sessionId,
            turnOrder: i + 1,
            sourceQuestionId: q.id,
            questionType: q.questionType || "DOMAIN",
            questionFormat: normalizeQuestionFormat(q.questionFormat),
            mcqOptions: q.mcqOptions || null,
            mcqCorrectOptions: q.mcqCorrectOptions || null,
            mcqExplanation: q.mcqExplanation || null,
            selectedOptions: null,
            questionText: q.questionText,
            whyAsked: q.intent || "Đánh giá năng lực chuyên môn.",
            answerFramework: q.answerFramework || "STAR",
            rubric: q.rubric || {},
            skillTag: q.linkedSkillName || q.roleGroup || test.industry,
            evaluation: null,
            recommendedCourseId: q.linkedCourseId || null,
            isRetryAfterEdu: false,
          });
        }
      });

      return this.hydrateInterviewSession(sessionId, user.id);
    }

    // --- Manual Custom Questions Mock Interview (ZERO AI Generation, supports Azota MCQ & Q&A) ---
    const rawManualQuestions = Array.isArray(input.manualQuestions)
      ? input.manualQuestions.slice(0, 20)
      : [];
    const cleanedManualQuestions: Array<{
      questionText: string;
      questionType: string;
      questionFormat: "ESSAY" | "MCQ_SINGLE" | "MCQ_MULTI";
      mcqOptions: McqOption[] | null;
      mcqCorrectOptions: string[] | null;
      mcqExplanation: string | null;
      skillTag: string;
      answerFramework: string;
    }> = [];
    for (let i = 0; i < rawManualQuestions.length; i++) {
      const item = rawManualQuestions[i];
      const text =
        typeof item === "string"
          ? item.trim()
          : item && typeof item === "object"
            ? String((item as Row).questionText || "").trim()
            : "";
      if (!text) continue;
      if (text.length < 4) {
        throw new BadRequestException(
          `Câu hỏi tự nhập #${i + 1} cần dài tối thiểu 4 ký tự.`,
        );
      }
      if (inspectPromptInjection(text).detected) {
        throw new BadRequestException(
          `Câu hỏi tự nhập #${i + 1} chứa mẫu cú pháp bị chặn để bảo vệ hệ thống.`,
        );
      }
      const qObj = item && typeof item === "object" ? (item as Row) : {};
      const qType = ["DOMAIN", "BEHAVIORAL", "CASE", "ROLEPLAY", "CULTURE"].includes(
        String(qObj.questionType || "DOMAIN").toUpperCase(),
      )
        ? String(qObj.questionType || "DOMAIN").toUpperCase()
        : "DOMAIN";
      let qFormat: "ESSAY" | "MCQ_SINGLE" | "MCQ_MULTI" = "ESSAY";
      let mcqOptions: McqOption[] | null = null;
      let mcqCorrectOptions: string[] | null = null;
      let mcqExplanation: string | null = null;
      if (
        qObj.questionFormat &&
        String(qObj.questionFormat).toUpperCase() !== "ESSAY" &&
        Array.isArray(qObj.mcqOptions) &&
        qObj.mcqOptions.length >= 2
      ) {
        const checked = sanitizeMcqPayload(qObj);
        if (checked.ok) {
          qFormat = checked.data.questionFormat;
          mcqOptions = checked.data.mcqOptions;
          mcqCorrectOptions = checked.data.mcqCorrectOptions;
          mcqExplanation = checked.data.mcqExplanation;
        }
      }
      const sampleAns =
        typeof qObj.sampleAnswer === "string" ? qObj.sampleAnswer.trim() : "";
      cleanedManualQuestions.push({
        questionText: text.slice(0, 1200),
        questionType: qType,
        questionFormat: qFormat,
        mcqOptions,
        mcqCorrectOptions,
        mcqExplanation,
        skillTag: String(qObj.skillTag || input.roleTitle || "Chuyên môn").trim().slice(0, 80),
        answerFramework: String(
          sampleAns
            ? `Gợi ý / Trả lời mẫu: ${sampleAns}`
            : qObj.answerFramework || "STAR (Bối cảnh - Nhiệm vụ - Hành động - Kết quả đo lường)",
        )
          .trim()
          .slice(0, 800),
      });
    }

    if (cleanedManualQuestions.length > 0) {
      const manualRole =
        (typeof input.roleTitle === "string" ? input.roleTitle.trim() : "") ||
        "Bộ đề tự nhập thủ công";
      const manualIndustry: InterviewIndustryCode =
        typeof input.industry === "string" &&
        INTERVIEW_INDUSTRIES.some((i) => i.code === input.industry.toUpperCase())
          ? (input.industry.toUpperCase() as InterviewIndustryCode)
          : inferIndustryCode(manualRole);
      const manualLevel: InterviewLevelCode =
        typeof input.level === "string" &&
        INTERVIEW_LEVELS.some((l) => l.code === input.level.toUpperCase())
          ? (input.level.toUpperCase() as InterviewLevelCode)
          : "MID";
      const sessionId = randomUUID();

      await this.db.transaction(async (db) => {
        await db.write("interview_sessions", {
          id: sessionId,
          userId: user.id,
          companyId: null,
          jobId: null,
          industry: manualIndustry,
          roleTitle: manualRole.slice(0, 160),
          level: manualLevel,
          status: "IN_PROGRESS",
          brief: {
            generationMode: "MANUAL",
            provider: "manual",
            model: "user-authored",
            readinessFocus: [
              `Bộ đề tự nhập thủ công (${cleanedManualQuestions.length} câu · không dùng AI gen).`,
            ],
          },
          overallScore: null,
          diagnosedGaps: [],
        });

        for (let i = 0; i < cleanedManualQuestions.length; i++) {
          const mq = cleanedManualQuestions[i];
          await db.write("interview_turns", {
            id: randomUUID(),
            sessionId,
            turnOrder: i + 1,
            sourceQuestionId: null,
            questionType: mq.questionType,
            questionFormat: mq.questionFormat,
            mcqOptions: mq.mcqOptions,
            mcqCorrectOptions: mq.mcqCorrectOptions,
            mcqExplanation: mq.mcqExplanation,
            selectedOptions: null,
            questionText: mq.questionText,
            whyAsked: "Câu hỏi tự giao / nhập từ bộ đề soạn sẵn.",
            answerFramework: mq.answerFramework,
            rubric: {
              below: "Trả lời còn chung chung, thiếu dẫn chứng cụ thể.",
              meets: "Trả lời đúng trọng tâm, mạch lạc và có ví dụ thực tế.",
              exceeds: "Phân tích sâu sắc, có số liệu đo lường và tư duy hệ thống.",
            },
            skillTag: mq.skillTag,
            evaluation: null,
            recommendedCourseId: null,
            isRetryAfterEdu: false,
          });
        }
      });

      const firstManualQ = cleanedManualQuestions[0]?.questionText;
      if (firstManualQ) {
        void synthesizeInterviewSpeechBatch({
          texts: [firstManualQ.replace(/\s+/g, " ").trim().slice(0, 700)],
          voice: "male",
          speed: 1.0,
          concurrency: 1,
        }).catch(() => {});
      }
      return this.hydrateInterviewSession(sessionId, user.id);
    }

    await consumePersistentAiQuota(this.db, user, "mockSessionDaily");

    const jobId =
      typeof input.jobId === "string" && /^[a-z0-9-]{36}$/i.test(input.jobId)
        ? input.jobId
        : null;
    let companyId =
      typeof input.companyId === "string" && /^[a-z0-9-]{36}$/i.test(input.companyId)
        ? input.companyId
        : null;
    const domainId =
      typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId)
        ? input.domainId
        : null;
    const subdomainId =
      typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId)
        ? input.subdomainId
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
         WHERE is_active=1 AND COALESCE(moderation_status,'APPROVED')='APPROVED'
           AND (subdomain_id=? OR domain_id=? OR industry=?)
         ORDER BY
           CASE WHEN subdomain_id=? THEN 0 WHEN domain_id=? THEN 1 ELSE 2 END,
           CASE WHEN level=? THEN 0 ELSE 1 END,
           FIELD(level,'FRESHER','JUNIOR','MID','SENIOR','MANAGER'), id ASC
         LIMIT 12`,
        [subdomainId || "", domainId || "", industry, subdomainId || "", domainId || "", level],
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

    const firstQ = prep.output.questions[0]?.questionText;
    if (firstQ) {
      void synthesizeInterviewSpeechBatch({
        texts: [firstQ.replace(/\s+/g, " ").trim().slice(0, 700)],
        voice: "male",
        speed: 1.0,
        concurrency: 1,
      }).catch(() => {});
    }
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
    if (
      String(session.sessionMode || "PRACTICE") === "TEST_MODE" &&
      session.expiresAt &&
      Date.now() > Date.parse(String(session.expiresAt)) + 15_000
    ) {
      await this.db.write("interview_sessions", { status: "COMPLETED" }, { id: sessionId });
      throw new BadRequestException(
        "Bài kiểm tra đã hết thời gian làm bài. Hệ thống đã chốt kết quả các câu đã nộp.",
      );
    }

    const turn = await found(this.db, "interview_turns", { id: turnId, sessionId });
    const qFormat = normalizeQuestionFormat(turn.questionFormat);

    // Deterministic MCQ grading (0 LLM cost, no mockEvalDaily deduction)
    if (isMcqFormat(qFormat)) {
      const selectedInput = input.selectedOptions ?? input.selectedOption ?? input.answer;
      const grade = gradeMcqAnswer(selectedInput, turn.mcqCorrectOptions, qFormat);
      if (!grade.selectedOptions.length) {
        throw new BadRequestException("Vui lòng tích chọn ít nhất 1 đáp án trước khi nộp.");
      }

      const opts = Array.isArray(turn.mcqOptions) ? (turn.mcqOptions as McqOption[]) : [];
      const optMap = new Map(opts.map((o) => [String(o.id).toUpperCase(), String(o.text || "")]));
      const readableAnswer = grade.selectedOptions
        .map((id) => (optMap.has(id) ? `${id}. ${optMap.get(id)}` : id))
        .join(" | ")
        .slice(0, 1200);

      await this.db.write(
        "interview_turns",
        {
          selectedOptions: grade.selectedOptions,
          userAnswer: readableAnswer,
          score: grade.score,
          band: grade.band,
          evaluation: {
            mode: "MCQ",
            isCorrect: grade.isCorrect,
            selectedOptions: grade.selectedOptions,
            correctOptions: grade.correctOptions,
            explanation: turn.mcqExplanation || null,
            summary: grade.isCorrect
              ? "Chính xác! Bạn đã tích chọn đúng đáp án chuẩn."
              : `Chưa chính xác. Đáp án đúng là: ${grade.correctOptions.join(", ")}.`,
            strengths: grade.isCorrect ? ["Nắm vững kiến thức trọng tâm câu hỏi."] : [],
            gaps: grade.isCorrect ? [] : [`Cần ôn lại kiến thức về ${String(turn.skillTag || "chuyên môn")}.`],
          },
          answeredAt: new Date().toISOString(),
        },
        { id: turnId },
      );

      const allTurns = await this.db.records(
        "interview_turns",
        "session_id=?",
        [sessionId],
        "ORDER BY turn_order ASC",
      );
      const scoredTurns = allTurns.filter((t) => typeof t.score === "number");
      const overallScore = scoredTurns.length
        ? Math.round(
            scoredTurns.reduce((sum, t) => sum + Number(t.score || 0), 0) / scoredTurns.length,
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

      if (nextStatus === "COMPLETED" && String(session.sessionMode || "") === "TEST_MODE") {
        await syncUserStarTier(this.db, user.id, true).catch(() => null);
      }

      const reward = await awardCompanionPracticeReward(this.db, user.id, {
        eventType: "QUICK_DRILL",
        refId: `mcq:${turnId}`,
        score: grade.score,
        injectionAttempt: false,
      }).catch(() => null);

      const hydrated = await this.hydrateInterviewSession(sessionId, user.id);
      const updatedTurn = hydrated.turns.find((t: Row) => t.id === turnId) || null;
      return {
        turn: updatedTurn,
        session: hydrated,
        reward,
        provider: "deterministic",
        model: "mcq-grader-v1",
      };
    }

    await consumePersistentAiQuota(this.db, user, "mockEvalDaily");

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
    const offlineGate = await shouldUseOfflineEval(this.db, user);
    const elapsedMs =
      input.elapsedMs != null && Number.isFinite(Number(input.elapsedMs))
        ? Math.max(0, Math.round(Number(input.elapsedMs)))
        : undefined;
    const coachPersona =
      typeof input.coachPersona === "string" &&
      ["friendly", "strict", "concise"].includes(input.coachPersona)
        ? input.coachPersona
        : "friendly";
    const personaHint = buildPersonaPromptGuidance(coachPersona);
    const evalRes = await runInterviewEvaluatorAgent({
      db: this.db,
      userId: user.id,
      companyId: session.companyId ? String(session.companyId) : null,
      industry: inferIndustryCode(String(session.industry)),
      roleTitle: String(session.roleTitle),
      level: normalizedLevel,
      questionType: String(turn.questionType || "DOMAIN"),
      questionText: String(turn.questionText),
      whyAsked: `${String(turn.whyAsked || "")}\n[Phong cách phản hồi: ${personaHint}]`,
      rubric: {
        below: String(rubricRaw.below || "Thiếu trọng tâm hoặc chưa đạt kỳ vọng cấp bậc."),
        meets: String(rubricRaw.meets || "Trả lời đủ ý, có cấu trúc rõ ràng."),
        exceeds: String(rubricRaw.exceeds || "Phân tích sâu, có số liệu đo lường và tư duy hệ thống."),
      },
      skillTag: String(turn.skillTag || session.industry),
      userAnswer: answer,
      availableCourses: publicCourses,
      voiceMetrics,
      offline: offlineGate.offline,
      elapsedMs,
    });
    const combinedFlags = [
      ...evalRes.guardrailFlags,
      ...(offlineGate.reason ? [offlineGate.reason] : []),
    ];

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
      guardrailFlags: combinedFlags,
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

    const existingSessionFlags = Array.isArray(session.guardrailFlags)
      ? (session.guardrailFlags as string[])
      : [];
    const mergedSessionFlags = [...new Set([...existingSessionFlags, ...combinedFlags])].slice(0, 20);

    await this.db.write(
      "interview_sessions",
      {
        overallScore,
        diagnosedGaps: [...gapsMap.values()],
        status: nextStatus,
        guardrailFlags: mergedSessionFlags,
        updatedAt: new Date().toISOString(),
      },
      { id: sessionId },
    );

    if (nextStatus === "COMPLETED" && String(session.sessionMode || "") === "TEST_MODE") {
      await syncUserStarTier(this.db, user.id, true).catch(() => null);
    }

    const reward = await awardCompanionPracticeReward(this.db, user.id, {
      eventType: "QUICK_DRILL",
      refId: `mock:${turnId}`,
      score: Number(evalRes.output.score || 0),
      injectionAttempt: Boolean(evalRes.output.injectionAttempt),
    }).catch(() => null);

    const hydrated = await this.hydrateInterviewSession(sessionId, user.id);
    const updatedTurn = hydrated.turns.find((t: Row) => t.id === turnId) || null;
    return {
      turn: updatedTurn,
      session: hydrated,
      reward,
      provider: evalRes.provider,
      model: evalRes.model,
    };
  }

  /**
   * Batch-submit all MCQ answers in one click (0 LLM cost, deterministic grading, auto-sync Star Tier).
   */
  @Post("interview/sessions/:id/submit-mcq") async submitMcqBatch(
    @Req() request: Request,
    @Param("id") sessionId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const session = await found(this.db, "interview_sessions", { id: sessionId });
    if (session.userId !== user.id) {
      throw new ForbiddenException("Bạn không có quyền nộp bài kiểm tra này.");
    }
    const allTurns = await this.db.records(
      "interview_turns",
      "session_id=?",
      [sessionId],
      "ORDER BY turn_order ASC",
    );
    if (!allTurns.length) {
      throw new BadRequestException("Phiên kiểm tra không có câu hỏi nào.");
    }

    const answersMap =
      input.answers && typeof input.answers === "object"
        ? (input.answers as Record<string, unknown>)
        : {};
    const nowIso = new Date().toISOString();

    let correctCount = 0;
    let totalMcqCount = 0;
    const scoreEntries: Array<{ score: number; skillTag: string; turnId: string; courseId: string | null }> = [];

    await this.db.transaction(async (db) => {
      for (const turn of allTurns) {
        const qFormat = normalizeQuestionFormat(turn.questionFormat);
        if (isMcqFormat(qFormat)) {
          totalMcqCount++;
          const selectedRaw = answersMap[String(turn.id)] ?? turn.selectedOptions ?? [];
          const grade = gradeMcqAnswer(selectedRaw, turn.mcqCorrectOptions, qFormat);
          if (grade.isCorrect) correctCount++;

          const opts = Array.isArray(turn.mcqOptions) ? (turn.mcqOptions as McqOption[]) : [];
          const optMap = new Map(opts.map((o) => [String(o.id).toUpperCase(), String(o.text || "")]));
          const readableAnswer = grade.selectedOptions.length
            ? grade.selectedOptions
                .map((id) => (optMap.has(id) ? `${id}. ${optMap.get(id)}` : id))
                .join(" | ")
                .slice(0, 1200)
            : "(Bỏ trống)";

          await db.write(
            "interview_turns",
            {
              selectedOptions: grade.selectedOptions,
              userAnswer: readableAnswer,
              score: grade.score,
              band: grade.band,
              evaluation: {
                mode: "MCQ",
                isCorrect: grade.isCorrect,
                selectedOptions: grade.selectedOptions,
                correctOptions: grade.correctOptions,
                explanation: turn.mcqExplanation || null,
                summary: grade.isCorrect
                  ? "Chính xác! Bạn đã tích chọn đúng đáp án chuẩn."
                  : `Chưa chính xác. Đáp án đúng là: ${grade.correctOptions.join(", ")}.`,
                strengths: grade.isCorrect ? ["Nắm vững kiến thức trọng tâm câu hỏi."] : [],
                gaps: grade.isCorrect
                  ? []
                  : [`Cần ôn lại kiến thức về ${String(turn.skillTag || "chuyên môn")}.`],
              },
              answeredAt: nowIso,
            },
            { id: turn.id },
          );
          scoreEntries.push({
            score: grade.score,
            skillTag: String(turn.skillTag || "Chuyên môn"),
            turnId: String(turn.id),
            courseId: turn.recommendedCourseId ? String(turn.recommendedCourseId) : null,
          });
        } else if (typeof turn.score === "number") {
          scoreEntries.push({
            score: Number(turn.score),
            skillTag: String(turn.skillTag || "Chuyên môn"),
            turnId: String(turn.id),
            courseId: turn.recommendedCourseId ? String(turn.recommendedCourseId) : null,
          });
        }
      }

      const overallScore = scoreEntries.length
        ? Math.round(scoreEntries.reduce((sum, e) => sum + e.score, 0) / scoreEntries.length)
        : 0;
      const gapsMap = new Map<string, Row>();
      for (const e of scoreEntries) {
        if (e.score < 75 && !gapsMap.has(e.skillTag)) {
          gapsMap.set(e.skillTag, {
            skillTag: e.skillTag,
            score: e.score,
            turnId: e.turnId,
            courseId: e.courseId,
          });
        }
      }

      await db.write(
        "interview_sessions",
        {
          overallScore,
          diagnosedGaps: [...gapsMap.values()],
          status: "COMPLETED",
          updatedAt: nowIso,
        },
        { id: sessionId },
      );
    });

    const hydrated = (await this.hydrateInterviewSession(sessionId, user.id)) as Row;
    const brief = (hydrated.brief && typeof hydrated.brief === "object" ? hydrated.brief : {}) as Row;
    const passScore = Math.max(30, Math.min(100, Number(brief.passScore || 70)));
    const overallScore = Number(hydrated.overallScore || 0);
    const passed = overallScore >= passScore;

    const [starTier, reward] = await Promise.all([
      String(session.sessionMode || "") === "TEST_MODE"
        ? syncUserStarTier(this.db, user.id, true).catch(() => null)
        : Promise.resolve(null),
      awardCompanionPracticeReward(this.db, user.id, {
        eventType: "QUICK_DRILL",
        refId: `mcq-session:${sessionId}`,
        score: overallScore,
        injectionAttempt: false,
      }).catch(() => null),
    ]);

    return {
      session: hydrated,
      overallScore,
      passScore,
      passed,
      correctCount,
      totalMcqCount,
      totalTurns: allTurns.length,
      starTier,
      reward,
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
}
