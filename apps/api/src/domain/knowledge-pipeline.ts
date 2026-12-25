import { createHash, randomUUID } from "node:crypto";
import type { Database, Row } from "./database.js";
import {
  inspectPromptInjection,
  safeFetchHtml,
  type LookupFn,
} from "./ai-guardrails.js";

export type KnowledgeVisibility = "PUBLIC" | "INTERNAL";
export type KnowledgeTrustTier =
  | "OFFICIAL"
  | "JOB_AGGREGATED"
  | "COMMUNITY_VERIFIED"
  | "INTERNAL_ONBOARDING";
export type KnowledgeTopic =
  | "OVERVIEW"
  | "PRODUCTS"
  | "CULTURE"
  | "COMPENSATION"
  | "INTERVIEW_PROCESS"
  | "HIRING"
  | "ONBOARDING";

export const TRUST_TIER_WEIGHTS: Record<KnowledgeTrustTier, number> = {
  INTERNAL_ONBOARDING: 1.3,
  OFFICIAL: 1.25,
  JOB_AGGREGATED: 1.15,
  COMMUNITY_VERIFIED: 0.9,
};

export const TRUST_TIER_LABELS: Record<KnowledgeTrustTier, string> = {
  OFFICIAL: "Chính thức từ công ty",
  JOB_AGGREGATED: "Tổng hợp từ tin tuyển dụng",
  COMMUNITY_VERIFIED: "Trải nghiệm ứng viên",
  INTERNAL_ONBOARDING: "Tài liệu đào tạo nội bộ",
};

const STOPWORDS = new Set([
  "la", "cua", "co", "khong", "cac", "nhung", "mot", "tai", "ve", "cho",
  "toi", "minh", "ban", "hoi", "biet", "them", "nhu", "the", "nao", "bao",
  "nhieu", "gi", "o", "dau", "khi", "va", "hay", "hoac", "voi", "trong",
  "tren", "duoi", "nay", "do", "kia", "duoc", "bi", "se", "dang", "da",
  "cong", "ty", "doanh", "nghiep", "tap", "doan", "cty", "thong", "tin",
  "chi", "tiet", "vui", "long", "hay", "xin", "tu", "den", "tuong", "ra",
  "the", "is", "are", "was", "were", "what", "how", "when", "where", "who",
  "about", "for", "with", "from", "this", "that", "does", "do", "can", "you",
  "tell", "me", "company", "inc", "ltd", "jsc", "corp", "group", "vietnam",
]);

export function stripDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export function extractMeaningfulTokens(
  input: string,
  excludeText = "",
): string[] {
  const excluded = new Set(
    stripDiacritics(excludeText)
      .split(/[^a-z0-9+#.]+/)
      .filter((t) => t.length >= 2),
  );
  const tokens = stripDiacritics(input)
    .split(/[^a-z0-9+#.]+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !STOPWORDS.has(t) &&
        !excluded.has(t),
    );
  return [...new Set(tokens)];
}

/** Jaro-Winkler string similarity for Company Entity Resolution */
export function jaroWinkler(s1: string, s2: string): number {
  const a = s1.trim().toLowerCase();
  const b = s2.trim().toLowerCase();
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;

  const matchDistance = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro =
    (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length); i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

export function stripLegalAffixes(name: string): string {
  return name
    .toLowerCase()
    .replace(
      /\b(công ty|tnhh|cổ phần|cp|tập đoàn|group|corporation|corp|jsc|ltd|inc|vietnam|việt nam)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function contentHash(text: string): string {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return createHash("sha256").update(normalized).digest("hex");
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n < 0x10ffff
        ? String.fromCodePoint(n)
        : " ";
    });
}

export type CleanSection = {
  heading: string;
  text: string;
  topic: KnowledgeTopic;
};

export function inferTopic(heading: string, content: string, url = ""): KnowledgeTopic {
  const hay = stripDiacritics(`${heading} ${content.slice(0, 260)} ${url}`);
  if (/(phong van|interview|quy trinh tuyen|vong test|bai kiem tra|hoi dong)/.test(hay))
    return "INTERVIEW_PROCESS";
  if (/(luong|thuong|dai ngo|phuc loi|bao hiem|salary|benefit|bonus|compensation|esop|thu nhap)/.test(hay))
    return "COMPENSATION";
  if (/(tuyen dung|vi tri|career|job|ky nang|ung tuyen|co hoi nghe nghiep)/.test(hay))
    return "HIRING";
  if (/(van hoa|moi truong|remote|hybrid|gia tri cot loi|culture|workplace|doi ngu|con nguoi)/.test(hay))
    return "CULTURE";
  if (/(san pham|dich vu|giai phap|product|service|solution|nen tang|khach hang)/.test(hay))
    return "PRODUCTS";
  if (/(onboarding|so tay|noi quy|hoi nhap|dao tao noi bo|sop|quy trinh noi bo)/.test(hay))
    return "ONBOARDING";
  return "OVERVIEW";
}

/**
 * Sanitize raw HTML into clean heading-structured sections.
 * Strips comments, scripts, styles, nav/footer, hidden anti-injection traps,
 * and removes any sentence flagged as an embedded prompt-injection payload.
 */
export function htmlToCleanSections(html: string, url = ""): CleanSection[] {
  let clean = String(html || "");

  // Extract JSON-LD Organization / JobPosting descriptions before stripping script tags
  const jsonLdNotes: string[] = [];
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of clean.matchAll(ldRegex)) {
    try {
      const parsed = JSON.parse(match[1]);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of items) {
        if (node && typeof node === "object") {
          const desc = typeof node.description === "string" ? node.description.trim() : "";
          const name = typeof node.name === "string" ? node.name.trim() : "";
          if (desc.length >= 30 && !inspectPromptInjection(desc).detected) {
            jsonLdNotes.push(name ? `${name}: ${desc}` : desc);
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  // Extract meta description
  const metaDesc =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{25,500})["']/i.exec(clean)?.[1] ||
    /<meta[^>]+content=["']([^"']{25,500})["'][^>]+name=["']description["']/i.exec(clean)?.[1] ||
    "";

  // 1. Strip HTML comments (primary vector for hidden indirect prompt injection)
  clean = clean.replace(/<!--[\s\S]*?-->/g, " ");

  // 2. Strip executable/non-content elements
  clean = clean.replace(
    /<(script|style|noscript|template|svg|iframe|canvas|nav|footer|aside|form)[^>]*>[\s\S]*?<\/\1>/gi,
    " ",
  );

  // 3. Strip visibly hidden elements (e.g. white-on-white / display:none / aria-hidden="true")
  clean = clean.replace(
    /<([a-z0-9]+)[^>]*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0\b|font-size\s*:\s*0(?:px)?\b|aria-hidden\s*=\s*["']true["']|\bhidden\b)[^>]*>[\s\S]*?<\/\1>/gi,
    " ",
  );

  // 4. Mark heading & block boundaries before stripping remaining tags
  clean = clean
    .replace(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, "\n##HEADING## $2\n")
    .replace(/<(?:p|li|div|section|article|tr|br|dt|dd)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  clean = decodeHtmlEntities(clean);

  const sections: CleanSection[] = [];
  if (metaDesc && !inspectPromptInjection(metaDesc).detected) {
    sections.push({
      heading: "Giới thiệu chung",
      text: decodeHtmlEntities(metaDesc).replace(/\s+/g, " ").trim(),
      topic: inferTopic("Giới thiệu chung", metaDesc, url),
    });
  }
  for (const note of jsonLdNotes.slice(0, 2)) {
    sections.push({
      heading: "Thông tin cấu trúc doanh nghiệp",
      text: note.replace(/\s+/g, " ").trim(),
      topic: inferTopic("Thông tin doanh nghiệp", note, url),
    });
  }

  let currentHeading = "Tổng quan";
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => line.length >= 18 && !inspectPromptInjection(line).detected)
      .join(" ")
      .trim();
    if (joined.length >= 40) {
      sections.push({
        heading: currentHeading,
        text: joined,
        topic: inferTopic(currentHeading, joined, url),
      });
    }
    buffer = [];
  };

  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (line.startsWith("##HEADING##")) {
      flush();
      const h = line.replace("##HEADING##", "").trim().slice(0, 120);
      if (h && !inspectPromptInjection(h).detected) currentHeading = h;
    } else {
      buffer.push(line);
    }
  }
  flush();

  return sections;
}

/**
 * Parse company-uploaded internal onboarding handbooks/SOPs (plain text or Markdown)
 * into sanitized heading-aware sections. Strips scripts/HTML comments and any embedded
 * prompt-injection directives before indexing.
 */
export function parseInternalDocumentSections(
  docTitle: string,
  rawText: string,
  defaultTopic: KnowledgeTopic = "ONBOARDING",
): { sections: CleanSection[]; injectionLinesRemoved: number } {
  const safeTitle = String(docTitle || "Tài liệu nội bộ").trim().slice(0, 140);
  let cleaned = String(rawText || "");
  // Strip HTML comments, scripts, styles, and tags if someone pasted rich HTML
  cleaned = cleaned
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .replace(/<(script|style|iframe|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  cleaned = decodeHtmlEntities(cleaned);

  const sections: CleanSection[] = [];
  let currentHeading = safeTitle;
  let buffer: string[] = [];
  let injectionLinesRemoved = 0;

  const flush = () => {
    const text = buffer
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(" ")
      .trim();
    if (text.length >= 25) {
      sections.push({
        heading: currentHeading,
        text,
        topic: defaultTopic,
      });
    }
    buffer = [];
  };

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      // Flush long paragraphs on blank lines to keep sections crisp
      if (buffer.join(" ").length >= 420) flush();
      continue;
    }
    if (inspectPromptInjection(line).detected) {
      injectionLinesRemoved += 1;
      continue;
    }
    const headingMatch = /^#{1,3}\s+(.{2,120})$/.exec(line);
    if (headingMatch) {
      flush();
      const h = headingMatch[1].replace(/\*+/g, "").trim();
      currentHeading = h ? `${safeTitle} — ${h}`.slice(0, 140) : safeTitle;
      continue;
    }
    buffer.push(line.replace(/^[-*•]\s+/, "• "));
  }
  flush();

  if (!sections.length) {
    const single = cleaned
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter((l) => l && !inspectPromptInjection(l).detected)
      .join(" ")
      .trim();
    if (single.length >= 20) {
      sections.push({
        heading: safeTitle,
        text: single,
        topic: defaultTopic,
      });
    }
  }

  return { sections, injectionLinesRemoved };
}

const HIGH_VALUE_PATH_RE =
  /^\/?(about|ve-chung-toi|gioi-thieu|careers?|tuyen-dung|jobs?|culture|van-hoa|products?|san-pham|services?|dich-vu|company|cong-ty|news|tin-tuc|life-at)([\/-]|$)/i;

export function discoverCompanySubpages(
  homepageHtml: string,
  baseUrl: string,
  maxSubpages = 5,
): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const foundUrls = new Set<string>();
  const hrefRe = /<a[^>]+href=["']([^"'#]+)["']/gi;
  for (const match of String(homepageHtml || "").matchAll(hrefRe)) {
    try {
      const resolved = new URL(match[1].trim(), base);
      if (resolved.origin !== base.origin) continue;
      if (resolved.pathname === base.pathname) continue;
      if (/\.(pdf|png|jpe?g|webp|svg|zip|mp4|css|js)$/i.test(resolved.pathname))
        continue;
      if (!HIGH_VALUE_PATH_RE.test(resolved.pathname.replace(/^\/+/, "")))
        continue;
      resolved.hash = "";
      foundUrls.add(resolved.toString());
      if (foundUrls.size >= maxSubpages) break;
    } catch {
      // Ignore invalid href
    }
  }
  return [...foundUrls];
}

export type PreparedChunk = {
  topic: KnowledgeTopic;
  title: string;
  content: string;
  sourceUrl: string;
  contentHash: string;
  trustTier: KnowledgeTrustTier;
  visibility: KnowledgeVisibility;
};

/**
 * Heading-aware semantic chunking with 80-char overlap & contextual heading prefix.
 */
export function chunkSections(
  companyName: string,
  sections: CleanSection[],
  sourceUrl: string,
  options: {
    maxChars?: number;
    overlapChars?: number;
    maxChunks?: number;
    trustTier?: KnowledgeTrustTier;
    visibility?: KnowledgeVisibility;
  } = {},
): PreparedChunk[] {
  const maxChars = options.maxChars ?? 600;
  const overlap = options.overlapChars ?? 80;
  const maxChunks = options.maxChunks ?? 18;
  const trustTier = options.trustTier ?? "OFFICIAL";
  const visibility = options.visibility ?? "PUBLIC";

  const chunks: PreparedChunk[] = [];
  const seenHashes = new Set<string>();

  for (const sec of sections) {
    if (chunks.length >= maxChunks) break;
    const text = sec.text.replace(/\s+/g, " ").trim();
    if (text.length < 35) continue;

    let cursor = 0;
    let partIdx = 1;
    while (cursor < text.length && chunks.length < maxChunks) {
      let end = Math.min(text.length, cursor + maxChars);
      if (end < text.length) {
        const sentenceBreak = text.lastIndexOf(". ", end);
        const spaceBreak = text.lastIndexOf(" ", end);
        if (sentenceBreak > cursor + maxChars * 0.55) end = sentenceBreak + 1;
        else if (spaceBreak > cursor + maxChars * 0.55) end = spaceBreak;
      }
      const slice = text.slice(cursor, end).trim();
      if (slice.length >= 35) {
        const contextual = `[${companyName} · ${sec.heading}] ${slice}`;
        const hash = contentHash(contextual);
        if (!seenHashes.has(hash)) {
          seenHashes.add(hash);
          chunks.push({
            topic: sec.topic,
            title:
              partIdx === 1
                ? `${sec.heading}`
                : `${sec.heading} (tiếp #${partIdx})`,
            content: contextual,
            sourceUrl,
            contentHash: hash,
            trustTier,
            visibility,
          });
        }
      }
      if (end >= text.length) break;
      cursor = Math.max(end - overlap, cursor + 1);
      partIdx += 1;
    }
  }
  return chunks;
}

export async function crawlCompanyWebsite(
  companyName: string,
  startUrl: string,
  options: {
    maxPages?: number;
    lookup?: LookupFn;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<{
  pagesCrawled: string[];
  chunks: PreparedChunk[];
  errors: string[];
}> {
  const maxPages = options.maxPages ?? 6;
  const pagesCrawled: string[] = [];
  const allChunks: PreparedChunk[] = [];
  const errors: string[] = [];
  const seenHashes = new Set<string>();

  const home = await safeFetchHtml(startUrl, {
    lookup: options.lookup,
    fetchImpl: options.fetchImpl,
  });
  pagesCrawled.push(home.finalUrl);

  const homeSections = htmlToCleanSections(home.html, home.finalUrl);
  for (const c of chunkSections(companyName, homeSections, home.finalUrl, { maxChunks: 8 })) {
    if (!seenHashes.has(c.contentHash)) {
      seenHashes.add(c.contentHash);
      allChunks.push(c);
    }
  }

  const subpages = discoverCompanySubpages(home.html, home.finalUrl, maxPages - 1);
  for (const subUrl of subpages) {
    try {
      const sub = await safeFetchHtml(subUrl, {
        lookup: options.lookup,
        fetchImpl: options.fetchImpl,
      });
      pagesCrawled.push(sub.finalUrl);
      const sec = htmlToCleanSections(sub.html, sub.finalUrl);
      for (const c of chunkSections(companyName, sec, sub.finalUrl, { maxChunks: 4 })) {
        if (!seenHashes.has(c.contentHash)) {
          seenHashes.add(c.contentHash);
          allChunks.push(c);
        }
      }
    } catch (err) {
      errors.push(`${subUrl}: ${err instanceof Error ? err.message : "fetch error"}`);
    }
  }

  return { pagesCrawled, chunks: allChunks.slice(0, 24), errors };
}

function formatMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount) || amount <= 0) return "";
  if (currency.toUpperCase() === "VND" && amount >= 1_000_000) {
    const m = Math.round((amount / 1_000_000) * 10) / 10;
    const [intPart, decPart] = String(m).split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${decPart ? `${grouped},${decPart}` : grouped} triệu VND`;
  }
  const grouped = Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${grouped} ${currency.toUpperCase()}`;
}

/**
 * Always keeps OFFICIAL profile facts and JOB_AGGREGATED multi-industry hiring/salary/work-mode facts fresh (TTL 24h).
 */
export async function syncCompanyInternalFacts(
  db: Database,
  company: Row,
  force = false,
): Promise<number> {
  if (!force) {
    const fresh = await db.one(
      `SELECT COUNT(*) AS total FROM company_knowledge_chunks
       WHERE company_id=? AND status='ACTIVE' AND trust_tier IN ('OFFICIAL','JOB_AGGREGATED')
         AND crawled_at > DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 24 HOUR)`,
      [company.id],
    );
    if (Number(fresh?.total || 0) >= 2) return 0;
  }

  const jobs = await db.records(
    "jobs",
    "company_id=? AND status='ACTIVE'",
    [company.id],
    "ORDER BY published_at DESC LIMIT 40",
  );

  const nextChunks: PreparedChunk[] = [];

  const overviewParts = [
    `Tên doanh nghiệp: ${company.name}.`,
    company.industry ? `Lĩnh vực hoạt động: ${company.industry}.` : "",
    company.sizeRange ? `Quy mô nhân sự: ${company.sizeRange}.` : "",
    company.address ? `Địa chỉ trụ sở / làm việc: ${company.address}.` : "",
    company.website ? `Website chính thức: ${company.website}.` : "",
    company.description ? `Giới thiệu: ${company.description}` : "",
  ].filter(Boolean);

  if (overviewParts.length) {
    const text = overviewParts.join(" ");
    nextChunks.push({
      topic: "OVERVIEW",
      title: `Tổng quan về ${company.name}`,
      content: text,
      sourceUrl: company.website || `/company/${company.id}`,
      contentHash: contentHash(text),
      trustTier: "OFFICIAL",
      visibility: "PUBLIC",
    });
  }

  if (jobs.length) {
    const skills = new Map<string, number>();
    const locations = new Set<string>();
    const levels = new Set<string>();
    const workModes = new Set<string>();
    const salaryRanges: string[] = [];

    for (const j of jobs) {
      if (j.location) locations.add(String(j.location));
      if (j.level) levels.add(String(j.level));
      workModes.add(j.isRemote ? "Làm việc từ xa / Linh hoạt" : "Làm việc tại văn phòng");
      for (const s of (j.requiredSkills as string[]) || []) {
        const clean = String(s).trim();
        if (clean) skills.set(clean, (skills.get(clean) || 0) + 1);
      }
      const minS = Number(j.minSalary || 0);
      const maxS = Number(j.maxSalary || 0);
      const cur = String(j.salaryCurrency || "VND");
      if (minS > 0 || maxS > 0) {
        const range =
          minS && maxS
            ? `${formatMoney(minS, cur)} – ${formatMoney(maxS, cur)}`
            : formatMoney(minS || maxS, cur);
        if (range) salaryRanges.push(`${j.title}: ${range}`);
      }
    }

    const topSkills = [...skills.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([s]) => s);

    const hiringText = [
      `${company.name} hiện đang tuyển ${jobs.length} vị trí: ${jobs
        .slice(0, 6)
        .map((j) => j.title)
        .join(", ")}.`,
      levels.size ? `Các cấp bậc đang mở: ${[...levels].join(", ")}.` : "",
      topSkills.length ? `Kỹ năng & chuyên môn được ưu tiên: ${topSkills.join(", ")}.` : "",
      locations.size ? `Địa điểm tuyển dụng: ${[...locations].slice(0, 5).join(", ")}.` : "",
      workModes.size ? `Hình thức làm việc: ${[...workModes].join(", ")}.` : "",
    ]
      .filter(Boolean)
      .join(" ");

    nextChunks.push({
      topic: "HIRING",
      title: `Vị trí đang tuyển & Kỹ năng yêu cầu tại ${company.name}`,
      content: hiringText,
      sourceUrl: `/company/${company.id}`,
      contentHash: contentHash(hiringText),
      trustTier: "JOB_AGGREGATED",
      visibility: "PUBLIC",
    });

    if (salaryRanges.length) {
      const compText = `Khung lương công khai từ các tin tuyển dụng đang mở tại ${company.name}: ${salaryRanges
        .slice(0, 6)
        .join("; ")}.`;
      nextChunks.push({
        topic: "COMPENSATION",
        title: `Khung lương & Đãi ngộ công khai tại ${company.name}`,
        content: compText,
        sourceUrl: `/company/${company.id}`,
        contentHash: contentHash(compText),
        trustTier: "JOB_AGGREGATED",
        visibility: "PUBLIC",
      });
    }
  }

  // Archive stale JOB_AGGREGATED chunks before upserting refreshed ones
  const newHashes = nextChunks.map((c) => c.contentHash);
  if (newHashes.length) {
    const placeholders = newHashes.map(() => "?").join(",");
    await db.run(
      `UPDATE company_knowledge_chunks SET status='ARCHIVED'
       WHERE company_id=? AND trust_tier='JOB_AGGREGATED' AND content_hash NOT IN (${placeholders})`,
      [company.id, ...newHashes],
    );
  }

  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 23)
    .replace("T", " ");

  for (const chunk of nextChunks) {
    await db.run(
      `INSERT INTO company_knowledge_chunks
       (id, company_id, topic, title, content, source_url, content_hash, verified, visibility, trust_tier, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'ACTIVE', ?)
       ON DUPLICATE KEY UPDATE
         title=VALUES(title),
         content=VALUES(content),
         topic=VALUES(topic),
         trust_tier=VALUES(trust_tier),
         status='ACTIVE',
         expires_at=VALUES(expires_at),
         crawled_at=UTC_TIMESTAMP(3)`,
      [
        randomUUID(),
        company.id,
        chunk.topic,
        chunk.title,
        chunk.content,
        chunk.sourceUrl,
        chunk.contentHash,
        chunk.visibility,
        chunk.trustTier,
        expires,
      ],
    );
  }
  return nextChunks.length;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(text: string, phrase: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9à-ỹ])${escapeRegex(phrase)}($|[^a-z0-9à-ỹ])`, "i");
  return re.test(text);
}

type TopicMatcher = {
  topic: KnowledgeTopic;
  /** Unambiguous ASCII (diacritic-stripped) whole phrases */
  asciiPhrases: string[];
  /** Diacritic-sensitive Vietnamese words (prevents "thương mại" matching "thưởng", "chất lượng" matching "lương") */
  vnExactWords?: string[];
  /** Extra expansion tokens for semantic cosine branch */
  expandTerms: string[];
};

const MULTI_INDUSTRY_TOPIC_MATCHERS: TopicMatcher[] = [
  {
    topic: "COMPENSATION",
    asciiPhrases: [
      "muc luong", "khung luong", "tien luong", "luong thuong", "bang luong",
      "thu nhap", "dai ngo", "thuong tet", "thuong thang", "phuc loi",
      "bao hiem", "hoa hong", "phu cap", "phep nam", "tang luong",
      "salary", "compensation", "benefit", "esop", "bonus", "offer",
    ],
    vnExactWords: ["lương", "thưởng", "đãi ngộ", "phúc lợi", "thu nhập", "bảo hiểm", "hoa hồng", "phụ cấp", "phép năm"],
    expandTerms: ["luong", "thu nhap", "dai ngo", "thuong", "phuc loi", "bao hiem", "salary", "benefit", "esop", "bonus", "hoa hong", "phep nam", "che do"],
  },
  {
    topic: "INTERVIEW_PROCESS",
    asciiPhrases: [
      "phong van", "quy trinh phong van", "vong phong van", "may vong", "cac vong",
      "bai test", "bai kiem tra", "case study", "roleplay", "role-play",
      "day thu", "interview", "technical test", "live coding", "system design",
    ],
    vnExactWords: ["phỏng vấn", "vòng", "dạy thử", "bài test"],
    expandTerms: ["phong van", "quy trinh", "vong", "interview", "case study", "roleplay", "bai test", "phan hoi"],
  },
  {
    topic: "HIRING",
    asciiPhrases: [
      "tuyen dung", "dang tuyen", "vi tri", "ky nang", "chuyen mon", "yeu cau",
      "cong nghe", "tech stack", "ngon ngu", "cong cu", "bang cap", "chung chi",
      "kinh nghiem", "cap bac", "fresher", "junior", "senior", "manager",
    ],
    vnExactWords: ["tuyển", "tuyển dụng", "vị trí", "kỹ năng", "chứng chỉ"],
    expandTerms: ["tuyen dung", "vi tri", "ky nang", "chuyen mon", "yeu cau", "cong nghe", "chung chi", "kinh nghiem", "cap bac"],
  },
  {
    topic: "CULTURE",
    asciiPhrases: [
      "van hoa", "moi truong", "remote", "hybrid", "van phong", "lam viec",
      "gia tri cot loi", "doi ngu", "workplace", "culture", "kiem soat noi bo",
      "nang bac", "lo trinh phat trien",
    ],
    vnExactWords: ["văn hóa", "môi trường", "đội ngũ"],
    expandTerms: ["van hoa", "moi truong", "remote", "hybrid", "van phong", "lam viec", "doi ngu", "culture"],
  },
  {
    topic: "PRODUCTS",
    asciiPhrases: [
      "san pham", "dich vu", "giai phap", "mo hinh kinh doanh", "khach hang",
      "product", "service", "thi truong",
    ],
    vnExactWords: ["sản phẩm", "dịch vụ", "giải pháp"],
    expandTerms: ["san pham", "dich vu", "giai phap", "khach hang", "mo hinh", "product", "service"],
  },
  {
    topic: "OVERVIEW",
    asciiPhrases: [
      "tong quan", "gioi thieu", "quy mo", "thanh lap", "tru so", "chi nhanh",
      "co so", "phan phoi", "website", "nganh nghe", "linh vuc", "overview",
    ],
    vnExactWords: ["tổng quan", "quy mô", "chi nhánh", "cơ sở", "trụ sở"],
    expandTerms: ["tong quan", "gioi thieu", "quy mo", "tru so", "chi nhanh", "co so", "linh vuc"],
  },
  {
    topic: "ONBOARDING",
    asciiPhrases: [
      "hoi nhap", "onboarding", "so tay nhan vien", "noi quy", "thu viec",
      "dao tao noi bo", "sop", "cham cong", "nghi phep", "handbook",
      "thiet bi", "laptop", "email noi bo", "cong tac phi", "tam ung",
      "buddy", "mentor", "vpn", "bao mat noi bo", "30-60-90", "quy trinh duyet",
    ],
    vnExactWords: ["hội nhập", "sổ tay", "nội quy", "thử việc", "chấm công", "nghỉ phép", "công tác phí"],
    expandTerms: ["hoi nhap", "onboarding", "so tay", "noi quy", "thu viec", "sop", "cham cong", "nghi phep", "thiet bi", "laptop", "buddy", "cong tac phi"],
  },
];

function textMatchesTopic(rawText: string, topic: KnowledgeTopic): boolean {
  const matcher = MULTI_INDUSTRY_TOPIC_MATCHERS.find((m) => m.topic === topic);
  if (!matcher) return false;
  const lower = String(rawText || "").toLowerCase();
  const norm = stripDiacritics(lower);
  if (matcher.vnExactWords?.some((w) => containsWholePhrase(lower, w))) {
    return true;
  }
  return matcher.asciiPhrases.some((p) => containsWholePhrase(norm, p));
}

export type RetrievedChunk = Row & {
  sourceId: string;
  rrfScore: number;
  relevanceScore: number;
  trustTier: KnowledgeTrustTier;
  visibility: KnowledgeVisibility;
};

export type RetrievalResult = {
  chunks: RetrievedChunk[];
  abstain: boolean;
  reason?: string;
  detectedTopics: KnowledgeTopic[];
  retrievalMethod: string;
};

function detectQueryTopics(question: string): KnowledgeTopic[] {
  const topics: KnowledgeTopic[] = [];
  for (const matcher of MULTI_INDUSTRY_TOPIC_MATCHERS) {
    if (textMatchesTopic(question, matcher.topic)) {
      topics.push(matcher.topic);
    }
  }
  return topics;
}

async function fetchDenseScores(
  question: string,
  chunks: Row[],
): Promise<number[] | null> {
  const aiUrl = process.env.AI_SERVICE_URL;
  if (!aiUrl || !chunks.length) return null;
  try {
    const res = await fetch(`${aiUrl}/embeddings/rank`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: question,
        documents: chunks.map((c) => `${c.title || ""} ${c.content || ""}`.slice(0, 800)),
      }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { scores?: number[] };
    if (Array.isArray(data.scores) && data.scores.length === chunks.length) {
      return data.scores;
    }
  } catch {
    // AI embedding service unavailable -> seamless lexical + expanded semantic fallback
  }
  return null;
}

/**
 * Core Hybrid Retrieval + Hard ACL Filter + Trust-Tier Boost + Abstain Gate.
 * Works both on live DB chunks and directly in offline Golden Dataset evaluations.
 */
export async function rankAndGateChunks(
  question: string,
  rawChunks: Row[],
  options: {
    companyId?: string;
    companyName?: string;
    allowInternal?: boolean;
    internalOnly?: boolean;
    topK?: number;
    enableDense?: boolean;
  } = {},
): Promise<RetrievalResult> {
  const allowInternal = options.allowInternal === true;
  const internalOnly = options.internalOnly === true;
  const topK = options.topK ?? 4;

  // HARD ACL, TENANT & STATUS ISOLATION (defense-in-depth even if caller forgot SQL filter)
  const chunks = rawChunks.filter((c) => {
    const vis = String(c.visibility || "PUBLIC").toUpperCase();
    const tier = String(c.trustTier || c.trust_tier || "OFFICIAL").toUpperCase();
    const status = String(c.status || "ACTIVE").toUpperCase();
    const rowCompanyId = c.companyId || c.company_id;
    if (status !== "ACTIVE") return false;
    if (options.companyId && rowCompanyId && String(rowCompanyId) !== options.companyId) {
      return false;
    }
    if (internalOnly) {
      return allowInternal && vis === "INTERNAL" && tier === "INTERNAL_ONBOARDING";
    }
    if (vis === "INTERNAL" && !allowInternal) return false;
    return true;
  });

  if (!chunks.length) {
    return {
      chunks: [],
      abstain: true,
      reason: "NO_ACTIVE_CHUNKS",
      detectedTopics: detectQueryTopics(question),
      retrievalMethod: "HYBRID_BM25_RRF_V2",
    };
  }

  const queryTokens = extractMeaningfulTokens(question, options.companyName || "");
  const detectedTopics = detectQueryTopics(question);

  // Expand synonyms only for detected topics
  const expanded = new Set<string>(queryTokens);
  for (const matcher of MULTI_INDUSTRY_TOPIC_MATCHERS) {
    if (detectedTopics.includes(matcher.topic)) {
      for (const term of matcher.expandTerms) {
        for (const t of extractMeaningfulTokens(term)) expanded.add(t);
      }
    }
  }

  const docRawTexts = chunks.map((c) => `${c.title || ""} ${c.content || ""}`);
  const docNorms = docRawTexts.map((t) => stripDiacritics(t));
  const docTokenSets = docNorms.map((d) => new Set(extractMeaningfulTokens(d)));
  const avgLen =
    docNorms.reduce((sum, d) => sum + Math.max(1, d.length), 0) /
    Math.max(1, docNorms.length);
  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;

  const docFreq = new Map<string, number>();
  for (const term of queryTokens) {
    let df = 0;
    for (const set of docTokenSets) if (set.has(term)) df += 1;
    docFreq.set(term, df);
  }

  // Branch 1: BM25 exact lexical score (whole-token matching)
  const docTokenArrays = docNorms.map((d) => extractMeaningfulTokens(d));
  const bm25Scores = docTokenArrays.map((arr, idx) => {
    let score = 0;
    const docLen = Math.max(1, docNorms[idx].length);
    for (const term of queryTokens) {
      const df = docFreq.get(term) || 0;
      if (!df) continue;
      let tf = 0;
      for (const w of arr) if (w === term) tf += 1;
      if (!tf) continue;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score +=
        idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgLen))));
    }
    return { idx, score };
  });

  // Branch 2: Dense embeddings (if ai-service online) or Expanded Semantic Cosine
  const denseRaw =
    options.enableDense !== false ? await fetchDenseScores(question, chunks) : null;
  const semanticScores = chunks.map((chunk, idx) => {
    if (denseRaw) return { idx, score: denseRaw[idx] };
    const tokens = docTokenSets[idx];
    let hits = 0;
    for (const term of expanded) {
      if (tokens.has(term)) hits += 1;
    }
    const topicBonus = detectedTopics.includes(chunk.topic as KnowledgeTopic) ? 0.25 : 0;
    const cosine =
      tokens.size > 0 && expanded.size > 0
        ? hits / Math.sqrt(tokens.size * expanded.size)
        : 0;
    return { idx, score: cosine + topicBonus };
  });

  // Compute direct whole-token overlap ratio per chunk for the Abstain Gate
  // Also compute diacritic-preserving Vietnamese exact-word overlap to prevent false matches like "két/kết" or "thủ/thử".
  const hasVnDiacritics = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
    question,
  );
  const extractVnTokens = (s: string) =>
    String(s || "")
      .toLowerCase()
      .split(/[^a-z0-9à-ỹđ+#.]+/)
      .filter((t) => t.length >= 2 && !STOPWORDS.has(stripDiacritics(t)));
  const vnQueryTokens = hasVnDiacritics ? [...new Set(extractVnTokens(question))] : [];
  const docVnTokenSets = hasVnDiacritics
    ? docRawTexts.map((t) => new Set(extractVnTokens(t)))
    : [];

  const directOverlap = chunks.map((chunk, idx) => {
    const tokens = docTokenSets[idx];
    let exactHits = 0;
    for (const t of queryTokens) {
      if (tokens.has(t)) exactHits += 1;
    }
    let vnExactHits = exactHits;
    let vnRatio = queryTokens.length ? exactHits / queryTokens.length : 0;
    if (hasVnDiacritics && vnQueryTokens.length) {
      const vnSet = docVnTokenSets[idx];
      vnExactHits = 0;
      for (const t of vnQueryTokens) {
        if (vnSet.has(t)) vnExactHits += 1;
      }
      vnRatio = vnExactHits / vnQueryTokens.length;
    }
    const topicMatch = detectedTopics.includes(chunk.topic as KnowledgeTopic);
    const ratio = queryTokens.length ? exactHits / queryTokens.length : 0;
    return { exactHits, ratio, vnExactHits, vnRatio, topicMatch };
  });

  const bm25Ranked = [...bm25Scores].sort((a, b) => b.score - a.score);
  const semRanked = [...semanticScores].sort((a, b) => b.score - a.score);

  const rrf = new Map<number, number>();
  bm25Ranked.forEach((item, rank) => {
    if (item.score > 0) {
      rrf.set(item.idx, (rrf.get(item.idx) || 0) + 1 / (60 + rank + 1));
    }
  });
  semRanked.forEach((item, rank) => {
    if (item.score > 0.04) {
      rrf.set(item.idx, (rrf.get(item.idx) || 0) + 1 / (60 + rank + 1));
    }
  });

  const nowMs = Date.now();
  const scored: RetrievedChunk[] = chunks
    .map((chunk, idx) => {
      const tier = (String(chunk.trustTier || chunk.trust_tier || "OFFICIAL").toUpperCase() as KnowledgeTrustTier);
      const vis = (String(chunk.visibility || "PUBLIC").toUpperCase() as KnowledgeVisibility);
      const tierWeight = TRUST_TIER_WEIGHTS[tier] ?? 1.0;
      const crawledMs = chunk.crawledAt ? Date.parse(String(chunk.crawledAt)) : nowMs;
      const ageDays = Number.isFinite(crawledMs)
        ? Math.max(0, (nowMs - crawledMs) / (86400 * 1000))
        : 0;
      const freshness = Math.max(0.8, 1 - ageDays / 180);
      const baseRrf = rrf.get(idx) || 0;
      const ov = directOverlap[idx];
      const topicBoost = ov.topicMatch ? 1.25 : 1.0;
      const relevance =
        ov.ratio * 0.6 +
        (ov.topicMatch ? 0.3 : 0) +
        Math.min(0.4, (semanticScores[idx]?.score || 0) * 0.6);

      return {
        ...chunk,
        sourceId: "",
        trustTier: tier,
        visibility: vis,
        rrfScore: Math.round(baseRrf * tierWeight * freshness * topicBoost * 10000) / 10000,
        relevanceScore: Math.round(relevance * 1000) / 1000,
      };
    })
    .filter((c, idx) => {
      const ov = directOverlap[idx];
      return ov.exactHits > 0 || ov.topicMatch || c.relevanceScore >= 0.28;
    })
    .sort((a, b) => b.rrfScore - a.rrfScore || b.relevanceScore - a.relevanceScore);

  // Strict Abstain Gate:
  // 1) For public company Q&A: if query asks specifically for COMPENSATION, INTERVIEW_PROCESS, or ONBOARDING,
  //    require at least one chunk that belongs to that topic OR actually contains domain evidence for it.
  //    (In internalOnly onboarding mode, internal handbooks often span SOP/benefits/leave under topic=ONBOARDING,
  //     so we rely on exact lexical + semantic relevance gating instead of rejecting by public topic label.)
  const strictTopics: KnowledgeTopic[] = ["COMPENSATION", "INTERVIEW_PROCESS", "ONBOARDING"];
  const askedStrict = detectedTopics.filter((t) => strictTopics.includes(t));
  let filtered = scored;
  if (!internalOnly && askedStrict.length && detectedTopics.length === askedStrict.length) {
    const strictMatches = scored.filter((c) => {
      const idx = chunks.findIndex((r) => r.id === c.id);
      const rawText = idx >= 0 ? docRawTexts[idx] : `${c.title || ""} ${c.content || ""}`;
      return (
        askedStrict.includes(c.topic as KnowledgeTopic) ||
        askedStrict.some((topic) => textMatchesTopic(rawText, topic))
      );
    });
    if (!strictMatches.length) {
      return {
        chunks: [],
        abstain: true,
        reason: `MISSING_TOPIC_${askedStrict[0]}`,
        detectedTopics,
        retrievalMethod: denseRaw ? "HYBRID_BM25_DENSE_RRF" : "HYBRID_BM25_SEMANTIC_RRF",
      };
    }
    filtered = strictMatches;
  }

  // 2) General relevance floor: if query has meaningful terms, require meaningful grounding
  const best = filtered[0];
  const bestIdx = best ? chunks.findIndex((c) => c.id === best.id) : -1;
  const bestOv = bestIdx >= 0 ? directOverlap[bestIdx] : null;
  const lowEvidence = internalOnly
    ? !best ||
      (queryTokens.length >= 2 &&
        bestOv &&
        (bestOv.exactHits === 0 ||
          bestOv.ratio < 0.22 ||
          (hasVnDiacritics && bestOv.vnRatio < 0.22) ||
          (!hasVnDiacritics && bestOv.ratio < 0.3) ||
          (bestOv.exactHits < 2 && bestOv.ratio < 0.34 && best.relevanceScore < 0.36))) ||
      (queryTokens.length === 1 && bestOv && (bestOv.exactHits === 0 || (hasVnDiacritics && bestOv.vnExactHits === 0)))
    : !best ||
      (queryTokens.length >= 2 &&
        bestOv &&
        !bestOv.topicMatch &&
        (bestOv.exactHits === 0 ||
          (bestOv.exactHits < 2 && bestOv.ratio < 0.34 && best.relevanceScore < 0.34) ||
          (bestOv.ratio < 0.2 && best.relevanceScore < 0.25))) ||
      (queryTokens.length === 1 && bestOv && !bestOv.topicMatch && bestOv.exactHits === 0);

  if (lowEvidence) {
    return {
      chunks: [],
      abstain: true,
      reason: "LOW_RELEVANCE_SCORE",
      detectedTopics,
      retrievalMethod: denseRaw ? "HYBRID_BM25_DENSE_RRF" : "HYBRID_BM25_SEMANTIC_RRF",
    };
  }

  const finalChunks = filtered.slice(0, topK).map((c, i) => ({
    ...c,
    sourceId: `S${i + 1}`,
  }));

  return {
    chunks: finalChunks,
    abstain: false,
    detectedTopics,
    retrievalMethod: denseRaw ? "HYBRID_BM25_DENSE_RRF" : "HYBRID_BM25_SEMANTIC_RRF",
  };
}

export async function retrieveCompanyKnowledge(
  db: Database,
  company: Row,
  question: string,
  options: { allowInternal?: boolean; topK?: number } = {},
): Promise<RetrievalResult> {
  const allowInternal = options.allowInternal === true;
  const where = allowInternal
    ? "company_id=? AND status='ACTIVE' AND visibility IN ('PUBLIC','INTERNAL')"
    : "company_id=? AND status='ACTIVE' AND visibility='PUBLIC'";
  const rows = await db.records(
    "company_knowledge_chunks",
    where,
    [company.id],
    "ORDER BY crawled_at DESC LIMIT 80",
  );
  return rankAndGateChunks(question, rows, {
    companyId: String(company.id),
    companyName: String(company.name || ""),
    allowInternal,
    topK: options.topK ?? 4,
  });
}

/**
 * Hard multi-tenant retrieval strictly for verified employees / company members.
 * Queries ONLY visibility='INTERNAL' & trust_tier='INTERNAL_ONBOARDING' bound to company.id.
 */
export async function retrieveInternalOnboardingKnowledge(
  db: Database,
  company: Row,
  question: string,
  topK = 4,
): Promise<RetrievalResult> {
  const rows = await db.records(
    "company_knowledge_chunks",
    "company_id=? AND status='ACTIVE' AND visibility='INTERNAL' AND trust_tier='INTERNAL_ONBOARDING'",
    [company.id],
    "ORDER BY crawled_at DESC LIMIT 80",
  );
  return rankAndGateChunks(question, rows, {
    companyId: String(company.id),
    companyName: String(company.name || ""),
    allowInternal: true,
    internalOnly: true,
    topK,
  });
}

export function buildOnboardingSuggestedQuestions(company: Row, internalDocs: Row[]): string[] {
  const name = String(company.name || "công ty");
  if (!internalDocs.length) {
    return [
      `Quy trình thử việc và cột mốc 30-60-90 ngày tại ${name}?`,
      `Chính sách chấm công, nghỉ phép và cấp thiết bị làm việc?`,
      `Đầu mối HR và quản lý trực tiếp cần liên hệ khi cần hỗ trợ?`,
    ];
  }
  const titles = internalDocs
    .map((d) => String(d.title || "").split("—")[0].trim())
    .filter(Boolean);
  const uniqueTitles = [...new Set(titles)].slice(0, 2);
  const suggestions = [
    `Tóm tắt các quy định quan trọng nhất trong ${uniqueTitles[0] || `sổ tay nội bộ ${name}`}?`,
    `Quy trình chấm công, xin nghỉ phép và thanh toán chi phí nội bộ như thế nào?`,
    `Cần hoàn thành những đầu mục gì trong 30 ngày đầu thử việc tại ${name}?`,
  ];
  if (uniqueTitles[1]) {
    suggestions[2] = `Các lưu ý chính trong tài liệu "${uniqueTitles[1]}" là gì?`;
  }
  return suggestions;
}

export function buildSuggestedQuestions(company: Row, topics: string[]): string[] {
  const name = String(company.name || "công ty");
  const industry = stripDiacritics(String(company.industry || ""));
  const isTech = /(cong nghe|phan mem|it|tech|software|ai|data|fintech)/.test(industry);

  const questions: string[] = [
    isTech
      ? `${name} đang tuyển những vị trí và kỹ năng chuyên môn nào?`
      : `${name} đang tuyển vị trí nào và yêu cầu kỹ năng gì?`,
    `Khung lương, phúc lợi và môi trường làm việc tại ${name} như thế nào?`,
    `Lĩnh vực hoạt động, quy mô và địa điểm làm việc của ${name}?`,
  ];
  if (topics.includes("INTERVIEW_PROCESS")) {
    questions.push(`Quy trình phỏng vấn tại ${name} gồm mấy vòng và cần chuẩn bị gì?`);
  } else if (topics.includes("PRODUCTS")) {
    questions.push(`Sản phẩm và dịch vụ chính của ${name} là gì?`);
  } else {
    questions.push(`Cần chuẩn bị gì trước khi phỏng vấn vào ${name}?`);
  }
  return questions;
}
