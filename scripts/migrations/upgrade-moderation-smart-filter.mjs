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
      new URL("../../database/011_moderation_smart_filter.sql", import.meta.url),
      "utf8",
    )
  ).replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");

  for (const rawStmt of sql.split(/;\s*\r?\n/)) {
    const statement = rawStmt.replace(/^\s*--.*$/gm, "").trim();
    if (!statement) continue;
    await db.query(statement);
  }

  await ensureColumn(db, "moderation_reports", "category", "VARCHAR(40) NOT NULL DEFAULT 'OTHER'");
  await ensureColumn(db, "moderation_reports", "severity", "VARCHAR(16) NOT NULL DEFAULT 'MEDIUM'");
  await ensureColumn(db, "moderation_reports", "source", "VARCHAR(24) NOT NULL DEFAULT 'USER'");
  await ensureColumn(db, "moderation_reports", "auto_hidden", "TINYINT(1) NOT NULL DEFAULT 0");
  await ensureColumn(
    db,
    "moderation_reports",
    "resolved_by",
    "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL",
  );
  await ensureColumn(db, "moderation_reports", "resolved_at", "DATETIME(3) NULL");
  await ensureColumn(db, "moderation_reports", "resolution_action", "VARCHAR(32) NULL");
  await ensureColumn(db, "moderation_reports", "resolution_note", "TEXT NULL");
  await ensureColumn(db, "moderation_reports", "ai_triage", "JSON NULL");

  if (!(await hasIndex(db, "moderation_reports", "mod_reports_severity_status_idx"))) {
    await db.query(
      "CREATE INDEX mod_reports_severity_status_idx ON moderation_reports(status, severity, created_at)",
    );
    console.log("Created index mod_reports_severity_status_idx");
  }
  if (!(await hasIndex(db, "moderation_reports", "mod_reports_reporter_target_idx"))) {
    await db.query(
      "CREATE INDEX mod_reports_reporter_target_idx ON moderation_reports(reporter_id, target_type, target_id, status)",
    );
    console.log("Created index mod_reports_reporter_target_idx");
  }

  // Ensure application DB user can read/write new tables
  const appUrl = new URL(
    (await readFile(new URL("../../apps/api/.env", import.meta.url), "utf8"))
      .match(/^DATABASE_URL=(.+)$/m)?.[1]
      ?.trim() || "mysql://talentflow:@127.0.0.1:33306/talentflow",
  );
  const appUser = decodeURIComponent(appUrl.username || "talentflow");
  await db
    .query(`GRANT SELECT, INSERT, UPDATE, DELETE ON talentflow.* TO ?@'127.0.0.1'`, [appUser])
    .catch(() => {});
  await db
    .query(`GRANT SELECT, INSERT, UPDATE, DELETE ON talentflow.* TO ?@'localhost'`, [appUser])
    .catch(() => {});
  await db.query("FLUSH PRIVILEGES").catch(() => {});

  console.log("Migration 011 (moderation + smart safety filter) completed successfully.");
} finally {
  await db.end();
}
