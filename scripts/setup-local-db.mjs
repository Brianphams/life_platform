import { createConnection } from "mysql2/promise";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Run once against the dedicated local MariaDB instance, never a shared server.
const admin = await createConnection(
  process.env.LOCAL_DB_ADMIN_URL || "mysql://root@127.0.0.1:33306",
);
try {
  const [existing] = await admin.query("SHOW DATABASES LIKE 'talentflow'");
  if (existing.length)
    throw new Error(
      "talentflow already exists; refusing to overwrite configuration or data.",
    );
  await admin.query(
    "CREATE DATABASE talentflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
  );
  await admin.query("USE talentflow");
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
    const sql = (
      await readFile(new URL("../database/" + file, import.meta.url), "utf8")
    )
      .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci")
      .replace(/^\s*--.*$/gm, "");
    for (const statement of sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await admin.query(statement);
  }
  const password = randomBytes(32).toString("hex");
  const rootPassword = randomBytes(32).toString("hex");
  await admin.query("CREATE USER 'talentflow'@'127.0.0.1' IDENTIFIED BY ?", [
    password,
  ]);
  await admin.query(
    "GRANT SELECT, INSERT, UPDATE, DELETE ON talentflow.* TO 'talentflow'@'127.0.0.1'",
  );
  const [rootAccounts] = await admin.query(
    "SELECT Host FROM mysql.user WHERE User='root'",
  );
  for (const account of rootAccounts) {
    await admin.query("ALTER USER ?@? IDENTIFIED BY ?", [
      "root",
      account.Host,
      rootPassword,
    ]);
  }
  await mkdir(".local/private", { recursive: true });
  await writeFile(
    ".local/db-admin.env",
    `LOCAL_DB_ADMIN_URL=mysql://root:${rootPassword}@127.0.0.1:33306\n`,
    { flag: "wx" },
  );
  await writeFile(
    "apps/api/.env",
    `DATABASE_URL=mysql://talentflow:${password}@127.0.0.1:33306/talentflow\nAUTH_SECRET=${randomBytes(48).toString("hex")}\nHOST=127.0.0.1\nPORT=3102\nAPP_URL=http://127.0.0.1:3200\nSTORAGE_ROOT="${process.cwd().replaceAll("\\", "/")}/.local/private"\n`,
    { flag: "wx" },
  );
  await writeFile(
    "apps/web/.env.local",
    "PUBLIC_API_ORIGIN=http://127.0.0.1:3102\nSITE_URL=http://127.0.0.1:3200\nSEO_INDEXABLE=false\n",
    { flag: "wx" },
  );
  console.log(
    "Database talentflow initialized; restricted app user and private environment files created.",
  );
} finally {
  await admin.end();
}
