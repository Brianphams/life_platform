export type CompanionCategory =
  | "outfit"
  | "neckwear"
  | "eyewear"
  | "headwear"
  | "accessory"
  | "backdrop"
  | "furTone";

export type CoachPersona = "friendly" | "strict" | "concise";

export type CompanionMood =
  | "idle"
  | "speaking"
  | "listening"
  | "pondering"
  | "thinking"
  | "celebrating"
  | "encouraging"
  | "coaching"
  | "proud"
  | "alert";

export type MascotSpriteKey =
  | "idle"
  | "speaking"
  | "listening"
  | "thinking"
  | "celebrating"
  | "encouraging"
  | "proud"
  | "alert";

export type MascotVideoKey =
  | "idle"
  | "listening"
  | "pondering"
  | "speaking"
  | "celebrating";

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

export interface UserUsageQuotaItem {
  feature: string;
  label: string;
  used: number;
  limit: number;
  unlimited: boolean;
  remaining: number;
  planRemaining?: number;
  bonusDedicated?: number;
  bonusAll?: number;
}

export interface UserUsageSummary {
  plan: { code: string; name: string };
  bonusCredits?: {
    all: number;
    byFeature: Record<string, number>;
    total: number;
  };
  usage: UserUsageQuotaItem[];
}

function defaultSprites(_style: CoachPersona): Record<MascotSpriteKey, string> {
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

export const DEFAULT_STYLE_PACKS: Record<CoachPersona, MascotStylePackConfig> = {
  friendly: {
    id: "friendly",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng · Cà vạt nâu be",
    description: "Trợ lý phỏng vấn HMB Life đánh giá công tâm theo bộ tiêu chuẩn chung.",
    backdrop: "office_day",
    enabled: true,
    sprites: defaultSprites("friendly"),
  },
  strict: {
    id: "strict",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng · Cà vạt nâu be",
    description: "Trợ lý phỏng vấn HMB Life đánh giá công tâm theo bộ tiêu chuẩn chung.",
    backdrop: "office_day",
    enabled: false,
    sprites: defaultSprites("friendly"),
  },
  concise: {
    id: "concise",
    name: "Miu Công Sở",
    styleLabel: "Thân thiện",
    outfitLabel: "Sơ mi trắng · Cà vạt nâu be",
    description: "Trợ lý phỏng vấn HMB Life đánh giá công tâm theo bộ tiêu chuẩn chung.",
    backdrop: "office_day",
    enabled: false,
    sprites: defaultSprites("friendly"),
  },
};

export const COMPANION_EXPRESSIONS: ReadonlyArray<{
  mood: CompanionMood;
  label: string;
}> = [
  { mood: "idle", label: "Mặc định" },
  { mood: "speaking", label: "Đang nói" },
  { mood: "listening", label: "Lắng nghe" },
  { mood: "pondering", label: "Suy ngẫm" },
  { mood: "thinking", label: "Chấm điểm" },
  { mood: "celebrating", label: "Ăn mừng" },
  { mood: "encouraging", label: "Nháy mắt" },
  { mood: "proud", label: "Tự hào" },
  { mood: "alert", label: "Cảnh báo" },
];

export interface CompanionAppearance {
  outfit: string;
  neckwear: string;
  eyewear: string;
  headwear: string;
  accessory: string;
  backdrop: string;
  furTone: string;
}

export interface CompanionItemSpec {
  id: string;
  category: CompanionCategory;
  label: string;
  priceCoins: number;
  defaultOwned?: boolean;
  swatch?: string;
}

export interface CompanionState {
  species: string;
  customName: string;
  coachPersona: CoachPersona;
  appearance: CompanionAppearance;
  unlockedItems: string[];
  xpTotal: number;
  coinsBalance: number;
  level: number;
  levelProgressPct: number;
  nextLevelXp: number;
  streakDays: number;
  bestStreakDays: number;
  dailyGoalTarget: number;
  dailyCompleted: number;
  soundEnabled: boolean;
}

export const DEFAULT_COMPANION_APPEARANCE: CompanionAppearance = {
  outfit: "office_white",
  neckwear: "tie_beige",
  eyewear: "none",
  headwear: "head_none",
  accessory: "coffee",
  backdrop: "office_day",
  furTone: "obsidian_amber",
};

export const DEFAULT_COMPANION_STATE: CompanionState = {
  species: "black_cat",
  customName: "Miu Công Sở",
  coachPersona: "friendly",
  appearance: DEFAULT_COMPANION_APPEARANCE,
  unlockedItems: [
    "office_white",
    "blazer_charcoal",
    "tie_beige",
    "tie_emerald",
    "none",
    "glasses_round",
    "head_none",
    "headset",
    "coffee",
    "laptop",
    "office_day",
    "cafe_warm",
    "obsidian_amber",
    "obsidian_emerald",
  ],
  xpTotal: 0,
  coinsBalance: 40,
  level: 1,
  levelProgressPct: 0,
  nextLevelXp: 60,
  streakDays: 0,
  bestStreakDays: 0,
  dailyGoalTarget: 3,
  dailyCompleted: 0,
  soundEnabled: true,
};

export const PERSONA_META: Record<
  CoachPersona,
  { label: string; short: string; desc: string }
> = {
  friendly: {
    label: "Thân thiện khích lệ",
    short: "Thân thiện",
    desc: "Kiểu gia sư Airlearn: khen rõ điểm mạnh, dẫn dắt nhẹ nhàng, truyền tự tin.",
  },
  strict: {
    label: "Thực chiến sắc sảo",
    short: "Sắc sảo",
    desc: "Kiểu Tech Lead / Hiring Manager: xoáy sâu số liệu, tư duy trade-off & chiều sâu.",
  },
  concise: {
    label: "Nhanh gọn thực dụng",
    short: "Nhanh gọn",
    desc: "Kiểu HR Director: đi thẳng cấu trúc STAR, tác động kinh doanh và độ súc tích.",
  },
};

export const CATEGORY_TABS: Array<{ key: CompanionCategory; label: string }> = [
  { key: "outfit", label: "Trang phục" },
  { key: "neckwear", label: "Cà vạt & Nơ" },
  { key: "eyewear", label: "Kính mắt" },
  { key: "headwear", label: "Mũ & Tai nghe" },
  { key: "accessory", label: "Bàn làm việc" },
  { key: "backdrop", label: "Bối cảnh" },
  { key: "furTone", label: "Lông & Mắt" },
];

export const CLIENT_COMPANION_CATALOG: readonly CompanionItemSpec[] = [
  { id: "office_white", category: "outfit", label: "Sơ mi trắng công sở", priceCoins: 0, defaultOwned: true, swatch: "#f8fafc" },
  { id: "blazer_charcoal", category: "outfit", label: "Sơ mi trắng + Vest than chì", priceCoins: 0, defaultOwned: true, swatch: "#334155" },
  { id: "vest_beige", category: "outfit", label: "Sơ mi trắng + Gile nâu be", priceCoins: 50, swatch: "#c8a682" },
  { id: "blazer_navy", category: "outfit", label: "Vest Giám đốc Navy", priceCoins: 90, swatch: "#1e3a5f" },
  { id: "hoodie_tech", category: "outfit", label: "Hoodie đen Công nghệ", priceCoins: 70, swatch: "#1f2937" },

  { id: "tie_beige", category: "neckwear", label: "Cà vạt nâu be chuẩn", priceCoins: 0, defaultOwned: true, swatch: "#b89572" },
  { id: "tie_emerald", category: "neckwear", label: "Cà vạt xanh ngọc HMB", priceCoins: 0, defaultOwned: true, swatch: "#0f766e" },
  { id: "bow_beige", category: "neckwear", label: "Nơ công sở nâu be", priceCoins: 40, swatch: "#c6a27e" },
  { id: "tie_navy_stripe", category: "neckwear", label: "Cà vạt sọc Navy", priceCoins: 55, swatch: "#1d4ed8" },
  { id: "tie_burgundy", category: "neckwear", label: "Cà vạt đỏ rượu lãnh đạo", priceCoins: 80, swatch: "#9f1239" },

  { id: "none", category: "eyewear", label: "Mắt tròn tự nhiên", priceCoins: 0, defaultOwned: true, swatch: "#f5b041" },
  { id: "glasses_round", category: "eyewear", label: "Kính tròn tri thức", priceCoins: 0, defaultOwned: true, swatch: "#64748b" },
  { id: "glasses_tech", category: "eyewear", label: "Kính cận vuông IT", priceCoins: 45, swatch: "#0f172a" },
  { id: "glasses_gold", category: "eyewear", label: "Kính gọng vàng Mentor", priceCoins: 75, swatch: "#d97706" },
  { id: "sunglasses_boss", category: "eyewear", label: "Kính râm tự tin", priceCoins: 110, swatch: "#111827" },

  { id: "head_none", category: "headwear", label: "Tai mèo tự nhiên", priceCoins: 0, defaultOwned: true, swatch: "#1b1f2a" },
  { id: "headset", category: "headwear", label: "Tai nghe Studio", priceCoins: 0, defaultOwned: true, swatch: "#0ea5e9" },
  { id: "grad_cap", category: "headwear", label: "Mũ tốt nghiệp", priceCoins: 60, swatch: "#1e293b" },
  { id: "beret_beige", category: "headwear", label: "Mũ Beret nâu be", priceCoins: 75, swatch: "#b89572" },
  { id: "crown_pro", category: "headwear", label: "Vương miện Chuyên gia", priceCoins: 140, swatch: "#eab308" },

  { id: "coffee", category: "accessory", label: "Cà phê sữa đá", priceCoins: 0, defaultOwned: true, swatch: "#92400e" },
  { id: "laptop", category: "accessory", label: "Laptop HMB", priceCoins: 0, defaultOwned: true, swatch: "#64748b" },
  { id: "notebook", category: "accessory", label: "Sổ tay khung STAR", priceCoins: 35, swatch: "#b89572" },
  { id: "mic", category: "accessory", label: "Micro Podcast", priceCoins: 65, swatch: "#334155" },
  { id: "trophy", category: "accessory", label: "Cúp Top Performer", priceCoins: 120, swatch: "#f59e0b" },

  { id: "office_day", category: "backdrop", label: "Văn phòng sáng", priceCoins: 0, defaultOwned: true, swatch: "#e2e8f0" },
  { id: "cafe_warm", category: "backdrop", label: "Góc cà phê ấm áp", priceCoins: 0, defaultOwned: true, swatch: "#f5e6d3" },
  { id: "studio_emerald", category: "backdrop", label: "Studio HMB Life", priceCoins: 45, swatch: "#0f766e" },
  { id: "night_skyline", category: "backdrop", label: "Văn phòng đêm thành phố", priceCoins: 85, swatch: "#1e293b" },

  { id: "obsidian_amber", category: "furTone", label: "Mèo đen tuyền · Mắt hổ phách", priceCoins: 0, defaultOwned: true, swatch: "#1a1e28" },
  { id: "obsidian_emerald", category: "furTone", label: "Mèo đen tuyền · Mắt lục bảo", priceCoins: 0, defaultOwned: true, swatch: "#10b981" },
  { id: "charcoal_gold", category: "furTone", label: "Mèo đen khói · Mắt vàng", priceCoins: 40, swatch: "#2e3444" },
  { id: "tuxedo_classic", category: "furTone", label: "Mèo đen Tuxedo cổ điển", priceCoins: 50, swatch: "#181c24" },
];

export const CAT_QUICK_TIPS: string[] = [
  "Meo~ Mẹo nhỏ: Mở đầu bằng 1 câu chốt ý trước, rồi mới kể chi tiết STAR sẽ tăng ngay +15 điểm!",
  "Hãy gắn ít nhất 1 con số đo được (%, thời gian, doanh thu hoặc số user) vào kết quả của bạn nhé!",
  "Khi nói bằng micro, giữ tốc độ 115–145 từ/phút và ngắt nhịp nhẹ cuối câu sẽ cực kỳ tự tin.",
  "Nhà tuyển dụng không tìm câu trả lời hoàn hảo — họ muốn thấy cách bạn tư duy và học từ lỗi sai.",
  "Đừng chỉ nói 'chúng em đã làm' — hãy nêu rõ phần việc cá nhân bạn trực tiếp quyết định!",
  "Thử bấm 'Ôn nhanh 30s' ngay bên phải trước khi trả lời câu khó để ghi nhớ 3 ý vàng nhé!",
];

export function playCompanionSound(
  kind: "tap" | "select" | "success" | "coin" | "wrong",
  enabled: boolean,
) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (
      freq: number,
      start: number,
      dur: number,
      vol = 0.08,
      type: OscillatorType = "sine",
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    if (kind === "tap") {
      playTone(540, 0, 0.07, 0.06, "triangle");
      playTone(720, 0.05, 0.08, 0.05, "sine");
    } else if (kind === "select") {
      playTone(480, 0, 0.06, 0.05, "sine");
    } else if (kind === "coin") {
      playTone(880, 0, 0.09, 0.07, "triangle");
      playTone(1318, 0.07, 0.16, 0.07, "sine");
    } else if (kind === "success") {
      playTone(523.25, 0, 0.11, 0.07, "triangle");
      playTone(659.25, 0.08, 0.11, 0.07, "triangle");
      playTone(783.99, 0.16, 0.2, 0.08, "sine");
    } else if (kind === "wrong") {
      playTone(300, 0, 0.11, 0.06, "sawtooth");
      playTone(230, 0.09, 0.15, 0.05, "triangle");
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 550);
  } catch {
    // ignore audio autoplay restrictions
  }
}
