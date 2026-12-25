import { randomUUID } from "node:crypto";
import type { Database, Row } from "./database.js";

export type CompanionCategory =
  | "outfit"
  | "neckwear"
  | "eyewear"
  | "headwear"
  | "accessory"
  | "backdrop"
  | "furTone";

export type MascotSpriteKey =
  | "idle"
  | "speaking"
  | "listening"
  | "thinking"
  | "celebrating"
  | "encouraging"
  | "proud"
  | "alert";

export const MASCOT_SPRITE_KEYS: readonly MascotSpriteKey[] = [
  "idle",
  "speaking",
  "listening",
  "thinking",
  "celebrating",
  "encouraging",
  "proud",
  "alert",
];

export type MascotVideoKey =
  | "idle"
  | "listening"
  | "pondering"
  | "speaking"
  | "celebrating";

export const MASCOT_VIDEO_KEYS: readonly MascotVideoKey[] = [
  "idle",
  "listening",
  "pondering",
  "speaking",
  "celebrating",
];

export interface MascotStylePackConfig {
  id: CoachPersona;
  name: string;
  styleLabel: string;
  outfitLabel: string;
  description: string;
  backdrop: "office_day" | "cafe_warm" | "studio_emerald" | "night_skyline";
  enabled: boolean;
  sprites: Record<MascotSpriteKey, string>;
  videos?: Partial<Record<MascotVideoKey, string>>;
}

function buildDefaultSpritesForStyle(_style: CoachPersona): Record<MascotSpriteKey, string> {
  return {
    idle: "/images/mascot/zootopia-cat/friendly/idle.webp",
    speaking: "/images/mascot/zootopia-cat/friendly/speaking.webp",
    listening: "/images/mascot/zootopia-cat/friendly/listening.webp",
    thinking: "/images/mascot/zootopia-cat/friendly/thinking.webp",
    celebrating: "/images/mascot/zootopia-cat/friendly/celebrating.webp",
    encouraging: "/images/mascot/zootopia-cat/friendly/encouraging.webp",
    proud: "/images/mascot/zootopia-cat/friendly/proud.webp",
    alert: "/images/mascot/zootopia-cat/friendly/alert.webp",
  };
}

export const DEFAULT_MASCOT_STYLE_PACKS: Record<CoachPersona, MascotStylePackConfig> = {
  friendly: {
    id: "friendly",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng công sở · Cà vạt nâu be",
    description: "Chuyên gia phỏng vấn AI đồng hành cùng bạn với bộ tiêu chí đánh giá chuẩn hóa thống nhất.",
    backdrop: "office_day",
    enabled: true,
    sprites: buildDefaultSpritesForStyle("friendly"),
  },
  strict: {
    id: "strict",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng công sở · Cà vạt nâu be",
    description: "Chuyên gia phỏng vấn AI đồng hành cùng bạn với bộ tiêu chí đánh giá chuẩn hóa thống nhất.",
    backdrop: "office_day",
    enabled: false,
    sprites: buildDefaultSpritesForStyle("friendly"),
  },
  concise: {
    id: "concise",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng công sở · Cà vạt nâu be",
    description: "Chuyên gia phỏng vấn AI đồng hành cùng bạn với bộ tiêu chí đánh giá chuẩn hóa thống nhất.",
    backdrop: "office_day",
    enabled: false,
    sprites: buildDefaultSpritesForStyle("friendly"),
  },
};

function safeSpriteUrl(raw: unknown, fallback: string): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (
    s &&
    s.length <= 260 &&
    !s.includes("..") &&
    !s.startsWith("/images/mascot/miu-studio-") &&
    (s.startsWith("/images/") || s.startsWith("/api/v1/files/media/"))
  ) {
    return s;
  }
  return fallback;
}

export function normalizeMascotStylePacks(
  raw: unknown,
): Record<CoachPersona, MascotStylePackConfig> {
  const input =
    raw && typeof raw === "object" ? (raw as Record<string, Record<string, unknown>>) : {};
  const result = {} as Record<CoachPersona, MascotStylePackConfig>;
  for (const id of ["friendly", "strict", "concise"] as CoachPersona[]) {
    const def = DEFAULT_MASCOT_STYLE_PACKS[id];
    const src = input[id] && typeof input[id] === "object" ? input[id] : {};
    const srcSprites =
      src.sprites && typeof src.sprites === "object"
        ? (src.sprites as Record<string, unknown>)
        : {};
    const sprites = {} as Record<MascotSpriteKey, string>;
    for (const k of MASCOT_SPRITE_KEYS) {
      sprites[k] = safeSpriteUrl(srcSprites[k], def.sprites[k]);
    }
    const srcVideos =
      src.videos && typeof src.videos === "object"
        ? (src.videos as Record<string, unknown>)
        : {};
    const videos: Partial<Record<MascotVideoKey, string>> = {};
    for (const vk of MASCOT_VIDEO_KEYS) {
      const url = safeSpriteUrl(srcVideos[vk], "");
      if (url) videos[vk] = url;
    }
    const rawBg = String(src.backdrop || def.backdrop);
    const backdrop = (
      ["office_day", "cafe_warm", "studio_emerald", "night_skyline"].includes(rawBg)
        ? rawBg
        : def.backdrop
    ) as MascotStylePackConfig["backdrop"];
    result[id] = {
      id,
      name:
        typeof src.name === "string" && src.name.trim().length >= 2
          ? src.name.trim().slice(0, 40)
          : def.name,
      styleLabel:
        typeof src.styleLabel === "string" && src.styleLabel.trim().length >= 2
          ? src.styleLabel.trim().slice(0, 48)
          : def.styleLabel,
      outfitLabel:
        typeof src.outfitLabel === "string" && src.outfitLabel.trim().length >= 2
          ? src.outfitLabel.trim().slice(0, 64)
          : def.outfitLabel,
      description:
        typeof src.description === "string" && src.description.trim().length >= 4
          ? src.description.trim().slice(0, 180)
          : def.description,
      backdrop,
      enabled: id === "friendly",
      sprites,
      videos,
    };
  }
  return result;
}

export async function getMascotStylePacks(
  db: Database,
): Promise<Record<CoachPersona, MascotStylePackConfig>> {
  const row = await db
    .one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key='ai_mascot_packs' LIMIT 1",
    )
    .catch(() => null);
  if (!row?.val) return normalizeMascotStylePacks({});
  try {
    const parsed = typeof row.val === "string" ? JSON.parse(row.val) : row.val;
    return normalizeMascotStylePacks(parsed);
  } catch {
    return normalizeMascotStylePacks({});
  }
}

export async function saveMascotStylePacks(
  db: Database,
  packs: Record<CoachPersona, MascotStylePackConfig>,
  adminId: string,
): Promise<Record<CoachPersona, MascotStylePackConfig>> {
  const clean = normalizeMascotStylePacks(packs);
  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES ('ai_mascot_packs', ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [JSON.stringify(clean), adminId],
  );
  return clean;
}

export type CoachPersona = "friendly" | "strict" | "concise";

export interface CompanionItemSpec {
  id: string;
  category: CompanionCategory;
  label: string;
  priceCoins: number;
  defaultOwned?: boolean;
}

export interface CompanionAppearance {
  outfit: string;
  neckwear: string;
  eyewear: string;
  headwear: string;
  accessory: string;
  backdrop: string;
  furTone: string;
}

export const DEFAULT_APPEARANCE: CompanionAppearance = {
  outfit: "office_white",
  neckwear: "tie_beige",
  eyewear: "none",
  headwear: "none",
  accessory: "coffee",
  backdrop: "office_day",
  furTone: "obsidian_amber",
};

export const COMPANION_CATALOG: readonly CompanionItemSpec[] = [
  // Trang phục (Default: Áo sơ mi trắng công sở)
  { id: "office_white", category: "outfit", label: "Sơ mi trắng công sở", priceCoins: 0, defaultOwned: true },
  { id: "blazer_charcoal", category: "outfit", label: "Sơ mi trắng + Vest than chì", priceCoins: 0, defaultOwned: true },
  { id: "vest_beige", category: "outfit", label: "Sơ mi trắng + Gile nâu be", priceCoins: 50 },
  { id: "blazer_navy", category: "outfit", label: "Vest Giám đốc Navy", priceCoins: 90 },
  { id: "hoodie_tech", category: "outfit", label: "Hoodie đen Công nghệ", priceCoins: 70 },

  // Cà vạt & Cổ áo (Default: Cà vạt nâu be)
  { id: "tie_beige", category: "neckwear", label: "Cà vạt nâu be chuẩn", priceCoins: 0, defaultOwned: true },
  { id: "tie_emerald", category: "neckwear", label: "Cà vạt xanh ngọc HMB", priceCoins: 0, defaultOwned: true },
  { id: "bow_beige", category: "neckwear", label: "Nơ công sở nâu be", priceCoins: 40 },
  { id: "tie_navy_stripe", category: "neckwear", label: "Cà vạt sọc Navy", priceCoins: 55 },
  { id: "tie_burgundy", category: "neckwear", label: "Cà vạt đỏ rượu lãnh đạo", priceCoins: 80 },

  // Kính mắt
  { id: "none", category: "eyewear", label: "Mắt tròn tự nhiên", priceCoins: 0, defaultOwned: true },
  { id: "glasses_round", category: "eyewear", label: "Kính tròn tri thức", priceCoins: 0, defaultOwned: true },
  { id: "glasses_tech", category: "eyewear", label: "Kính cận vuông IT", priceCoins: 45 },
  { id: "glasses_gold", category: "eyewear", label: "Kính gọng vàng Mentor", priceCoins: 75 },
  { id: "sunglasses_boss", category: "eyewear", label: "Kính râm tự tin", priceCoins: 110 },

  // Phụ kiện đầu
  { id: "head_none", category: "headwear", label: "Tai mèo tự nhiên", priceCoins: 0, defaultOwned: true },
  { id: "headset", category: "headwear", label: "Tai nghe Studio", priceCoins: 0, defaultOwned: true },
  { id: "grad_cap", category: "headwear", label: "Mũ tốt nghiệp", priceCoins: 60 },
  { id: "beret_beige", category: "headwear", label: "Mũ Beret nâu be", priceCoins: 75 },
  { id: "crown_pro", category: "headwear", label: "Vương miện Chuyên gia", priceCoins: 140 },

  // Phụ kiện bàn làm việc
  { id: "coffee", category: "accessory", label: "Cà phê sữa đá", priceCoins: 0, defaultOwned: true },
  { id: "laptop", category: "accessory", label: "Laptop HMB", priceCoins: 0, defaultOwned: true },
  { id: "notebook", category: "accessory", label: "Sổ tay khung STAR", priceCoins: 35 },
  { id: "mic", category: "accessory", label: "Micro Podcast", priceCoins: 65 },
  { id: "trophy", category: "accessory", label: "Cúp Top Performer", priceCoins: 120 },

  // Khung cảnh nền
  { id: "office_day", category: "backdrop", label: "Văn phòng sáng", priceCoins: 0, defaultOwned: true },
  { id: "cafe_warm", category: "backdrop", label: "Góc cà phê ấm áp", priceCoins: 0, defaultOwned: true },
  { id: "studio_emerald", category: "backdrop", label: "Studio HMB Life", priceCoins: 45 },
  { id: "night_skyline", category: "backdrop", label: "Văn phòng đêm thành phố", priceCoins: 85 },

  // Tông lông mèo đen & mắt
  { id: "obsidian_amber", category: "furTone", label: "Mèo đen tuyền · Mắt hổ phách", priceCoins: 0, defaultOwned: true },
  { id: "obsidian_emerald", category: "furTone", label: "Mèo đen tuyền · Mắt lục bảo", priceCoins: 0, defaultOwned: true },
  { id: "charcoal_gold", category: "furTone", label: "Mèo đen khói · Mắt vàng", priceCoins: 40 },
  { id: "tuxedo_classic", category: "furTone", label: "Mèo đen Tuxedo cổ điển", priceCoins: 50 },
] as const;

export const DEFAULT_OWNED_IDS = COMPANION_CATALOG.filter((i) => i.defaultOwned).map(
  (i) => i.id,
);

const CATALOG_MAP = new Map<string, CompanionItemSpec>(
  COMPANION_CATALOG.map((item) => [item.id, item]),
);

export const VALID_PERSONAS: readonly CoachPersona[] = [
  "friendly",
  "strict",
  "concise",
] as const;

export const DAILY_MAX_COINS = 150;
export const DAILY_MAX_XP = 300;

export function findCatalogItem(itemId: string): CompanionItemSpec | undefined {
  return CATALOG_MAP.get(itemId);
}

export function computeLevelFromXp(xp: number): number {
  const safe = Math.max(0, Math.floor(xp));
  return Math.max(1, Math.floor(Math.sqrt(safe / 60)) + 1);
}

export function xpForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return (lv - 1) * (lv - 1) * 60;
}

export function todayVnDateIso(): string {
  // UTC+7 Vietnam local date for consistent daily streaks
  const vnNow = new Date(Date.now() + 7 * 3600_000);
  return vnNow.toISOString().slice(0, 10);
}

export function yesterdayVnDateIso(): string {
  const vnYesterday = new Date(Date.now() + 7 * 3600_000 - 86_400_000);
  return vnYesterday.toISOString().slice(0, 10);
}

export function sanitizeAppearance(
  raw: unknown,
  ownedSet: Set<string>,
): CompanionAppearance {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pickSlot = (category: CompanionCategory, fallback: string) => {
    const val = typeof obj[category] === "string" ? String(obj[category]).trim() : "";
    // Backward compatibility: allow "none" for headwear mapped to "head_none"
    const normalized = category === "headwear" && val === "none" ? "head_none" : val;
    const spec = CATALOG_MAP.get(normalized);
    if (spec && spec.category === category && (spec.defaultOwned || ownedSet.has(spec.id))) {
      return spec.id;
    }
    return fallback;
  };
  return {
    outfit: pickSlot("outfit", DEFAULT_APPEARANCE.outfit),
    neckwear: pickSlot("neckwear", DEFAULT_APPEARANCE.neckwear),
    eyewear: pickSlot("eyewear", DEFAULT_APPEARANCE.eyewear),
    headwear: pickSlot("headwear", "head_none"),
    accessory: pickSlot("accessory", DEFAULT_APPEARANCE.accessory),
    backdrop: pickSlot("backdrop", DEFAULT_APPEARANCE.backdrop),
    furTone: pickSlot("furTone", DEFAULT_APPEARANCE.furTone),
  };
}

function parseJsonField<T>(raw: unknown, fallback: T): T {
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

export function formatCompanionDto(row: Row) {
  const unlockedRaw = parseJsonField<unknown>(row.unlocked_items_json ?? row.unlockedItemsJson, []);
  const unlockedSet = new Set<string>([
    ...DEFAULT_OWNED_IDS,
    ...(Array.isArray(unlockedRaw) ? unlockedRaw.map(String) : []),
  ]);
  const appearance = sanitizeAppearance(
    parseJsonField(row.appearance_json ?? row.appearanceJson, DEFAULT_APPEARANCE),
    unlockedSet,
  );
  const xpTotal = Number(row.xp_total ?? row.xpTotal ?? 0);
  const level = computeLevelFromXp(xpTotal);
  const currentLevelFloor = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const today = todayVnDateIso();
  const dailyDate = String(row.daily_completed_date ?? row.dailyCompletedDate ?? "").slice(0, 10);
  const dailyCompleted =
    dailyDate === today ? Number(row.daily_completed_count ?? row.dailyCompletedCount ?? 0) : 0;
  const lastPractice = String(row.last_practice_date ?? row.lastPracticeDate ?? "").slice(0, 10);
  const yesterday = yesterdayVnDateIso();
  const rawStreak = Number(row.streak_days ?? row.streakDays ?? 0);
  const effectiveStreak =
    lastPractice === today || lastPractice === yesterday ? rawStreak : 0;

  return {
    species: String(row.species || "black_cat"),
    customName: String(row.custom_name ?? row.customName ?? "Miu Công Sở"),
    coachPersona: (VALID_PERSONAS.includes(String(row.coach_persona ?? row.coachPersona) as CoachPersona)
      ? String(row.coach_persona ?? row.coachPersona)
      : "friendly") as CoachPersona,
    appearance,
    unlockedItems: [...unlockedSet],
    xpTotal,
    coinsBalance: Number(row.coins_balance ?? row.coinsBalance ?? 0),
    level,
    levelProgressPct:
      nextLevelXp > currentLevelFloor
        ? Math.min(
            100,
            Math.round(((xpTotal - currentLevelFloor) / (nextLevelXp - currentLevelFloor)) * 100),
          )
        : 100,
    nextLevelXp,
    streakDays: effectiveStreak,
    bestStreakDays: Number(row.best_streak_days ?? row.bestStreakDays ?? effectiveStreak),
    dailyGoalTarget: Number(row.daily_goal_target ?? row.dailyGoalTarget ?? 3),
    dailyCompleted,
    soundEnabled: Boolean(Number(row.sound_enabled ?? row.soundEnabled ?? 1)),
  };
}

export async function ensureUserCompanion(db: Database, userId: string): Promise<Row> {
  const existing = await db
    .one("SELECT * FROM user_ai_companions WHERE user_id=? LIMIT 1", [userId])
    .catch(() => null);
  if (existing) return existing;

  const initAppearance = { ...DEFAULT_APPEARANCE, headwear: "head_none" };
  await db
    .run(
      `INSERT IGNORE INTO user_ai_companions
        (user_id, species, custom_name, coach_persona, appearance_json, unlocked_items_json,
         xp_total, coins_balance, level, streak_days, best_streak_days, daily_goal_target,
         daily_completed_count, sound_enabled, created_at, updated_at)
       VALUES (?, 'black_cat', 'Miu Công Sở', 'friendly', ?, ?, 0, 40, 1, 0, 0, 3, 0, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [userId, JSON.stringify(initAppearance), JSON.stringify(DEFAULT_OWNED_IDS)],
    )
    .catch(() => {});

  const loaded = await db
    .one("SELECT * FROM user_ai_companions WHERE user_id=? LIMIT 1", [userId])
    .catch(() => null);
  return (
    loaded || {
      user_id: userId,
      species: "black_cat",
      custom_name: "Miu Công Sở",
      coach_persona: "friendly",
      appearance_json: initAppearance,
      unlocked_items_json: DEFAULT_OWNED_IDS,
      xp_total: 0,
      coins_balance: 40,
      level: 1,
      streak_days: 0,
      best_streak_days: 0,
      daily_goal_target: 3,
      daily_completed_count: 0,
      sound_enabled: 1,
    }
  );
}

export interface RewardResult {
  xpEarned: number;
  coinsEarned: number;
  leveledUp: boolean;
  newLevel: number;
  streakDays: number;
  dailyCompleted: number;
  dailyGoalTarget: number;
  cappedReason: string | null;
  companion: ReturnType<typeof formatCompanionDto>;
}

/**
 * Anti-farm reward engine:
 * - Zero reward on injectionAttempt or low-effort score < 45
 * - Daily caps (150 Coins / 300 XP per user per 24h)
 * - 24h cooldown per (eventType, refId) so repeating the same question cannot farm coins
 */
export async function awardCompanionPracticeReward(
  db: Database,
  userId: string,
  params: {
    eventType: "QUICK_DRILL" | "FOLLOW_UP" | "MICRO_LESSON" | "TIMED_TEST" | "MOCK_SESSION";
    refId: string;
    score: number;
    injectionAttempt?: boolean;
  },
): Promise<RewardResult | null> {
  try {
    const current = await ensureUserCompanion(db, userId);
    const prevDto = formatCompanionDto(current);

    if (params.injectionAttempt || params.score < 45) {
      return {
        xpEarned: 0,
        coinsEarned: 0,
        leveledUp: false,
        newLevel: prevDto.level,
        streakDays: prevDto.streakDays,
        dailyCompleted: prevDto.dailyCompleted,
        dailyGoalTarget: prevDto.dailyGoalTarget,
        cappedReason: params.injectionAttempt
          ? "Phát hiện nội dung bất thường — không cộng thưởng."
          : "Đạt từ 45 điểm trở lên để nhận XP và Xu mở khóa phụ kiện.",
        companion: prevDto,
      };
    }

    const baseRewards: Record<string, { xp: number; coins: number }> = {
      QUICK_DRILL: params.score >= 80 ? { xp: 28, coins: 22 } : { xp: 20, coins: 15 },
      FOLLOW_UP: { xp: 15, coins: 10 },
      MICRO_LESSON: { xp: 25, coins: 15 },
      TIMED_TEST: { xp: 60, coins: 40 },
      MOCK_SESSION: { xp: 55, coins: 35 },
    };
    const desired = baseRewards[params.eventType] || { xp: 15, coins: 10 };

    // Anti-farm check 1: same refId within 24h
    const cleanRef = String(params.refId || "").slice(0, 120);
    if (cleanRef) {
      const dup = await db
        .one(
          `SELECT id FROM user_ai_xp_ledger
           WHERE user_id=? AND event_type=? AND ref_id=? AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 24 HOUR)
           LIMIT 1`,
          [userId, params.eventType, cleanRef],
        )
        .catch(() => null);
      if (dup) {
        return {
          xpEarned: 0,
          coinsEarned: 0,
          leveledUp: false,
          newLevel: prevDto.level,
          streakDays: prevDto.streakDays,
          dailyCompleted: prevDto.dailyCompleted,
          dailyGoalTarget: prevDto.dailyGoalTarget,
          cappedReason: "Bạn đã nhận thưởng cho câu này trong 24 giờ qua — hãy thử câu mới để nhận thêm Xu!",
          companion: prevDto,
        };
      }
    }

    // Anti-farm check 2: daily caps
    const dailyAgg = await db
      .one(
        `SELECT COALESCE(SUM(GREATEST(xp_delta, 0)), 0) AS xp24,
                COALESCE(SUM(GREATEST(coins_delta, 0)), 0) AS coins24
         FROM user_ai_xp_ledger
         WHERE user_id=? AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 24 HOUR)`,
        [userId],
      )
      .catch(() => null);

    const usedXp = Number(dailyAgg?.xp24 || 0);
    const usedCoins = Number(dailyAgg?.coins24 || 0);
    const xpEarned = Math.max(0, Math.min(desired.xp, DAILY_MAX_XP - usedXp));
    const coinsEarned = Math.max(0, Math.min(desired.coins, DAILY_MAX_COINS - usedCoins));

    const today = todayVnDateIso();
    const yesterday = yesterdayVnDateIso();
    const lastPractice = String(current.last_practice_date || "").slice(0, 10);
    let nextStreak = Number(current.streak_days || 0);
    if (lastPractice === today) {
      nextStreak = Math.max(1, nextStreak);
    } else if (lastPractice === yesterday) {
      nextStreak = nextStreak + 1;
    } else {
      nextStreak = 1;
    }
    const nextBestStreak = Math.max(nextStreak, Number(current.best_streak_days || 0));

    const prevDailyDate = String(current.daily_completed_date || "").slice(0, 10);
    const nextDailyCount =
      prevDailyDate === today ? Number(current.daily_completed_count || 0) + 1 : 1;

    const nextXp = Number(current.xp_total || 0) + xpEarned;
    const nextCoins = Number(current.coins_balance || 0) + coinsEarned;
    const nextLevel = computeLevelFromXp(nextXp);
    const leveledUp = nextLevel > prevDto.level;

    await db.transaction(async (tx) => {
      if (xpEarned > 0 || coinsEarned > 0) {
        await tx.run(
          `INSERT INTO user_ai_xp_ledger (id, user_id, event_type, ref_id, xp_delta, coins_delta, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
          [
            randomUUID(),
            userId,
            params.eventType,
            cleanRef || null,
            xpEarned,
            coinsEarned,
            JSON.stringify({ score: params.score }),
          ],
        );
      }
      await tx.run(
        `UPDATE user_ai_companions
         SET xp_total=?, coins_balance=?, level=?, streak_days=?, best_streak_days=?,
             last_practice_date=?, daily_completed_count=?, daily_completed_date=?, updated_at=UTC_TIMESTAMP(3)
         WHERE user_id=?`,
        [
          nextXp,
          nextCoins,
          nextLevel,
          nextStreak,
          nextBestStreak,
          today,
          nextDailyCount,
          today,
          userId,
        ],
      );
    });

    const refreshed = await ensureUserCompanion(db, userId);
    const nextDto = formatCompanionDto(refreshed);
    return {
      xpEarned,
      coinsEarned,
      leveledUp,
      newLevel: nextLevel,
      streakDays: nextDto.streakDays,
      dailyCompleted: nextDto.dailyCompleted,
      dailyGoalTarget: nextDto.dailyGoalTarget,
      cappedReason:
        xpEarned === 0 && coinsEarned === 0
          ? "Bạn đã đạt hạn mức thưởng tối đa hôm nay (150 Xu / 300 XP). Luyện tiếp vẫn giữ Streak!"
          : null,
      companion: nextDto,
    };
  } catch {
    return null;
  }
}

export function buildPersonaPromptGuidance(_persona?: string): string {
  return "Giọng điệu chuyên nghiệp, thân thiện và nhất quán theo bộ tiêu chí chấm điểm chung chuẩn hóa (STAR, độ chính xác chuyên môn, số liệu chứng minh và mức độ mạch lạc — không thay đổi tiêu chí theo tính cách).";
}

export function buildQuickFollowUpQuestion(params: {
  questionType?: string;
  skillTag?: string;
  score: number;
  gaps?: string[];
  persona?: string;
}): string {
  const skill = params.skillTag || "chuyên môn này";
  const topGap = params.gaps?.[0];
  if (params.score >= 82) {
    return `Xuất sắc! Nếu nhà tuyển dụng hỏi thêm: kết quả lớn nhất bạn đo được bằng số liệu khi áp dụng ${skill} là gì?`;
  }
  if (topGap) {
    return `Ý chính ổn rồi! Bạn có thể bổ sung ngắn trong 2 câu để lấp điểm này không: ${topGap}`;
  }
  if (params.questionType === "BEHAVIORAL") {
    return `Bạn hãy bổ sung nhanh: vai trò cá nhân trực tiếp của bạn và con số kết quả cụ thể (Result trong STAR) ở tình huống vừa rồi là gì?`;
  }
  return `Nếu nhà tuyển dụng hỏi tiếp một ví dụ thực tế bạn từng làm với ${skill} và bài học rút ra, bạn sẽ trả lời gọn thế nào?`;
}
