import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { MULTI_INDUSTRY_COURSES } from "./seed-data/edu-courses-multi.mjs";
import { QUESTIONS_PART_1 } from "./seed-data/questions-part1.mjs";
import { QUESTIONS_PART_2 } from "./seed-data/questions-part2.mjs";

const require = createRequire(new URL("../../package.json", import.meta.url));
const mysql = require("mysql2/promise");

process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname)) {
  throw new Error("Seed script runs only against the local database");
}

function deterministicUuid(seedKey) {
  const hex = createHash("sha256").update(seedKey).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const ALL_QUESTIONS = [...QUESTIONS_PART_1, ...QUESTIONS_PART_2];
console.log(
  `Preparing to seed ${MULTI_INDUSTRY_COURSES.length} multi-industry Edu courses and ${ALL_QUESTIONS.length} interview questions...`,
);

const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");

  // 1. Upsert 16 multi-industry Edu courses (idempotent by slug)
  const courseIdBySlug = new Map();
  for (const c of MULTI_INDUSTRY_COURSES) {
    const [[existing]] = await db.query(
      "SELECT id FROM learning_courses WHERE slug = ? LIMIT 1",
      [c.slug],
    );
    const id = existing ? existing.id : deterministicUuid(`course:${c.slug}`);
    if (existing) {
      await db.query(
        `UPDATE learning_courses
         SET category=?, skill_name=?, title=?, duration_minutes=?, level=?, summary=?, modules=?, quiz=?, is_public=1
         WHERE id=?`,
        [
          c.category,
          c.skillName,
          c.title,
          c.durationMinutes,
          c.level,
          c.summary,
          JSON.stringify(c.modules),
          JSON.stringify(c.quiz),
          id,
        ],
      );
    } else {
      await db.query(
        `INSERT INTO learning_courses
         (id, company_id, title, slug, category, skill_name, duration_minutes, level, summary, modules, quiz, is_public)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          id,
          c.title,
          c.slug,
          c.category,
          c.skillName,
          c.durationMinutes,
          c.level,
          c.summary,
          JSON.stringify(c.modules),
          JSON.stringify(c.quiz),
        ],
      );
    }
    courseIdBySlug.set(c.slug, id);
  }

  // 2. Upsert 120 interview questions (8 industries x 5 levels x 3 questions)
  const cellCounts = new Map();
  for (const q of ALL_QUESTIONS) {
    const cellKey = `${q.industry}:${q.level}`;
    const idxInCell = (cellCounts.get(cellKey) || 0) + 1;
    cellCounts.set(cellKey, idxInCell);

    const id = deterministicUuid(`iq:${q.industry}:${q.level}:${idxInCell}`);
    const linkedCourseId = courseIdBySlug.get(q.courseSlug) || null;

    await db.query(
      `INSERT INTO interview_questions
       (id, industry, role_group, level, question_type, question_text, intent, answer_framework, rubric, common_pitfalls, linked_skill_name, linked_course_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE
         industry=VALUES(industry),
         role_group=VALUES(role_group),
         level=VALUES(level),
         question_type=VALUES(question_type),
         question_text=VALUES(question_text),
         intent=VALUES(intent),
         answer_framework=VALUES(answer_framework),
         rubric=VALUES(rubric),
         common_pitfalls=VALUES(common_pitfalls),
         linked_skill_name=VALUES(linked_skill_name),
         linked_course_id=VALUES(linked_course_id),
         is_active=1`,
      [
        id,
        q.industry,
        q.roleGroup,
        q.level,
        q.questionType,
        q.questionText,
        q.intent,
        q.answerFramework,
        JSON.stringify(q.rubric),
        JSON.stringify(q.commonPitfalls),
        q.linkedSkillName,
        linkedCourseId,
      ],
    );
  }

  const [[totalCourses]] = await db.query(
    "SELECT COUNT(*) AS total FROM learning_courses WHERE is_public=1 AND company_id IS NULL",
  );
  const [[totalQuestions]] = await db.query(
    "SELECT COUNT(*) AS total FROM interview_questions WHERE is_active=1",
  );
  const [matrix] = await db.query(
    `SELECT industry, COUNT(*) AS total, COUNT(DISTINCT level) AS levels
     FROM interview_questions WHERE is_active=1
     GROUP BY industry ORDER BY industry`,
  );

  console.log(`Seeded successfully!`);
  console.log(`- Public Edu courses: ${totalCourses.total}`);
  console.log(`- Active Interview questions: ${totalQuestions.total}`);
  console.table(matrix);
} finally {
  await db.end();
}
