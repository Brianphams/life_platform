import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inflateRawSync } from "node:zlib";
import type { Database } from "./database.js";
import {
  extractImageLayoutWithGemini,
  extractMultimodalDocumentWithGemini,
} from "./ai-gateway.js";

const execFileAsync = promisify(execFile);
let pptxConvertMutex: Promise<void> = Promise.resolve();

/**
 * Converts a .pptx file into a 100% pixel-exact PDF using native Microsoft PowerPoint
 * COM on Windows (headless WithWindow=0, never closing any user-opened PowerPoint window)
 * or LibreOffice (`soffice --headless --convert-to pdf`) on Linux/macOS.
 * Serialized via an in-process mutex and cached permanently by SHA-256 on disk.
 */
export async function convertPptxToPdfNative(
  pptxAbsPath: string,
  pdfAbsPath: string,
): Promise<boolean> {
  // Security: Disabled by default so untrusted user-uploaded PPTX files never invoke
  // PowerPoint COM or LibreOffice (`soffice`), preventing external-link SSRF/LFI risks.
  // Enable explicitly via ENABLE_NATIVE_PPTX_CONVERTER=true only inside an isolated sandbox.
  if (process.env.ENABLE_NATIVE_PPTX_CONVERTER !== "true") {
    return false;
  }
  if (existsSync(pdfAbsPath)) {
    try {
      if (statSync(pdfAbsPath).size > 800) return true;
    } catch {
      // continue to regenerate
    }
  }

  let release!: () => void;
  const prev = pptxConvertMutex;
  pptxConvertMutex = new Promise<void>((r) => {
    release = r;
  });
  await prev;

  try {
    if (existsSync(pdfAbsPath) && statSync(pdfAbsPath).size > 800) return true;

    if (process.platform === "win32") {
      // Base64-encode UTF-16LE PowerShell script to eliminate all path-quoting/injection risks
      const safeIn = pptxAbsPath.replace(/'/g, "''");
      const safeOut = pdfAbsPath.replace(/'/g, "''");
      const psScript = [
        "$ErrorActionPreference = 'Stop'",
        "$ppt = $null; $pres = $null; $hadOpen = 0",
        "try {",
        "  $ppt = New-Object -ComObject PowerPoint.Application",
        "  try { $hadOpen = [int]$ppt.Presentations.Count } catch { $hadOpen = 0 }",
        `  $pres = $ppt.Presentations.Open('${safeIn}', -1, 0, 0)`,
        `  $pres.SaveAs('${safeOut}', 32)`,
        "  $pres.Close()",
        "} finally {",
        "  if ($pres) { try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) | Out-Null } catch {} }",
        "  if ($ppt) {",
        "    if ($hadOpen -eq 0) { try { $ppt.Quit() } catch {} }",
        "    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null } catch {}",
        "  }",
        "}",
      ].join("\n");
      const encoded = Buffer.from(psScript, "utf16le").toString("base64");
      try {
        await execFileAsync(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
          { timeout: 35_000, windowsHide: true },
        );
        if (existsSync(pdfAbsPath) && statSync(pdfAbsPath).size > 800) {
          return true;
        }
      } catch {
        // Fall through to LibreOffice check / pure-Node fallback
      }
    }

    // Cross-platform LibreOffice headless fallback
    try {
      const outDir = dirname(pdfAbsPath);
      await execFileAsync(
        "soffice",
        ["--headless", "--convert-to", "pdf", "--outdir", outDir, pptxAbsPath],
        { timeout: 35_000, windowsHide: true },
      );
      const libreOut = join(outDir, `${pptxAbsPath.split(/[\\/]/).pop()?.replace(/\.pptx$/i, "")}.pdf`);
      if (libreOut !== pdfAbsPath && existsSync(libreOut) && !existsSync(pdfAbsPath)) {
        const { renameSync } = await import("node:fs");
        renameSync(libreOut, pdfAbsPath);
      }
      if (existsSync(pdfAbsPath) && statSync(pdfAbsPath).size > 800) {
        return true;
      }
    } catch {
      // Pure-Node PPTX_CANVAS fallback will handle rendering
    }
    return false;
  } finally {
    release();
  }
}

export type VisualTextBox = {
  text: string;
  x: number; // % 0..100
  y: number; // % 0..100
  w: number; // % 0..100
  h: number; // % 0..100
  fontSizePct?: number;
  bold?: boolean;
  color?: string;
  bgColor?: string;
  align?: "left" | "center" | "right";
};

export type VisualMediaItem = {
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
  alt?: string;
};

export type SlideVisualAsset = {
  kind: "PDF_PAGE" | "IMAGE_OVERLAY" | "PPTX_CANVAS";
  sha256: string;
  assetUrl: string;
  pageNumber?: number;
  aspectRatio?: number;
  bgColor?: string;
  bgImageUrl?: string;
  mediaItems?: VisualMediaItem[];
  textBoxes?: VisualTextBox[];
  hasNativePdfText?: boolean;
  fullPageText?: string;
  sourceFileName?: string;
};

export type ExtractedVisualPage = {
  pageNumber: number;
  titleHint: string;
  pageText: string;
  notesText?: string;
  visualAsset: SlideVisualAsset;
};

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const MAX_ZIP_ENTRIES = 400;
const MAX_ZIP_ENTRY_BYTES = 6 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 32 * 1024 * 1024;

export function studySourcesRoot(): string {
  const storageRoot =
    process.env.STORAGE_ROOT?.trim() ||
    resolve(MODULE_DIR, "../../../../.local/private");
  const root = resolve(storageRoot, "study-sources");
  mkdirSync(root, { recursive: true });
  return root;
}

const MAX_USER_DAILY_STUDY_BYTES = 80 * 1024 * 1024; // 80 MB/day per user
const userDailyStudyBytes = new Map<string, { day: string; bytes: number }>();

export function consumeStudyStorageQuota(userId: string, bytes: number): void {
  const today = new Date().toISOString().slice(0, 10);
  const current = userDailyStudyBytes.get(userId);
  const used = current && current.day === today ? current.bytes : 0;
  if (used + bytes > MAX_USER_DAILY_STUDY_BYTES) {
    throw new Error(
      "Bạn đã đạt giới hạn tải lên 80 MB tài liệu học tập trong ngày hôm nay. Vui lòng thử lại vào ngày mai.",
    );
  }
  userDailyStudyBytes.set(userId, { day: today, bytes: used + bytes });
  if (userDailyStudyBytes.size > 4000) {
    for (const [k, v] of userDailyStudyBytes.entries()) {
      if (v.day !== today) userDailyStudyBytes.delete(k);
    }
  }
}

export function recordStudyAssetOwner(sha256: string, userId: string): void {
  if (!/^[a-f0-9]{64}$/i.test(sha256) || !userId) return;
  try {
    const assetDir = resolve(studySourcesRoot(), sha256.toLowerCase());
    if (!assetDir.startsWith(studySourcesRoot() + sep)) return;
    mkdirSync(assetDir, { recursive: true });
    const ownersFile = join(assetDir, ".owners.json");
    let owners: string[] = [];
    if (existsSync(ownersFile)) {
      try {
        const parsed = JSON.parse(readFileSync(ownersFile, "utf8"));
        if (Array.isArray(parsed)) {
          owners = parsed.filter((x): x is string => typeof x === "string");
        }
      } catch {
        owners = [];
      }
    }
    if (!owners.includes(userId)) {
      owners.push(userId);
      if (owners.length > 500) owners = owners.slice(-500);
      writeFileSync(ownersFile, JSON.stringify(owners), { mode: 0o600 });
    }
  } catch {
    // Non-fatal
  }
}

export function isStudyAssetOwnedBy(sha256: string, userId: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(sha256) || !userId) return false;
  try {
    const root = studySourcesRoot();
    const ownersFile = resolve(root, sha256.toLowerCase(), ".owners.json");
    if (!ownersFile.startsWith(root + sep) || !existsSync(ownersFile)) return false;
    const parsed = JSON.parse(readFileSync(ownersFile, "utf8"));
    return Array.isArray(parsed) && parsed.includes(userId);
  } catch {
    return false;
  }
}

export function resolveSafeStudyAssetFile(sha256: string, fileName: string): {
  absPath: string;
  mimeType: string;
} | null {
  if (!/^[a-f0-9]{64}$/i.test(sha256)) return null;
  if (!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(fileName) || fileName.includes("..")) return null;
  const root = studySourcesRoot();
  const absPath = resolve(root, sha256.toLowerCase(), fileName);
  if (!absPath.startsWith(root + sep)) return null;
  if (!existsSync(absPath)) return null;

  const ext = extname(fileName).toLowerCase();
  // Security: NEVER serve .svg inline from user uploads (prevents same-origin Stored XSS)
  const mimeMap: Record<string, string> = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
  };
  const mimeType = mimeMap[ext];
  if (!mimeType) return null;
  return { absPath, mimeType };
}

export function buildStudyAssetUrl(sha256: string, fileName: string): string {
  return `/api/v1/career-edu/assets/${sha256.toLowerCase()}/${encodeURIComponent(fileName)}`;
}

/**
 * Hardened pure-Node binary ZIP extractor for OpenXML (.pptx / .docx) supporting
 * both XML text and binary embedded media images (`ppt/media/*`, `word/media/*`).
 */
export function extractZipBinaryEntries(
  bytes: Buffer,
  entryPredicate: (name: string) => boolean,
): Map<string, Buffer> {
  if (
    bytes.length < 22 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    (bytes[2] !== 0x03 && bytes[2] !== 0x05 && bytes[2] !== 0x07)
  ) {
    throw new Error("Tệp nén OpenXML không hợp lệ.");
  }

  const minEocd = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("Không đọc được mục lục ZIP.");

  const totalEntries = bytes.readUInt16LE(eocdOffset + 10);
  const cdSize = bytes.readUInt32LE(eocdOffset + 12);
  const cdOffset = bytes.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES || cdOffset + cdSize > bytes.length) {
    throw new Error("Tệp tài liệu vượt quá giới hạn giải nén an toàn.");
  }

  const results = new Map<string, Buffer>();
  let totalOut = 0;
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.length) break;
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = bytes.readUInt16LE(cursor + 10);
    const compSize = bytes.readUInt32LE(cursor + 20);
    const uncompSize = bytes.readUInt32LE(cursor + 24);
    const nameLen = bytes.readUInt16LE(cursor + 28);
    const extraLen = bytes.readUInt16LE(cursor + 30);
    const commentLen = bytes.readUInt16LE(cursor + 32);
    const localHeaderOffset = bytes.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) break;
    const entryName = bytes.subarray(nameStart, nameEnd).toString("utf8").replace(/\\/g, "/");
    cursor = nameEnd + extraLen + commentLen;

    if (!entryPredicate(entryName)) continue;
    if (uncompSize > MAX_ZIP_ENTRY_BYTES) continue;
    if (totalOut + uncompSize > MAX_ZIP_TOTAL_BYTES) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;
    if (bytes.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = bytes.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = bytes.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) continue;

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    let inflated: Buffer;
    if (method === 0) {
      inflated = Buffer.from(rawSlice);
    } else if (method === 8) {
      try {
        inflated = inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
      } catch {
        continue;
      }
    } else {
      continue;
    }
    totalOut += inflated.length;
    if (totalOut > MAX_ZIP_TOTAL_BYTES) continue;
    results.set(entryName, inflated);
  }
  return results;
}

const XML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeXml(raw: string): string {
  return raw.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (full, ent: string) => {
    const low = ent.toLowerCase();
    if (XML_ENTITY_MAP[low] !== undefined) return XML_ENTITY_MAP[low];
    if (low.startsWith("#x")) {
      const code = parseInt(low.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    if (low.startsWith("#")) {
      const code = parseInt(low.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return full;
  });
}

function parseThemeColors(themeXml: string): Record<string, string> {
  const map: Record<string, string> = {
    dk1: "#111827",
    tx1: "#111827",
    lt1: "#ffffff",
    bg1: "#ffffff",
    dk2: "#1f2937",
    tx2: "#374151",
    lt2: "#f3f4f6",
    bg2: "#f8fafc",
    accent1: "#059669",
    accent2: "#0284c7",
    accent3: "#d97706",
    accent4: "#475569",
  };
  if (!themeXml) return map;
  const clrRe = /<a:(dk1|lt1|dk2|lt2|accent1|accent2|accent3|accent4|accent5|accent6)>[\s\S]*?(?:<a:srgbClr\s+val="([0-9A-Fa-f]{6})"|<a:sysClr[^>]*lastClr="([0-9A-Fa-f]{6})")/gi;
  let m: RegExpExecArray | null;
  while ((m = clrRe.exec(themeXml)) !== null) {
    const hex = m[2] || m[3];
    if (hex) {
      map[m[1].toLowerCase()] = `#${hex.toLowerCase()}`;
    }
  }
  map.tx1 = map.dk1;
  map.bg1 = map.lt1;
  map.tx2 = map.dk2;
  map.bg2 = map.lt2;
  return map;
}

function extractColorFromXml(xmlFragment: string, theme: Record<string, string>): string | undefined {
  const srgb = xmlFragment.match(/<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/i);
  if (srgb) return `#${srgb[1].toLowerCase()}`;
  const scheme = xmlFragment.match(/<a:schemeClr\s+val="([a-z0-9]+)"/i);
  if (scheme) {
    const k = scheme[1].toLowerCase();
    if (theme[k]) return theme[k];
  }
  return undefined;
}

function parseSlideRels(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!relsXml) return map;
  const re = /<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"/gi;
  const reAlt = /<Relationship\b[^>]*\bTarget="([^"]+)"[^>]*\bId="([^"]+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(relsXml)) !== null) map.set(m[1], m[2]);
  while ((m = reAlt.exec(relsXml)) !== null) {
    if (!map.has(m[2])) map.set(m[2], m[1]);
  }
  return map;
}

function extractXfrmPercent(
  xml: string,
  slideW: number,
  slideH: number,
): { x: number; y: number; w: number; h: number } | null {
  const xfrmMatch = xml.match(/<(?:a|p):xfrm\b[^>]*>([\s\S]*?)<\/(?:a|p):xfrm>/i);
  if (!xfrmMatch) return null;
  const body = xfrmMatch[1];
  const offM = body.match(/<a:off\b[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/i);
  const extM = body.match(/<a:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  if (!offM || !extM) return null;
  const x = Math.max(0, Math.min(98, (Number(offM[1]) / slideW) * 100));
  const y = Math.max(0, Math.min(98, (Number(offM[2]) / slideH) * 100));
  const w = Math.max(2, Math.min(100 - x, (Number(extM[1]) / slideW) * 100));
  const h = Math.max(2, Math.min(100 - y, (Number(extM[2]) / slideH) * 100));
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    w: Math.round(w * 100) / 100,
    h: Math.round(h * 100) / 100,
  };
}

function extractBalancedTagBlocks(xml: string, tagName: string): string[] {
  const blocks: string[] = [];
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let idx = 0;
  while (idx < xml.length) {
    const start = xml.indexOf(openToken, idx);
    if (start < 0) break;
    const afterOpen = xml[start + openToken.length];
    if (afterOpen && !/[\s>/]/.test(afterOpen)) {
      idx = start + openToken.length;
      continue;
    }
    let depth = 1;
    let cursor = start + openToken.length;
    while (depth > 0 && cursor < xml.length) {
      const nextOpen = xml.indexOf(openToken, cursor);
      const nextClose = xml.indexOf(closeToken, cursor);
      if (nextClose < 0) break;
      if (nextOpen >= 0 && nextOpen < nextClose) {
        const ch = xml[nextOpen + openToken.length];
        if (!ch || /[\s>/]/.test(ch)) {
          depth++;
        }
        cursor = nextOpen + openToken.length;
      } else {
        depth--;
        cursor = nextClose + closeToken.length;
      }
    }
    if (depth === 0) {
      blocks.push(xml.slice(start, cursor));
      idx = cursor;
    } else {
      break;
    }
  }
  return blocks;
}

function extractParagraphText(xml: string): string {
  const paragraphs = xml.split(/<\/a:p>/i);
  const lines: string[] = [];
  for (const p of paragraphs) {
    const tokens: string[] = [];
    const re = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(p)) !== null) {
      const piece = decodeXml(m[1]);
      if (piece) tokens.push(piece);
    }
    const line = tokens.join("").replace(/\s+/g, " ").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

function detectImageDimensions(bytes: Buffer, mimeType: string): { width: number; height: number } | null {
  try {
    if (mimeType === "image/png" && bytes.length >= 24) {
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    }
    if (mimeType === "image/jpeg" && bytes.length >= 4) {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) break;
        const marker = bytes[i + 1];
        const len = bytes.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xc3) {
          return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
        }
        if (len < 2) break;
        i += 2 + len;
      }
    }
    if (mimeType === "image/webp" && bytes.length >= 30) {
      const chunk = bytes.subarray(12, 16).toString("ascii");
      if (chunk === "VP8X") {
        const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        return { width: w, height: h };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function buildFallbackStackedBoxes(text: string): VisualTextBox[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2)
    .slice(0, 28);
  if (lines.length === 0) return [];
  const step = Math.min(8, Math.floor(86 / Math.max(1, lines.length)));
  return lines.map((line, i) => ({
    text: line.slice(0, 320),
    x: 4,
    y: Math.min(92, 5 + i * Math.max(3, step)),
    w: 92,
    h: Math.max(3, step - 0.8),
  }));
}

export function computeFileSha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Checks content-addressed `study_source_assets` cache by file SHA-256 so re-uploading
 * an identical PDF/PPTX/image skips all OCR / Vision API calls and returns instantly.
 */
export async function lookupCachedStudyAsset(
  db: Database | null | undefined,
  sha256: string,
): Promise<{
  sha256: string;
  sourceType: string;
  renderKind: string;
  pageCount: number;
  extractedText: string;
  extractMethod: "NATIVE" | "GEMINI_VISION";
  visualPages: ExtractedVisualPage[];
} | null> {
  if (!db) return null;
  try {
    const row = await db.one(
      `SELECT sha256, source_type, storage_rel_path, render_kind, page_count,
              visual_manifest_json, extracted_text, extract_method
       FROM study_source_assets WHERE sha256 = ? LIMIT 1`,
      [sha256],
    );
    if (!row) return null;
    const absPath = resolve(studySourcesRoot(), String(row.storage_rel_path || ""));
    if (!existsSync(absPath)) return null;
    const manifest =
      typeof row.visual_manifest_json === "string"
        ? JSON.parse(row.visual_manifest_json)
        : row.visual_manifest_json;
    const visualPages: ExtractedVisualPage[] = Array.isArray(manifest?.pages) ? manifest.pages : [];
    const extractedText = String(row.extracted_text || "");
    if (!extractedText) return null;
    return {
      sha256: String(row.sha256),
      sourceType: String(row.source_type),
      renderKind: String(row.render_kind || "NONE"),
      pageCount: Number(row.page_count || 1),
      extractedText,
      extractMethod: row.extract_method === "GEMINI_VISION" ? "GEMINI_VISION" : "NATIVE",
      visualPages,
    };
  } catch {
    return null;
  }
}

async function persistStudySourceAsset(
  db: Database | null | undefined,
  rec: {
    sha256: string;
    sourceType: string;
    originalFileName: string;
    mimeType: string;
    storageRelPath: string;
    renderKind: string;
    renderPdfRelPath?: string | null;
    pageCount: number;
    visualPages: ExtractedVisualPage[];
    extractedText: string;
    extractMethod: string;
  },
) {
  if (!db) return;
  try {
    await db.run(
      `INSERT INTO study_source_assets
        (id, sha256, source_type, original_file_name, mime_type, storage_rel_path,
         render_kind, render_pdf_rel_path, page_count, visual_manifest_json,
         extracted_text, extract_method, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         visual_manifest_json = VALUES(visual_manifest_json),
         extracted_text = VALUES(extracted_text),
         page_count = VALUES(page_count),
         render_kind = VALUES(render_kind)`,
      [
        randomUUID(),
        rec.sha256,
        rec.sourceType,
        rec.originalFileName.slice(0, 200),
        rec.mimeType.slice(0, 120),
        rec.storageRelPath.slice(0, 255),
        rec.renderKind.slice(0, 32),
        rec.renderPdfRelPath ? rec.renderPdfRelPath.slice(0, 255) : null,
        rec.pageCount,
        JSON.stringify({ pages: rec.visualPages }),
        rec.extractedText,
        rec.extractMethod.slice(0, 32),
      ],
    );
  } catch {
    // Non-fatal
  }
}

/**
 * Preserves the exact original PDF on disk and returns per-page visual references
 * for Mozilla PDF.js Canvas + native selectable TextLayer on the frontend.
 */
export async function processPdfVisualAsset(input: {
  db?: Database | null;
  bytes: Buffer;
  fileName: string;
  pagesText: string[];
  totalPages: number;
  ownerId?: string;
}): Promise<{
  sha256: string;
  extractedText: string;
  method: "NATIVE" | "GEMINI_VISION";
  visualPages: ExtractedVisualPage[];
  warnings: string[];
}> {
  const sha256 = computeFileSha256(input.bytes);
  const warnings: string[] = [];
  if (input.ownerId) recordStudyAssetOwner(sha256, input.ownerId);

  const cached = await lookupCachedStudyAsset(input.db, sha256);
  if (cached && cached.visualPages.length > 0) {
    return {
      sha256,
      extractedText: cached.extractedText,
      method: cached.extractMethod,
      visualPages: cached.visualPages,
      warnings: ["Đã tái sử dụng kết quả trích xuất & hình trang gốc từ bộ nhớ đệm (0 lượt gọi AI mới)."],
    };
  }

  const assetDir = join(studySourcesRoot(), sha256);
  mkdirSync(assetDir, { recursive: true });
  const pdfFileName = "source.pdf";
  writeFileSync(join(assetDir, pdfFileName), input.bytes);
  const assetUrl = buildStudyAssetUrl(sha256, pdfFileName);

  const pageCount = Math.max(1, Math.min(60, input.totalPages || input.pagesText.length || 1));
  const perPageTexts: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    perPageTexts.push(String(input.pagesText[i] || "").replace(/\s+/g, " ").trim());
  }

  let combinedText = perPageTexts
    .map((t, idx) => (t ? `[Trang ${idx + 1}]\n${t}` : ""))
    .filter(Boolean)
    .join("\n\n");
  let method: "NATIVE" | "GEMINI_VISION" = "NATIVE";

  // Scanned/image-only PDF fallback -> 1 cached Gemini Vision pass
  const avgChars = combinedText.length / Math.max(1, pageCount);
  if (combinedText.length < 80 || avgChars < 28) {
    const vision = await extractMultimodalDocumentWithGemini({
      bytes: input.bytes,
      mimeType: "application/pdf",
      fileName: input.fileName,
    });
    if (vision?.text && vision.text.length > combinedText.length) {
      combinedText = vision.text;
      method = "GEMINI_VISION";
      warnings.push("PDF dạng ảnh scan — đã nhận diện lớp chữ tự động bằng AI Vision (lưu cache vĩnh viễn).");
      // Split vision text back into pages by [Trang N] markers if present
      const pageBlocks = combinedText.split(/(?=\[Trang\s+\d+\])/i);
      for (const blk of pageBlocks) {
        const m = blk.match(/^\[Trang\s+(\d+)\]\s*([\s\S]*)/i);
        if (m) {
          const pIdx = Number(m[1]) - 1;
          if (pIdx >= 0 && pIdx < pageCount) {
            perPageTexts[pIdx] = m[2].trim();
          }
        }
      }
      if (perPageTexts.every((t) => !t)) {
        perPageTexts[0] = combinedText;
      }
    }
  }

  const visualPages: ExtractedVisualPage[] = [];
  for (let i = 0; i < pageCount; i++) {
    const pText = perPageTexts[i] || "";
    const firstLine = pText.split(/[\n.!?]/)[0]?.trim().slice(0, 90) || `Trang ${i + 1}`;
    const hasNative = method === "NATIVE" && pText.length >= 15;
    visualPages.push({
      pageNumber: i + 1,
      titleHint: firstLine,
      pageText: pText,
      visualAsset: {
        kind: "PDF_PAGE",
        sha256,
        assetUrl,
        pageNumber: i + 1,
        aspectRatio: 16 / 9,
        hasNativePdfText: hasNative,
        textBoxes: !hasNative && pText ? buildFallbackStackedBoxes(pText) : undefined,
        fullPageText: pText.slice(0, 3500),
        sourceFileName: input.fileName,
      },
    });
  }

  await persistStudySourceAsset(input.db, {
    sha256,
    sourceType: "PDF",
    originalFileName: input.fileName,
    mimeType: "application/pdf",
    storageRelPath: `${sha256}/${pdfFileName}`,
    renderKind: "PDF_PAGES",
    renderPdfRelPath: `${sha256}/${pdfFileName}`,
    pageCount,
    visualPages,
    extractedText: combinedText,
    extractMethod: method,
  });

  return { sha256, extractedText: combinedText, method, visualPages, warnings };
}

/**
 * Pure-Node Full Visual PPTX Preserver:
 * Extracts ALL original embedded slide images (`ppt/media/*`), slide backgrounds,
 * exact geometry (`a:off`, `a:ext`), colors, and selectable text boxes for every slide
 * so users keep 100% of original slide visuals AND can drag-highlight ("bôi đen") any text.
 */
export async function processPptxVisualAsset(input: {
  db?: Database | null;
  bytes: Buffer;
  fileName: string;
  ownerId?: string;
}): Promise<{
  sha256: string;
  extractedText: string;
  slideCount: number;
  visualPages: ExtractedVisualPage[];
  warnings: string[];
}> {
  const sha256 = computeFileSha256(input.bytes);
  const warnings: string[] = [];
  if (input.ownerId) recordStudyAssetOwner(sha256, input.ownerId);

  const cached = await lookupCachedStudyAsset(input.db, sha256);
  if (cached && cached.visualPages.length > 0 && cached.renderKind === "PDF_PAGES") {
    return {
      sha256,
      extractedText: cached.extractedText,
      slideCount: cached.pageCount,
      visualPages: cached.visualPages,
      warnings: ["Đã tái sử dụng slide gốc (PDF sắc nét) từ bộ nhớ đệm."],
    };
  }

  const binEntries = extractZipBinaryEntries(
    input.bytes,
    (name) =>
      name === "ppt/presentation.xml" ||
      /^ppt\/theme\/theme\d*\.xml$/i.test(name) ||
      /^ppt\/slides\/slide\d+\.xml$/i.test(name) ||
      /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i.test(name) ||
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(name) ||
      /^ppt\/media\/[^/]+\.(png|jpe?g|webp|gif)$/i.test(name),
  );

  const assetDir = join(studySourcesRoot(), sha256);
  mkdirSync(assetDir, { recursive: true });
  const pptxAbsPath = join(assetDir, "source.pptx");
  const renderedPdfPath = join(assetDir, "rendered.pdf");
  writeFileSync(pptxAbsPath, input.bytes);

  // Attempt pixel-exact native PowerPoint / LibreOffice -> PDF rendering FIRST!
  // Preserves 100% of tables, SmartArt, charts, fonts, themes, master layouts & images with native PDF TextLayer.
  const hasExactPdf = await convertPptxToPdfNative(pptxAbsPath, renderedPdfPath);
  const renderedPdfUrl = hasExactPdf ? buildStudyAssetUrl(sha256, "rendered.pdf") : "";

  // Save all embedded PPTX raster images cleanly on disk (never extract untrusted SVG)
  const mediaUrlMap = new Map<string, string>();
  for (const [entryName, buf] of binEntries.entries()) {
    const m = entryName.match(/^ppt\/media\/([^/]+\.(png|jpe?g|webp|gif))$/i);
    if (!m) continue;
    const safeName = `media_${m[1].replace(/[^a-z0-9._-]/gi, "_")}`;
    writeFileSync(join(assetDir, safeName), buf);
    mediaUrlMap.set(m[1].toLowerCase(), buildStudyAssetUrl(sha256, safeName));
  }

  // Slide coordinate dimensions (EMU)
  let slideW = 12_192_000; // Default 16:9 widescreen (13.333 in)
  let slideH = 6_858_000;  // 7.5 in
  const presXml = binEntries.get("ppt/presentation.xml")?.toString("utf8") || "";
  const szMatch = presXml.match(/<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  if (szMatch) {
    const cx = Number(szMatch[1]);
    const cy = Number(szMatch[2]);
    if (cx > 100_000 && cy > 100_000) {
      slideW = cx;
      slideH = cy;
    }
  }
  const aspectRatio = Math.round((slideW / slideH) * 1000) / 1000;

  const themeXml =
    binEntries.get("ppt/theme/theme1.xml")?.toString("utf8") ||
    [...binEntries.entries()]
      .find(([k]) => /^ppt\/theme\/theme\d*\.xml$/i.test(k))?.[1]
      .toString("utf8") ||
    "";
  const themeColors = parseThemeColors(themeXml);

  const slideNums = [...binEntries.keys()]
    .map((k) => {
      const m = k.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? Number(m[1]) : -1;
    })
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  if (slideNums.length === 0) {
    throw new Error("Không tìm thấy nội dung slide trong tệp PowerPoint (.pptx).");
  }

  const resolveRelImageUrl = (relId: string, rels: Map<string, string>): string | undefined => {
    const target = rels.get(relId);
    if (!target) return undefined;
    const filePart = target.split("/").pop()?.toLowerCase() || "";
    return mediaUrlMap.get(filePart);
  };

  const visualPages: ExtractedVisualPage[] = [];
  const textSections: string[] = [];

  for (const num of slideNums.slice(0, 60)) {
    const slideXml = binEntries.get(`ppt/slides/slide${num}.xml`)?.toString("utf8") || "";
    const relsXml = binEntries.get(`ppt/slides/_rels/slide${num}.xml.rels`)?.toString("utf8") || "";
    const notesXml = binEntries.get(`ppt/notesSlides/notesSlide${num}.xml`)?.toString("utf8") || "";
    const rels = parseSlideRels(relsXml);

    // 1) Background color or background image
    let bgColor = "#ffffff";
    let bgImageUrl: string | undefined;
    const bgMatch = slideXml.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i);
    if (bgMatch) {
      const bgBody = bgMatch[1];
      const bgBlip = bgBody.match(/r:embed="([^"]+)"/i);
      if (bgBlip) {
        bgImageUrl = resolveRelImageUrl(bgBlip[1], rels);
      }
      const detectedBg = extractColorFromXml(bgBody, themeColors);
      if (detectedBg) bgColor = detectedBg;
    }

    // 2) Embedded picture shapes (<p:pic>) with exact coordinates
    const mediaItems: VisualMediaItem[] = [];
    const picBlocks = extractBalancedTagBlocks(slideXml, "p:pic");
    for (const pic of picBlocks) {
      const blipMatch = pic.match(/r:embed="([^"]+)"/i);
      if (!blipMatch) continue;
      const url = resolveRelImageUrl(blipMatch[1], rels);
      if (!url) continue;
      const box = extractXfrmPercent(pic, slideW, slideH) || { x: 8, y: 18, w: 84, h: 64 };
      const altMatch = pic.match(/\bdescr="([^"]{1,120})"/i);
      mediaItems.push({
        url,
        ...box,
        alt: altMatch ? decodeXml(altMatch[1]) : `Hình slide ${num}`,
      });
    }

    // 3) Text shapes (<p:sp>) with exact coordinates, color, bold & proportional font size
    const textBoxes: VisualTextBox[] = [];
    const spBlocks = extractBalancedTagBlocks(slideXml, "p:sp");
    let fallbackY = 8;
    for (const sp of spBlocks) {
      const text = extractParagraphText(sp);
      if (!text || /^\d+$/.test(text.trim())) continue;

      const isTitle = /type="(?:title|ctrTitle|subTitle)"/i.test(sp);
      const box = extractXfrmPercent(sp, slideW, slideH) || {
        x: 6,
        y: Math.min(82, fallbackY),
        w: 88,
        h: isTitle ? 14 : 18,
      };
      if (!extractXfrmPercent(sp, slideW, slideH)) {
        fallbackY += isTitle ? 16 : 20;
      }

      const szM = sp.match(/\bsz="(\d{3,4})"/);
      const pt = szM ? Number(szM[1]) / 100 : isTitle ? 28 : 16;
      const fontSizePct = Math.max(1.15, Math.min(5.2, Math.round((pt / 9.6) * 100) / 100));
      const bold = isTitle || /\bb="1"/.test(sp);
      const alignM = sp.match(/\balgn="(ctr|r|l)"/i);
      const align =
        alignM?.[1]?.toLowerCase() === "ctr"
          ? "center"
          : alignM?.[1]?.toLowerCase() === "r"
            ? "right"
            : "left";

      // Text color from <a:rPr><a:solidFill>
      const rPrMatch = sp.match(/<a:rPr\b[^>]*>([\s\S]*?)<\/a:rPr>/i);
      const textColor = rPrMatch ? extractColorFromXml(rPrMatch[1], themeColors) : undefined;
      // Optional shape fill from <p:spPr><a:solidFill>
      const spPrMatch = sp.match(/<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i);
      const shapeBg = spPrMatch ? extractColorFromXml(spPrMatch[1], themeColors) : undefined;

      textBoxes.push({
        text: text.slice(0, 1200),
        ...box,
        fontSizePct,
        bold,
        color: textColor,
        bgColor: shapeBg && shapeBg !== bgColor ? shapeBg : undefined,
        align,
      });
    }

    // 4) Also include any table text (<a:tbl>) inside graphicFrame so table cells stay selectable
    const tblBlocks = extractBalancedTagBlocks(slideXml, "p:graphicFrame");
    for (const gf of tblBlocks) {
      const tblText = extractParagraphText(gf);
      if (!tblText) continue;
      const box = extractXfrmPercent(gf, slideW, slideH) || { x: 6, y: 26, w: 88, h: 52 };
      textBoxes.push({
        text: tblText.slice(0, 1500),
        ...box,
        fontSizePct: 1.45,
        bgColor: "rgba(255,255,255,0.88)",
      });
    }

    const bodyText = textBoxes.map((b) => b.text).join("\n").trim();
    const notesText = notesXml
      ? extractParagraphText(notesXml).replace(/^\d+\s*$/, "").trim()
      : "";
    if (!bodyText && mediaItems.length === 0 && !bgImageUrl && !notesText) continue;

    const firstLine =
      bodyText.split(/\r?\n/)[0]?.trim().slice(0, 100) || `Slide ${num}`;
    textSections.push(
      [`[Slide ${num}]`, bodyText || `(Slide hình ảnh ${num})`, notesText ? `Ghi chú diễn giả: ${notesText}` : ""]
        .filter(Boolean)
        .join("\n"),
    );

    visualPages.push({
      pageNumber: visualPages.length + 1,
      titleHint: firstLine,
      pageText: bodyText,
      notesText: notesText || undefined,
      visualAsset: hasExactPdf
        ? {
            kind: "PDF_PAGE",
            sha256,
            assetUrl: renderedPdfUrl,
            pageNumber: visualPages.length + 1,
            aspectRatio,
            hasNativePdfText: true,
            fullPageText: bodyText.slice(0, 3500),
            sourceFileName: input.fileName,
          }
        : {
            kind: "PPTX_CANVAS",
            sha256,
            assetUrl: bgImageUrl || mediaItems[0]?.url || "",
            pageNumber: num,
            aspectRatio,
            bgColor,
            bgImageUrl,
            mediaItems,
            textBoxes,
            fullPageText: bodyText.slice(0, 3500),
            sourceFileName: input.fileName,
          },
    });
  }

  const extractedText = textSections.join("\n\n").trim();
  if (hasExactPdf) {
    warnings.push(`Đã kết xuất nguyên bản ${visualPages.length} slide PowerPoint giữ nguyên 100% bố cục, bảng biểu & hình ảnh (bôi đen trực tiếp).`);
  } else if (mediaUrlMap.size > 0) {
    warnings.push(`Đã giữ nguyên ${mediaUrlMap.size} hình ảnh gốc nhúng trong slide PowerPoint.`);
  }

  await persistStudySourceAsset(input.db, {
    sha256,
    sourceType: "PPTX",
    originalFileName: input.fileName,
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    storageRelPath: `${sha256}/source.pptx`,
    renderKind: hasExactPdf ? "PDF_PAGES" : "PPTX_CANVAS",
    renderPdfRelPath: hasExactPdf ? `${sha256}/rendered.pdf` : null,
    pageCount: visualPages.length,
    visualPages,
    extractedText,
    extractMethod: "NATIVE",
  });

  return {
    sha256,
    extractedText,
    slideCount: visualPages.length,
    visualPages,
    warnings,
  };
}

/**
 * Preserves the exact uploaded Slide Image untouched on disk AND runs 1 cached
 * structured OCR pass returning normalized textBoxes so users can drag-highlight
 * ("bôi đen") directly on top of the original image.
 */
export async function processImageVisualAsset(input: {
  db?: Database | null;
  bytes: Buffer;
  fileName: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  ownerId?: string;
}): Promise<{
  sha256: string;
  extractedText: string;
  visualPages: ExtractedVisualPage[];
  warnings: string[];
}> {
  const sha256 = computeFileSha256(input.bytes);
  const warnings: string[] = [];
  if (input.ownerId) recordStudyAssetOwner(sha256, input.ownerId);

  const cached = await lookupCachedStudyAsset(input.db, sha256);
  if (cached && cached.visualPages.length > 0) {
    return {
      sha256,
      extractedText: cached.extractedText,
      visualPages: cached.visualPages,
      warnings: ["Đã tái sử dụng ảnh gốc & lớp chữ OCR từ bộ nhớ đệm (0 lượt gọi AI mới)."],
    };
  }

  const ext = input.mimeType === "image/png" ? ".png" : input.mimeType === "image/webp" ? ".webp" : ".jpg";
  const savedFile = `original${ext}`;
  const assetDir = join(studySourcesRoot(), sha256);
  mkdirSync(assetDir, { recursive: true });
  writeFileSync(join(assetDir, savedFile), input.bytes);
  const assetUrl = buildStudyAssetUrl(sha256, savedFile);

  const dims = detectImageDimensions(input.bytes, input.mimeType);
  const aspectRatio =
    dims && dims.width > 0 && dims.height > 0
      ? Math.round((dims.width / dims.height) * 1000) / 1000
      : 16 / 9;

  // Try structured layout OCR first (returns exact bounding boxes for on-image highlighting!)
  let fullText = "";
  let textBoxes: VisualTextBox[] = [];
  const layoutOcr = await extractImageLayoutWithGemini({
    bytes: input.bytes,
    mimeType: input.mimeType,
    fileName: input.fileName,
  });
  if (layoutOcr?.text) {
    fullText = layoutOcr.text;
    textBoxes = layoutOcr.textBoxes.length > 0 ? layoutOcr.textBoxes : buildFallbackStackedBoxes(fullText);
  } else {
    const plainOcr = await extractMultimodalDocumentWithGemini({
      bytes: input.bytes,
      mimeType: input.mimeType,
      fileName: input.fileName,
    });
    if (plainOcr?.text) {
      fullText = plainOcr.text;
      textBoxes = buildFallbackStackedBoxes(fullText);
    }
  }

  if (!fullText) {
    throw new Error(
      "Chưa thể đọc chữ từ ảnh slide lúc này. Vui lòng thử ảnh rõ nét hơn hoặc tải tệp PDF/PPTX.",
    );
  }

  const firstLine = fullText.split(/\r?\n/)[0]?.trim().slice(0, 95) || input.fileName;
  const visualPages: ExtractedVisualPage[] = [
    {
      pageNumber: 1,
      titleHint: firstLine,
      pageText: fullText,
      visualAsset: {
        kind: "IMAGE_OVERLAY",
        sha256,
        assetUrl,
        pageNumber: 1,
        aspectRatio,
        textBoxes,
        fullPageText: fullText.slice(0, 3500),
        sourceFileName: input.fileName,
      },
    },
  ];

  await persistStudySourceAsset(input.db, {
    sha256,
    sourceType: "IMAGE",
    originalFileName: input.fileName,
    mimeType: input.mimeType,
    storageRelPath: `${sha256}/${savedFile}`,
    renderKind: "IMAGE_OVERLAY",
    pageCount: 1,
    visualPages,
    extractedText: fullText,
    extractMethod: "GEMINI_VISION",
  });

  return { sha256, extractedText: fullText, visualPages, warnings };
}
