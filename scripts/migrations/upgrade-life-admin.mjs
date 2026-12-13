import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname))
  throw new Error("This migration runs only against the local database");
const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");
  const [[{ count }]] = await db.query("SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='suspended_at'");
  if (Number(count)) console.log("Life admin schema already applied");
  else {
    const sql = (await readFile(new URL("../../database/008_life_admin.sql", import.meta.url), "utf8"))
      .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");
    for (const statement of sql.split(";").filter(part => part.trim())) await db.query(statement);
    console.log("Applied Life admin schema to local database");
  }
} finally { await db.end(); }
