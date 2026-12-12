import { createHash } from "node:crypto";
import {
  isValidHandle,
  normalizeHandle,
  RESERVED_HANDLES,
  type ReportCategoryCode,
} from "@talentflow/contracts";
import { callConfiguredLlm } from "./ai-gateway.js";
import { TtlCache } from "./ai-guardrails.js";
import type { Database } from "./database.js";

export type SafetyScope =
  | "FULL_NAME"
  | "HANDLE"
  | "POST"
  | "COMMENT"
  | "JOB"
  | "COMPANY"
  | "PROFILE"
  | "MESSAGE";

export type SafetyAction = "ALLOW" | "FLAG" | "HOLD" | "BLOCK";

export interface SafetyFilterConfig {
  enabled: boolean;
  enableNameFilter: boolean;
  enableProfanityFilter: boolean;
  enableScamFilter: boolean;
  enableSpamFilter: boolean;
  enableAiTier2: boolean;
  aiHoldOnHighRisk: boolean;
  grayZoneMin: number; // default 25
  blockThreshold: number; // default 70
  autoHideReportThreshold: number; // default 3 distinct users
  customBlockedKeywords: string[];
  customBlockedNames: string[];
  customBlockedDomains: string[];
  whitelistWords: string[];
  updatedAt?: string | null;
}

export interface SafetyEvaluationResult {
  allowed: boolean;
  action: SafetyAction;
  tier: "TIER1" | "TIER2";
  zone: "GREEN" | "GRAY" | "RED";
  calledAi: boolean;
  aiModel?: string | null;
  aiProvider?: string | null;
  riskScore: number;
  categories: ReportCategoryCode[];
  matchedRules: string[];
  reason: string;
  aiExplanation?: string | null;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

export const DEFAULT_SAFETY_CONFIG: SafetyFilterConfig = {
  enabled: true,
  enableNameFilter: true,
  enableProfanityFilter: true,
  enableScamFilter: true,
  enableSpamFilter: true,
  enableAiTier2: true,
  aiHoldOnHighRisk: true,
  grayZoneMin: 25,
  blockThreshold: 70,
  autoHideReportThreshold: 3,
  customBlockedKeywords: [],
  customBlockedNames: [],
  customBlockedDomains: [
    "bit.ly/vay",
    "tinyurl.com/vay",
    "shbet",
    "kubet",
    "789bet",
    "hi88",
    "new88",
    "jun88",
    "fb88",
    "w88",
  ],
  whitelistWords: [
    "nigeria",
    "niger",
    "snicker",
    "bigger",
    "trigger",
    "assistant",
    "classic",
    "password",
    "cong nghe",
    "danh gia",
    "duoc",
    "lon",
    "cach",
  ],
  updatedAt: null,
};

// ============================================================================
// 1. NORMALIZATION & ANTI-EVASION UTILITIES
// ============================================================================

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;

export function stripInvisible(raw: string): string {
  return String(raw || "").normalize("NFKC").replace(INVISIBLE_RE, "");
}

export function foldVietnamese(raw: string): string {
  return stripInvisible(raw)
    .toLowerCase()
    .replace(/[đð]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function foldLeetspeakToken(token: string): string {
  return token
    .replace(/0/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/[4@]/g, "a")
    .replace(/[5$]/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b")
    .replace(/9/g, "g");
}

function collapseRepeats(text: string): string {
  return text.replace(/([a-z])\1{2,}/g, "$1$1");
}

function normalizeForMatch(raw: string): {
  clean: string;
  folded: string;
  leetFolded: string;
  tokens: string[];
  leetTokens: string[];
  compactAlpha: string;
} {
  const clean = stripInvisible(raw).replace(/\s+/g, " ").trim();
  const folded = foldVietnamese(clean);
  const spacedPunct = folded.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const tokens = spacedPunct ? spacedPunct.split(" ") : [];
  const leetTokens = tokens.map((t) => collapseRepeats(foldLeetspeakToken(t)));
  const leetFolded = leetTokens.join(" ");
  // Collapses single-character obfuscation like "n.i.g.g.a", "đ . m", "f*u*c*k"
  const compactAlpha = collapseRepeats(
    foldLeetspeakToken(folded).replace(/[^a-z]/g, ""),
  );
  return { clean, folded, leetFolded, tokens, leetTokens, compactAlpha };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholeTerm(haystack: string, term: string): boolean {
  const t = foldVietnamese(term).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return false;
  const re = new RegExp(`(?:^|\\s)${escapeRegex(t)}(?:\\s|$)`, "i");
  return re.test(` ${haystack} `);
}

function hasSpacedObfuscatedTerm(folded: string, term: string): boolean {
  const letters = foldVietnamese(term).replace(/[^a-z]/g, "");
  if (letters.length < 3) return false;
  // Matches patterns like "n.i.g.g.a", "n_i_g_g_a", "n i g g a", "f*u*c*k", "d.m.m"
  const pattern = letters
    .split("")
    .map((ch) => `${escapeRegex(ch)}+`)
    .join("[\\s._*\\-/@!|]{1,2}");
  const re = new RegExp(`(?:^|[^a-z])${pattern}(?:$|[^a-z])`, "i");
  return re.test(foldLeetspeakToken(folded));
}

// ============================================================================
// 2. CURATED SENSITIVE, SLUR, PROFANITY, IMPERSONATION & SCAM LEXICONS
// ============================================================================

// Racial slurs, hate speech, extremist & 18+ sensitive terms (blocked everywhere: names, handles, posts, comments, jobs)
const SENSITIVE_SLURS_AND_EXTREMIST = [
  "nigga",
  "nigger",
  "niggas",
  "niggers",
  "chink",
  "kike",
  "spic",
  "wetback",
  "faggot",
  "tranny",
  "retard",
  "hitler",
  "adolf hitler",
  "nazi",
  "heil hitler",
  "ku klux klan",
  "isis",
  "al qaeda",
  "osama bin laden",
  "pol pot",
  "terrorist",
  "khung bo",
  "phan dong",
  "porn",
  "pornhub",
  "xvideos",
  "xnxx",
  "hentai",
  "onlyfans",
  "sex",
  "xxx",
  "jav",
  "cave",
  "gai goi",
  "ban dam",
  "mai dam",
];

// Hard Vietnamese & English profanity (word-bounded & obfuscation-aware; zero false positives on normal Vietnamese)
const HARD_PROFANITY_ACCENTED = [
  "địt",
  "đụ",
  "đéo",
  "lồn",
  "cặc",
  "buồi",
  "vãi lồn",
  "địt mẹ",
  "đụ má",
  "đụ mẹ",
  "đĩ",
  "con đĩ",
  "đồ đĩ",
  "óc chó",
  "súc vật",
  "khốn nạn",
  "thằng ngu",
  "con ngu",
  "ngu như chó",
  "ngu như bò",
  "chết mẹ",
  "mẹ mày",
  "bố mày",
];

const HARD_PROFANITY_ASCII = [
  "fuck",
  "fucking",
  "fucker",
  "motherfucker",
  "shit",
  "bullshit",
  "bitch",
  "cunt",
  "dick",
  "pussy",
  "whore",
  "slut",
  "asshole",
  "bastard",
  "dit me",
  "du ma",
  "du me",
  "vai lon",
  "cai lon",
  "con cac",
  "dau buoi",
  "oc cho",
  "suc vat",
  "khon nan",
  "con di",
  "thang cho",
  "dcm",
  "dmm",
  "vcl",
  "cmm",
  "vl",
  "dm",
  "cc",
  "clm",
];

// Shorter tokens like "vl", "dm", "cc" are only matched as standalone exact words OR obfuscated with punctuation ("đ.m", "v*l")
const SHORT_ABBREV_PROFANITY = new Set(["vl", "dm", "cc", "sex", "jav", "xxx", "isis"]);

// Compact substring patterns only for unmistakable long slurs/profanity (length >= 5) inside handles/names like "supernigga99"
const COMPACT_SENSITIVE_SUBSTRINGS = [
  "nigga",
  "nigger",
  "faggot",
  "chink",
  "hitler",
  "nazi",
  "motherfucker",
  "pornhub",
  "xvideos",
  "xnxx",
  "hentai",
  "onlyfans",
  "ditme",
  "vailon",
  "concac",
  "daubuoi",
  "occho",
  "sucvat",
  "fuck",
  "bitch",
  "whore",
  "pussy",
];

// Impersonation / system-role terms forbidden in regular user names & handles
const IMPERSONATION_NAME_TERMS = [
  "admin",
  "administrator",
  "quan tri",
  "quan tri vien",
  "moderator",
  "hmb",
  "hmblife",
  "hmb life",
  "hmb official",
  "life official",
  "cskh",
  "cham soc khach hang",
  "ho tro chinh thuc",
  "bo phan ho tro",
  "he thong",
  "official support",
  "customer support",
  "verified account",
  "tai khoan xac minh",
  "cong an",
  "bo cong an",
  "chinh phu",
  "nha nuoc",
  "toa an",
  "vien kiem sat",
];

const HANDLE_IMPERSONATION_TOKENS = [
  "admin",
  "hmb",
  "hmblife",
  "cskh",
  "hotro",
  "quantri",
  "moderator",
  "official",
  "support",
  "system",
  "verified",
  "security",
  "staff",
];

// Keyboard mash & junk placeholder names
const KEYBOARD_JUNK_NAMES = new Set([
  "asdf",
  "asdfg",
  "asdfgh",
  "asdfghj",
  "asdfghjk",
  "asdfghjkl",
  "qwerty",
  "qwertyuiop",
  "zxcv",
  "zxcvb",
  "zxcvbn",
  "zxcvbnm",
  "qazwsx",
  "abc",
  "abcd",
  "abcde",
  "abcdef",
  "abcxyz",
  "xyz",
  "test",
  "testing",
  "tester",
  "user",
  "guest",
  "anonymous",
  "unknown",
  "null",
  "undefined",
  "none",
  "noname",
  "khong co ten",
  "vo danh",
  "nguoi dung",
  "ten gia",
  "demo",
]);

// Commercial / spammy phrases inside a Person Name (triggers Tier 2 Gray Zone or warning)
const COMMERCIAL_NAME_PATTERNS: Array<{ re: RegExp; rule: string; weight: number }> = [
  { re: /\b(vay\s*tien|cho\s*vay|tin\s*dung|mo\s*the|dao\s*han|rut\s*tien\s*mat)\b/i, rule: "commercial_name_finance", weight: 45 },
  { re: /\b(ban\s*acc|ban\s*hang|gia\s*re|chot\s*don|kiem\s*tien|viec\s*nhe|luong\s*cao)\b/i, rule: "commercial_name_promo", weight: 45 },
  { re: /\b(lo\s*de|ca\s*do|nha\s*cai|tai\s*xiu|no\s*hu|baccarat|casino|bet88)\b/i, rule: "gambling_name", weight: 85 },
  { re: /\b(lien\s*he|inbox|zalo|telegram|sdt|hotline)\b/i, rule: "contact_in_name", weight: 40 },
];

// Scam / fraud signals in Posts, Comments, Jobs, Companies, Profiles
const SCAM_SIGNALS: Array<{ re: RegExp; rule: string; weight: number; label: string }> = [
  { re: /\b(viec\s*nhe\s*luong\s*cao|ngoi\s*nha\s*kiem\s*tien|kiem\s*tien\s*online\s*khong\s*can\s*kinh\s*nghiem)\b/i, rule: "scam_easy_money", weight: 35, label: "việc nhẹ lương cao" },
  { re: /\b(dong\s*coc|dat\s*coc|phi\s*giu\s*cho|phi\s*ho\s*so|phi\s*dang\s*ky|nap\s*tien\s*(de|lam|nhan)|chuyen\s*khoan\s*(truoc|coc|phi))\b/i, rule: "scam_upfront_fee", weight: 45, label: "yêu cầu đặt cọc / đóng phí" },
  { re: /\b(chot\s*don|tuong\s*tac\s*nhan\s*tien|like\s*video\s*nhan\s*tien|lam\s*nhiem\s*vu\s*(nhan|kiem|huong)|thao\s*tac\s*don\s*hang)\b/i, rule: "scam_task_order", weight: 22, label: "nhiệm vụ / chốt đơn ảo" },
  { re: /\b(hoa\s*hong\s*(ve\s*vi|trong\s*ngay|tuc\s*thi|len\s*den\s*[3-9]0%))\b/i, rule: "scam_instant_commission", weight: 18, label: "hoa hồng tức thì bất thường" },
  { re: /\b(telegram|t\.me\/|tele\s*@)\b/i, rule: "scam_telegram_funnel", weight: 15, label: "điều hướng Telegram" },
  { re: /\b(zalo|zl\s*0\d|ib\s*zalo|nhan\s*zalo|ket\s*ban\s*zalo)\b/i, rule: "scam_zalo_funnel", weight: 14, label: "điều hướng Zalo" },
  { re: /\b(lam\s*tai\s*nha|ranh\s*[1-4]\s*(tieng|gio)|thu\s*nhap\s*\d+[\s\-\.]*\d*\s*(k|trieu)\s*\/\s*ngay)\b/i, rule: "scam_wfh_daily_pay", weight: 12, label: "thu nhập theo ngày / làm rảnh" },
  { re: /\b(vay\s*nong|vay\s*tien\s*nhanh|khong\s*can\s*the\s*chap|no\s*xau\s*van\s*vay|giai\s*ngan\s*trong\s*ngay)\b/i, rule: "scam_loan_shark", weight: 55, label: "tín dụng đen / vay nóng" },
  { re: /\b(nha\s*cai|ca\s*do|lo\s*de|tai\s*xiu|no\s*hu|xoc\s*dia|baccarat|game\s*bai\s*doi\s*thuong|kubet|shbet|789bet|hi88|jun88|new88)\b/i, rule: "scam_gambling", weight: 75, label: "cờ bạc / cá độ" },
];

// Counter-speech / anti-scam warning phrases that protect helpful community warnings from false hard-blocks!
const COUNTER_SPEECH_RE =
  /\b(canh\s*bao|phong\s*tranh|tranh\s*xa|dung\s*(chuyen\s*tien|tin|nap|dong\s*coc)|tuyet\s*doi\s*khong|lua\s*dao\s*day|can\s*than\s*(bi|keo)|chia\s*se\s*de\s*moi\s*nguoi\s*tranh|khong\s*thu\s*(bat\s*ky|moi)\s*(khoan\s*)?(phi|chi\s*phi))\b/i;

// Harassment / Doxxing / Off-topic commercial seeding (Gray Zone signals -> Tier 2 AI evaluates context!)
const HARASSMENT_AND_DOXXING_SIGNALS: Array<{ re: RegExp; rule: string; weight: number }> = [
  { re: /\b(boc\s*phot|cho\s*no\s*mat\s*viec|tay\s*chay\s*con|vach\s*mat\s*con)\b/i, rule: "harassment_callout", weight: 22 },
  { re: /\b(so\s*dien\s*thoai\s*(va|cua)|dia\s*chi\s*nha\s*(no|cua)|link\s*fb\s*no|tung\s*anh\s*no|lo\s*thong\s*tin)\b/i, rule: "doxxing_intent", weight: 22 },
  { re: /\b(mat\s*day|vo\s*hoc|mat\s*day\s*lua\s*dao|thu\s*doan\s*ban|nhuc\s*nha|do\s*rac\s*ruoi|con\s*be\s*hr|thang\s*hr)\b/i, rule: "personal_attack_soft", weight: 16 },
  { re: /\b(lon\s*xon|cham\s*phan\s*hoi|thieu\s*chuyen\s*nghiep)\b/i, rule: "mild_negative_review", weight: 25 },
];

const COMMERCIAL_SEEDING_SIGNALS: Array<{ re: RegExp; rule: string; weight: number }> = [
  { re: /\b(rep\s*1\s*:\s*1|sieu\s*cap\s*gia\s*re|bao\s*gia\s*toan\s*quoc|ban\s*si\s*le|thanh\s*ly\s*gap)\b/i, rule: "offtopic_sales", weight: 26 },
  { re: /\b(cham\s*bai\s*(minh|em)|cmt\s*cham|ib\s*gui\s*link|inbox\s*rieng\s*de\s*nhan\s*link)\b/i, rule: "engagement_bait_link", weight: 20 },
  { re: /\b(bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|shorturl\.at)\b/i, rule: "shortened_url", weight: 18 },
];

// ============================================================================
// 3. RUNTIME CONFIG STORE (MariaDB safety_filter_settings + 30s cache)
// ============================================================================

let configCache: { loadedAt: number; data: SafetyFilterConfig } | null = null;
const aiModerationCache = new TtlCache<AiTier2Verdict>(24 * 60 * 60 * 1000, 600);
const duplicatePostTracker = new Map<string, { hash: string; count: number; firstAt: number }>();

function sanitizeStringList(input: unknown, maxItems = 120, maxLen = 60): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item !== "string") continue;
    const clean = stripInvisible(item).trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function mergeSafetyConfig(raw: unknown): SafetyFilterConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const grayZoneMin = Math.max(15, Math.min(60, Number(obj.grayZoneMin ?? DEFAULT_SAFETY_CONFIG.grayZoneMin) || 25));
  const blockThreshold = Math.max(
    grayZoneMin + 15,
    Math.min(95, Number(obj.blockThreshold ?? DEFAULT_SAFETY_CONFIG.blockThreshold) || 70),
  );
  const autoHideReportThreshold = Math.max(
    2,
    Math.min(20, Number(obj.autoHideReportThreshold ?? DEFAULT_SAFETY_CONFIG.autoHideReportThreshold) || 3),
  );
  return {
    enabled: obj.enabled !== false,
    enableNameFilter: obj.enableNameFilter !== false,
    enableProfanityFilter: obj.enableProfanityFilter !== false,
    enableScamFilter: obj.enableScamFilter !== false,
    enableSpamFilter: obj.enableSpamFilter !== false,
    enableAiTier2: obj.enableAiTier2 !== false,
    aiHoldOnHighRisk: obj.aiHoldOnHighRisk !== false,
    grayZoneMin,
    blockThreshold,
    autoHideReportThreshold,
    customBlockedKeywords: Array.isArray(obj.customBlockedKeywords)
      ? sanitizeStringList(obj.customBlockedKeywords, 200, 60)
      : [...DEFAULT_SAFETY_CONFIG.customBlockedKeywords],
    customBlockedNames: Array.isArray(obj.customBlockedNames)
      ? sanitizeStringList(obj.customBlockedNames, 200, 60)
      : [...DEFAULT_SAFETY_CONFIG.customBlockedNames],
    customBlockedDomains: Array.isArray(obj.customBlockedDomains)
      ? sanitizeStringList(obj.customBlockedDomains, 150, 80)
      : [...DEFAULT_SAFETY_CONFIG.customBlockedDomains],
    whitelistWords: Array.isArray(obj.whitelistWords)
      ? sanitizeStringList(obj.whitelistWords, 200, 60)
      : [...DEFAULT_SAFETY_CONFIG.whitelistWords],
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
  };
}

export async function getSafetyFilterConfig(db?: Database | null): Promise<SafetyFilterConfig> {
  const now = Date.now();
  if (configCache && now - configCache.loadedAt < 30_000) {
    return configCache.data;
  }
  if (!db) return { ...DEFAULT_SAFETY_CONFIG };
  try {
    const row = await db.one(
      "SELECT config, updated_at AS updatedAt FROM safety_filter_settings WHERE id='default' LIMIT 1",
    );
    if (row?.config) {
      const parsed = typeof row.config === "string" ? JSON.parse(row.config) : row.config;
      const merged = mergeSafetyConfig({
        ...parsed,
        updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
      });
      configCache = { loadedAt: now, data: merged };
      return merged;
    }
  } catch {
    // Table might not exist in isolated unit tests
  }
  configCache = { loadedAt: now, data: { ...DEFAULT_SAFETY_CONFIG } };
  return configCache.data;
}

export async function saveSafetyFilterConfig(
  db: Database,
  input: Record<string, unknown>,
  adminId: string,
): Promise<SafetyFilterConfig> {
  const current = await getSafetyFilterConfig(db);
  const merged = mergeSafetyConfig({
    ...current,
    ...input,
    updatedAt: new Date().toISOString(),
  });
  await db.run(
    "INSERT INTO safety_filter_settings(id, config, updated_by, updated_at) VALUES('default', ?, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE config=VALUES(config), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)",
    [JSON.stringify(merged), adminId],
  );
  configCache = { loadedAt: Date.now(), data: merged };
  return merged;
}

// ============================================================================
// 4. SHARED LEXICON MATCHER (SENSITIVE SLURS + PROFANITY + CUSTOM KEYWORDS)
// ============================================================================

function findSensitiveOrProfanityMatches(
  raw: string,
  config: SafetyFilterConfig,
  includeCompactSubstring: boolean,
): { matched: string[]; isSlurOrSensitive: boolean; isCustom: boolean } {
  const norm = normalizeForMatch(raw);
  const whitelistSet = new Set(
    [...DEFAULT_SAFETY_CONFIG.whitelistWords, ...config.whitelistWords].map((w) =>
      foldVietnamese(w).replace(/\s+/g, " ").trim(),
    ),
  );

  // Strip whitelisted safe words before checking short/compact tokens so "Nigeria", "bigger", "đánh giá" NEVER false-positive
  const filteredTokens = norm.leetTokens.filter((tok) => !whitelistSet.has(tok));
  const filteredJoined = filteredTokens.join(" ");
  const filteredCompact = collapseRepeats(filteredTokens.join("").replace(/[^a-z]/g, ""));
  const cleanLower = norm.clean.toLowerCase();

  const matched: string[] = [];
  let isSlurOrSensitive = false;
  let isCustom = false;

  // 1) Racial slurs, hate speech, extremist, 18+ sensitive terms
  for (const term of SENSITIVE_SLURS_AND_EXTREMIST) {
    const fTerm = foldVietnamese(term);
    if (whitelistSet.has(fTerm)) continue;
    if (
      hasWholeTerm(filteredJoined, fTerm) ||
      (!SHORT_ABBREV_PROFANITY.has(fTerm) && hasSpacedObfuscatedTerm(norm.folded, fTerm))
    ) {
      matched.push(term);
      isSlurOrSensitive = true;
    }
  }

  // 2) Accented Vietnamese hard profanity
  for (const term of HARD_PROFANITY_ACCENTED) {
    const tLow = term.toLowerCase();
    const re = new RegExp(`(?:^|[\\s.,!?;:()"'/-])${escapeRegex(tLow)}(?:$|[\\s.,!?;:()"'/-])`, "iu");
    if (re.test(` ${cleanLower} `)) {
      matched.push(term);
    }
  }

  // 3) ASCII / unaccented / leetspeak profanity & obfuscations ("đ.m", "v*l", "f*u*c*k")
  for (const term of HARD_PROFANITY_ASCII) {
    const fTerm = foldVietnamese(term);
    if (whitelistSet.has(fTerm)) continue;
    if (SHORT_ABBREV_PROFANITY.has(fTerm)) {
      // Exact standalone token OR explicitly punctuated like "d.m" / "v*l"
      if (
        hasWholeTerm(filteredJoined, fTerm) ||
        new RegExp(`(?:^|[^a-z])${escapeRegex(fTerm[0])}[._*\\-/]${escapeRegex(fTerm[1])}(?:$|[^a-z])`, "i").test(
          norm.folded,
        )
      ) {
        matched.push(term);
      }
    } else if (
      hasWholeTerm(filteredJoined, fTerm) ||
      hasSpacedObfuscatedTerm(norm.folded, fTerm)
    ) {
      matched.push(term);
    }
  }

  // 4) Unmistakable long compact slurs/profanity inside compound handles or names (e.g., "supernigga99", "x_hitler_vn")
  if (includeCompactSubstring) {
    for (const sub of COMPACT_SENSITIVE_SUBSTRINGS) {
      if (filteredCompact.includes(sub)) {
        matched.push(sub);
        if (["nigga", "nigger", "faggot", "chink", "hitler", "nazi", "pornhub", "xvideos", "xnxx", "hentai", "onlyfans"].includes(sub)) {
          isSlurOrSensitive = true;
        }
      }
    }
  }

  // 5) Admin custom blocked keywords
  for (const kw of config.customBlockedKeywords) {
    const fKw = foldVietnamese(kw);
    if (!fKw || whitelistSet.has(fKw)) continue;
    if (
      hasWholeTerm(filteredJoined, fKw) ||
      (fKw.length >= 4 && hasSpacedObfuscatedTerm(norm.folded, fKw))
    ) {
      matched.push(kw);
      isCustom = true;
    }
  }

  return {
    matched: [...new Set(matched)].slice(0, 8),
    isSlurOrSensitive,
    isCustom,
  };
}

// ============================================================================
// 5. PERSON NAME & HANDLE VALIDATORS (TIER 1 + OPTIONAL TIER 2 FOR AD NAMES)
// ============================================================================

export function validatePersonNameTier1(
  raw: string,
  config: SafetyFilterConfig = DEFAULT_SAFETY_CONFIG,
  opts: { isAdmin?: boolean } = {},
): SafetyEvaluationResult {
  const original = String(raw || "");
  if (!config.enabled || !config.enableNameFilter) {
    return {
      allowed: true,
      action: "ALLOW",
      tier: "TIER1",
      zone: "GREEN",
      calledAi: false,
      riskScore: 0,
      categories: [],
      matchedRules: [],
      reason: "Họ tên hợp lệ.",
      severity: "LOW",
    };
  }

  // Block invisible/BiDi spoofing characters outright if maliciously injected
  if (/[\u202A-\u202E]/.test(original)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 95,
      categories: ["IMPERSONATION"],
      matchedRules: ["bidi_spoofing_char"],
      reason: "Họ tên chứa ký tự điều khiển ẩn không hợp lệ.",
      severity: "HIGH",
    };
  }

  const cleaned = stripInvisible(original).replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length < 2) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 80,
      categories: ["OTHER"],
      matchedRules: ["name_too_short"],
      reason: "Họ tên cần có tối thiểu 2 ký tự hợp lệ.",
      severity: "LOW",
    };
  }
  if (cleaned.length > 80) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 80,
      categories: ["OTHER"],
      matchedRules: ["name_too_long"],
      reason: "Họ tên không được vượt quá 80 ký tự.",
      severity: "LOW",
    };
  }

  // URL / Email / HTML / Phone embedded in name
  if (/(https?:\/\/|www\.|@[^\s]+|\.(com|vn|net|org|io|me|xyz|vip)\b)/i.test(cleaned)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 90,
      categories: ["SPAM"],
      matchedRules: ["name_contains_url_or_email"],
      reason: "Họ tên không được chứa liên kết, tên miền hoặc địa chỉ email.",
      severity: "MEDIUM",
    };
  }
  if (/<[^>]+>/.test(cleaned)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 95,
      categories: ["OTHER"],
      matchedRules: ["name_contains_html"],
      reason: "Họ tên không được chứa mã định dạng.",
      severity: "MEDIUM",
    };
  }

  // Check sensitive slurs, hate speech & profanity FIRST (even before digit/symbol rules so leetspeak like "n1gga" gets clear message)
  if (config.enableProfanityFilter) {
    const prof = findSensitiveOrProfanityMatches(cleaned, config, true);
    if (prof.matched.length > 0) {
      return {
        allowed: false,
        action: "BLOCK",
        tier: "TIER1",
        zone: "RED",
        calledAi: false,
        riskScore: 98,
        categories: [prof.isSlurOrSensitive ? "HARASSMENT" : "INAPPROPRIATE"],
        matchedRules: [
          prof.isSlurOrSensitive ? "sensitive_slur_in_name" : "profanity_in_name",
          ...prof.matched.map((m) => `term:${m}`),
        ],
        reason:
          "Họ tên chứa từ ngữ nhạy cảm, xúc phạm hoặc không phù hợp quy chuẩn cộng đồng. Vui lòng dùng họ tên thật của bạn.",
        severity: "HIGH",
      };
    }
  }

  // Digits in person name (allows zero digits for real names)
  if (/\d/.test(cleaned)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 82,
      categories: ["OTHER"],
      matchedRules: ["name_contains_digits"],
      reason: "Họ tên không được chứa chữ số. Vui lòng nhập họ tên thật của bạn.",
      severity: "LOW",
    };
  }

  // Allowed characters: Unicode letters, spaces, apostrophe, hyphen, dot
  if (/[^\p{L}\s'.-]/u.test(cleaned)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 85,
      categories: ["OTHER"],
      matchedRules: ["name_invalid_symbols"],
      reason:
        "Họ tên chỉ cho phép chữ cái, khoảng trắng và dấu gạch nối hợp lệ (không dùng biểu tượng hay ký tự đặc biệt).",
      severity: "LOW",
    };
  }

  const lettersOnly = cleaned.replace(/[^\p{L}]/gu, "");
  if (lettersOnly.length < 2) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 85,
      categories: ["OTHER"],
      matchedRules: ["name_insufficient_letters"],
      reason: "Họ tên cần có ít nhất 2 chữ cái hợp lệ.",
      severity: "LOW",
    };
  }

  // Repeated characters ("Nguyễnnnnn", "aaaa")
  if (/(.)\1{3,}/iu.test(lettersOnly) || /^(\p{L})\1+$/iu.test(lettersOnly)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 85,
      categories: ["SPAM"],
      matchedRules: ["name_repeated_chars"],
      reason: "Họ tên chứa chuỗi ký tự lặp bất thường. Vui lòng nhập họ tên thật.",
      severity: "LOW",
    };
  }

  const norm = normalizeForMatch(cleaned);
  // Keyboard mash & junk placeholders
  if (
    KEYBOARD_JUNK_NAMES.has(norm.folded) ||
    KEYBOARD_JUNK_NAMES.has(norm.compactAlpha) ||
    norm.tokens.every((t) => KEYBOARD_JUNK_NAMES.has(t))
  ) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 88,
      categories: ["SPAM"],
      matchedRules: ["name_keyboard_junk"],
      reason: "Họ tên không hợp lệ hoặc là chuỗi ký tự thử nghiệm. Vui lòng nhập họ tên thật của bạn.",
      severity: "LOW",
    };
  }

  // Pure consonant gibberish (length >= 5 with zero vowels a/e/i/o/u/y, e.g. "bcdfgh", "qwrty")
  if (norm.compactAlpha.length >= 5 && !/[aeiouy]/.test(norm.compactAlpha)) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 86,
      categories: ["SPAM"],
      matchedRules: ["name_no_vowels_gibberish"],
      reason: "Họ tên có vẻ là chuỗi ký tự vô nghĩa. Vui lòng nhập họ tên thật của bạn.",
      severity: "LOW",
    };
  }

  // Impersonation / reserved system names (exempt real ADMIN accounts)
  if (!opts.isAdmin) {
    const customNames = config.customBlockedNames.map((n) => foldVietnamese(n));
    for (const term of [...IMPERSONATION_NAME_TERMS, ...customNames]) {
      if (!term) continue;
      if (hasWholeTerm(norm.folded, term)) {
        return {
          allowed: false,
          action: "BLOCK",
          tier: "TIER1",
          zone: "RED",
          calledAi: false,
          riskScore: 95,
          categories: ["IMPERSONATION"],
          matchedRules: ["name_impersonation", `term:${term}`],
          reason:
            "Họ tên không được chứa danh xưng giả mạo quản trị viên, cơ quan chức năng hoặc thương hiệu hệ thống.",
          severity: "HIGH",
        };
      }
    }
  }

  // Commercial / gambling / spammy names -> Red for gambling, Gray Zone for commercial promo names
  let riskScore = 0;
  const matchedRules: string[] = [];
  for (const pat of COMMERCIAL_NAME_PATTERNS) {
    if (pat.re.test(norm.folded)) {
      riskScore += pat.weight;
      matchedRules.push(pat.rule);
    }
  }
  if (riskScore >= config.blockThreshold) {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: Math.min(100, riskScore),
      categories: ["SCAM_JOB"],
      matchedRules,
      reason: "Họ tên không được chứa nội dung quảng cáo, cá độ hoặc dịch vụ thương mại.",
      severity: "HIGH",
    };
  }
  if (riskScore >= config.grayZoneMin) {
    return {
      allowed: true,
      action: "FLAG",
      tier: "TIER1",
      zone: "GRAY",
      calledAi: false,
      riskScore: Math.min(69, riskScore),
      categories: ["SPAM"],
      matchedRules,
      reason: "Họ tên có dấu hiệu mang nội dung quảng cáo hoặc rao vặt.",
      severity: "MEDIUM",
    };
  }

  return {
    allowed: true,
    action: "ALLOW",
    tier: "TIER1",
    zone: "GREEN",
    calledAi: false,
    riskScore: 0,
    categories: [],
    matchedRules: [],
    reason: "Họ tên hợp lệ.",
    severity: "LOW",
  };
}

export function validateSmartHandle(
  raw: unknown,
  config: SafetyFilterConfig = DEFAULT_SAFETY_CONFIG,
  opts: { isAdmin?: boolean } = {},
): SafetyEvaluationResult & { normalized: string } {
  const normalized = normalizeHandle(raw);
  if (!isValidHandle(normalized)) {
    const isReserved = RESERVED_HANDLES.has(normalized);
    return {
      normalized,
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore: 85,
      categories: [isReserved ? "IMPERSONATION" : "OTHER"],
      matchedRules: [isReserved ? "handle_reserved" : "handle_invalid_format"],
      reason: isReserved
        ? `Tên người dùng @${normalized} thuộc danh sách hệ thống bảo vệ, vui lòng chọn tên khác.`
        : "Tên người dùng cần 3–30 ký tự gồm chữ thường, số, dấu chấm hoặc gạch dưới (không đặt hai dấu liền nhau).",
      severity: isReserved ? "HIGH" : "LOW",
    };
  }

  if (!config.enabled) {
    return {
      normalized,
      allowed: true,
      action: "ALLOW",
      tier: "TIER1",
      zone: "GREEN",
      calledAi: false,
      riskScore: 0,
      categories: [],
      matchedRules: [],
      reason: "Tên người dùng hợp lệ.",
      severity: "LOW",
    };
  }

  // Check sensitive slurs / hate speech / profanity inside handle (handles leetspeak like n1gga, super_nigga, dmm_vn)
  const spaced = normalized.replace(/[._-]+/g, " ");
  if (config.enableProfanityFilter) {
    const prof = findSensitiveOrProfanityMatches(spaced, config, true);
    if (prof.matched.length > 0) {
      return {
        normalized,
        allowed: false,
        action: "BLOCK",
        tier: "TIER1",
        zone: "RED",
        calledAi: false,
        riskScore: 98,
        categories: [prof.isSlurOrSensitive ? "HARASSMENT" : "INAPPROPRIATE"],
        matchedRules: [
          prof.isSlurOrSensitive ? "sensitive_slur_in_handle" : "profanity_in_handle",
          ...prof.matched.map((m) => `term:${m}`),
        ],
        reason:
          "Tên người dùng chứa từ ngữ nhạy cảm hoặc không phù hợp quy chuẩn cộng đồng. Vui lòng chọn tên khác.",
        severity: "HIGH",
      };
    }
  }

  // Impersonation tokens inside handle (e.g., hmb.official, admin_vn, cskh_life)
  if (!opts.isAdmin) {
    const customNames = config.customBlockedNames
      .map((n) => foldVietnamese(n).replace(/[^a-z0-9]+/g, ""))
      .filter((s) => s.length >= 3);
    const parts = normalized.split(/[._]+/).filter(Boolean);
    const compact = normalized.replace(/[._0-9]+/g, "");
    for (const token of [...HANDLE_IMPERSONATION_TOKENS, ...customNames]) {
      if (parts.includes(token) || (token.length >= 5 && compact.includes(token))) {
        return {
          normalized,
          allowed: false,
          action: "BLOCK",
          tier: "TIER1",
          zone: "RED",
          calledAi: false,
          riskScore: 94,
          categories: ["IMPERSONATION"],
          matchedRules: ["handle_impersonation", `term:${token}`],
          reason:
            "Tên người dùng không được chứa từ khóa giả mạo quản trị viên hoặc thương hiệu hệ thống.",
          severity: "HIGH",
        };
      }
    }
  }

  return {
    normalized,
    allowed: true,
    action: "ALLOW",
    tier: "TIER1",
    zone: "GREEN",
    calledAi: false,
    riskScore: 0,
    categories: [],
    matchedRules: [],
    reason: "Tên người dùng hợp lệ.",
    severity: "LOW",
  };
}

// ============================================================================
// 6. TIER 1 + TIER 2 AI CONTEXTUAL CONTENT SAFETY ENGINE
// ============================================================================

type AiTier2Verdict = {
  verdict: "SAFE" | "FLAG_MEDIUM" | "FLAG_HIGH";
  category: ReportCategoryCode;
  riskScore: number;
  reasonVi: string;
  model: string;
  provider: string;
};

async function runTier2AiContextualReview(params: {
  scope: SafetyScope;
  text: string;
  tier1Score: number;
  tier1Rules: string[];
}): Promise<AiTier2Verdict | null> {
  const cleanText = stripInvisible(params.text).trim().slice(0, 1800);
  const cacheKey = createHash("sha256")
    .update(`${params.scope}:${foldVietnamese(cleanText)}`)
    .digest("hex");
  const cached = aiModerationCache.get(cacheKey);
  if (cached) return cached;

  const scopeLabel: Record<SafetyScope, string> = {
    FULL_NAME: "Họ tên người dùng",
    HANDLE: "Tên người dùng",
    POST: "Bài viết mạng xã hội nghề nghiệp",
    COMMENT: "Bình luận dưới bài viết",
    JOB: "Tin tuyển dụng",
    COMPANY: "Thông tin doanh nghiệp",
    PROFILE: "Giới thiệu hồ sơ cá nhân",
    MESSAGE: "Tin nhắn",
  };

  const system = [
    "Bạn là chuyên gia kiểm duyệt an toàn cộng đồng cho mạng xã hội nghề nghiệp & tuyển dụng HMB Life tại Việt Nam.",
    "Nhiệm vụ: Phân xử các nội dung nằm ở VÙNG XÁM (có từ khóa nghi ngờ ở Tầng 1 nhưng cần hiểu đúng ngữ cảnh để KHÔNG chặn oan người dùng thật và KHÔNG bỏ lọt vi phạm tinh vi).",
    "NGUYÊN TẮC QUAN TRỌNG:",
    "1. Bài CẢNH BÁO chống lừa đảo (khuyên mọi người tránh đặt cọc/Telegram lừa đảo) là SAFE.",
    "2. Tin tuyển dụng thật có lương, mô tả rõ, khẳng định không thu phí dù có nhắc Zalo/làm tại nhà là SAFE.",
    "3. Góp ý, nhận xét trải nghiệm phỏng vấn/công ty văn minh (không chửi thề, không bôi nhọ hay tung thông tin cá nhân) là SAFE.",
    "4. Lừa đảo nhiệm vụ/chốt đơn/thu phí trá hình, tín dụng đen, cờ bạc → FLAG_HIGH (SCAM_JOB).",
    "5. Công kích cá nhân, bôi nhọ, kêu gọi bóc phốt kèm săn tìm số điện thoại/địa chỉ/ảnh riêng tư (doxxing), thù ghét/phân biệt chủng tộc → FLAG_HIGH (HARASSMENT).",
    "6. Bán hàng lạc đề, seeding spam, họ tên mang nội dung quảng cáo/dịch vụ thay vì tên người thật → FLAG_MEDIUM hoặc FLAG_HIGH (SPAM / IMPERSONATION).",
    'CHỈ trả về JSON hợp lệ theo cấu trúc: {"verdict":"SAFE"|"FLAG_MEDIUM"|"FLAG_HIGH","category":"SCAM_JOB"|"HARASSMENT"|"IMPERSONATION"|"INAPPROPRIATE"|"SPAM"|"MISINFORMATION"|"OTHER","riskScore":0-100,"reasonVi":"Giải thích tiếng Việt ngắn gọn 1 câu tối đa 160 ký tự"}',
  ].join("\n");

  const user = [
    `Loại nội dung: ${scopeLabel[params.scope]}`,
    `Tín hiệu Tầng 1 ghi nhận (điểm ${params.tier1Score}/100): ${params.tier1Rules.join(", ") || "ngữ cảnh nghi ngờ"}`,
    `Nội dung cần phân xử:\n"""\n${cleanText}\n"""`,
  ].join("\n");

  const res = await callConfiguredLlm({
    tier: "fast",
    system,
    user,
    temperature: 0.1,
    maxTokens: 320,
    timeoutMs: 3500,
  });
  if (!res?.text) return null;

  try {
    const rawJson = res.text.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const verdict =
      parsed.verdict === "SAFE" || parsed.verdict === "FLAG_MEDIUM" || parsed.verdict === "FLAG_HIGH"
        ? parsed.verdict
        : "FLAG_MEDIUM";
    const allowedCats: ReportCategoryCode[] = [
      "SCAM_JOB",
      "HARASSMENT",
      "IMPERSONATION",
      "INAPPROPRIATE",
      "SPAM",
      "MISINFORMATION",
      "OTHER",
    ];
    const category = allowedCats.includes(parsed.category as ReportCategoryCode)
      ? (parsed.category as ReportCategoryCode)
      : "OTHER";
    const riskScore = Math.max(0, Math.min(100, Math.round(Number(parsed.riskScore ?? params.tier1Score))));
    const reasonVi =
      typeof parsed.reasonVi === "string" && parsed.reasonVi.trim()
        ? parsed.reasonVi.trim().slice(0, 220)
        : verdict === "SAFE"
          ? "AI xác nhận nội dung phù hợp ngữ cảnh và an toàn."
          : "AI phát hiện dấu hiệu vi phạm cần quản trị viên rà soát.";
    const out: AiTier2Verdict = {
      verdict,
      category,
      riskScore,
      reasonVi,
      model: res.model,
      provider: res.provider,
    };
    aiModerationCache.set(cacheKey, out);
    return out;
  } catch {
    return null;
  }
}

export function evaluateContentTier1(params: {
  scope: SafetyScope;
  text: string;
  config?: SafetyFilterConfig;
  userId?: string;
  isAdmin?: boolean;
  skipDuplicateCheck?: boolean;
}): SafetyEvaluationResult {
  const config = params.config || DEFAULT_SAFETY_CONFIG;
  if (!config.enabled) {
    return {
      allowed: true,
      action: "ALLOW",
      tier: "TIER1",
      zone: "GREEN",
      calledAi: false,
      riskScore: 0,
      categories: [],
      matchedRules: [],
      reason: "Nội dung hợp lệ.",
      severity: "LOW",
    };
  }

  if (params.scope === "FULL_NAME") {
    return validatePersonNameTier1(params.text, config, { isAdmin: params.isAdmin });
  }
  if (params.scope === "HANDLE") {
    return validateSmartHandle(params.text, config, { isAdmin: params.isAdmin });
  }

  const raw = String(params.text || "");
  if (!raw.trim()) {
    return {
      allowed: true,
      action: "ALLOW",
      tier: "TIER1",
      zone: "GREEN",
      calledAi: false,
      riskScore: 0,
      categories: [],
      matchedRules: [],
      reason: "Nội dung hợp lệ.",
      severity: "LOW",
    };
  }

  const norm = normalizeForMatch(raw);
  let riskScore = 0;
  const matchedRules: string[] = [];
  const categories = new Set<ReportCategoryCode>();

  // 1) BiDi spoofing control chars
  if (/[\u202A-\u202E]/.test(raw)) {
    riskScore += 75;
    matchedRules.push("bidi_spoofing_char");
    categories.add("SPAM");
  }

  // 2) Profanity, sensitive slurs, hate speech, 18+ & custom blocked keywords
  if (config.enableProfanityFilter) {
    const prof = findSensitiveOrProfanityMatches(
      raw,
      config,
      params.scope === "COMPANY",
    );
    if (prof.matched.length > 0) {
      riskScore = Math.max(riskScore, prof.isSlurOrSensitive ? 95 : 88);
      matchedRules.push(
        prof.isSlurOrSensitive
          ? "sensitive_slur_or_hate_speech"
          : prof.isCustom
            ? "custom_blocked_keyword"
            : "profanity_detected",
        ...prof.matched.map((m) => `term:${m}`),
      );
      categories.add(prof.isSlurOrSensitive ? "HARASSMENT" : "INAPPROPRIATE");
    }
  }

  // 3) Blocked domains (gambling / phishing / admin custom blocked domains)
  if (config.enableScamFilter || config.enableSpamFilter) {
    const lowerRaw = norm.folded;
    for (const dom of config.customBlockedDomains) {
      const fDom = dom.trim().toLowerCase();
      if (fDom && lowerRaw.includes(fDom)) {
        riskScore = Math.max(riskScore, 90);
        matchedRules.push(`blocked_domain:${fDom}`);
        categories.add("SCAM_JOB");
      }
    }
  }

  // 4) Scam / job fraud / loan shark / gambling signals (with counter-speech safeguard!)
  let scamScore = 0;
  const scamRules: string[] = [];
  if (config.enableScamFilter) {
    for (const sig of SCAM_SIGNALS) {
      if (sig.re.test(norm.folded)) {
        scamScore += sig.weight;
        scamRules.push(sig.rule);
      }
    }
    if (scamScore > 0) {
      const isCounterSpeech = COUNTER_SPEECH_RE.test(norm.folded);
      if (isCounterSpeech && scamScore >= config.blockThreshold) {
        // Protective counter-speech rule: downgrade into Gray Zone so Tier 2 AI confirms it's a helpful warning!
        scamScore = Math.min(48, Math.max(config.grayZoneMin + 10, 45));
        scamRules.push("counter_speech_context_detected");
      }
      riskScore += scamScore;
      matchedRules.push(...scamRules);
      categories.add("SCAM_JOB");
    }
  }

  // 5) Harassment / Doxxing / Personal callout signals (Gray Zone -> Tier 2 decides context)
  for (const sig of HARASSMENT_AND_DOXXING_SIGNALS) {
    if (sig.re.test(norm.folded)) {
      riskScore += sig.weight;
      matchedRules.push(sig.rule);
      categories.add("HARASSMENT");
    }
  }

  // 6) Commercial off-topic seeding & spam heuristics
  if (config.enableSpamFilter) {
    for (const sig of COMMERCIAL_SEEDING_SIGNALS) {
      if (sig.re.test(norm.folded)) {
        riskScore += sig.weight;
        matchedRules.push(sig.rule);
        categories.add("SPAM");
      }
    }

    // Excessive links (>= 4 URLs in a post/comment)
    const urls = raw.match(/https?:\/\/[^\s]+/gi) || [];
    if (urls.length >= 5) {
      riskScore += 75;
      matchedRules.push("excessive_links");
      categories.add("SPAM");
    } else if (urls.length >= 3) {
      riskScore += 28;
      matchedRules.push("multiple_links");
      categories.add("SPAM");
    }

    // Excessive repeated characters ("aaaaaaaaaaaa", "!!!!!!!!!!!")
    if (/(.)\1{9,}/u.test(raw)) {
      riskScore += 45;
      matchedRules.push("spam_repeated_chars");
      categories.add("SPAM");
    }

    // Anti-duplicate flood (same user posting identical normalized content >= 3 times within 5 minutes)
    if (!params.skipDuplicateCheck && params.userId && (params.scope === "POST" || params.scope === "COMMENT")) {
      const key = `${params.userId}:${params.scope}`;
      const digest = createHash("sha256").update(norm.folded).digest("hex");
      const now = Date.now();
      const prev = duplicatePostTracker.get(key);
      if (prev && prev.hash === digest && now - prev.firstAt < 5 * 60_000) {
        prev.count += 1;
        if (prev.count >= 3) {
          riskScore = Math.max(riskScore, 85);
          matchedRules.push("duplicate_flood_spam");
          categories.add("SPAM");
        }
      } else {
        duplicatePostTracker.set(key, { hash: digest, count: 1, firstAt: now });
      }
    }
  }

  riskScore = Math.min(100, riskScore);
  const catList = [...categories];

  if (riskScore >= config.blockThreshold) {
    const primary = catList[0] || "INAPPROPRIATE";
    const reasonMap: Record<ReportCategoryCode, string> = {
      SCAM_JOB:
        "Nội dung chứa dấu hiệu lừa đảo, thu phí bất thường hoặc dịch vụ cấm nên đã bị hệ thống chặn.",
      HARASSMENT:
        "Nội dung chứa từ ngữ nhạy cảm, phân biệt đối xử hoặc công kích cá nhân không phù hợp quy chuẩn cộng đồng.",
      INAPPROPRIATE:
        "Nội dung chứa từ ngữ thô tục hoặc không phù hợp môi trường nghề nghiệp.",
      IMPERSONATION:
        "Nội dung có dấu hiệu giả mạo danh tính hoặc tổ chức.",
      SPAM:
        "Nội dung có dấu hiệu spam lặp lại hoặc chèn quá nhiều liên kết rác. Vui lòng điều chỉnh trước khi đăng.",
      MISINFORMATION: "Nội dung có dấu hiệu sai sự thật.",
      OTHER: "Nội dung không đáp ứng tiêu chuẩn cộng đồng.",
    };
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER1",
      zone: "RED",
      calledAi: false,
      riskScore,
      categories: catList.length ? catList : ["INAPPROPRIATE"],
      matchedRules: [...new Set(matchedRules)],
      reason: reasonMap[primary],
      severity: riskScore >= 90 ? "CRITICAL" : "HIGH",
    };
  }

  if (riskScore >= config.grayZoneMin) {
    return {
      allowed: true,
      action: "FLAG",
      tier: "TIER1",
      zone: "GRAY",
      calledAi: false,
      riskScore,
      categories: catList.length ? catList : ["OTHER"],
      matchedRules: [...new Set(matchedRules)],
      reason: "Nội dung nằm trong vùng cần xem xét ngữ cảnh.",
      severity: riskScore >= 50 ? "HIGH" : "MEDIUM",
    };
  }

  return {
    allowed: true,
    action: "ALLOW",
    tier: "TIER1",
    zone: "GREEN",
    calledAi: false,
    riskScore,
    categories: [],
    matchedRules: [],
    reason: "Nội dung an toàn và hợp lệ.",
    severity: "LOW",
  };
}

/**
 * Full 2-Tier Smart Safety Evaluation:
 * - Green Zone (0..grayZoneMin-1): instant ALLOW (0ms, NO AI call)
 * - Red Zone (>= blockThreshold): instant BLOCK (0ms, NO AI call)
 * - Gray Zone (grayZoneMin..blockThreshold-1): calls Tier 2 AI contextual review (when enabled)
 */
export async function evaluateContentSafety(params: {
  scope: SafetyScope;
  text: string;
  db?: Database | null;
  config?: SafetyFilterConfig;
  userId?: string;
  isAdmin?: boolean;
  skipDuplicateCheck?: boolean;
  forceSkipAi?: boolean;
}): Promise<SafetyEvaluationResult> {
  const config = params.config || (await getSafetyFilterConfig(params.db));
  const t1 = evaluateContentTier1({
    scope: params.scope,
    text: params.text,
    config,
    userId: params.userId,
    isAdmin: params.isAdmin,
    skipDuplicateCheck: params.skipDuplicateCheck,
  });

  // Only Gray Zone enters Tier 2 AI (and never for HANDLE)
  if (
    t1.zone !== "GRAY" ||
    params.scope === "HANDLE" ||
    !config.enableAiTier2 ||
    params.forceSkipAi
  ) {
    return t1;
  }

  const ai = await runTier2AiContextualReview({
    scope: params.scope,
    text: params.text,
    tier1Score: t1.riskScore,
    tier1Rules: t1.matchedRules,
  });

  // Fail-safe: if AI timed out or offline, never break user action — keep Tier 1 FLAG for Admin review
  if (!ai) {
    return {
      ...t1,
      calledAi: true,
      aiExplanation: "AI phân xử tạm thời không phản hồi — đã gắn cờ để quản trị viên xem xét.",
    };
  }

  if (ai.verdict === "SAFE") {
    return {
      allowed: true,
      action: "ALLOW",
      tier: "TIER2",
      zone: "GRAY",
      calledAi: true,
      aiModel: ai.model,
      aiProvider: ai.provider,
      riskScore: ai.riskScore,
      categories: [],
      matchedRules: t1.matchedRules,
      reason: ai.reasonVi,
      aiExplanation: ai.reasonVi,
      severity: "LOW",
    };
  }

  // For commercial/spammy person names confirmed by Tier 2 AI, block cleanly
  if (params.scope === "FULL_NAME" && ai.verdict === "FLAG_HIGH") {
    return {
      allowed: false,
      action: "BLOCK",
      tier: "TIER2",
      zone: "GRAY",
      calledAi: true,
      aiModel: ai.model,
      aiProvider: ai.provider,
      riskScore: ai.riskScore,
      categories: [ai.category],
      matchedRules: [...t1.matchedRules, "ai_confirmed_invalid_name"],
      reason: "Họ tên có dấu hiệu là nội dung quảng cáo hoặc không phải tên thật. Vui lòng nhập họ tên hợp lệ.",
      aiExplanation: ai.reasonVi,
      severity: "HIGH",
    };
  }

  const shouldHold = ai.verdict === "FLAG_HIGH" && config.aiHoldOnHighRisk && ai.riskScore >= 85;
  return {
    allowed: true,
    action: shouldHold ? "HOLD" : "FLAG",
    tier: "TIER2",
    zone: "GRAY",
    calledAi: true,
    aiModel: ai.model,
    aiProvider: ai.provider,
    riskScore: ai.riskScore,
    categories: [ai.category],
    matchedRules: [...t1.matchedRules, `ai:${ai.verdict.toLowerCase()}`],
    reason: ai.reasonVi,
    aiExplanation: ai.reasonVi,
    severity: ai.verdict === "FLAG_HIGH" ? "HIGH" : "MEDIUM",
  };
}

export async function logSafetyEvent(
  db: Database | null | undefined,
  params: {
    userId?: string | null;
    scope: SafetyScope;
    result: SafetyEvaluationResult;
    rawText: string;
    targetId?: string | null;
  },
): Promise<void> {
  if (!db || params.result.action === "ALLOW") return;
  try {
    await db.write("content_safety_events", {
      userId: params.userId || null,
      scope: params.scope,
      action: params.result.action,
      tier: params.result.tier,
      riskScore: params.result.riskScore,
      categories: params.result.categories,
      matchedRules: params.result.matchedRules.slice(0, 12),
      reason: params.result.reason.slice(0, 250),
      excerpt: stripInvisible(params.rawText).replace(/\s+/g, " ").trim().slice(0, 300),
      targetId: params.targetId || null,
    });
  } catch {
    // Non-fatal telemetry logging
  }
}
