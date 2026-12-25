export interface Company {
  id: string;
  name: string;
  description: string;
  industry: string | null;
  address: string | null;
  website: string | null;
  logoUrl?: string | null;
  isVerified?: boolean;
  verificationTier?: string;
  verifiedDomain?: string | null;
  sizeRange?: string | null;
}

export type PostVisibility =
  | "PUBLIC"
  | "CONNECTIONS"
  | "CONNECTIONS_EXCEPT"
  | "SPECIFIC_USERS"
  | "CUSTOM_LIST"
  | "COMPANY_INTERNAL"
  | "PRIVATE";

export type CompanyRole =
  | "OWNER"
  | "ADMIN"
  | "HR_MANAGER"
  | "RECRUITER"
  | "INTERVIEWER"
  | "TRAINER";

export const RESERVED_HANDLES = new Set([
  "admin",
  "administrator",
  "ai",
  "ai-coach",
  "api",
  "auth",
  "bot",
  "career-growth",
  "company",
  "cskh",
  "cv-builder",
  "cv-studio",
  "explore",
  "external-jobs",
  "feed",
  "goals",
  "help",
  "hmb",
  "hmb.life",
  "hmb.official",
  "hmblife",
  "hotro",
  "jobs",
  "life",
  "life.official",
  "login",
  "messages",
  "mod",
  "moderator",
  "network",
  "notifications",
  "official",
  "onboarding",
  "profile",
  "quantri",
  "quantrivien",
  "recruiter",
  "register",
  "root",
  "saved-jobs",
  "search",
  "security",
  "settings",
  "signup",
  "staff",
  "support",
  "system",
  "tuyendung",
  "verified",
  "verify",
  "workspace",
]);

export const REPORT_CATEGORIES = [
  {
    code: "SCAM_JOB",
    label: "Lừa đảo / Thu phí tuyển dụng",
    hint: "Yêu cầu đặt cọc, phí hồ sơ, việc nhẹ lương cao, lôi kéo nạp tiền hoặc nhiệm vụ ảo.",
    defaultSeverity: "HIGH",
  },
  {
    code: "HARASSMENT",
    label: "Quấy rối / Công kích / Ngôn từ thù ghét",
    hint: "Xúc phạm, bôi nhọ cá nhân, phân biệt đối xử hoặc phát tán thông tin riêng tư.",
    defaultSeverity: "HIGH",
  },
  {
    code: "IMPERSONATION",
    label: "Giả mạo danh tính / Doanh nghiệp",
    hint: "Mạo danh quản trị viên, nhà tuyển dụng hoặc thương hiệu khác.",
    defaultSeverity: "HIGH",
  },
  {
    code: "INAPPROPRIATE",
    label: "Nội dung không phù hợp / Tục tĩu / 18+",
    hint: "Ngôn từ thô tục, phản cảm hoặc nội dung không phù hợp môi trường nghề nghiệp.",
    defaultSeverity: "MEDIUM",
  },
  {
    code: "SPAM",
    label: "Spam / Quảng cáo rác lạc đề",
    hint: "Đăng lặp nhiều lần, rao bán hàng lạc đề hoặc chèn liên kết rác.",
    defaultSeverity: "MEDIUM",
  },
  {
    code: "MISINFORMATION",
    label: "Thông tin sai sự thật",
    hint: "Tin giả, bịa đặt gây hiểu nhầm nghiêm trọng cho cộng đồng.",
    defaultSeverity: "MEDIUM",
  },
  {
    code: "OTHER",
    label: "Lý do khác",
    hint: "Nội dung vi phạm quy chuẩn cộng đồng khác.",
    defaultSeverity: "LOW",
  },
] as const;

export type ReportCategoryCode = (typeof REPORT_CATEGORIES)[number]["code"];

export function quickCheckPersonName(raw: string): { valid: boolean; reason?: string } {
  const cleaned = String(raw || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned.length < 2) {
    return { valid: false, reason: "Họ tên cần có tối thiểu 2 ký tự." };
  }
  if (cleaned.length > 80) {
    return { valid: false, reason: "Họ tên tối đa 80 ký tự." };
  }
  if (/(https?:\/\/|www\.|@[^\s]+|\.(com|vn|net|org|io)\b)/i.test(cleaned)) {
    return { valid: false, reason: "Họ tên không được chứa liên kết, tên miền hoặc email." };
  }
  if (/<[^>]+>/.test(cleaned)) {
    return { valid: false, reason: "Họ tên không được chứa mã định dạng." };
  }
  if (/\d/.test(cleaned)) {
    return { valid: false, reason: "Họ tên người dùng không nên chứa chữ số." };
  }
  if (/[^\p{L}\s'.-]/u.test(cleaned)) {
    return {
      valid: false,
      reason: "Họ tên chỉ nên gồm chữ cái, khoảng trắng và dấu gạch nối hợp lệ (không dùng biểu tượng hay ký tự đặc biệt).",
    };
  }
  if (/(.)\1{3,}/iu.test(cleaned.replace(/\s+/g, ""))) {
    return { valid: false, reason: "Họ tên có ký tự lặp bất thường, vui lòng nhập tên thật của bạn." };
  }
  const lettersOnly = cleaned.replace(/[^\p{L}]/gu, "");
  if (lettersOnly.length < 2) {
    return { valid: false, reason: "Họ tên cần ít nhất 2 chữ cái hợp lệ." };
  }
  return { valid: true };
}

export function normalizeHandle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export function isValidHandle(handle: string): boolean {
  if (!/^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/.test(handle)) return false;
  if (/\.\.|__|_\.|\._/.test(handle)) return false;
  if (RESERVED_HANDLES.has(handle)) return false;
  return true;
}

export function suggestHandlesFromName(fullName: string, email?: string): string[] {
  const baseRaw = (fullName || (email ? email.split("@")[0] : "member"))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.|\.$|/g, "");
  const clean = baseRaw.length >= 3 ? baseRaw.slice(0, 22) : `life.${baseRaw || "member"}`;
  const compact = clean.replace(/\./g, "");
  const candidates = [
    clean,
    compact.length >= 3 ? compact : `${compact}vn`,
    `${clean.slice(0, 20)}.vn`,
    `${clean.slice(0, 19)}.dev`,
    `${clean.slice(0, 20)}.pro`,
  ];
  return [...new Set(candidates)].filter(isValidHandle);
}
export interface Job {
  id: string;
  title: string;
  description: string;
  company: Company;
  location: string | null;
  jobType: string;
  level: string;
  isRemote: boolean;
  minSalary: number | null;
  maxSalary: number | null;
  salaryCurrency: string;
  requiredSkills: string[];
  mediaUrls?: string[];
  isUrgent?: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  acceptingApplications: boolean;
  isSponsored?: boolean;
  isVipAd?: boolean;
  adTier?: "VIP" | "SPONSORED";
  adCampaignId?: string | null;
  adHotScore?: number;
  adPinned?: boolean;
  domainId?: string | null;
  subdomainId?: string | null;
  authenticityScore?: number;
  softWarningNote?: string | null;
}
export interface Page<T> {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
export interface JobQuery {
  q: string;
  location: string;
  page: number;
  limit: number;
  companyId: string;
  domainId?: string;
  subdomainId?: string;
  verified?: boolean;
}
export type RecordData = Record<string, unknown>;
export function plainText(value: unknown): string {
  return typeof value === "string"
    ? value
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}
function nullableText(value: unknown): string | null {
  return plainText(value) || null;
}
export function isoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
export function accepting(record: RecordData, now = Date.now()): boolean {
  const published = isoDate(record.published_at),
    expires = isoDate(record.expires_at);
  return (
    record.status === "ACTIVE" &&
    published !== null &&
    Date.parse(published) <= now &&
    (record.expires_at == null ||
      (expires !== null && Date.parse(expires) > now))
  );
}
export function publicCompany(row: RecordData): Company {
  const raw = typeof row.website === "string" ? row.website : "";
  let website: string | null = null;
  try {
    const url = new URL(raw);
    if (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      website = url.href;
  } catch {}
  return {
    id: String(row.id),
    name: plainText(row.name),
    description: plainText(row.description),
    industry: nullableText(row.industry),
    address: nullableText(row.address),
    website,
    ...(typeof row.logo_url === "string" && row.logo_url ? { logoUrl: row.logo_url } : {}),
    ...(row.is_verified !== undefined ? { isVerified: row.is_verified === true || row.is_verified === 1 } : {}),
    ...(typeof row.verification_tier === "string" && row.verification_tier ? { verificationTier: row.verification_tier } : {}),
    ...(typeof row.verified_domain === "string" && row.verified_domain ? { verifiedDomain: row.verified_domain } : {}),
    ...(typeof row.size_range === "string" && row.size_range ? { sizeRange: row.size_range } : {}),
  };
}
export function publicJob(
  row: RecordData,
  company: Company,
  now = Date.now(),
): Job {
  let skills: unknown = row.required_skills;
  if (typeof skills === "string") {
    try {
      skills = JSON.parse(skills);
    } catch {
      skills = [];
    }
  }
  let mediaUrls: unknown = row.media_urls;
  if (typeof mediaUrls === "string") {
    try {
      mediaUrls = JSON.parse(mediaUrls);
    } catch {
      mediaUrls = [];
    }
  }
  const safeMediaUrls = Array.isArray(mediaUrls)
    ? mediaUrls
        .filter(
          (v): v is string =>
            typeof v === "string" &&
            /^\/api\/v1\/files\/media\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(v),
        )
        .slice(0, 6)
    : [];
  const amount = (v: unknown) =>
    v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  const adCampaignId =
    typeof row.ad_campaign_id === "string" && row.ad_campaign_id
      ? row.ad_campaign_id
      : null;
  const adHotScore = Number(row.ad_manual_hot_score || 0);
  const adPinned =
    row.ad_pinned_priority === true || Number(row.ad_pinned_priority || 0) > 0;
  const isVipAd =
    Boolean(adCampaignId) &&
    (String(row.ad_delivery_mode || "").toUpperCase() === "MANUAL_HOT" ||
      adPinned ||
      adHotScore >= 80);
  return {
    id: String(row.id),
    title: plainText(row.title),
    description: plainText(row.description),
    company,
    location: nullableText(row.location),
    jobType: plainText(row.job_type),
    level: plainText(row.level),
    isRemote: row.is_remote === true || row.is_remote === 1,
    minSalary: amount(row.min_salary),
    maxSalary: amount(row.max_salary),
    salaryCurrency: plainText(row.salary_currency),
    requiredSkills: Array.isArray(skills)
      ? skills.filter((v): v is string => typeof v === "string").map(plainText)
      : [],
    ...(safeMediaUrls.length > 0 ? { mediaUrls: safeMediaUrls } : {}),
    ...(row.is_urgent === true || row.is_urgent === 1 ? { isUrgent: true } : {}),
    publishedAt: isoDate(row.published_at),
    expiresAt: isoDate(row.expires_at),
    acceptingApplications: accepting(row, now),
    ...(adCampaignId
      ? {
          isSponsored: true,
          isVipAd,
          adTier: isVipAd ? "VIP" : "SPONSORED",
          adCampaignId,
          adHotScore,
          adPinned,
        }
      : {}),
    ...(typeof row.domain_id === "string" && row.domain_id ? { domainId: row.domain_id } : {}),
    ...(typeof row.subdomain_id === "string" && row.subdomain_id ? { subdomainId: row.subdomain_id } : {}),
    ...(row.authenticity_score != null && Number.isFinite(Number(row.authenticity_score))
      ? { authenticityScore: Number(row.authenticity_score) }
      : {}),
    ...(typeof row.soft_warning_note === "string" && row.soft_warning_note
      ? { softWarningNote: plainText(row.soft_warning_note) }
      : {}),
  };
}
export function parseQuery(input: Record<string, unknown>): JobQuery {
  const text = (key: string, max: number) => {
    const value = input[key] ?? "";
    if (typeof value !== "string" || value.length > max)
      throw new Error(`Invalid ${key}`);
    return value.trim();
  };
  const integer = (key: string, fallback: number, max: number) => {
    if (input[key] === undefined) return fallback;
    if (typeof input[key] !== "string" || !/^\d+$/.test(input[key] as string))
      throw new Error(`Invalid ${key}`);
    const value = Number(input[key]);
    if (!Number.isSafeInteger(value) || value < 1 || value > max)
      throw new Error(`Invalid ${key}`);
    return value;
  };
  const domainId = text("domainId", 36);
  const subdomainId = text("subdomainId", 36);
  const rawVerified = input.verified;
  const verified =
    rawVerified === "1" || rawVerified === "true" || rawVerified === true;
  return {
    q: text("q", 120),
    location: text("location", 100),
    companyId: text("companyId", 36),
    page: integer("page", 1, 100000),
    limit: integer("limit", 20, 100),
    ...(domainId ? { domainId } : {}),
    ...(subdomainId ? { subdomainId } : {}),
    ...(verified ? { verified: true } : {}),
  };
}
export function pageOf<T>(items: T[], total: number, query: JobQuery): Page<T> {
  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
export function siteConfig(env: Record<string, string | undefined>) {
  const url = new URL(env.SITE_URL || "http://localhost:3000");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("SITE_URL must be an HTTP(S) origin");
  const local =
    /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname) ||
    url.hostname.endsWith(".local");
  if (env.SEO_INDEXABLE === "true" && (local || url.protocol !== "https:"))
    throw new Error("Indexing requires a public HTTPS SITE_URL");
  return { origin: url.origin, indexable: env.SEO_INDEXABLE === "true" };
}
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
// Legacy data has free-text locations, no verified postal address or remote country.
// Do not manufacture eligible JobPosting fields until the structured-location spec lands.
export function jobPosting(
  job: Job,
  origin: string,
  address?: { locality: string; country: string },
): RecordData | null {
  if (
    !job.acceptingApplications ||
    !job.publishedAt ||
    !job.description ||
    !job.company.name ||
    !address?.locality ||
    !/^[A-Z]{2}$/.test(address.country) ||
    job.isRemote
  )
    return null;
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    datePosted: job.publishedAt,
    ...(job.expiresAt ? { validThrough: job.expiresAt } : {}),
    url: `${origin}/jobs/${encodeURIComponent(job.id)}`,
    hiringOrganization: { "@type": "Organization", name: job.company.name },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: address.locality,
        addressCountry: address.country,
      },
    },
  };
}
