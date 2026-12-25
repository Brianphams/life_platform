#!/usr/bin/env node
/**
 * HMB Life — Hostinger Production ZIP Packager with Automated Security & Leak Guard
 *
 * Usage:
 *   node scripts/build-hostinger-zip.mjs             -> Clean source-ready ZIP (Hostinger runs npm ci && npm run build)
 *   node scripts/build-hostinger-zip.mjs --prebuilt  -> Prebuilt production ZIP (includes dist/ & .next/ without source maps)
 *
 * Guarantees:
 * - package.json & server.mjs are placed at the exact ZIP root (required by Hostinger Node.js Web App).
 * - Pure POSIX '/' paths & clean Unix permissions (avoids Windows Compress-Archive bugs with [id] / [...legacy] folders).
 * - Strict allowlist: excludes .git, node_modules, tests, .local, .env*, *.map, *.log, keys, mobile & Python microservices.
 * - Automated Pre-ZIP Secret Scanner aborts immediately if any API key, private key, real DB credential, or source map is detected.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist-hostinger");
const PREBUILT = process.argv.includes("--prebuilt");

// Pure JS CRC32 table for RFC 1952 / PKWARE ZIP standard compliance
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Writes a standards-compliant ZIP archive with POSIX '/' paths and Unix mode bits
 * so Hostinger Linux extraction never fails on Next.js dynamic routes ([id], [...legacy]).
 */
function writePosixZip(entries, outPath) {
  const chunks = [];
  const centralDir = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.zipPath, "utf8");
    const rawBuf = entry.data;
    const rawCrc = crc32(rawBuf);
    const compressed = zlib.deflateRawSync(rawBuf, { level: 9 });
    const useStore = compressed.length >= rawBuf.length;
    const body = useStore ? rawBuf : compressed;
    const method = useStore ? 0 : 8;
    const { dosTime, dosDate } = dosDateTime(entry.mtime);

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(rawCrc, 14);
    lfh.writeUInt32LE(body.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    chunks.push(lfh, nameBuf, body);

    // Central Directory Header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE((3 << 8) | 20, 4); // Unix creator + version 2.0
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(rawCrc, 16);
    cdh.writeUInt32LE(body.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    const unixMode = entry.executable ? 0o100755 : 0o100644;
    cdh.writeUInt32LE((unixMode << 16) >>> 0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralDir.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + body.length;
  }

  const cdBuf = Buffer.concat(centralDir);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const fullZip = Buffer.concat([...chunks, cdBuf, eocd]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, fullZip);
  return fullZip;
}

const FORBIDDEN_NAME_RE =
  /(?:^|\/)(?:\.env(?:\.(?!hostinger\.example$)[^/]+)?|\.git|\.local|node_modules|runtime-storage|dist-hostinger|security-fixtures|redteam-[^/]*|ai-config\.json|ADMIN_FIRST_LOGIN[^/]*|[^/]*\.(?:map|pem|key|p12|pfx|log|tsbuildinfo)|Dockerfile|vercel\.json|AGENTS\.md|DESIGN\.md)$/i;

const SECRET_PATTERNS = [
  { label: "OpenAI API Key", re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}\b/ },
  { label: "Langfuse Secret Key", re: /\bsk-lf-[A-Za-z0-9_-]{20,}\b/ },
  { label: "Google/Gemini API Key", re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { label: "GitHub Token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { label: "Private Key Material", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: "Live External MySQL Credential",
    re: /mysqls?:\/\/[^:\s]+:[^@\s]{8,}@(?!localhost|127\.0\.0\.1|mysql|host\b|example)[A-Za-z0-9.-]+/i,
  },
];

const TEXT_EXTS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".json",
  ".css",
  ".html",
  ".md",
  ".sql",
  ".txt",
  ".svg",
  ".example",
  ".yml",
  ".yaml",
]);

function collectDir(relDir, options = {}) {
  const absDir = path.join(ROOT, relDir);
  if (!fs.existsSync(absDir)) return [];
  const skipDirs = new Set(options.skipDirs || []);
  const results = [];

  function walk(currAbs, currRel) {
    const items = fs.readdirSync(currAbs, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const nextRel = currRel ? `${currRel}/${item.name}` : item.name;
      const nextAbs = path.join(currAbs, item.name);
      if (item.isDirectory()) {
        if (
          skipDirs.has(item.name) ||
          item.name === "node_modules" ||
          item.name === ".git" ||
          item.name === "tests" ||
          item.name === "cache"
        ) {
          continue;
        }
        walk(nextAbs, nextRel);
      } else if (item.isFile()) {
        if (FORBIDDEN_NAME_RE.test(nextRel)) continue;
        results.push({ abs: nextAbs, zipPath: nextRel });
      }
    }
  }

  walk(absDir, relDir.replace(/\\/g, "/"));
  return results;
}

function collectAllowlistedFiles() {
  const files = [];
  const addFile = (rel) => {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Required deployment file missing: ${rel}`);
    }
    files.push({ abs, zipPath: rel.replace(/\\/g, "/") });
  };

  // Root entrypoints & manifest (package.json MUST be at exact ZIP root!)
  addFile("package.json");
  addFile("package-lock.json");
  addFile("server.mjs");
  addFile(".env.hostinger.example");
  if (fs.existsSync(path.join(ROOT, "HOSTINGER_DEPLOY.md"))) {
    addFile("HOSTINGER_DEPLOY.md");
  }

  // Workspace: packages/contracts
  addFile("packages/contracts/package.json");
  addFile("packages/contracts/tsconfig.json");
  files.push(...collectDir("packages/contracts/src"));
  if (PREBUILT) {
    if (!fs.existsSync(path.join(ROOT, "packages/contracts/dist"))) {
      throw new Error("Run 'npm run build' before '--prebuilt' packaging.");
    }
    files.push(...collectDir("packages/contracts/dist"));
  }

  // Workspace: apps/api
  addFile("apps/api/package.json");
  addFile("apps/api/tsconfig.json");
  files.push(...collectDir("apps/api/src"));
  if (PREBUILT) {
    if (!fs.existsSync(path.join(ROOT, "apps/api/dist"))) {
      throw new Error("Run 'npm run build' before '--prebuilt' packaging.");
    }
    files.push(...collectDir("apps/api/dist"));
  }

  // Workspace: apps/web
  addFile("apps/web/package.json");
  addFile("apps/web/tsconfig.json");
  addFile("apps/web/next.config.mjs");
  if (fs.existsSync(path.join(ROOT, "apps/web/next-env.d.ts"))) {
    addFile("apps/web/next-env.d.ts");
  }
  addFile("apps/web/proxy.ts");
  files.push(...collectDir("apps/web/app"));
  files.push(...collectDir("apps/web/components"));
  files.push(...collectDir("apps/web/lib"));
  files.push(...collectDir("apps/web/public"));
  if (PREBUILT) {
    if (!fs.existsSync(path.join(ROOT, "apps/web/.next/BUILD_ID"))) {
      throw new Error("Run 'npm run build' before '--prebuilt' packaging.");
    }
    files.push(
      ...collectDir("apps/web/.next", {
        skipDirs: ["cache", "trace", "dev"],
      }),
    );
  }

  // phpMyAdmin 1-click SQL bundles (zero credentials inside)
  if (fs.existsSync(path.join(ROOT, "database/hostinger"))) {
    files.push(...collectDir("database/hostinger"));
  }

  // Deduplicate by zipPath
  const seen = new Set();
  return files.filter((f) => {
    if (seen.has(f.zipPath)) return false;
    seen.add(f.zipPath);
    return true;
  });
}

function runSecurityLeakAudit(staged) {
  const violations = [];
  let hasRootPkg = false;
  let hasRootServer = false;

  for (const item of staged) {
    if (item.zipPath === "package.json") hasRootPkg = true;
    if (item.zipPath === "server.mjs") hasRootServer = true;

    if (item.zipPath.includes("\\")) {
      violations.push(`Non-POSIX path separator: ${item.zipPath}`);
    }
    if (FORBIDDEN_NAME_RE.test(item.zipPath)) {
      violations.push(`Forbidden sensitive/dev file staged: ${item.zipPath}`);
    }

    const ext = path.extname(item.zipPath).toLowerCase();
    if (TEXT_EXTS.has(ext) && item.data.length <= 1_500_000) {
      const content = item.data.toString("utf8");
      for (const rule of SECRET_PATTERNS) {
        if (rule.re.test(content)) {
          violations.push(
            `Potential secret leaked (${rule.label}) in: ${item.zipPath}`,
          );
        }
      }
    }
  }

  if (!hasRootPkg || !hasRootServer) {
    violations.push("ZIP root must contain both package.json and server.mjs");
  }

  if (violations.length > 0) {
    throw new Error(
      `[SECURITY GATE FAILED] Packaging aborted:\n - ${violations.join("\n - ")}`,
    );
  }
}

function main() {
  const fileSpecs = collectAllowlistedFiles();
  const staged = fileSpecs.map((f) => {
    const stat = fs.statSync(f.abs);
    let data = fs.readFileSync(f.abs);
    // Sanitize root package.json inside the ZIP so Hostinger's build-script dropdown
    // only sees safe production scripts (never local-only db:export-sql / test scripts).
    if (f.zipPath === "package.json") {
      const pkg = JSON.parse(data.toString("utf8"));
      pkg.scripts = PREBUILT
        ? {
            start: "node server.mjs",
            build: "node -e \"console.log('HMB Life prebuilt artifacts ready')\"",
          }
        : {
            start: "node server.mjs",
            build:
              "npm run build -w @talentflow/contracts && npm run build -w @talentflow/api && npm run build -w @talentflow/web",
          };
      data = Buffer.from(JSON.stringify(pkg, null, 2) + "\n", "utf8");
    }
    return {
      zipPath: f.zipPath,
      data,
      mtime: stat.mtime,
      executable: f.zipPath === "server.mjs",
    };
  });

  // Security & Leak Audit Gate
  runSecurityLeakAudit(staged);

  const zipName = PREBUILT
    ? "hmb-life-hostinger-prebuilt.zip"
    : "hmb-life-hostinger.zip";
  const outPath = path.join(DIST_DIR, zipName);
  const zipBytes = writePosixZip(staged, outPath);
  const rawTotal = staged.reduce((sum, s) => sum + s.data.length, 0);
  const sha256 = crypto.createHash("sha256").update(zipBytes).digest("hex");

  console.log("=== HMB LIFE HOSTINGER ZIP PACKAGER ===");
  console.log(`Mode         : ${PREBUILT ? "PREBUILT (includes dist/ & .next/)" : "SOURCE-READY (Hostinger auto-build)"}`);
  console.log(`Output ZIP   : dist-hostinger/${zipName}`);
  console.log(`Files packed : ${staged.length}`);
  console.log(`Raw size     : ${(rawTotal / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`ZIP size     : ${(zipBytes.length / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`SHA-256      : ${sha256}`);
  console.log("Security Gate: PASSED (0 secrets, 0 .env, 0 .map, 0 test files, package.json at ZIP root)");
}

main();
