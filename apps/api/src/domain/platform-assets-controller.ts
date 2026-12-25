import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, type Request } from "./access.js";
import { hasAnyAdminPermission, requireAdminPermission } from "./rbac.js";
import { getPublicAiConfig } from "./ai-gateway.js";
import { extractClientIp } from "./security.js";

const BOT_UA_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests/i;
const visitRateGate = new Map<string, number>();
const seenUniquesByDay = new Set<string>();
let seenUniquesDayKey = "";

function cleanVisitPath(raw: unknown): string {
  const s = String(raw || "/").trim();
  if (!s.startsWith("/")) return "/";
  return s.slice(0, 120);
}

/**
 * Shared privacy-safe visit recorder invoked both server-side (on 200 text/html
 * document navigations in server.mjs — 100% immune to Incognito / Brave Shields /
 * AdBlock) and client-side (on Next.js SPA route changes via POST /api/v1/site/ping).
 * Deduplicates same visitor+path within 20s so initial load + SPA ping never double-count.
 */
export async function recordWebVisit(
  db: Database,
  request: {
    headers?: Record<string, string | string[] | undefined>;
    socket?: { remoteAddress?: string };
  },
  rawPath?: unknown,
): Promise<{ ok: true; counted: boolean }> {
  const rawUa = request.headers?.["user-agent"];
  const ua = Array.isArray(rawUa) ? String(rawUa[0] || "") : String(rawUa || "");
  if (!ua || BOT_UA_RE.test(ua)) {
    return { ok: true, counted: false };
  }
  const pagePath = cleanVisitPath(rawPath);
  if (
    pagePath.startsWith("/api/") ||
    pagePath.startsWith("/_next/") ||
    pagePath === "/admin" ||
    pagePath.startsWith("/admin/")
  ) {
    return { ok: true, counted: false };
  }
  const today = new Date().toISOString().slice(0, 10);
  const ip = extractClientIp(request) || "unknown";
  const salt = process.env.AUTH_SECRET || "hmb-life-visit-salt";
  const visitorHash = createHash("sha256")
    .update(`${today}|${ip}|${ua.slice(0, 160)}|${salt}`)
    .digest("hex");

  // Throttle duplicate hits from the same visitor+path within 20s to avoid refresh or SSR+SPA double-counting
  const gateKey = `${visitorHash}:${pagePath}`;
  const now = Date.now();
  const lastHit = visitRateGate.get(gateKey) || 0;
  if (now - lastHit < 20_000) {
    return { ok: true, counted: false };
  }
  if (visitRateGate.size > 4000) visitRateGate.clear();
  visitRateGate.set(gateKey, now);

  if (seenUniquesDayKey !== today) {
    seenUniquesByDay.clear();
    seenUniquesDayKey = today;
  }

  try {
    let isNewUnique = 0;
    if (!seenUniquesByDay.has(visitorHash)) {
      seenUniquesByDay.add(visitorHash);
      if (seenUniquesByDay.size > 20_000) seenUniquesByDay.clear();
      const existing = await db
        .one(
          "SELECT 1 AS hit FROM site_visit_uniques WHERE visit_date=? AND visitor_hash=? LIMIT 1",
          [today, visitorHash],
        )
        .catch(() => null);
      if (!existing) {
        await db
          .run(
            "INSERT IGNORE INTO site_visit_uniques (visit_date, visitor_hash, created_at) VALUES (?, ?, UTC_TIMESTAMP(3))",
            [today, visitorHash],
          )
          .catch(() => {});
        isNewUnique = 1;
      }
    }
    await db.run(
      `INSERT INTO site_visit_daily (visit_date, page_views, unique_visitors, updated_at)
       VALUES (?, 1, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         page_views = page_views + 1,
         unique_visitors = unique_visitors + VALUES(unique_visitors),
         updated_at = UTC_TIMESTAMP(3)`,
      [today, isNewUnique],
    );
    return { ok: true, counted: true };
  } catch {
    return { ok: true, counted: false };
  }
}

const VALID_KINDS = [
  "BRAND_LOGO",
  "COMPANY_LOGO",
  "AVATAR_PRESET",
  "COVER_PRESET",
  "HERO_BANNER",
  "ILLUSTRATION",
] as const;

type AssetKind = (typeof VALID_KINDS)[number];

function safeAssetUrl(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value || value.length > 512) {
    throw new BadRequestException("Đường dẫn tài nguyên không hợp lệ.");
  }
  if (value.startsWith("/images/") || value.startsWith("/api/v1/files/media/")) {
    if (value.includes("..")) {
      throw new BadRequestException("Đường dẫn tài nguyên không hợp lệ.");
    }
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") {
      throw new BadRequestException("URL ngoài phải sử dụng HTTPS.");
    }
    return parsed.href;
  } catch {
    throw new BadRequestException(
      "Chỉ chấp nhận đường dẫn nội bộ (/images/..., /api/v1/files/media/...) hoặc URL HTTPS.",
    );
  }
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

@Controller("api/v1")
export class PlatformAssetsController {
  constructor(@Inject(Database) private readonly db: Database) {}

  /**
   * Neutral AdBlock-safe SPA page-navigation ping endpoint.
   */
  @Post("site/ping")
  async trackWebVisitNeutral(@Req() request: Request, @Body() body: Row = {}) {
    return recordWebVisit(this.db, request, body?.path);
  }

  /**
   * Backwards-compatible visit counter alias.
   */
  @Post("metrics/visit")
  async trackWebVisit(@Req() request: Request, @Body() body: Row = {}) {
    return recordWebVisit(this.db, request, body?.path);
  }

  /**
   * Public/Authenticated catalog of curated logos, covers, avatars & brand identity
   * used across Workspace company creation, Profile presets, and Admin Branding.
   */
  @Get("assets/library")
  async listLibrary(@Query("kind") kind?: string) {
    const cleanKind =
      kind && VALID_KINDS.includes(kind.toUpperCase() as AssetKind)
        ? kind.toUpperCase()
        : null;

    const [assets, brandRow] = await Promise.all([
      (cleanKind
        ? this.db.all(
            `SELECT id, slug, kind, category, name, asset_url AS assetUrl,
                    theme_variant AS themeVariant, tags, sort_order AS sortOrder
             FROM platform_assets
             WHERE is_active = 1 AND kind = ?
             ORDER BY sort_order ASC, name ASC LIMIT 200`,
            [cleanKind],
          )
        : this.db.all(
            `SELECT id, slug, kind, category, name, asset_url AS assetUrl,
                    theme_variant AS themeVariant, tags, sort_order AS sortOrder
             FROM platform_assets
             WHERE is_active = 1
             ORDER BY kind ASC, sort_order ASC, name ASC LIMIT 250`,
          )
      ).catch(() => []),
      this.db
        .one(
          "SELECT setting_value FROM platform_settings WHERE setting_key='brand_identity_config' LIMIT 1",
        )
        .catch(() => null),
    ]);

    const brand = parseJsonSafe<Record<string, unknown>>(brandRow?.setting_value, {
      brandName: "HMB Life",
      tagline: "Cơ hội phù hợp, bước tiến của bạn",
      logoLightUrl: "/images/hmb-life-logo.png",
      logoDarkUrl: "/images/hmb-life-logo-dark.png",
      defaultPalette: "forest",
    });

    return {
      brand,
      items: assets.map((item) => ({
        ...item,
        tags: parseJsonSafe<string[]>(item.tags, []),
      })),
    };
  }

  /**
   * Admin System Diagnostics (strictly sanitized — never exposes env secrets, keys, or DB passwords).
   */
  @Get("admin/system/health")
  async systemHealth(@Req() request: Request) {
    const user = await actor(this.db, request);
    if (!hasAnyAdminPermission(user)) {
      requireAdminPermission(user, "OVERVIEW_VIEW");
    }

    const [dbVerRow, tableCountRow, assetsCountRow, vietQrRow, brandRow] =
      await Promise.all([
        this.db.one("SELECT VERSION() AS version").catch(() => null),
        this.db
          .one(
            "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = DATABASE()",
          )
          .catch(() => null),
        this.db
          .one("SELECT COUNT(*) AS total FROM platform_assets WHERE is_active = 1")
          .catch(() => null),
        this.db
          .one(
            "SELECT setting_value FROM platform_settings WHERE setting_key='vietqr_bank_config' LIMIT 1",
          )
          .catch(() => null),
        this.db
          .one(
            "SELECT setting_value FROM platform_settings WHERE setting_key='brand_identity_config' LIMIT 1",
          )
          .catch(() => null),
      ]);

    const ai = getPublicAiConfig();
    const vietQr = parseJsonSafe<Record<string, unknown>>(
      vietQrRow?.setting_value,
      {
        bankName: process.env.VIETQR_BANK_NAME || "MB Bank (Ngân hàng Quân đội)",
        accountName:
          process.env.VIETQR_ACCOUNT_NAME || "CONG TY TNHH CONG NGHE HMB LIFE",
        accountNumber: process.env.VIETQR_ACCOUNT_NUMBER || "",
        noteHint:
          process.env.VIETQR_NOTE_HINT ||
          "Giữ đúng mã đơn hàng khi chuyển khoản để hệ thống kích hoạt nhanh",
      },
    );
    const brand = parseJsonSafe<Record<string, unknown>>(brandRow?.setting_value, {
      brandName: "HMB Life",
      tagline: "Cơ hội phù hợp, bước tiến của bạn",
      logoLightUrl: "/images/hmb-life-logo.png",
      logoDarkUrl: "/images/hmb-life-logo-dark.png",
      defaultPalette: "forest",
    });

    const mem = process.memoryUsage();
    return {
      runtime: {
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        fileStorageMode:
          process.env.FILE_STORAGE === "disk" ? "disk" : "database",
        httpsEnforced: (process.env.APP_URL || "").startsWith("https://"),
      },
      database: {
        connected: Boolean(dbVerRow?.version),
        engineVersion: String(dbVerRow?.version || "unknown").split("-")[0],
        tableCount: Number(tableCountRow?.total || 0),
      },
      assetsCount: Number(assetsCountRow?.total || 0),
      ai: {
        provider: ai.provider,
        hasGeminiKey: ai.hasGeminiKey,
        hasOpenAiKey: ai.hasOpenAiKey,
        activeFastModel: ai.activeFastModel,
        activeBalancedModel: ai.activeBalancedModel,
      },
      vietQr,
      brand,
    };
  }

  @Put("admin/system/brand")
  async updateBrandSettings(@Req() request: Request, @Body() input: Row) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "CONTENT_MANAGE");

    const brandName = String(input.brandName || "HMB Life").trim().slice(0, 80);
    const tagline = String(
      input.tagline || "Cơ hội phù hợp, bước tiến của bạn",
    )
      .trim()
      .slice(0, 180);
    const logoLightUrl = safeAssetUrl(
      input.logoLightUrl || "/images/hmb-life-logo.png",
    );
    const logoDarkUrl = safeAssetUrl(
      input.logoDarkUrl || "/images/hmb-life-logo-dark.png",
    );
    const allowedPalettes = ["ocean", "forest", "violet", "sunset", "rose"];
    const defaultPalette = allowedPalettes.includes(String(input.defaultPalette))
      ? String(input.defaultPalette)
      : "forest";

    const config = {
      brandName: brandName || "HMB Life",
      tagline,
      logoLightUrl,
      logoDarkUrl,
      defaultPalette,
    };

    await this.db.run(
      `INSERT INTO platform_settings (setting_key, setting_value, updated_by)
       VALUES ('brand_identity_config', ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
      [JSON.stringify(config), admin.id],
    );
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
        [randomUUID(), admin.id, "BRAND_CONFIG_UPDATE", "SYSTEM", admin.id],
      )
      .catch(() => {});

    return config;
  }

  @Put("admin/system/vietqr")
  async updateVietQrSettings(@Req() request: Request, @Body() input: Row) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "MONETIZATION");

    const bankName = String(input.bankName || "").trim().slice(0, 120);
    const accountName = String(input.accountName || "").trim().slice(0, 120);
    const accountNumber = String(input.accountNumber || "")
      .replace(/\s+/g, "")
      .slice(0, 40);
    const noteHint = String(
      input.noteHint ||
        "Giữ đúng mã đơn hàng khi chuyển khoản để hệ thống kích hoạt nhanh",
    )
      .trim()
      .slice(0, 220);

    if (!bankName || !accountName || !/^[A-Za-z0-9-]{4,40}$/.test(accountNumber)) {
      throw new BadRequestException(
        "Thông tin ngân hàng, tên chủ tài khoản hoặc số tài khoản không hợp lệ.",
      );
    }

    const config = { bankName, accountName, accountNumber, noteHint };
    await this.db.run(
      `INSERT INTO platform_settings (setting_key, setting_value, updated_by)
       VALUES ('vietqr_bank_config', ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
      [JSON.stringify(config), admin.id],
    );
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
        [randomUUID(), admin.id, "VIETQR_CONFIG_UPDATE", "SYSTEM", admin.id],
      )
      .catch(() => {});

    return config;
  }

  @Post("admin/assets")
  async createAsset(@Req() request: Request, @Body() input: Row) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "CONTENT_MANAGE");

    const kind = String(input.kind || "COMPANY_LOGO").toUpperCase() as AssetKind;
    if (!VALID_KINDS.includes(kind)) {
      throw new BadRequestException("Loại tài nguyên không hợp lệ.");
    }
    const name = String(input.name || "").trim().slice(0, 120);
    if (!name) throw new BadRequestException("Vui lòng nhập tên tài nguyên.");
    const assetUrl = safeAssetUrl(input.assetUrl);
    const category = String(input.category || "Chung").trim().slice(0, 64);
    const themeVariant = ["LIGHT", "DARK", "ANY"].includes(
      String(input.themeVariant || "ANY").toUpperCase(),
    )
      ? String(input.themeVariant || "ANY").toUpperCase()
      : "ANY";
    const slugBase = name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    const slug = `${slugBase || "asset"}-${randomUUID().slice(0, 6)}`;
    const tags = Array.isArray(input.tags)
      ? input.tags
          .filter((t) => typeof t === "string" && t.trim())
          .map((t) => t.trim().slice(0, 32))
          .slice(0, 8)
      : [];
    const sortOrder = Math.max(
      0,
      Math.min(9999, Math.round(Number(input.sortOrder || 50))),
    );

    const id = randomUUID();
    await this.db.run(
      `INSERT INTO platform_assets
        (id, slug, kind, category, name, asset_url, theme_variant, tags, sort_order, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        slug,
        kind,
        category,
        name,
        assetUrl,
        themeVariant,
        JSON.stringify(tags),
        sortOrder,
        admin.id,
      ],
    );
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
        [randomUUID(), admin.id, "ASSET_CREATE", "ASSET", id],
      )
      .catch(() => {});

    return {
      id,
      slug,
      kind,
      category,
      name,
      assetUrl,
      themeVariant,
      tags,
      sortOrder,
    };
  }

  @Delete("admin/assets/:id")
  async deleteAsset(@Req() request: Request, @Param("id") id: string) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "CONTENT_MANAGE");
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      throw new NotFoundException();
    }
    await this.db.run("UPDATE platform_assets SET is_active = 0 WHERE id = ?", [
      id,
    ]);
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
        [randomUUID(), admin.id, "ASSET_DELETE", "ASSET", id],
      )
      .catch(() => {});
    return { ok: true };
  }
}
