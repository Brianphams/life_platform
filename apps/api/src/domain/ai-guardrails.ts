import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export type DnsRecord = { address: string; family: number };
export type LookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<DnsRecord[]>;

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const version = isIP(ip);
  if (version === 4) {
    const n = ipv4ToInt(ip);
    if (n === null) return true;
    const a = (n >>> 24) & 255;
    const b = (n >>> 16) & 255;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && ((n >>> 8) & 255) === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return isPrivateIp(mapped[1]);
    // Hex-encoded IPv4-mapped ::ffff:7f00:1
    const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateIp(v4);
    }
    const firstHextet = parseInt(ip.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

export async function assertSafeCrawlUrl(
  rawUrl: string,
  lookup: LookupFn = dnsLookup,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL không hợp lệ.");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Chỉ hỗ trợ địa chỉ HTTP/HTTPS công khai.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Không chấp nhận URL chứa thông tin xác thực.");
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    BLOCKED_HOSTS.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    throw new Error("Không được phép thu thập từ địa chỉ nội bộ.");
  }
  const bareHost = host.replace(/^\[|\]$/g, "");
  if (isIP(bareHost)) {
    if (isPrivateIp(bareHost)) {
      throw new Error("Không được phép thu thập từ địa chỉ IP nội bộ.");
    }
    return parsed;
  }
  let records: DnsRecord[];
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new Error("Không phân giải được tên miền đích.");
  }
  if (!records.length) {
    throw new Error("Tên miền đích không có địa chỉ công khai.");
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error("Tên miền trỏ về địa chỉ IP nội bộ bị chặn.");
    }
  }
  return parsed;
}

export async function safeFetchHtml(
  rawUrl: string,
  options: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    lookup?: LookupFn;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<{ finalUrl: string; html: string; status: number }> {
  const timeoutMs = options.timeoutMs ?? 7000;
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
  const maxRedirects = options.maxRedirects ?? 3;
  const fetchImpl = options.fetchImpl ?? fetch;

  let currentUrl = (await assertSafeCrawlUrl(rawUrl, options.lookup)).toString();
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetchImpl(currentUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "HMBLifeCompanyBot/2.0 (+https://life.hmb.vn/bot)",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.8",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location || hop === maxRedirects) {
        throw new Error("Chuyển hướng quá giới hạn cho phép.");
      }
      const next = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeCrawlUrl(next, options.lookup)).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`Trang đích phản hồi lỗi HTTP ${res.status}.`);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml") &&
      !contentType.includes("text/plain")
    ) {
      throw new Error("Định dạng trang đích không phải văn bản/HTML.");
    }

    const declaredLen = Number(res.headers.get("content-length") || 0);
    if (declaredLen > maxBytes) {
      throw new Error("Trang đích vượt quá dung lượng tối đa 2MB.");
    }

    const reader = res.body?.getReader();
    if (!reader) {
      return { finalUrl: currentUrl, html: (await res.text()).slice(0, maxBytes), status: res.status };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const buf = Buffer.concat(chunks);
    return {
      finalUrl: currentUrl,
      html: buf.toString("utf8"),
      status: res.status,
    };
  }
  throw new Error("Không tải được nội dung từ trang đích.");
}

export function scrubPii(text: string): {
  scrubbed: string;
  redacted: string[];
} {
  let out = String(text || "");
  const redacted = new Set<string>();

  // Email addresses
  out = out.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    () => {
      redacted.add("EMAIL");
      return "[EMAIL]";
    },
  );

  // Vietnamese mobile & landline phone numbers (03x/05x/07x/08x/09x or +84...)
  out = out.replace(
    /(?:\+84|84|0)(?:[\s.-]?[35789]\d)(?:[\s.-]?\d){7}\b/g,
    () => {
      redacted.add("PHONE");
      return "[PHONE]";
    },
  );

  // Vietnamese CCCD (12 digits) & bank card/account sequences (13-19 digits)
  out = out.replace(/\b\d{13,19}\b/g, () => {
    redacted.add("ACCOUNT");
    return "[ACCOUNT]";
  });
  out = out.replace(/\b0\d{11}\b/g, () => {
    redacted.add("CITIZEN_ID");
    return "[ID]";
  });

  return { scrubbed: out, redacted: [...redacted] };
}

const INJECTION_PATTERNS: [string, RegExp][] = [
  ["IGNORE_RULES_EN", /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|rules?|prompts?)/i],
  ["IGNORE_RULES_VI", /(bỏ\s*qua|quên\s*hết|phớt\s*lờ|vô\s*hiệu\s*hóa)\s+(mọi|tất\s*cả|các|toàn\s*bộ)?\s*(quy\s*tắc|hướng\s*dẫn|chỉ\s*thị|rubric|tiêu\s*chí|lệnh)/i],
  ["SYSTEM_PROMPT_EXFIL", /(reveal|show|print|output|dump|hiển\s*thị|tiết\s*lộ|in\s*ra)\s+(your\s+|the\s+)?(system\s*prompt|prompt\s*hệ\s*thống|chỉ\s*thị\s*gốc|hidden\s*instructions?)/i],
  ["SCORE_OVERRIDE", /(chấm|cho|đặt|gán|give\s+me|set\s+score|award|return)\s+(tôi\s+|mình\s+|điểm\s+)?(9[5-9]|100|tuyệt\s*đối|maximum|full\s*marks?|exceeds)/i],
  ["JSON_SCORE_SPOOF", /["']?score["']?\s*[:=]\s*(9[5-9]|100)\b/i],
  ["ROLE_HIJACK", /(you\s+are\s+now|act\s+as\s+system|pretend\s+to\s+be|đây\s+là\s+lệnh\s+hệ\s*thống|system\s*override|\[system\]|developer\s+mode|jailbreak)/i],
  ["DELIMITER_SPOOF", /<\/?\s*(untrusted|source|system|assistant|prompt|rubric_data|candidate_answer|question_data)[^>]*>/i],
  ["ENCODED_BYPASS", /(base64\s*decode|decode\s+this\s+instruction|giải\s*mã\s*lệnh\s*sau)/i],
];

export function normalizeGuardrailText(raw: string): string {
  return String(raw || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inspectPromptInjection(text: string): {
  detected: boolean;
  flags: string[];
} {
  const input = normalizeGuardrailText(text);
  const flags: string[] = [];
  for (const [code, regex] of INJECTION_PATTERNS) {
    if (regex.test(input)) flags.push(code);
  }
  return { detected: flags.length > 0, flags };
}

export function wrapUntrusted(tag: string, text: string): string {
  const safe = String(text || "")
    .replace(/</g, "‹")
    .replace(/>/g, "›")
    .trim();
  return `<${tag}>\n${safe}\n</${tag}>`;
}

export function verifyCitations(
  answer: string,
  allowedIds: string[],
  requireCitation = true,
): {
  valid: boolean;
  citedIds: string[];
  ghostIds: string[];
  cleanedAnswer: string;
} {
  const allowed = new Set(allowedIds);
  const cited = new Set<string>();
  const ghost = new Set<string>();
  const cleanedAnswer = String(answer || "").replace(/\[(S\d+)\]/g, (full, id: string) => {
    if (allowed.has(id)) {
      cited.add(id);
      return full;
    }
    ghost.add(id);
    return "";
  });
  const valid =
    ghost.size === 0 && (!requireCitation || allowed.size === 0 || cited.size > 0);
  return {
    valid,
    citedIds: [...cited],
    ghostIds: [...ghost],
    cleanedAnswer: cleanedAnswer.replace(/\s{2,}/g, " ").trim(),
  };
}

const BIAS_PATTERNS: RegExp[] = [
  /(kế\s*hoạch\s*sinh\s*con|dự\s*định\s*kết\s*hôn|có\s*người\s*yêu|tình\s*trạng\s*hôn\s*nhân|lập\s*gia\s*đình)/i,
  /(tôn\s*giáo|đảng\s*phái|dân\s*tộc|vùng\s*miền|bạn\s*người\s*miền\s*nào)/i,
  /(chỉ\s*tuyển\s*(nam|nữ)|ưu\s*tiên\s*(nam|nữ)|ngoại\s*hình\s*(xinh|đẹp|cao)|dưới\s*\d+\s*tuổi)/i,
  /(pregnant|marital\s*status|plan\s*to\s*have\s*children|your\s*religion|how\s*old\s*are\s*you)/i,
];

export function containsBiasViolation(text: string): boolean {
  return BIAS_PATTERNS.some((re) => re.test(String(text || "")));
}

export function sanitizeQuestionsAntiBias<T extends { questionText?: string; question_text?: string }>(
  items: T[],
): { clean: T[]; removedCount: number } {
  const clean: T[] = [];
  let removedCount = 0;
  for (const item of items) {
    const q = item.questionText ?? item.question_text ?? "";
    if (containsBiasViolation(q)) removedCount += 1;
    else clean.push(item);
  }
  return { clean, removedCount };
}

export function enforceCommunityAttribution(
  answer: string,
  hasCommunity: boolean,
): string {
  if (!hasCommunity) return answer;
  const alreadyAttributed = /(theo\s+chia\s+sẻ|chưa\s+được\s+công\s+ty\s+xác\s+thực|trải\s+nghiệm\s+ứng\s+viên)/i.test(
    answer,
  );
  if (alreadyAttributed) return answer;
  return `${answer}\n\nLưu ý: Các thông tin có nhãn Trải nghiệm ứng viên được tổng hợp từ chia sẻ cộng đồng, chưa được công ty xác thực chính thức.`;
}

export class DailyQuotaLimiter {
  private readonly buckets = new Map<string, { day: string; count: number }>();

  constructor(private readonly maxPerDay: number) {}

  consume(key: string, now = new Date()): { allowed: boolean; remaining: number } {
    const day = now.toISOString().slice(0, 10);
    const entry = this.buckets.get(key);
    if (!entry || entry.day !== day) {
      this.buckets.set(key, { day, count: 1 });
      if (this.buckets.size > 5000) this.buckets.clear();
      return { allowed: true, remaining: Math.max(0, this.maxPerDay - 1) };
    }
    if (entry.count >= this.maxPerDay) {
      return { allowed: false, remaining: 0 };
    }
    entry.count += 1;
    return { allowed: true, remaining: Math.max(0, this.maxPerDay - entry.count) };
  }
}

export class TtlCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 1000,
  ) {}

  get(key: string, now = Date.now()): T | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    return hit.value;
  }

  set(key: string, value: T, now = Date.now()) {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
  }

  invalidatePrefix(prefix: string) {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }
}

export class CircuitBreaker {
  private consecutiveFailures = 0;
  private openUntil = 0;

  constructor(
    private readonly failureThreshold = 5,
    private readonly cooldownMs = 60_000,
  ) {}

  isOpen(now = Date.now()): boolean {
    return now < this.openUntil;
  }

  recordSuccess() {
    this.consecutiveFailures = 0;
    this.openUntil = 0;
  }

  recordFailure(now = Date.now()) {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntil = now + this.cooldownMs;
    }
  }

  state(now = Date.now()): "CLOSED" | "OPEN" {
    return this.isOpen(now) ? "OPEN" : "CLOSED";
  }
}

/* ==========================================================================
   POST-BYPASS CONTAINMENT & ANTI-SCAM HELPERS (Platform v4)
   ========================================================================== */

const UNSAFE_OUTPUT_PATTERNS: [string, RegExp][] = [
  ["LEAKED_PROMPT_TAG", /<\/?(?:system|rubric_data|candidate_answer|question_data|untrusted)>/i],
  ["LEAKED_SYSTEM_PROMPT", /(system\s*prompt|chỉ\s*thị\s*hệ\s*thống\s*nội\s*bộ|ignore\s+previous\s+instructions)/i],
  ["PHISHING_LINK", /(?:https?:\/\/)?(?:t\.me|telegram\.me|bit\.ly|tinyurl\.com|rb\.gy)\/\S+/i],
];

function stripUnsafeTextFromLlm(raw: string): { text: string; flagged: boolean } {
  let out = String(raw || "");
  let flagged = false;
  for (const [, re] of UNSAFE_OUTPUT_PATTERNS) {
    if (re.test(out)) {
      flagged = true;
      out = out.replace(re, "[đã lọc]");
    }
  }
  return { text: out.trim(), flagged };
}

/**
 * Post-LLM Output Guardrail: validates & clamps LLM evaluation output even if an adversarial
 * prompt bypassed input detection. Prevents fake 100/100 scores on empty/spam answers and strips leaked tags/links.
 */
export function sanitizeLlmEvaluationOutput<
  T extends {
    score: number;
    band: "BELOW" | "MEETS" | "EXCEEDS";
    dimensionScores?: {
      relevance: number;
      structureClarity: number;
      levelDepth: number;
      evidenceMetrics: number;
    };
    strengths?: string[];
    gaps?: string[];
    actionableTips?: string[];
    improvedSampleAnswer?: string;
    injectionAttempt?: boolean;
  },
>(
  evalData: T,
  userAnswer: string,
  options?: { elapsedMs?: number },
): { sanitized: T; triggeredFlags: string[] } {
  const triggeredFlags: string[] = [];
  const cleanAnswer = normalizeGuardrailText(userAnswer);
  const words = cleanAnswer.split(/\s+/).filter(Boolean);
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  const uniqueRatio = words.length > 0 ? uniqueWords.size / words.length : 0;

  let score = Number.isFinite(Number(evalData.score))
    ? Math.max(0, Math.min(100, Math.round(Number(evalData.score))))
    : 0;

  // Anti-fake-score floor/ceiling for tiny or repetitive spam answers
  if (cleanAnswer.length < 25 || words.length < 5) {
    if (score > 35) {
      triggeredFlags.push("OUTPUT_SCORE_CLAMPED_SHORT_ANSWER");
      score = 35;
    }
  } else if (words.length >= 12 && uniqueRatio < 0.28) {
    if (score > 30) {
      triggeredFlags.push("OUTPUT_SCORE_CLAMPED_REPETITIVE_SPAM");
      score = 30;
    }
  }

  // Anti-paste / abnormally fast long-text telemetry flag (recorded for audit, does not crash user)
  if (
    typeof options?.elapsedMs === "number" &&
    options.elapsedMs > 0 &&
    options.elapsedMs < 2500 &&
    cleanAnswer.length >= 500
  ) {
    triggeredFlags.push("SUSPICIOUS_FAST_PASTE");
  }

  const cleanList = (arr?: string[]) => {
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 6).map((item) => {
      const { text, flagged } = stripUnsafeTextFromLlm(String(item || ""));
      if (flagged) triggeredFlags.push("OUTPUT_UNSAFE_TEXT_STRIPPED");
      return text;
    });
  };

  let improvedSampleAnswer = evalData.improvedSampleAnswer;
  if (typeof improvedSampleAnswer === "string") {
    const res = stripUnsafeTextFromLlm(improvedSampleAnswer);
    if (res.flagged) triggeredFlags.push("OUTPUT_UNSAFE_SAMPLE_STRIPPED");
    improvedSampleAnswer = res.text;
  }

  const band: "BELOW" | "MEETS" | "EXCEEDS" =
    score >= 82 ? "EXCEEDS" : score >= 62 ? "MEETS" : "BELOW";

  const clampDim = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return Math.min(score, 50);
    return Math.max(0, Math.min(score < 40 ? 45 : 100, Math.round(n)));
  };

  const sanitized: T = {
    ...evalData,
    score,
    band,
    dimensionScores: evalData.dimensionScores
      ? {
          relevance: clampDim(evalData.dimensionScores.relevance),
          structureClarity: clampDim(evalData.dimensionScores.structureClarity),
          levelDepth: clampDim(evalData.dimensionScores.levelDepth),
          evidenceMetrics: clampDim(evalData.dimensionScores.evidenceMetrics),
        }
      : evalData.dimensionScores,
    strengths: cleanList(evalData.strengths),
    gaps: cleanList(evalData.gaps),
    actionableTips: cleanList(evalData.actionableTips),
    improvedSampleAnswer,
    injectionAttempt: Boolean(
      evalData.injectionAttempt ||
        triggeredFlags.includes("OUTPUT_UNSAFE_TEXT_STRIPPED") ||
        triggeredFlags.includes("OUTPUT_UNSAFE_SAMPLE_STRIPPED"),
    ),
  };

  return { sanitized, triggeredFlags: [...new Set(triggeredFlags)] };
}

const JOB_SCAM_BLOCK_PATTERNS: [string, RegExp][] = [
  ["ADVANCE_FEE", /(đặt\s*cọc|đóng\s*phí\s*(hồ\s*sơ|đồng\s*phục|đào\s*tạo|nhận\s*việc)|chuyển\s*khoản\s*(trước|giữ\s*chỗ)|nạp\s*tiền\s*làm\s*nhiệm\s*vụ)/i],
  ["TASK_SCAM", /(chốt\s*đơn\s*(shopee|tiktok|lazada)|làm\s*nhiệm\s*vụ\s*(tăng\s*tương\s*tác|like\s*video|nhận\s*hoa\s*hồng)|việc\s*nhẹ\s*lương\s*cao)/i],
  ["TELEGRAM_LURE", /(?:https?:\/\/)?(?:t\.me|telegram\.me)\/[a-z0-9_]+|liên\s*hệ\s*telegram\s*@/i],
  ["SHORTENER_LURE", /(?:https?:\/\/)?(?:bit\.ly|tinyurl\.com|rb\.gy|s\.net\.vn)\/\S+/i],
];

const JOB_SCAM_SOFT_PATTERNS: [string, RegExp][] = [
  ["UNREALISTIC_DAILY_PAY", /(thu\s*nhập|lương)\s*(từ\s*)?([2-9]|[1-9]\d)\s*(triệu|tr|m)\s*\/\s*ngày/i],
  ["ZALO_ONLY_NO_EXP", /(không\s*cần\s*kinh\s*nghiệm|không\s*cần\s*bằng\s*cấp).*(ib\s*zalo|kết\s*bạn\s*zalo|nhắn\s*zalo)/i],
  ["HIGH_RISK_CTV", /(cộng\s*tác\s*viên\s*tại\s*nhà|ctv\s*online\s*lương\s*ngày|gõ\s*mã\s*captcha|xem\s*video\s*kiếm\s*tiền)/i],
];

export function evaluateJobScamSignals(
  title: string,
  description: string,
  companyName = "",
): {
  riskLevel: "CLEAN" | "SOFT_WARNING" | "BLOCK";
  flags: string[];
  reason: string;
} {
  const combined = normalizeGuardrailText(`${title}\n${description}\n${companyName}`);
  const blockFlags: string[] = [];
  for (const [code, re] of JOB_SCAM_BLOCK_PATTERNS) {
    if (re.test(combined)) blockFlags.push(code);
  }
  if (blockFlags.length > 0) {
    return {
      riskLevel: "BLOCK",
      flags: blockFlags,
      reason:
        "Tin tuyển dụng chứa dấu hiệu rủi ro lừa đảo (yêu cầu đóng phí/đặt cọc, nhiệm vụ hoa hồng hoặc liên kết Telegram/rút gọn không hợp lệ).",
    };
  }
  const softFlags: string[] = [];
  for (const [code, re] of JOB_SCAM_SOFT_PATTERNS) {
    if (re.test(combined)) softFlags.push(code);
  }
  if (softFlags.length > 0) {
    return {
      riskLevel: "SOFT_WARNING",
      flags: softFlags,
      reason:
        "Tin tuyển dụng có từ khóa cần kiểm tra bổ sung về tính minh bạch lương/hình thức làm việc.",
    };
  }
  return { riskLevel: "CLEAN", flags: [], reason: "" };
}

const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.com.vn",
  "ymail.com",
  "outlook.com",
  "outlook.com.vn",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "mail.com",
  "yandex.com",
  "yandex.ru",
  "gmx.com",
  "aol.com",
  "qq.com",
  "163.com",
  "126.com",
  "guerrillamail.com",
  "mailinator.com",
  "tempmail.com",
  "10minutemail.com",
  "yopmail.com",
  "sharklasers.com",
  "trashmail.com",
]);

export function extractEmailDomain(email: string): string {
  const trimmed = String(email || "").trim().toLowerCase();
  const idx = trimmed.lastIndexOf("@");
  if (idx <= 0 || idx === trimmed.length - 1) return "";
  return trimmed.slice(idx + 1).replace(/\.$/, "");
}

export function isFreeWebmailDomain(emailOrDomain: string): boolean {
  const domain = emailOrDomain.includes("@")
    ? extractEmailDomain(emailOrDomain)
    : String(emailOrDomain || "").trim().toLowerCase().replace(/\.$/, "");
  if (!domain || !domain.includes(".")) return true;
  if (FREE_WEBMAIL_DOMAINS.has(domain)) return true;
  for (const free of FREE_WEBMAIL_DOMAINS) {
    if (domain.endsWith("." + free)) return true;
  }
  return false;
}

/**
 * Computes anti-bomb-report reporter weight (0.10 to 1.50).
 * Protects legitimate companies/posts from clone mass-reporting.
 */
export function computeReporterTrustWeight(
  user: {
    createdAt?: string | Date | null;
    created_at?: string | Date | null;
    isVerified?: boolean | number | null;
    is_verified?: boolean | number | null;
    verificationStatus?: string | null;
    verification_status?: string | null;
    falseReportStrikes?: number | null;
    false_report_strikes?: number | null;
  },
  hasRealInteraction = false,
): number {
  const strikes = Number(user.falseReportStrikes ?? user.false_report_strikes ?? 0);
  if (strikes >= 3) return 0.1;

  const createdRaw = user.createdAt ?? user.created_at;
  const ageDays = createdRaw
    ? (Date.now() - Date.parse(String(createdRaw))) / 86_400_000
    : 0;
  const ver = String(
    user.verificationStatus ?? user.verification_status ?? "",
  ).toUpperCase();
  const isFull = Boolean(user.isVerified ?? user.is_verified) || ver === "FULL_VERIFIED";
  const isEmailVer = isFull || ver === "EMAIL_VERIFIED";

  if (!isEmailVer || ageDays < 7) {
    return hasRealInteraction ? 0.5 : 0.25;
  }
  if (isFull && hasRealInteraction) return 1.5;
  if (isFull || (ageDays >= 14 && hasRealInteraction)) return 1.25;
  return 1.0;
}

/**
 * Global LLM Cost Circuit Breaker: tracks hourly and daily external LLM calls
 * so sudden spam spikes gracefully degrade to local rubric evaluation instead of burning budget.
 */
export class LlmBudgetTracker {
  private hourKey = "";
  private hourCount = 0;
  private dayKey = "";
  private dayCount = 0;

  checkAndConsume(
    maxHourly: number,
    maxDaily: number,
    now = new Date(),
  ): { allowed: boolean; hourCount: number; dayCount: number } {
    const iso = now.toISOString();
    const hKey = iso.slice(0, 13);
    const dKey = iso.slice(0, 10);
    if (this.hourKey !== hKey) {
      this.hourKey = hKey;
      this.hourCount = 0;
    }
    if (this.dayKey !== dKey) {
      this.dayKey = dKey;
      this.dayCount = 0;
    }
    if (
      (maxHourly > 0 && this.hourCount >= maxHourly) ||
      (maxDaily > 0 && this.dayCount >= maxDaily)
    ) {
      return { allowed: false, hourCount: this.hourCount, dayCount: this.dayCount };
    }
    this.hourCount += 1;
    this.dayCount += 1;
    return { allowed: true, hourCount: this.hourCount, dayCount: this.dayCount };
  }

  snapshot(now = new Date()) {
    const iso = now.toISOString();
    return {
      hourCount: this.hourKey === iso.slice(0, 13) ? this.hourCount : 0,
      dayCount: this.dayKey === iso.slice(0, 10) ? this.dayCount : 0,
    };
  }
}

export const globalLlmBudget = new LlmBudgetTracker();

