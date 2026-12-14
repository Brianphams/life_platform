import { randomUUID } from "node:crypto";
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
