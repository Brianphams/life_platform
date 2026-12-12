import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import {
  mkdirSync,
  openSync,
  closeSync,
  existsSync,
  readFileSync,
  statSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.loadEnvFile(resolve(root, "apps/api/.env"));
const database = new URL(process.env.DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(database.hostname))
  throw new Error(
    "Local hosting requires a reviewed local database. Cloud DB was not modified.",
  );
const origin = process.env.LIFE_PUBLIC_URL || "http://127.0.0.1:3200";
const publicUrl = new URL(origin);
if (
  publicUrl.pathname !== "/" ||
  publicUrl.search ||
  publicUrl.hash ||
  publicUrl.username ||
  publicUrl.password
)
  throw new Error("LIFE_PUBLIC_URL must be an origin");
if (publicUrl.protocol !== "https:" && origin !== "http://127.0.0.1:3200")
  throw new Error("Public hosting requires HTTPS");
mkdirSync(resolve(root, ".local/life-logs"), { recursive: true });
const children = new Set();
const activeChildren = new Map();
let stopping = false;
function supervise(name, command, args, cwd, env = {}) {
  if (stopping) return;
  const log = openSync(resolve(root, `.local/life-logs/${name}.log`), "a");
  const child = spawn(command, args, {
    cwd,
    windowsHide: true,
    env: { ...process.env, ...env },
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  children.add(child);
  activeChildren.set(name, child);
  let restarted = false;
  const restart = () => {
    if (restarted) return;
    restarted = true;
    children.delete(child);
    if (activeChildren.get(name) === child) activeChildren.delete(name);
    if (!stopping)
      setTimeout(() => supervise(name, command, args, cwd, env), 5000);
  };
  child.on("exit", restart);
  child.on("error", restart);
}
function portOpen(port) {
  return new Promise((resolveResult) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(1000);
    socket.once("connect", () => {
      socket.destroy();
      resolveResult(true);
    });
    socket.once("error", () => resolveResult(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolveResult(false);
    });
  });
}
for (const port of [3102, 3200])
  if (await portOpen(port))
    throw new Error(
      `Port ${port} is already in use. Stop the old Life process first.`,
    );
if (!(await portOpen(Number(database.port || 3306)))) {
  const binary = "C:/xampp/mysql/bin/mysqld.exe";
  const config = resolve(root, ".local/mysql/my.ini");
  if (!existsSync(binary) || !existsSync(config))
    throw new Error("Local MariaDB installation is missing");
  supervise(
    "mysql",
    binary,
    [`--defaults-file=${config}`, "--bind-address=127.0.0.1"],
    root,
  );
}
const env = {
  NODE_ENV: "production",
  HOST: "127.0.0.1",
  PORT: "3102",
  APP_URL: origin,
};
supervise(
  "api",
  process.execPath,
  ["dist/main.js"],
  resolve(root, "apps/api"),
  env,
);
supervise(
  "web",
  process.execPath,
  [
    resolve(root, "node_modules/next/dist/bin/next"),
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3200",
  ],
  resolve(root, "apps/web"),
  {
    NODE_ENV: "production",
    PUBLIC_API_ORIGIN: "http://127.0.0.1:3102",
    SITE_URL: origin,
    SEO_INDEXABLE: "false",
  },
);
const buildIdPath = resolve(root, "apps/web/.next/BUILD_ID");
const apiMainPath = resolve(root, "apps/api/dist/main.js");
const readBuildId = () => {
  try {
    return existsSync(buildIdPath)
      ? readFileSync(buildIdPath, "utf8").trim()
      : "";
  } catch {
    return "";
  }
};
const readApiMtime = () => {
  try {
    return existsSync(apiMainPath) ? statSync(apiMainPath).mtimeMs : 0;
  } catch {
    return 0;
  }
};
let currentBuildId = readBuildId();
let currentApiMtime = readApiMtime();
const buildWatch = setInterval(() => {
  const nextBuildId = readBuildId();
  if (nextBuildId && currentBuildId && nextBuildId !== currentBuildId) {
    currentBuildId = nextBuildId;
    activeChildren.get("web")?.kill();
  } else if (nextBuildId && !currentBuildId) {
    currentBuildId = nextBuildId;
  }
  const nextApiMtime = readApiMtime();
  if (nextApiMtime && currentApiMtime && nextApiMtime !== currentApiMtime) {
    currentApiMtime = nextApiMtime;
    activeChildren.get("api")?.kill();
  } else if (nextApiMtime && !currentApiMtime) {
    currentApiMtime = nextApiMtime;
  }
}, 4000);
console.log(`Life hosting started: ${origin}. Logs: .local/life-logs`);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopping = true;
    clearInterval(buildWatch);
    for (const child of children) child.kill();
    setTimeout(() => process.exit(0), 1000);
  });
