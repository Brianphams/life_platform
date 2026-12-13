import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const require = createRequire(resolve(root, "package.json"));
const mysql = require("mysql2/promise");

process.loadEnvFile(resolve(root, ".local/db-admin.env"));

const db = await mysql.createConnection({
  uri: process.env.LOCAL_DB_ADMIN_URL,
  multipleStatements: true,
});

try {
  await db.query("USE talentflow");

  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = 'talentflow' AND TABLE_NAME = 'users'
       AND COLUMN_NAME IN ('admin_permissions', 'role_label')`,
  );
  const existingCols = new Set(cols.map((c) => c.COLUMN_NAME));
  if (!existingCols.has("admin_permissions")) {
    await db.query("ALTER TABLE users ADD COLUMN admin_permissions JSON NULL AFTER role");
    console.log("Added users.admin_permissions");
  }
  if (!existingCols.has("role_label")) {
    await db.query("ALTER TABLE users ADD COLUMN role_label VARCHAR(80) NULL AFTER admin_permissions");
    console.log("Added users.role_label");
  }

  const sql = readFileSync(resolve(root, "database/013_rbac_and_edu_highlights.sql"), "utf8");
  const createMatch = sql.match(/CREATE TABLE IF NOT EXISTS user_study_highlights[\s\S]*?;/i);
  if (createMatch) {
    await db.query(createMatch[0]);
    console.log("Ensured table user_study_highlights");
  }

  const [verify] = await db.query("SHOW TABLES LIKE 'user_study_highlights'");
  console.log("Migration 013 verified:", verify.length === 1 ? "OK" : "MISSING");
} finally {
  await db.end();
}
