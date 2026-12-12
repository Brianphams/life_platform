import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containsBiasViolation } from "../dist/domain/ai-guardrails.js";
import {
  activeLlmConfig,
  getPublicAiConfig,
  maskApiKey,
  OPENAI_MODEL_CATALOG,
} from "../dist/domain/ai-gateway.js";
import {
  INTERVIEW_INDUSTRIES,
  INTERVIEW_LEVELS,
  QUESTION_TYPES,
} from "../dist/domain/interview-taxonomy.js";
import { MULTI_INDUSTRY_COURSES } from "../../../scripts/seed-data/edu-courses-multi.mjs";
import { QUESTIONS_PART_1 } from "../../../scripts/seed-data/questions-part1.mjs";
import { QUESTIONS_PART_2 } from "../../../scripts/seed-data/questions-part2.mjs";

const ALL_QUESTIONS = [...QUESTIONS_PART_1, ...QUESTIONS_PART_2];

describe("Chặng P2 — Multi-Industry Question Bank, Edu Courses & Cost-Optimal AI Config", () => {
  it("contains >= 120 structured questions covering all 8 industries x 5 levels (40/40 cells)", () => {
    assert.ok(
      ALL_QUESTIONS.length >= 120,
      `Expected >= 120 questions, got ${ALL_QUESTIONS.length}`,
    );

    const validIndustries = new Set(INTERVIEW_INDUSTRIES.map((i) => i.code));
    const validLevels = new Set(INTERVIEW_LEVELS.map((l) => l.code));
    const validTypes = new Set(QUESTION_TYPES.map((t) => t.code));
    const validCourses = new Set(MULTI_INDUSTRY_COURSES.map((c) => c.slug));

    const cells = new Map();
    for (const q of ALL_QUESTIONS) {
      assert.ok(validIndustries.has(q.industry), `Invalid industry: ${q.industry}`);
      assert.ok(validLevels.has(q.level), `Invalid level: ${q.level}`);
      assert.ok(validTypes.has(q.questionType), `Invalid type: ${q.questionType}`);
      assert.ok(
        validCourses.has(q.courseSlug),
        `Missing linked courseSlug: ${q.courseSlug}`,
      );
      assert.ok(q.questionText.trim().length >= 30, "Question text too short");
      assert.ok(q.intent.trim().length >= 20, "Intent too short");
      assert.ok(q.answerFramework.trim().length >= 20, "Answer framework too short");
      assert.ok(q.rubric?.below && q.rubric?.meets && q.rubric?.exceeds, "Rubric must have 3 tiers");
      assert.ok(Array.isArray(q.commonPitfalls) && q.commonPitfalls.length >= 2, "Need >= 2 pitfalls");
      assert.ok(q.linkedSkillName.trim().length >= 4, "Need linked skill name");

      const key = `${q.industry}:${q.level}`;
      cells.set(key, (cells.get(key) || 0) + 1);
    }

    assert.equal(cells.size, 40, `Expected all 40 industry x level cells covered, got ${cells.size}`);
    for (const [cell, count] of cells.entries()) {
      assert.ok(count >= 3, `Cell ${cell} has only ${count} questions (need >= 3)`);
    }
  });

  it("passes 100% Anti-Bias check across all 120 seeded questions (0% violations)", () => {
    const biased = ALL_QUESTIONS.filter((q) => containsBiasViolation(q.questionText));
    assert.equal(
      biased.length,
      0,
      `Found biased interview questions: ${biased.map((q) => q.questionText).join(" | ")}`,
    );
  });

  it("contains 16 multi-industry Edu courses (2 per industry) with valid modules & quizzes", () => {
    assert.equal(MULTI_INDUSTRY_COURSES.length, 16);
    const byIndustry = new Map();
    for (const c of MULTI_INDUSTRY_COURSES) {
      byIndustry.set(c.category, (byIndustry.get(c.category) || 0) + 1);
      assert.ok(c.modules.length >= 3, `Course ${c.slug} needs >= 3 modules`);
      assert.ok(c.quiz.length >= 3, `Course ${c.slug} needs >= 3 quiz questions`);
      for (const item of c.quiz) {
        assert.ok(item.options.length >= 4, `Course ${c.slug} quiz needs 4 options`);
        assert.ok(
          item.answerIndex >= 0 && item.answerIndex < item.options.length,
          `Invalid answerIndex in ${c.slug}`,
        );
      }
    }
    assert.equal(byIndustry.size, 8, "Edu courses must cover all 8 industries");
    for (const [ind, cnt] of byIndustry.entries()) {
      assert.equal(cnt, 2, `Industry ${ind} should have 2 courses`);
    }
  });

  it("enforces gpt-5.6-luna OpenAI + Gemini routing & never exposes raw API keys", () => {
    const masked = maskApiKey("AQ.Ab8RN6LSwI5yuAttTGWhBnEgCy60XYZ9");
    assert.equal(masked, "AQ.Ab8R••••••••XYZ9");
    assert.ok(!masked.includes("LSwI5yuAtt"));

    const fastCfg = activeLlmConfig("fast");
    const balCfg = activeLlmConfig("balanced");
    assert.equal(fastCfg.provider, "openai");
    assert.equal(fastCfg.model, "gpt-5.6-luna");
    assert.equal(balCfg.provider, "openai");
    assert.equal(balCfg.model, "gpt-5.6-luna");

    const pub = getPublicAiConfig();
    assert.equal(pub.hasOpenAiKey, true);
    assert.equal(pub.hasGeminiKey, true);
    assert.ok(pub.maskedOpenAiKey && pub.maskedOpenAiKey.includes("••••••••"));
    assert.ok(pub.maskedGeminiKey && pub.maskedGeminiKey.includes("••••••••"));
    assert.ok(!JSON.stringify(pub).includes(fastCfg.apiKey), "Public AI config MUST NOT expose raw API key");
    assert.ok(OPENAI_MODEL_CATALOG.some((m) => m.id === "gpt-5.6-luna"));
  });
});
