#!/usr/bin/env node
/**
 * HMB Life — Unified Single-Process Production Server for Hostinger (LiteSpeed/lsnode) & VPS
 *
 * CRITICAL HOSTINGER DESIGN:
 * Hostinger's LiteSpeed Node.js loader (lsnode.js) hooks the FIRST http.Server.listen() call
 * to bind the public domain and ignores any subsequent listen() calls.
 * Therefore:
 * - NestJS API is initialized in-process via `await nestApp.init()` (ZERO extra .listen() calls!).
 * - Internal Next.js SSR & Proxy fetches to `PUBLIC_API_ORIGIN` (`http://hmb-internal.local`)
 *   are dispatched directly in-memory to NestJS Express (zero TCP sockets, zero port conflicts,
 *   zero loopback hairpinning issues on Hostinger shared/cloud containers).
 * - External client requests to `/api/*` and `/health/*` route directly to NestJS Express.
 * - Exactly ONE `server.listen(port, host)` call serves the entire Next.js + NestJS platform.
 */
import http from "node:http";
import { Duplex } from "node:stream";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const WEB_DIR = resolve(ROOT, "apps/web");
const API_APP_ENTRY = resolve(ROOT, "apps/api/dist/app.js");
const API_DB_ENTRY = resolve(ROOT, "apps/api/dist/domain/database.js");
const API_AI_ENTRY = resolve(ROOT, "apps/api/dist/domain/ai-gateway.js");
const API_ASSETS_ENTRY = resolve(ROOT, "apps/api/dist/domain/platform-assets-controller.js");
const API_WORKER_ENTRY = resolve(ROOT, "apps/api/dist/domain/worker.js");
const INTERNAL_API_ORIGIN = "http://hmb-internal.local";

function loadOptionalEnvFile() {
  const candidates = [
    process.env.LIFE_ENV_FILE?.trim(),
    resolve(ROOT, ".env"),
  ].filter(Boolean);
  for (const file of candidates) {
    if (file && existsSync(file) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(file);
        break;
      } catch {
        // Ignore unreadable optional env file
      }
    }
  }
}

loadOptionalEnvFile();

process.env.NODE_ENV = process.env.NODE_ENV || "production";
process.env.HOSTINGER_MANAGED = process.env.HOSTINGER_MANAGED || "1";

if (!process.env.STORAGE_ROOT?.trim()) {
  process.env.STORAGE_ROOT = resolve(ROOT, "runtime-storage");
}
mkdirSync(process.env.STORAGE_ROOT, { recursive: true });

if (!process.env.FILE_STORAGE?.trim()) {
  process.env.FILE_STORAGE = "database";
}

const BLOCKED_PATH_RE =
  /^\/(?:\.env|\.git|runtime-storage|server\.mjs|package(?:-lock)?\.json|database|scripts|dist-hostinger)(?:\/|$|\.)/i;

function applyBaselineSecurityHeaders(res, isHttps) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), geolocation=(), payment=(), microphone=(self)",
  );
  if (isHttps) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
}

function isDirectApiRoute(pathname) {
  return (
    pathname === "/health" ||
    pathname === "/health/ready" ||
    pathname.startsWith("/api/v1/") ||
    pathname.startsWith("/api/public/v1/")
  );
}

const STATIC_EXT_RE = /\.[a-z0-9]{1,8}$/i;
function isTrackableHtmlNavigation(req, pathname) {
  if (req.method !== "GET") return false;
  if (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/api/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/demo/") ||
    pathname.startsWith("/health") ||
    pathname === "/opengraph-image" ||
    pathname === "/icon" ||
    pathname === "/apple-icon" ||
    STATIC_EXT_RE.test(pathname)
  ) {
    return false;
  }
  const h = req.headers || {};
  if (h["rsc"] === "1" || h["next-router-prefetch"] === "1") return false;
  const purpose = String(h["purpose"] || h["sec-purpose"] || "").toLowerCase();
  if (purpose.includes("prefetch")) return false;
  const secMode = String(h["sec-fetch-mode"] || "").toLowerCase();
  if (secMode && secMode !== "navigate") return false;
  const secDest = String(h["sec-fetch-dest"] || "").toLowerCase();
  if (secDest && secDest !== "document") return false;
  const accept = String(h["accept"] || "").toLowerCase();
  return accept.includes("text/html");
}

/**
 * Dispatches an in-memory HTTP request directly to the NestJS Express handler
 * without opening a second listening socket (100% LiteSpeed / Passenger safe).
 */
async function invokeExpressInProcess(expressHandler, targetUrl, init = {}) {
  const method = String(init.method || "GET").toUpperCase();
  const reqHeaders = {};

  if (init.headers) {
    const h = new Headers(init.headers);
    for (const [k, v] of h.entries()) {
      reqHeaders[k.toLowerCase()] = v;
    }
  }
  reqHeaders.host = targetUrl.host;

  let bodyBuf = Buffer.alloc(0);
  if (init.body != null && method !== "GET" && method !== "HEAD") {
    if (typeof init.body === "string") {
      bodyBuf = Buffer.from(init.body, "utf8");
    } else if (Buffer.isBuffer(init.body)) {
      bodyBuf = init.body;
    } else if (init.body instanceof Uint8Array) {
      bodyBuf = Buffer.from(init.body);
    } else if (init.body instanceof ArrayBuffer) {
      bodyBuf = Buffer.from(init.body);
    } else if (typeof init.body.arrayBuffer === "function") {
      bodyBuf = Buffer.from(await init.body.arrayBuffer());
    }
    if (bodyBuf.length > 0 && !reqHeaders["content-length"]) {
      reqHeaders["content-length"] = String(bodyBuf.length);
    }
  }

  return new Promise((resolveResponse, rejectResponse) => {
    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    });
    socket.remoteAddress = "127.0.0.1";
    socket.encrypted = false;
    socket.setTimeout = () => socket;
    socket.setNoDelay = () => socket;
    socket.setKeepAlive = () => socket;

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = targetUrl.pathname + targetUrl.search;
    req.headers = reqHeaders;
    req.httpVersion = "1.1";
    req.httpVersionMajor = 1;
    req.httpVersionMinor = 1;

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    const chunks = [];
    const extraHeadHeaders = {};
    let settled = false;

    const finalize = () => {
      if (settled) return;
      settled = true;
      const outHeaders = new Headers();
      const rawHeaders = { ...res.getHeaders(), ...extraHeadHeaders };
      for (const [key, val] of Object.entries(rawHeaders)) {
        if (val === undefined) continue;
        if (Array.isArray(val)) {
          for (const item of val) outHeaders.append(key, String(item));
        } else {
          outHeaders.set(key, String(val));
        }
      }
      const status = res.statusCode || 200;
      const body =
        status === 204 || status === 304 || method === "HEAD"
          ? null
          : Buffer.concat(chunks);
      resolveResponse(new Response(body, { status, headers: outHeaders }));
    };

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const origWriteHead = res.writeHead.bind(res);

    res.writeHead = function patchedWriteHead(statusCode, statusMessage, headersObj) {
      res.statusCode = statusCode;
      const hdrs =
        typeof statusMessage === "object" && statusMessage !== null
          ? statusMessage
          : headersObj;
      if (hdrs && typeof hdrs === "object" && !Array.isArray(hdrs)) {
        for (const [k, v] of Object.entries(hdrs)) {
          if (v !== undefined) extraHeadHeaders[k.toLowerCase()] = v;
        }
      }
      return res;
    };
    void origWriteHead;

    res.write = function patchedWrite(chunk, encoding, cb) {
      if (chunk) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === "string" ? encoding : "utf8",
              ),
        );
      }
      if (typeof encoding === "function") encoding();
      else if (typeof cb === "function") cb();
      return true;
    };

    res.end = function patchedEnd(chunk, encoding, cb) {
      if (typeof chunk === "function") {
        cb = chunk;
        chunk = undefined;
      } else if (typeof encoding === "function") {
        cb = encoding;
        encoding = undefined;
      }
      if (chunk) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === "string" ? encoding : "utf8",
              ),
        );
      }
      finalize();
      try {
        origEnd();
      } catch {
        // Ignore socket teardown errors on synthetic in-memory socket
      }
      if (typeof cb === "function") cb();
      return res;
    };

    // Keep references to satisfy Node internal state if inspected
    void origWrite;
    void origEnd;

    res.on("error", (err) => {
      if (!settled) {
        settled = true;
        rejectResponse(err);
      }
    });

    if (init.signal) {
      if (init.signal.aborted) {
        settled = true;
        rejectResponse(init.signal.reason || new Error("Aborted"));
        return;
      }
      init.signal.addEventListener(
        "abort",
        () => {
          if (!settled) {
            settled = true;
            rejectResponse(init.signal.reason || new Error("Aborted"));
          }
        },
        { once: true },
      );
    }

    try {
      expressHandler(req, res);
    } catch (err) {
      if (!settled) {
        settled = true;
        rejectResponse(err);
      }
      return;
    }

    if (bodyBuf.length > 0) {
      req.push(bodyBuf);
    }
    req.push(null);
  });
}

function installInProcessApiFetch(expressHandler) {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async function hmbUnifiedFetch(input, init) {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : typeof input?.url === "string"
            ? input.url
            : "";

    if (rawUrl.startsWith(INTERNAL_API_ORIGIN + "/")) {
      const targetUrl = new URL(rawUrl);
      const mergedInit =
        typeof input === "object" && input !== null && !(input instanceof URL)
          ? {
              method: input.method,
              headers: input.headers,
              signal: input.signal,
              ...init,
            }
          : init;
      return invokeExpressInProcess(expressHandler, targetUrl, mergedInit);
    }
    return nativeFetch(input, init);
  };
}

async function main() {
  if (!existsSync(API_APP_ENTRY)) {
    throw new Error(
      "API build artifact is missing. Run 'npm run build' before starting the server.",
    );
  }

  const host = process.env.HOST || "0.0.0.0";
  const port = Number(process.env.PORT || 3000);
  const isHttps = (process.env.APP_URL || process.env.SITE_URL || "").startsWith(
    "https://",
  );

  // 1. Initialize NestJS API in-process WITHOUT calling .listen()
  //    (Leaves the single listen() call exclusively for the unified server below)
  const { createApp } = await import(pathToFileURL(API_APP_ENTRY).href);
  const nestApp = await createApp();
  await nestApp.init();
  const expressHandler = nestApp.getHttpAdapter().getInstance();

  // Route Next.js SSR / proxy.ts fetches to NestJS directly in memory
  process.env.PUBLIC_API_ORIGIN = INTERNAL_API_ORIGIN;
  installInProcessApiFetch(expressHandler);

  // Hydrate encrypted AI keys from MySQL platform_settings on startup & wire server-side HTML visit recorder
  let liveDb = null;
  let recordWebVisitFn = null;
  try {
    const [{ Database }, { hydrateAiConfigFromDb }, { recordWebVisit }] =
      await Promise.all([
        import(pathToFileURL(API_DB_ENTRY).href),
        import(pathToFileURL(API_AI_ENTRY).href),
        import(pathToFileURL(API_ASSETS_ENTRY).href),
      ]);
    liveDb = nestApp.get(Database);
    recordWebVisitFn = recordWebVisit;
    await hydrateAiConfigFromDb(liveDb);
  } catch {
    // Non-fatal if DB is still initializing
  }

  // 2. Prepare Next.js App Router inside the same Node process
  const webRequire = createRequire(resolve(WEB_DIR, "package.json"));
  const nextFactory = webRequire("next");
  const nextApp = nextFactory({
    dev: false,
    dir: WEB_DIR,
    hostname: host,
    port,
  });
  await nextApp.prepare();
  const nextHandler = nextApp.getRequestHandler();

  // 3. Create the ONE AND ONLY HTTP Server listening on Hostinger's assigned PORT
  const server = http.createServer((req, res) => {
    const rawUrl = req.url || "/";
    let pathname = "/";
    let decodedPath = "/";
    try {
      pathname = new URL(rawUrl, "http://localhost").pathname;
      decodedPath = decodeURIComponent(pathname).replace(/\\/g, "/");
    } catch {
      res.statusCode = 400;
      res.end("Bad Request");
      return;
    }

    if (
      decodedPath.includes("\0") ||
      decodedPath.includes("/../") ||
      decodedPath.endsWith("/..") ||
      BLOCKED_PATH_RE.test(pathname) ||
      BLOCKED_PATH_RE.test(decodedPath)
    ) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not Found");
      return;
    }

    const reqHttps =
      isHttps ||
      String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
    applyBaselineSecurityHeaders(res, reqHttps);

    if (isDirectApiRoute(pathname)) {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; sandbox",
      );
      expressHandler(req, res);
      return;
    }

    if (liveDb && recordWebVisitFn && isTrackableHtmlNavigation(req, pathname)) {
      res.on("finish", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const ct = String(res.getHeader("content-type") || "").toLowerCase();
          if (ct.includes("text/html")) {
            void recordWebVisitFn(liveDb, req, pathname).catch(() => {});
          }
        }
      });
    }

    nextHandler(req, res);
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 120_000;

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, host, () => resolveListen());
  });

  console.log(
    `[HMB Life] Unified server ready on http://${host}:${port} (Single-listen LiteSpeed mode)`,
  );

  // 4. Optional lightweight embedded worker (opt-in via ENABLE_EMBEDDED_WORKER=true)
  let workerTimer = null;
  if (
    process.env.ENABLE_EMBEDDED_WORKER === "true" &&
    existsSync(API_WORKER_ENTRY)
  ) {
    try {
      const [{ Database }, { Worker, alertTaskId }] = await Promise.all([
        import(pathToFileURL(API_DB_ENTRY).href),
        import(pathToFileURL(API_WORKER_ENTRY).href),
      ]);
      const db = nestApp.get(Database);
      const worker = new Worker(db);
      let running = false;
      workerTimer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
          await db.run(
            "INSERT IGNORE INTO task_queue(id,kind,payload) VALUES(?,'ALERTS','{}')",
            [alertTaskId()],
          );
          await worker.once();
        } catch {
          // Non-fatal background tick
        } finally {
          running = false;
        }
      }, 60_000);
      workerTimer.unref();
    } catch {
      // Optional embedded worker unavailable
    }
  }

  // 5. Graceful Shutdown
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (workerTimer) clearInterval(workerTimer);
    await new Promise((done) => server.close(() => done()));
    await nextApp.close().catch(() => {});
    await nestApp.close().catch(() => {});
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  const code = err?.code || "BOOT_ERROR";
  console.error(
    `[HMB Life] Failed to start server (${code}). Check environment configuration.`,
  );
  process.exit(1);
});
