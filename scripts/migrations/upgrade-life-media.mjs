import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";

process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname))
  throw new Error("This migration runs only against the local database");
const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");
  const [rows] = await db.query("SHOW TABLES LIKE 'stored_file_contents'");
  if (rows.length) console.log("Life media storage already available");
  else {
    const sql = await readFile(new URL("../../database/006_private_file_contents.sql", import.meta.url), "utf8");
    await db.query(sql);
    console.log("Applied local media storage migration");
  }
} finally {
  await db.end();
}
