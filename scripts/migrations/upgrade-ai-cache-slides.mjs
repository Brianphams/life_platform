import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const require = createRequire(path.resolve(rootDir, "package.json"));
const mysql = require("mysql2/promise");

process.loadEnvFile(path.resolve(rootDir, ".local/db-admin.env"));

async function main() {
  const conn = await mysql.createConnection({
    uri: process.env.LOCAL_DB_ADMIN_URL,
    multipleStatements: true,
  });

  try {
    await conn.query("USE talentflow");
    const sqlPath = path.join(rootDir, "database", "015_ai_cache_slide_embeddings.sql");
    const sql = fs.readFileSync(sqlPath, "utf8");
    await conn.query(sql);

    const [rows] = await conn.query(
      "SHOW TABLES WHERE Tables_in_talentflow IN ('ai_response_cache','study_slide_embeddings','study_source_assets')",
    );
    console.log("Migration 015 applied successfully. Verified tables:", rows);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Migration 015 failed:", err);
  process.exit(1);
});
