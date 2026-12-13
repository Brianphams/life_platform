import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../package.json", import.meta.url));
const mysql = require("mysql2/promise");

process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname)) {
  throw new Error("Upgrade script runs only against the local database");
}

const sqlPath = fileURLToPath(
  new URL("../../database/012_edu_notebook_studio.sql", import.meta.url),
);
const rawSql = fs.readFileSync(sqlPath, "utf8");
const cleanedSql = rawSql
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");
const statements = cleanedSql
  .split(/;\s*\n/)
  .map((s) => s.trim())
  .filter(Boolean);

const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");

  for (const stmt of statements) {
    await db.query(stmt);
  }

  async function ensureColumn(table, column, definition) {
    const [rows] = await db.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = 'talentflow' AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column],
    );
    if (Number(rows[0]?.cnt || 0) === 0) {
      await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
      console.log(`Added column ${table}.${column}`);
    }
  }

  await ensureColumn("learning_courses", "slides", "JSON NULL AFTER `modules`");
  await ensureColumn("learning_courses", "knowledge_tree", "JSON NULL AFTER `slides`");

  console.log("Migration 012 (Edu Notebook Studio) applied successfully.");
} finally {
  await db.end();
}
