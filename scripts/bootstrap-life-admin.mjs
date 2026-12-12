import mysql from "mysql2/promise";
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";

process.loadEnvFile(new URL("../apps/api/.env", import.meta.url));
const target = new URL(process.env.DATABASE_URL || "");
if (!["127.0.0.1", "localhost"].includes(target.hostname))
  throw new Error("Admin bootstrap is restricted to the local Life database");
const address = String(process.argv[2] || "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
  throw new Error("Usage: node scripts/bootstrap-life-admin.mjs email@example.com");
const db = await mysql.createConnection(process.env.DATABASE_URL);
let credentialFile = "";
try {
  const [[{ admins }]] = await db.query("SELECT COUNT(*) AS admins FROM users WHERE role='ADMIN' AND deleted_at IS NULL");
  if (Number(admins)) throw new Error("An admin account already exists; refusing another bootstrap");
  const [[existing]] = await db.query("SELECT id,deleted_at FROM users WHERE email=? LIMIT 1", [address]);
  if (existing?.deleted_at) throw new Error("This account has been deleted");
  if (existing) {
    await db.query("UPDATE users SET role='ADMIN',is_verified=1,suspended_at=NULL WHERE id=?", [existing.id]);
    console.log(`Promoted existing local account ${address} to ADMIN. Its password was not changed.`);
  } else {
    const password = `A!${randomBytes(17).toString("base64url")}`;
    const credentialPath = resolve(".local/private/life-admin-first-login.txt");
    await mkdir(resolve(".local/private"), { recursive: true });
    await writeFile(credentialPath, `Email: ${address}\nTemporary password: ${password}\nChange this password after first login.\n`, { flag: "wx", mode: 0o600 });
    credentialFile = credentialPath;
    const id = randomUUID();
    await db.beginTransaction();
    try {
      await db.query("INSERT INTO users(id,email,password_hash,role,is_verified) VALUES(?,?,?,'ADMIN',1)", [id,address,await hash(password,12)]);
      await db.query("INSERT INTO user_profiles(user_id,full_name) VALUES(?,?)", [id,"Life Admin"]);
      await db.commit();
    } catch (error) { await db.rollback(); throw error; }
    console.log(`Created local ADMIN account ${address}. First-login credential is in ${credentialPath}`);
  }
} catch (error) {
  if (credentialFile) await rm(credentialFile, { force: true });
  throw error;
} finally { await db.end(); }
