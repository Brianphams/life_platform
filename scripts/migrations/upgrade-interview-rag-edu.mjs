import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname)) {
  throw new Error("This migration runs only against the local database");
}

async function hasColumn(db, table, column) {
  const [[row]] = await db.query(
    "SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?",
    [table, column],
  );
  return Number(row.count) > 0;
}

async function ensureColumn(db, table, column, definition) {
  if (!(await hasColumn(db, table, column))) {
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Added column ${table}.${column}`);
  }
}

async function hasIndex(db, table, indexName) {
  const [[row]] = await db.query(
    "SELECT COUNT(*) AS count FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=?",
    [table, indexName],
  );
  return Number(row.count) > 0;
}

const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");

  const sql = (
    await readFile(
      new URL("../../database/010_interview_rag_edu.sql", import.meta.url),
      "utf8",
    )
  ).replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");

  for (const statement of sql.split(/;\s*\r?\n/).filter((part) => part.trim())) {
    await db.query(statement);
  }

  await ensureColumn(
    db,
    "company_knowledge_chunks",
    "visibility",
    "VARCHAR(16) NOT NULL DEFAULT 'PUBLIC'",
  );
  await ensureColumn(
    db,
    "company_knowledge_chunks",
    "trust_tier",
    "VARCHAR(32) NOT NULL DEFAULT 'OFFICIAL'",
  );
  await ensureColumn(
    db,
    "company_knowledge_chunks",
    "status",
    "VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'",
  );
  await ensureColumn(
    db,
    "company_knowledge_chunks",
    "expires_at",
    "DATETIME(3) NULL",
  );
  await ensureColumn(
    db,
    "company_knowledge_chunks",
    "embedding_json",
    "JSON NULL",
  );

  if (!(await hasIndex(db, "company_knowledge_chunks", "ckc_company_vis_status_idx"))) {
    await db.query(
      "ALTER TABLE `company_knowledge_chunks` ADD KEY `ckc_company_vis_status_idx` (`company_id`, `visibility`, `status`, `topic`)",
    );
    console.log("Added index ckc_company_vis_status_idx");
  }

  // Normalize existing rows' trust_tier cleanly
  await db.query(
    "UPDATE company_knowledge_chunks SET trust_tier='JOB_AGGREGATED' WHERE topic='TECH_STACK' AND trust_tier='OFFICIAL'",
  );

  console.log("Migration 010 (Interview RAG + Edu) applied successfully.");
} finally {
  await db.end();
}
