import { inflateRawSync } from "node:zlib";
import { extractText as extractPdfText } from "unpdf";
import type { Database } from "./database.js";
import { safeFetchHtml } from "./ai-guardrails.js";
import { sanitizeStudyMaterial } from "./edu-studio.js";
import {
  processImageVisualAsset,
  processPdfVisualAsset,
  processPptxVisualAsset,
  type ExtractedVisualPage,
} from "./study-visual-assets.js";
import {
  assertUploadNotThrottled,
  inspectUploadedImage,
  inspectUploadedOoxml,
  inspectUploadedPdf,
  logUploadSecurityBlock,
  scanMaliciousLinks,
  validateUploadFilename,
} from "./upload-security.js";

export type StudySourceType =
  | "PDF"
  | "PPTX"
  | "DOCX"
  | "XLSX"
  | "CSV"
  | "TXT"
  | "MD"
  | "HTML"
  | "JSON"
  | "IMAGE"
  | "URL";

export type ExtractedStudySource = {
  fileName: string;
  sourceType: StudySourceType;
  unitLabel: string;
  unitCount: number;
  charCount: number;
  excerpt: string;
  extractedText: string;
  method: "NATIVE" | "GEMINI_VISION" | "WEB_FETCH";
  warnings: string[];
  assetSha256?: string;
  visualPages?: ExtractedVisualPage[];
};

export const MAX_STUDY_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file
const MAX_ZIP_ENTRIES = 350;
const MAX_ZIP_ENTRY_UNCOMPRESSED = 4 * 1024 * 1024;
const MAX_ZIP_TOTAL_UNCOMPRESSED = 24 * 1024 * 1024;
const MAX_EXTRACTED_CHARS_PER_SOURCE = 28_000;

const XML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeXmlEntities(raw: string): string {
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

function normalizeWhitespace(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hasPdfMagic(bytes: Buffer): boolean {
  if (bytes.length < 5) return false;
  // Allow minor leading whitespace/BOM before %PDF-
  const head = bytes.subarray(0, Math.min(bytes.length, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

function hasZipMagic(bytes: Buffer): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function detectImageMimeFromMagic(bytes: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Hardened pure-Node ZIP entry extractor for OpenXML (.pptx, .docx, .xlsx)
 * with strict entry-count & decompression size guards against ZIP bombs.
 */
export function extractZipTextEntries(
  bytes: Buffer,
  entryPredicate: (name: string) => boolean,
): Map<string, string> {
  if (!hasZipMagic(bytes)) {
    throw new Error("Tệp không đúng định dạng nén OpenXML hợp lệ.");
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail
  const minEocdOffset = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocdOffset; i--) {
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
  if (eocdOffset < 0) {
    throw new Error("Cấu trúc tệp tài liệu bị hỏng (không đọc được mục lục nén).");
  }

  const totalEntries = bytes.readUInt16LE(eocdOffset + 10);
  const cdSize = bytes.readUInt32LE(eocdOffset + 12);
  const cdOffset = bytes.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error("Tệp chứa quá nhiều thành phần lồng nhau, không hỗ trợ trích xuất.");
  }
  if (cdOffset + cdSize > bytes.length) {
    throw new Error("Cấu trúc tệp tài liệu không hợp lệ.");
  }

  const results = new Map<string, string>();
  let totalUncompressed = 0;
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
    if (uncompSize > MAX_ZIP_ENTRY_UNCOMPRESSED) continue;
    if (totalUncompressed + uncompSize > MAX_ZIP_TOTAL_UNCOMPRESSED) {
      throw new Error("Tệp nén vượt quá giới hạn giải nén an toàn (24 MB).");
    }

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
      inflated = rawSlice;
    } else if (method === 8) {
      inflated = inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED });
    } else {
      continue;
    }
    totalUncompressed += inflated.length;
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED) {
      throw new Error("Tệp nén vượt quá giới hạn giải nén an toàn.");
    }
    results.set(entryName, inflated.toString("utf8"));
  }

  return results;
}

function extractDrawingTextFromXml(xml: string): string {
  // Split by paragraph tags (<a:p ...> ... </a:p>) so bullets stay separated cleanly
  const paragraphs = xml.split(/<\/a:p>/i);
  const lines: string[] = [];
  for (const p of paragraphs) {
    const tokens: string[] = [];
    const re = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(p)) !== null) {
      const piece = decodeXmlEntities(m[1]);
      if (piece) tokens.push(piece);
    }
    const line = tokens.join("").replace(/\s+/g, " ").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

function parsePptxBuffer(bytes: Buffer): { text: string; slideCount: number } {
  const entries = extractZipTextEntries(
    bytes,
    (name) =>
      /^ppt\/slides\/slide\d+\.xml$/i.test(name) ||
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(name),
  );

  const slideNums = [...entries.keys()]
    .map((k) => {
      const m = k.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? Number(m[1]) : -1;
    })
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  if (slideNums.length === 0) {
    throw new Error("Không tìm thấy nội dung slide trong tệp PowerPoint (.pptx).");
  }

  const sections: string[] = [];
  for (const num of slideNums.slice(0, 80)) {
    const slideXml = entries.get(`ppt/slides/slide${num}.xml`) || "";
    const bodyText = extractDrawingTextFromXml(slideXml);
    const notesXml = entries.get(`ppt/notesSlides/notesSlide${num}.xml`) || "";
    const notesText = notesXml ? extractDrawingTextFromXml(notesXml) : "";
    const cleanedNotes = notesText.replace(/^\d+\s*$/, "").trim();
    if (!bodyText && !cleanedNotes) continue;
    const block = [
      `[Slide ${num}]`,
      bodyText,
      cleanedNotes ? `Ghi chú diễn giả: ${cleanedNotes}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    sections.push(block);
  }

  return {
    text: normalizeWhitespace(sections.join("\n\n")),
    slideCount: slideNums.length,
  };
}

function parseDocxBuffer(bytes: Buffer): { text: string; paragraphCount: number } {
  const entries = extractZipTextEntries(
    bytes,
    (name) =>
      name === "word/document.xml" ||
      /^word\/header\d*\.xml$/i.test(name) ||
      /^word\/footnotes\.xml$/i.test(name),
  );
  const docXml = entries.get("word/document.xml");
  if (!docXml) {
    throw new Error("Không tìm thấy nội dung văn bản trong tệp Word (.docx).");
  }

  // Convert table rows to pipe-separated lines and keep paragraphs clean
  const normalizedXml = docXml
    .replace(/<w:tab\s*\/>/gi, "  ")
    .replace(/<w:br[^>]*\/>/gi, "\n")
    .replace(/<\/w:tc>/gi, " | ")
    .replace(/<\/w:tr>/gi, "\n");

  const blocks = normalizedXml.split(/<\/w:p>/i);
  const paragraphs: string[] = [];
  for (const block of blocks) {
    const parts: string[] = [];
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(block)) !== null) {
      parts.push(decodeXmlEntities(m[1]));
    }
    const line = parts
      .join("")
      .replace(/\s*\|\s*$/, "")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (line) paragraphs.push(line);
  }

  return {
    text: normalizeWhitespace(paragraphs.join("\n\n")),
    paragraphCount: paragraphs.length,
  };
}

function parseXlsxBuffer(bytes: Buffer): { text: string; sheetCount: number } {
  const entries = extractZipTextEntries(
    bytes,
    (name) =>
      name === "xl/sharedStrings.xml" ||
      name === "xl/workbook.xml" ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(name),
  );

  // Build shared string table
  const sharedStrings: string[] = [];
  const ssXml = entries.get("xl/sharedStrings.xml") || "";
  if (ssXml) {
    const siBlocks = ssXml.split(/<\/si>/i);
    for (const si of siBlocks) {
      if (!si.includes("<si")) continue;
      const pieces: string[] = [];
      const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(si)) !== null) {
        pieces.push(decodeXmlEntities(m[1]));
      }
      sharedStrings.push(pieces.join("").replace(/\s+/g, " ").trim());
    }
  }

  // Extract sheet display names from workbook.xml
  const sheetNames: string[] = [];
  const wbXml = entries.get("xl/workbook.xml") || "";
  if (wbXml) {
    const nameRe = /<sheet[^>]*\bname="([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = nameRe.exec(wbXml)) !== null) {
      sheetNames.push(decodeXmlEntities(m[1]));
    }
  }

  const sheetNums = [...entries.keys()]
    .map((k) => {
      const m = k.match(/^xl\/worksheets\/sheet(\d+)\.xml$/i);
      return m ? Number(m[1]) : -1;
    })
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  if (sheetNums.length === 0) {
    throw new Error("Không tìm thấy trang tính nào trong tệp Excel (.xlsx).");
  }

  const out: string[] = [];
  for (let sIdx = 0; sIdx < Math.min(sheetNums.length, 10); sIdx++) {
    const num = sheetNums[sIdx];
    const xml = entries.get(`xl/worksheets/sheet${num}.xml`) || "";
    const rows: string[] = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(xml)) !== null && rows.length < 120) {
      const cells: string[] = [];
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        const attrs = cm[1] || "";
        const body = cm[2] || "";
        const typeMatch = attrs.match(/\bt="([^"]+)"/);
        const cellType = typeMatch ? typeMatch[1] : "";
        if (cellType === "inlineStr") {
          const tMatch = body.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/i);
          if (tMatch) cells.push(decodeXmlEntities(tMatch[1]).trim());
        } else {
          const vMatch = body.match(/<v>([\s\S]*?)<\/v>/i);
          if (!vMatch) continue;
          const rawVal = vMatch[1].trim();
          if (cellType === "s") {
            const idx = Number(rawVal);
            if (Number.isInteger(idx) && sharedStrings[idx] !== undefined) {
              cells.push(sharedStrings[idx]);
            }
          } else {
            cells.push(decodeXmlEntities(rawVal));
          }
        }
      }
      const line = cells.filter(Boolean).join(" | ").trim();
      if (line) rows.push(line);
    }
    if (rows.length > 0) {
      const label = sheetNames[sIdx] || `Sheet ${num}`;
      out.push(`[Trang tính: ${label}]\n${rows.join("\n")}`);
    }
  }

  return {
    text: normalizeWhitespace(out.join("\n\n")),
    sheetCount: sheetNums.length,
  };
}

function stripHtmlDocument(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : "";

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, "\n")
    .replace(/<\/(h[1-6]|p|div|li|tr|section|article|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const text = normalizeWhitespace(decodeXmlEntities(cleaned));
  return { title, text };
}

function resolveExtensionType(fileName: string, mimeType: string): StudySourceType | null {
  const ext = fileName.toLowerCase().split(".").pop() || "";
  if (ext === "pdf" || mimeType === "application/pdf") return "PDF";
  if (
    ext === "pptx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    return "PPTX";
  }
  if (
    ext === "docx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "DOCX";
  }
  if (
    ext === "xlsx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    return "XLSX";
  }
  if (ext === "csv" || ext === "tsv" || mimeType === "text/csv") return "CSV";
  if (ext === "md" || ext === "markdown" || mimeType === "text/markdown") return "MD";
  if (ext === "txt" || mimeType === "text/plain") return "TXT";
  if (ext === "html" || ext === "htm" || mimeType === "text/html") return "HTML";
  if (ext === "json" || mimeType === "application/json") return "JSON";
  if (
    ["png", "jpg", "jpeg", "webp"].includes(ext) ||
    ["image/png", "image/jpeg", "image/webp"].includes(mimeType)
  ) {
    return "IMAGE";
  }
  return null;
}

/**
 * Extracts clean text + structure from a user-uploaded study file
 * (PDF, PPTX, DOCX, XLSX, CSV, MD, TXT, HTML, JSON, PNG/JPG/WEBP slide photos).
 */
export async function extractStudyFileSource(input: {
  db?: Database | null;
  fileName: string;
  mimeType?: string;
  bytes: Buffer;
  ownerId?: string;
}): Promise<ExtractedStudySource> {
  const safeFileName =
    String(input.fileName || "tai-lieu")
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
      .trim()
      .slice(0, 140) || "tai-lieu";
  const mimeType = String(input.mimeType || "").toLowerCase().trim();
  const bytes = input.bytes;
  assertUploadNotThrottled(input.ownerId);

  if (!bytes || bytes.length === 0) {
    throw new Error("Tệp tải lên đang trống.");
  }
  if (bytes.length > MAX_STUDY_FILE_BYTES) {
    throw new Error("Mỗi tệp tải lên tối đa 8 MB. Bạn có thể chia nhỏ hoặc tải nhiều tệp hơn.");
  }

  const nameCheck = validateUploadFilename(safeFileName, [
    "pdf",
    "pptx",
    "docx",
    "xlsx",
    "csv",
    "txt",
    "md",
    "markdown",
    "html",
    "htm",
    "json",
    "png",
    "jpg",
    "jpeg",
    "webp",
  ]);
  if (!nameCheck.ok) {
    await logUploadSecurityBlock(input.db, {
      userId: input.ownerId,
      endpoint: "EduStudio:extractStudyFileSource",
      fileName: safeFileName,
      result: { safe: false, code: nameCheck.code, reason: nameCheck.reason, sha256: "" },
    });
    throw new Error(nameCheck.reason || "Định dạng hoặc tên tệp không được phép.");
  }

  const sourceType = resolveExtensionType(safeFileName, mimeType);
  if (!sourceType) {
    throw new Error(
      "Định dạng chưa hỗ trợ. Vui lòng chọn PDF, PowerPoint (.pptx), Word (.docx), Excel (.xlsx/.csv), Markdown/Text (.md/.txt), HTML, JSON hoặc ảnh slide (.png/.jpg/.webp).",
    );
  }

  const warnings: string[] = [];
  let rawText = "";
  let unitLabel = "phần";
  let unitCount = 1;
  let method: ExtractedStudySource["method"] = "NATIVE";
  let assetSha256: string | undefined;
  let visualPages: ExtractedVisualPage[] | undefined;

  if (sourceType === "PDF") {
    const pdfCheck = await inspectUploadedPdf(bytes, { db: input.db });
    if (!pdfCheck.safe) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:PDF",
        fileName: safeFileName,
        result: pdfCheck,
      });
      throw new Error(pdfCheck.reason || "Tệp PDF không hợp lệ hoặc chứa nội dung không an toàn.");
    }
    let pages: string[] = [];
    let totalPages = 0;
    try {
      const parsed = await extractPdfText(new Uint8Array(bytes), { mergePages: false });
      totalPages = Number(parsed.totalPages || 0);
      pages = Array.isArray(parsed.text) ? parsed.text : [String(parsed.text || "")];
    } catch {
      warnings.push("Không đọc được lớp chữ trực tiếp trong PDF; đang thử nhận diện bằng AI.");
    }

    const pdfVis = await processPdfVisualAsset({
      db: input.db,
      bytes,
      fileName: safeFileName,
      pagesText: pages,
      totalPages: Math.max(1, totalPages || pages.length || 1),
      ownerId: input.ownerId,
    });
    rawText = normalizeWhitespace(pdfVis.extractedText);
    unitLabel = "trang";
    unitCount = pdfVis.visualPages.length || Math.max(1, totalPages || 1);
    method = pdfVis.method;
    assetSha256 = pdfVis.sha256;
    visualPages = pdfVis.visualPages;
    warnings.push(...pdfVis.warnings);
  } else if (sourceType === "PPTX") {
    const ooxmlCheck = await inspectUploadedOoxml(bytes, { db: input.db });
    if (!ooxmlCheck.safe) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:PPTX",
        fileName: safeFileName,
        result: ooxmlCheck,
      });
      throw new Error(ooxmlCheck.reason || "Tệp PPTX không hợp lệ hoặc chứa thành phần nguy hiểm.");
    }
    const pptxVis = await processPptxVisualAsset({
      db: input.db,
      bytes,
      fileName: safeFileName,
      ownerId: input.ownerId,
    });
    rawText = normalizeWhitespace(pptxVis.extractedText);
    unitLabel = "slide";
    unitCount = pptxVis.slideCount;
    assetSha256 = pptxVis.sha256;
    visualPages = pptxVis.visualPages;
    warnings.push(...pptxVis.warnings);
  } else if (sourceType === "DOCX") {
    const ooxmlCheck = await inspectUploadedOoxml(bytes, { db: input.db });
    if (!ooxmlCheck.safe) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:DOCX",
        fileName: safeFileName,
        result: ooxmlCheck,
      });
      throw new Error(ooxmlCheck.reason || "Tệp DOCX không hợp lệ hoặc chứa thành phần nguy hiểm.");
    }
    const res = parseDocxBuffer(bytes);
    rawText = res.text;
    unitLabel = "đoạn";
    unitCount = Math.max(1, res.paragraphCount);
  } else if (sourceType === "XLSX") {
    const ooxmlCheck = await inspectUploadedOoxml(bytes, { db: input.db });
    if (!ooxmlCheck.safe) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:XLSX",
        fileName: safeFileName,
        result: ooxmlCheck,
      });
      throw new Error(ooxmlCheck.reason || "Tệp XLSX không hợp lệ hoặc chứa thành phần nguy hiểm.");
    }
    const res = parseXlsxBuffer(bytes);
    rawText = res.text;
    unitLabel = "trang tính";
    unitCount = res.sheetCount;
  } else if (sourceType === "IMAGE") {
    const detectedMime = detectImageMimeFromMagic(bytes);
    const imgCheck = inspectUploadedImage(bytes, detectedMime);
    if (!imgCheck.safe || !detectedMime) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:IMAGE",
        fileName: safeFileName,
        result: imgCheck,
      });
      throw new Error(imgCheck.reason || "Tệp ảnh không hợp lệ (chỉ nhận PNG, JPG hoặc WEBP thật).");
    }
    const imgVis = await processImageVisualAsset({
      db: input.db,
      bytes,
      fileName: safeFileName,
      mimeType: detectedMime,
      ownerId: input.ownerId,
    });
    rawText = normalizeWhitespace(imgVis.extractedText);
    unitLabel = "ảnh";
    unitCount = 1;
    method = "GEMINI_VISION";
    assetSha256 = imgVis.sha256;
    visualPages = imgVis.visualPages;
    warnings.push(...imgVis.warnings);
  } else {
    // Text-based: TXT, MD, CSV, HTML, JSON
    if (bytes.subarray(0, Math.min(bytes.length, 4096)).includes(0)) {
      throw new Error("Tệp chứa dữ liệu nhị phân không phải văn bản thuần.");
    }
    const utf8 = bytes.toString("utf8").replace(/^\uFEFF/, "");
    if (utf8.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE")) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: "EduStudio:TEXT",
        fileName: safeFileName,
        result: {
          safe: false,
          code: "MALWARE_SIGNATURE",
          reason: "Phát hiện chữ ký mã độc EICAR trong tệp văn bản.",
          sha256: "",
        },
      });
      throw new Error("Phát hiện chữ ký tệp mã độc (EICAR). Tệp đã bị chặn.");
    }
    if (sourceType === "HTML") {
      const stripped = stripHtmlDocument(utf8);
      rawText = stripped.title ? `${stripped.title}\n\n${stripped.text}` : stripped.text;
      unitLabel = "trang web";
      unitCount = 1;
    } else if (sourceType === "JSON") {
      try {
        rawText = JSON.stringify(JSON.parse(utf8), null, 2);
      } catch {
        rawText = utf8;
      }
      unitLabel = "dòng";
      unitCount = Math.max(1, rawText.split("\n").length);
    } else {
      rawText = normalizeWhitespace(utf8);
      unitLabel = sourceType === "CSV" ? "dòng dữ liệu" : "dòng";
      unitCount = Math.max(1, rawText.split("\n").length);
    }
  }

  // Scan extracted text for malicious/phishing/SSRF links before allowing ingestion into RAG
  if (rawText) {
    const linkScan = await scanMaliciousLinks(rawText, { db: input.db });
    if (!linkScan.safe) {
      await logUploadSecurityBlock(input.db, {
        userId: input.ownerId,
        endpoint: `EduStudio:${sourceType}:Links`,
        fileName: safeFileName,
        result: linkScan,
      });
      throw new Error(`Tài liệu chứa liên kết không an toàn: ${linkScan.reason}`);
    }
  }

  const sanitized = sanitizeStudyMaterial(rawText);
  const extractedText = sanitized.cleanText.slice(0, MAX_EXTRACTED_CHARS_PER_SOURCE);
  if (sanitized.removedLines > 0) {
    warnings.push(`Đã lọc tự động ${sanitized.removedLines} dòng lệnh bất thường trong tài liệu.`);
  }
  const hasVisualFallback = Array.isArray(visualPages) && visualPages.length > 0;
  if (extractedText.length < 30 && !hasVisualFallback) {
    throw new Error(
      `Không trích xuất được đủ nội dung chữ từ "${safeFileName}" (tệp có thể đang bị khóa mật khẩu hoặc trống).`,
    );
  }

  return {
    fileName: safeFileName,
    sourceType,
    unitLabel,
    unitCount,
    charCount: extractedText.length,
    excerpt: extractedText.replace(/\s+/g, " ").slice(0, 220),
    extractedText: extractedText || `[Tài liệu trực quan: ${safeFileName} (${unitCount} ${unitLabel})]`,
    method,
    warnings,
    assetSha256,
    visualPages,
  };
}

/**
 * Extracts clean article/documentation text from a public Website URL
 * using our existing SSRF-guarded safeFetchHtml.
 */
export async function extractStudyUrlSource(
  rawUrl: string,
  opts?: { db?: Database | null; userId?: string | null },
): Promise<ExtractedStudySource> {
  const urlStr = String(rawUrl || "").trim();
  if (!/^https?:\/\/.+/i.test(urlStr)) {
    throw new Error("Liên kết nguồn phải bắt đầu bằng https:// hoặc http://.");
  }
  const urlScan = await scanMaliciousLinks([urlStr], { db: opts?.db });
  if (!urlScan.safe) {
    await logUploadSecurityBlock(opts?.db, {
      userId: opts?.userId,
      endpoint: "EduStudio:URL",
      fileName: urlStr.slice(0, 100),
      result: urlScan,
    });
    throw new Error(urlScan.reason || "Liên kết nguồn không an toàn và đã bị chặn.");
  }

  const fetched = await safeFetchHtml(urlStr, {
    timeoutMs: 9_000,
    maxBytes: 2 * 1024 * 1024,
    maxRedirects: 3,
  });

  const { title, text } = stripHtmlDocument(fetched.html);
  const sanitized = sanitizeStudyMaterial(title ? `${title}\n\n${text}` : text);
  const extractedText = sanitized.cleanText.slice(0, MAX_EXTRACTED_CHARS_PER_SOURCE);

  if (extractedText.length < 60) {
    throw new Error(
      "Trang web không có đủ nội dung văn bản công khai để đọc (có thể yêu cầu đăng nhập hoặc chặn tải tự động).",
    );
  }

  let hostLabel = "tai-lieu-web";
  try {
    hostLabel = new URL(fetched.finalUrl).hostname.replace(/^www\./, "");
  } catch {
    // ignore
  }
  const displayName = title ? `${title.slice(0, 80)} (${hostLabel})` : hostLabel;

  return {
    fileName: displayName,
    sourceType: "URL",
    unitLabel: "trang web",
    unitCount: 1,
    charCount: extractedText.length,
    excerpt: extractedText.replace(/\s+/g, " ").slice(0, 220),
    extractedText,
    method: "WEB_FETCH",
    warnings:
      sanitized.removedLines > 0
        ? [`Đã lọc ${sanitized.removedLines} dòng nội dung bất thường.`]
        : [],
  };
}
