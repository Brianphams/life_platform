import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, type Request } from "./access.js";
import { requireAdminPermission } from "./rbac.js";
import {
  awardCompanionPracticeReward,
  DEFAULT_MASCOT_STYLE_PACKS,
  ensureUserCompanion,
  formatCompanionDto,
  getMascotStylePacks,
  MASCOT_SPRITE_KEYS,
  MASCOT_VIDEO_KEYS,
  normalizeMascotStylePacks,
  saveMascotStylePacks,
  VALID_PERSONAS,
  type CoachPersona,
  type MascotSpriteKey,
  type MascotVideoKey,
} from "./ai-companion-catalog.js";
import { getUserUsageSummary } from "./monetization.js";
import { inspectUploadedImage, logUploadSecurityBlock } from "./upload-security.js";

const MAX_MASCOT_BYTES = 2 * 1024 * 1024;

@Controller("api/v1")
export class AiCompanionController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("ai-companion/me")
  async getMyCompanion(@Req() request: Request) {
    const user = await actor(this.db, request);
    const [row, stylePacks, usageSummary] = await Promise.all([
      ensureUserCompanion(this.db, user.id),
      getMascotStylePacks(this.db),
      getUserUsageSummary(this.db, user.id).catch(() => null),
    ]);
    return {
      companion: formatCompanionDto(row),
      stylePacks,
      usageSummary,
      userCustomizationDisabled: true,
    };
  }

  /**
   * Users switch Coach Style (which swaps Miu's full Admin-managed 3D outfit pack & AI demeanor)
   * and audio/goal preferences. Individual overlay appearance customization is disabled and managed by Admin.
   */
  @Put("ai-companion/customize")
  async customizeCompanion(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    const [current, stylePacks] = await Promise.all([
      ensureUserCompanion(this.db, user.id),
      getMascotStylePacks(this.db),
    ]);
    const currentDto = formatCompanionDto(current);

    const rawPersona =
      typeof input.coachPersona === "string"
        ? input.coachPersona.trim().toLowerCase()
        : currentDto.coachPersona;
    let coachPersona: CoachPersona = VALID_PERSONAS.includes(rawPersona as CoachPersona)
      ? (rawPersona as CoachPersona)
      : currentDto.coachPersona;
    if (!stylePacks[coachPersona]?.enabled) {
      coachPersona = "friendly";
    }

    const activePack = stylePacks[coachPersona] || DEFAULT_MASCOT_STYLE_PACKS.friendly;
    const soundEnabled =
      input.soundEnabled !== undefined
        ? Boolean(input.soundEnabled)
        : currentDto.soundEnabled;

    const dailyGoalTarget =
      input.dailyGoalTarget !== undefined
        ? Math.max(1, Math.min(15, Math.round(Number(input.dailyGoalTarget) || 3)))
        : currentDto.dailyGoalTarget;

    await this.db.run(
      `UPDATE user_ai_companions
       SET species='black_cat', custom_name=?, coach_persona=?,
           sound_enabled=?, daily_goal_target=?, updated_at=UTC_TIMESTAMP(3)
       WHERE user_id=?`,
      [
        activePack.name,
        coachPersona,
        soundEnabled ? 1 : 0,
        dailyGoalTarget,
        user.id,
      ],
    );

    const updated = await ensureUserCompanion(this.db, user.id);
    return {
      ok: true,
      companion: formatCompanionDto(updated),
      stylePacks,
    };
  }

  @Post("ai-companion/reward-quiz")
  async rewardQuiz(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    const refId =
      typeof input.refId === "string" && input.refId.trim()
        ? input.refId.trim().slice(0, 80)
        : `quiz:${new Date().toISOString().slice(0, 10)}`;
    const score = Math.max(0, Math.min(100, Math.round(Number(input.score ?? 80))));

    const reward = await awardCompanionPracticeReward(this.db, user.id, {
      eventType: "MICRO_LESSON",
      refId,
      score,
      injectionAttempt: false,
    });
    return { ok: true, reward };
  }

  // =========================================================================
  // ADMIN MASCOT STYLE PACK MANAGEMENT (Full-Outfit 3D Packs, Zero Overlays)
  // =========================================================================

  @Get("admin/mascot-packs")
  async adminGetMascotPacks(@Req() request: Request) {
    const admin = await actor(this.db, request);
    requireAdminPermission(admin, "AI_CONFIG");
    const packs = await getMascotStylePacks(this.db);
    return {
      packs,
      expressions: MASCOT_SPRITE_KEYS,
      videoMoods: MASCOT_VIDEO_KEYS,
      defaults: DEFAULT_MASCOT_STYLE_PACKS,
    };
  }

  @Put("admin/mascot-packs")
  async adminUpdateMascotPacks(@Req() request: Request, @Body() input: Row) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");
    const current = await getMascotStylePacks(this.db);
    const incoming =
      input?.packs && typeof input.packs === "object"
        ? (input.packs as Record<string, unknown>)
        : input;
    const merged: Record<string, unknown> = {};
    for (const id of VALID_PERSONAS) {
      const prev = current[id];
      const patch =
        incoming && typeof incoming === "object" && (incoming as Row)[id]
          ? ((incoming as Row)[id] as Row)
          : {};
      merged[id] = {
        ...prev,
        ...patch,
        sprites: {
          ...prev.sprites,
          ...(patch.sprites && typeof patch.sprites === "object"
            ? (patch.sprites as Record<string, unknown>)
            : {}),
        },
      };
    }
    const saved = await saveMascotStylePacks(
      this.db,
      normalizeMascotStylePacks(merged),
      admin.id,
    );
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(UUID(),?,?,?,?)",
        [admin.id, "MASCOT_PACKS_UPDATE", "SYSTEM", "ai_mascot_packs"],
      )
      .catch(() => {});
    return { ok: true, packs: saved };
  }

  @Post("admin/mascot-packs/:style/sprite")
  async adminUploadMascotSprite(
    @Req() request: Request,
    @Param("style") rawStyle: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");

    const style = String(rawStyle || "").trim().toLowerCase() as CoachPersona;
    if (!VALID_PERSONAS.includes(style)) {
      throw new BadRequestException("Phong cách mascot không hợp lệ (friendly / strict / concise).");
    }
    const expression = String(input.expression || "").trim().toLowerCase() as MascotSpriteKey;
    if (!MASCOT_SPRITE_KEYS.includes(expression)) {
      throw new BadRequestException("Tên biểu cảm không hợp lệ.");
    }

    if (
      typeof input.contentBase64 !== "string" ||
      input.contentBase64.length > 2_800_000
    ) {
      throw new BadRequestException("Ảnh biểu cảm cần nhỏ hơn 2 MB.");
    }
    const match =
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        input.contentBase64,
      );
    if (!match) {
      throw new BadRequestException("Chỉ nhận ảnh PNG, WebP (nền trong suốt) hoặc JPG.");
    }
    const bytes = Buffer.from(match[2], "base64");
    if (!bytes.length || bytes.length > MAX_MASCOT_BYTES) {
      throw new BadRequestException("Ảnh không hợp lệ hoặc vượt quá 2 MB.");
    }
    const mime = match[1] as "image/jpeg" | "image/png" | "image/webp";
    const inspection = inspectUploadedImage(bytes, mime);
    if (!inspection.safe) {
      await logUploadSecurityBlock(this.db, {
        userId: admin.id,
        endpoint: `POST /api/v1/admin/mascot-packs/${style}/sprite`,
        fileName: `${style}-${expression}`,
        result: inspection,
      });
      throw new BadRequestException(
        inspection.reason || "Ảnh tải lên không đạt kiểm định an toàn.",
      );
    }

    const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
    const key = `${randomUUID()}.${ext}`;
    const url = `/api/v1/files/media/${key}`;

    await this.db.transaction(async (tx) => {
      await tx.write("stored_files", {
        storageKey: key,
        ownerId: admin.id,
        originalName: `mascot-${style}-${expression}.${ext}`,
        mimeType: mime,
        sizeBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        visibility: "PUBLIC",
      });
      await tx.run(
        "INSERT INTO stored_file_contents(storage_key,content) VALUES(?,?)",
        [key, bytes],
      );
    });

    const current = await getMascotStylePacks(this.db);
    current[style] = {
      ...current[style],
      sprites: {
        ...current[style].sprites,
        [expression]: url,
      },
    };
    const saved = await saveMascotStylePacks(this.db, current, admin.id);
    return { ok: true, url, packs: saved };
  }

  /**
   * Upload optional real seamless loop video (.webm or .mp4, <= 5 MB) for a mascot mood.
   * Validated via magic-byte header inspection (EBML for WebM, ISO BMFF ftyp for MP4).
   */
  @Post("admin/mascot-packs/:style/video")
  async adminUploadMascotVideo(
    @Req() request: Request,
    @Param("style") rawStyle: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "AI_CONFIG");

    const style = String(rawStyle || "").trim().toLowerCase() as CoachPersona;
    if (!VALID_PERSONAS.includes(style)) {
      throw new BadRequestException("Phong cách mascot không hợp lệ.");
    }
    const mood = String(input.mood || "").trim().toLowerCase() as MascotVideoKey;
    if (!MASCOT_VIDEO_KEYS.includes(mood)) {
      throw new BadRequestException("Trạng thái video không hợp lệ (idle/listening/pondering/speaking/celebrating).");
    }

    if (typeof input.contentBase64 !== "string" || input.contentBase64.length > 7_200_000) {
      throw new BadRequestException("Clip video loop cần nhỏ hơn 5 MB.");
    }
    const match =
      /^data:(video\/(?:webm|mp4));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.contentBase64);
    if (!match) {
      throw new BadRequestException("Chỉ chấp nhận định dạng video WebM hoặc MP4.");
    }
    const mime = match[1] as "video/webm" | "video/mp4";
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length < 64 || bytes.length > 5 * 1024 * 1024) {
      throw new BadRequestException("Kích thước video không hợp lệ (tối đa 5 MB).");
    }

    // Strict magic-byte check: WebM starts with 1A 45 DF A3 (EBML); MP4 has 'ftyp' at bytes 4..8
    const isWebmMagic =
      bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    const isMp4Magic = bytes.subarray(4, 8).toString("ascii") === "ftyp";
    if ((mime === "video/webm" && !isWebmMagic) || (mime === "video/mp4" && !isMp4Magic)) {
      throw new BadRequestException("Tệp video không khớp chữ ký nhị phân WebM/MP4 hợp lệ.");
    }

    const ext = mime === "video/webm" ? "webm" : "mp4";
    const key = `${randomUUID()}.${ext}`;
    const url = `/api/v1/files/media/${key}`;

    await this.db.transaction(async (tx) => {
      await tx.write("stored_files", {
        storageKey: key,
        ownerId: admin.id,
        originalName: `mascot-${style}-${mood}.${ext}`,
        mimeType: mime,
        sizeBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        visibility: "PUBLIC",
      });
      await tx.run(
        "INSERT INTO stored_file_contents(storage_key,content) VALUES(?,?)",
        [key, bytes],
      );
    });

    const current = await getMascotStylePacks(this.db);
    current[style] = {
      ...current[style],
      videos: {
        ...(current[style].videos || {}),
        [mood]: url,
      },
    };
    const saved = await saveMascotStylePacks(this.db, current, admin.id);
    return { ok: true, url, packs: saved };
  }
}
