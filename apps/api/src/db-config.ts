import { createPool, type Pool, type PoolOptions } from "mysql2/promise";
import { databaseTls } from "./db-tls.js";

let sharedPool: Pool | undefined;
let sharedPoolKey = "";

/**
 * Resolves MySQL connection options from either:
 * 1) DATABASE_URL (standard URI), OR
 * 2) Discrete Hostinger hPanel env vars: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
 * Using discrete options avoids URI-encoding issues when Hostinger auto-generates passwords
 * containing '@', '#', '$', '%', or '!'.
 */
export function resolveMysqlPoolOptions(): PoolOptions {
  const limitRaw = Number(process.env.DB_CONNECTION_LIMIT || 8);
  const connectionLimit = Number.isFinite(limitRaw)
    ? Math.max(2, Math.min(25, Math.floor(limitRaw)))
    : 8;

  const base: PoolOptions = {
    ssl: databaseTls(),
    connectionLimit,
    waitForConnections: true,
    queueLimit: 60,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    timezone: "Z",
    dateStrings: true,
    charset: "utf8mb4",
    multipleStatements: false,
  };

  const uri = process.env.DATABASE_URL?.trim();
  if (uri) {
    return { ...base, uri };
  }

  const host = process.env.DB_HOST?.trim();
  const user = process.env.DB_USER?.trim();
  const database = process.env.DB_NAME?.trim();
  if (host && user && database) {
    const portRaw = Number(process.env.DB_PORT || 3306);
    const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 3306;
    return {
      ...base,
      host,
      port,
      user,
      password: process.env.DB_PASSWORD ?? "",
      database,
    };
  }

  throw new Error(
    "Database configuration missing. Set DATABASE_URL or DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.",
  );
}

function currentPoolKey(): string {
  return [
    process.env.DATABASE_URL?.trim() || "",
    process.env.DB_HOST?.trim() || "",
    process.env.DB_PORT?.trim() || "",
    process.env.DB_USER?.trim() || "",
    process.env.DB_NAME?.trim() || "",
    process.env.DB_TLS?.trim() || "",
  ].join("|");
}

/**
 * Returns a single shared MySQL pool across NestJS Database & PublicRepository
 * so Hostinger shared/cloud MySQL max_user_connections limits are respected.
 */
export function getSharedMysqlPool(): Pool {
  const key = currentPoolKey();
  if (sharedPool && sharedPoolKey === key) {
    return sharedPool;
  }
  if (sharedPool && sharedPoolKey !== key) {
    void sharedPool.end().catch(() => {});
    sharedPool = undefined;
  }
  sharedPool = createPool(resolveMysqlPoolOptions());
  sharedPoolKey = key;
  return sharedPool;
}

export async function closeSharedMysqlPool(): Promise<void> {
  const pool = sharedPool;
  sharedPool = undefined;
  sharedPoolKey = "";
  if (pool) {
    await pool.end().catch(() => {});
  }
}

export function normalizeSqlUtc(value: unknown): unknown {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value)) {
    return value.replace(" ", "T") + "Z";
  }
  return value;
}
