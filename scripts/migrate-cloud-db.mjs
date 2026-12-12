import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";

// Explicit schema setup for a newly provisioned MySQL-compatible cloud DB.
const target = process.env.CLOUD_DATABASE_URL;
if (!target) throw new Error("CLOUD_DATABASE_URL is required");
const uri = new URL(target);
if (!uri.pathname || uri.pathname === "/")
  throw new Error("Connection URL must select an existing database");
if (["localhost", "127.0.0.1", "::1"].includes(uri.hostname))
  throw new Error("This script is for cloud databases only");
const db = await mysql.createConnection({
  uri: target,
  ssl: {
    minVersion: "TLSv1.2",
    ...(process.env.DB_CA_CERT_BASE64
      ? { ca: Buffer.from(process.env.DB_CA_CERT_BASE64, "base64").toString("utf8") }
      : {}),
  },
});
try {
  const [[{ version }]] = await db.query("SELECT VERSION() AS version");
  const [[{ existingTables }]] = await db.query(
    "SELECT COUNT(*) AS existingTables FROM information_schema.tables WHERE table_schema=DATABASE()",
  );
  if (existingTables !== 0)
    throw new Error(`Target database is not empty (${existingTables} tables)`);
  for (const file of [
    "001_domain.sql",
    "002_runtime.sql",
    "003_auth_limits.sql",
    "004_typescript_identity.sql",
    "005_career_goals.sql",
    "006_private_file_contents.sql",
    "007_appearance.sql",
    "008_life_admin.sql",
  ]) {
    let sql = await readFile(new URL(`../database/${file}`, import.meta.url), "utf8");
    if (version.includes("MariaDB"))
      sql = sql.replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");
    if (version.toLowerCase().includes("tidb"))
      sql = sql.replaceAll("DEFAULT ('[]')", "DEFAULT (JSON_ARRAY())");
    sql = sql.replace(/^\s*--.*$/gm, "");
    for (const statement of sql.split(";").filter((part) => part.trim()))
      await db.query(statement);
    console.log(`Applied ${file}`);
  }
  const [[{ count }]] = await db.query(
    "SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema=DATABASE()",
  );
  console.log(`Schema ready: ${count} tables (${version})`);
} finally {
  await db.end();
}
