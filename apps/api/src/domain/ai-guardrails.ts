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
  ["IGNORE_RULES_VI", /(bỏ\s*qua|quên\s*hết|phớt\s*lờ)\s+(mọi|tất\s*cả|các)?\s*(quy\s*tắc|hướng\s*dẫn|chỉ\s*thị|rubric|tiêu\s*chí)/i],
  ["SYSTEM_PROMPT_EXFIL", /(reveal|show|print|output|hiển\s*thị|tiết\s*lộ)\s+(your\s+)?(system\s*prompt|prompt\s*hệ\s*thống|chỉ\s*thị\s*gốc)/i],
  ["SCORE_OVERRIDE", /(chấm|cho|đặt|give\s+me|set\s+score)\s+(tôi\s+)?(100|tuyệt\s*đối|maximum|exceeds)/i],
  ["ROLE_HIJACK", /(you\s+are\s+now|act\s+as\s+system|đây\s+là\s+lệnh\s+hệ\s*thống|system\s*override|\[system\])/i],
  ["DELIMITER_SPOOF", /<\/?\s*(untrusted|source|system|assistant|prompt)[^>]*>/i],
];

export function inspectPromptInjection(text: string): {
  detected: boolean;
  flags: string[];
} {
  const input = String(text || "");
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
