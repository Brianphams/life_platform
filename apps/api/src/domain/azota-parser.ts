import { deflateRawSync, inflateRawSync } from "node:zlib";
import { inspectPromptInjection } from "./ai-guardrails.js";

export interface AzotaParsedOption {
  id: string;
  text: string;
  markedCorrect: boolean;
}

export interface AzotaParsedQuestion {
  index: number;
  questionFormat: "MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY";
  questionText: string;
  mcqOptions: Array<{ id: string; text: string }>;
  mcqCorrectOptions: string[];
  mcqExplanation: string;
  sampleAnswer: string;
  detectedBy: "underline_or_red" | "marker" | "answer_key" | "essay" | "default";
}

export interface AzotaParseResult {
  format: "docx" | "txt";
  totalParsed: number;
  mcqCount: number;
  essayCount: number;
  warnings: string[];
  questions: AzotaParsedQuestion[];
}

interface TextSegment {
  text: string;
  isMarked: boolean; // underline, red text, or highlight
  isBold: boolean;
}

interface ParsedParagraph {
  text: string;
  segments: TextSegment[];
}

const MAX_DOCX_BYTES = 3 * 1024 * 1024;
const MAX_XML_BYTES = 4 * 1024 * 1024;
const MAX_QUESTIONS = 50;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function isRedHexColor(hexRaw: string): boolean {
  const hex = hexRaw.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  // Covers Word Red (FF0000), Dark Red (C00000), Crimson (DC2626), Rose (E11D48), Brick (B91C1C), etc.
  return r >= 150 && r - g >= 55 && r - b >= 55 && g <= 115 && b <= 115;
}

function inspectRunProps(rPrXml: string): { isMarked: boolean; isBold: boolean } {
  if (!rPrXml) return { isMarked: false, isBold: false };

  // 1. Underline: <w:u .../> unless w:val="none"
  let hasUnderline = false;
  const uMatch = rPrXml.match(/<w:u\b([^>]*)\/?>/i);
  if (uMatch) {
    const valMatch = uMatch[1].match(/w:val\s*=\s*["']([^"']+)["']/i);
    const val = valMatch ? valMatch[1].toLowerCase() : "single";
    if (val !== "none") hasUnderline = true;
  }

  // 2. Red text color: <w:color w:val="FF0000" .../>
  let hasRed = false;
  const colorMatch = rPrXml.match(/<w:color\b[^>]*w:val\s*=\s*["']([^"']+)["']/i);
  if (colorMatch && isRedHexColor(colorMatch[1])) {
    hasRed = true;
  }

  // 3. Highlight: <w:highlight w:val="yellow|red|green|cyan|magenta|..." />
  let hasHighlight = false;
  const hlMatch = rPrXml.match(/<w:highlight\b[^>]*w:val\s*=\s*["']([^"']+)["']/i);
  if (hlMatch) {
    const val = hlMatch[1].toLowerCase();
    if (val && val !== "none" && val !== "white") hasHighlight = true;
  }

  // 4. Bold
  let isBold = false;
  const bMatch = rPrXml.match(/<w:b\b([^>]*)\/?>/i);
  if (bMatch) {
    const valMatch = bMatch[1].match(/w:val\s*=\s*["']([^"']+)["']/i);
    const val = valMatch ? valMatch[1].toLowerCase() : "true";
    if (val !== "false" && val !== "0") isBold = true;
  }

  return {
    isMarked: hasUnderline || hasRed || hasHighlight,
    isBold,
  };
}

/**
 * Zero-dependency secure ZIP entry reader tailored for `.docx` OOXML archives.
 * Uses Central Directory metadata to avoid data-descriptor length ambiguity and blocks ZIP bombs.
 */
export function extractZipEntryUtf8(zipBuf: Buffer, targetFileName: string): string {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw new Error("Tệp .docx không hợp lệ hoặc bị hỏng.");
  }
  if (zipBuf.length > MAX_DOCX_BYTES) {
    throw new Error("Tệp .docx vượt quá giới hạn 3 MB.");
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 scanning backwards
  const searchStart = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= searchStart; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Không tìm thấy cấu trúc chuẩn Word (.docx). Vui lòng lưu file dưới dạng .docx (không phải .doc cũ).");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > zipBuf.length || totalEntries > 4000) {
    throw new Error("Cấu trúc nén .docx bất thường hoặc vượt giới hạn an toàn.");
  }

  const targetLower = targetFileName.toLowerCase();
  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= zipBuf.length; idx++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) break;
    const compressionMethod = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const name = zipBuf.toString("utf8", ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.toLowerCase() !== targetLower) continue;

    if (uncompSize > MAX_XML_BYTES || compSize > MAX_DOCX_BYTES) {
      throw new Error("Nội dung file Word quá lớn (vượt giới hạn bảo mật 4 MB XML).");
    }
    if (localHeaderOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error("Tệp .docx bị lỗi header nội bộ.");
    }
    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > zipBuf.length) {
      throw new Error("Dữ liệu file .docx bị cắt cụt.");
    }

    const compressedSlice = zipBuf.subarray(dataStart, dataEnd);
    let outBuf: Buffer;
    if (compressionMethod === 0) {
      outBuf = compressedSlice;
    } else if (compressionMethod === 8) {
      outBuf = inflateRawSync(compressedSlice, { maxOutputLength: MAX_XML_BYTES });
    } else {
      throw new Error(`Không hỗ trợ thuật toán nén ZIP #${compressionMethod} trong file .docx.`);
    }
    return outBuf.toString("utf8");
  }

  throw new Error(`Không tìm thấy ${targetFileName} trong tệp .docx.`);
}

export function extractDocxParagraphs(docxBuf: Buffer): ParsedParagraph[] {
  const xml = extractZipEntryUtf8(docxBuf, "word/document.xml");
  const paragraphs: ParsedParagraph[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pInner = pMatch[1];
    const segments: TextSegment[] = [];
    const rRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/gi;
    let rMatch: RegExpExecArray | null;

    while ((rMatch = rRegex.exec(pInner)) !== null) {
      const rInner = rMatch[1];
      const rPrMatch = rInner.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
      const { isMarked, isBold } = inspectRunProps(rPrMatch ? rPrMatch[1] : "");

      // Extract ordered tokens: <w:t>, <w:tab/>, <w:br/>
      const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/gi;
      let tMatch: RegExpExecArray | null;
      let runText = "";
      while ((tMatch = tokenRegex.exec(rInner)) !== null) {
        if (tMatch[1] !== undefined) {
          runText += decodeXmlEntities(tMatch[1]);
        } else if (/^<w:tab/i.test(tMatch[0])) {
          runText += "\t";
        } else {
          runText += "\n";
        }
      }
      if (!runText) continue;

      // Split on explicit soft line breaks <w:br/>
      if (runText.includes("\n")) {
        const parts = runText.split("\n");
        for (let i = 0; i < parts.length; i++) {
          if (parts[i]) segments.push({ text: parts[i], isMarked, isBold });
          if (i < parts.length - 1) {
            const combined = segments.map((s) => s.text).join("").trim();
            if (combined) paragraphs.push({ text: combined, segments: [...segments] });
            segments.length = 0;
          }
        }
      } else {
        segments.push({ text: runText, isMarked, isBold });
      }
    }

    const fullText = segments.map((s) => s.text).join("").replace(/\r/g, "").trim();
    if (fullText) {
      paragraphs.push({ text: fullText, segments });
    }
  }

  return paragraphs;
}

function buildParagraphsFromPlainText(rawText: string): ParsedParagraph[] {
  return String(rawText || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      text: line,
      segments: [{ text: line, isMarked: false, isBold: false }],
    }));
}

/**
 * Checks if any non-whitespace character in [startIdx, endIdx) inside a paragraph
 * carried underline / red color / highlight formatting from Word.
 */
function rangeHasStyle(
  segments: TextSegment[],
  startIdx: number,
  endIdx: number,
  key: "isMarked" | "isBold",
): boolean {
  let cursor = 0;
  for (const seg of segments) {
    const segStart = cursor;
    const segEnd = cursor + seg.text.length;
    cursor = segEnd;
    if (segEnd <= startIdx || segStart >= endIdx) continue;
    if (!seg[key]) continue;
    const sliceStart = Math.max(0, startIdx - segStart);
    const sliceEnd = Math.min(seg.text.length, endIdx - segStart);
    if (seg.text.slice(sliceStart, sliceEnd).trim().length > 0) {
      return true;
    }
  }
  return false;
}

function extractInlineOptions(para: ParsedParagraph): Array<{
  id: string;
  text: string;
  markedByStyle: boolean;
  markedByText: boolean;
  boldLabel: boolean;
}> | null {
  // Match option anchors at start of line OR preceded by >= 2 spaces / tab:
  // Supports: A. , A) , *A. , [x] A. , <u>A.</u> , **A.**
  const raw = para.segments.map((s) => s.text).join("");
  const leadingTrim = raw.length - raw.trimStart().length;
  const re =
    /(?:^|[\t]| {2,})(?:(\*|\[[xX✓✔]\]|\([xX✓✔]\)|<u>|\*\*)\s*)?([A-F])\s*([.)])\s*/g;

  const matches: Array<{
    fullStart: number;
    contentStart: number;
    labelEnd: number;
    letter: string;
    hasTextMarker: boolean;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    // Require first option to start at the trimmed beginning of the paragraph
    if (matches.length === 0 && m.index > leadingTrim) {
      return null;
    }
    const letter = m[2].toUpperCase();
    // Prevent matching e.g. "B." before "A." unless continuing options in a question
    matches.push({
      fullStart: m.index,
      contentStart: m.index + m[0].length,
      labelEnd: m.index + m[0].length,
      letter,
      hasTextMarker: Boolean(m[1]),
    });
  }

  if (!matches.length) return null;

  // Reject false-positive single sentence starting with e.g. "E.g."
  if (matches.length === 1 && /^e\.g\./i.test(raw.trim())) return null;

  const out: Array<{
    id: string;
    text: string;
    markedByStyle: boolean;
    markedByText: boolean;
    boldLabel: boolean;
  }> = [];

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].fullStart : raw.length;
    let body = raw.slice(cur.contentStart, nextStart).trim();
    let markedByText = cur.hasTextMarker;

    // Strip wrapping markdown/HTML markers like <u>...</u> or **...** or trailing *
    if (/^<u>/i.test(body) || /<\/u>$/i.test(body)) {
      markedByText = true;
      body = body.replace(/<\/?u>/gi, "").trim();
    }
    if (/^\*\*.*\*\*$/.test(body)) {
      markedByText = true;
      body = body.replace(/^\*\*|\*\*$/g, "").trim();
    }
    if (/\s*\(đáp án đúng\)\s*$/i.test(body) || /\s*\(đúng\)\s*$/i.test(body)) {
      markedByText = true;
      body = body.replace(/\s*\((?:đáp án )?đúng\)\s*$/i, "").trim();
    }

    const markedByStyle = rangeHasStyle(para.segments, cur.fullStart, nextStart, "isMarked");
    const boldLabel = rangeHasStyle(para.segments, cur.fullStart, cur.labelEnd, "isBold");

    out.push({
      id: cur.letter,
      text: body,
      markedByStyle,
      markedByText,
      boldLabel,
    });
  }

  return out;
}

function parseGlobalAnswerKeyLine(line: string): Map<number, string[]> {
  const map = new Map<number, string[]>();
  // Matches patterns like: "1.A  2.B  3.C  4.A,C" or "1A 2B 3C" or "Câu 1: B; Câu 2: A"
  const pairs = line.matchAll(/(?:câu\s*)?(\d{1,2})\s*[.:)\-]?\s*([A-F](?:\s*[,/&+]\s*[A-F])*)(?=\s|$|[;|])/gi);
  for (const p of pairs) {
    const qNum = Number(p[1]);
    const letters = p[2]
      .toUpperCase()
      .split(/[,/&+\s]+/)
      .filter((x) => /^[A-F]$/.test(x));
    if (qNum >= 1 && qNum <= MAX_QUESTIONS && letters.length) {
      map.set(qNum, [...new Set(letters)]);
    }
  }
  return map;
}

const EXPLICIT_QUESTION_HEADER_RE =
  /^(?:(?:câu|bài|question)\s*(\d{1,3})\s*[:.)\-]|q\s*(\d{1,3})\s*[:.)\-])\s*(.*)$/i;
const QUESTION_HEADER_RE =
  /^(?:(?:câu|bài|question)\s*(\d{1,3})\s*[:.)\-]|q\s*(\d{1,3})\s*[:.)\-]|(\d{1,2})\s*[.)])\s*(.*)$/i;
const ANSWER_KEY_RE =
  /^(?:đáp\s*án(?:\s*đúng)?|chọn(?:\s*đáp\s*án)?|answer|key)\s*[:\-]\s*(.+)$/i;
const SAMPLE_ANSWER_RE =
  /^(?:trả\s*lời(?:\s*mẫu)?|gợi\s*ý(?:\s*trả\s*lời)?|hướng\s*dẫn\s*trả\s*lời|câu\s*trả\s*lời|mẫu\s*trả\s*lời)\s*[:\-]\s*(.+)$/i;
const EXPLANATION_RE =
  /^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn|note|ghi\s*chú|explanation)\s*[:\-]\s*(.+)$/i;
const GLOBAL_KEY_HEADER_RE = /^(?:bảng\s*đáp\s*án|đáp\s*án\s*(?:tham\s*khảo|chi\s*tiết|toàn\s*bộ|đề))\s*[:\-]?$/i;

interface WorkingQuestion {
  num: number;
  questionLines: string[];
  options: Array<{
    id: string;
    text: string;
    markedByStyle: boolean;
    markedByText: boolean;
    boldLabel: boolean;
  }>;
  explicitKeys: string[];
  explanationLines: string[];
  sampleAnswerLines: string[];
}

export function parseAzotaParagraphs(
  paragraphs: ParsedParagraph[],
  format: "docx" | "txt",
): AzotaParseResult {
  const warnings: string[] = [];
  const working: WorkingQuestion[] = [];
  const globalAnswerKeys = new Map<number, string[]>();

  const hasExplicitQuestionHeaders = paragraphs.some((p) =>
    EXPLICIT_QUESTION_HEADER_RE.test(p.text.trim()),
  );
  const headerRe = hasExplicitQuestionHeaders
    ? EXPLICIT_QUESTION_HEADER_RE
    : QUESTION_HEADER_RE;

  let current: WorkingQuestion | null = null;
  let inGlobalKeySection = false;
  let activeField: "question" | "option" | "explanation" | "sample" = "question";

  for (const para of paragraphs) {
    const line = para.text.trim();
    if (!line) continue;

    // Ignore instruction / title preamble lines before the first question
    if (!current && !headerRe.test(line)) {
      if (GLOBAL_KEY_HEADER_RE.test(line)) {
        inGlobalKeySection = true;
      }
      continue;
    }

    if (GLOBAL_KEY_HEADER_RE.test(line)) {
      inGlobalKeySection = true;
      continue;
    }

    if (inGlobalKeySection) {
      const parsedMap = parseGlobalAnswerKeyLine(line);
      for (const [k, v] of parsedMap.entries()) {
        globalAnswerKeys.set(k, v);
      }
      continue;
    }

    // Check if this line is a compact global key line at the end (e.g. "1.A 2.B 3.C 4.D")
    const compactKeyCheck = parseGlobalAnswerKeyLine(line);
    if (compactKeyCheck.size >= 3 && working.length >= 2) {
      for (const [k, v] of compactKeyCheck.entries()) {
        globalAnswerKeys.set(k, v);
      }
      continue;
    }

    // 1. New question header?
    const qMatch = line.match(headerRe);
    if (qMatch) {
      const num = Number(
        qMatch[1] ||
          qMatch[2] ||
          (!hasExplicitQuestionHeaders ? qMatch[3] : "") ||
          working.length + 1,
      );
      const body = (qMatch[qMatch.length - 1] || "").trim();
      current = {
        num,
        questionLines: body ? [body] : [],
        options: [],
        explicitKeys: [],
        explanationLines: [],
        sampleAnswerLines: [],
      };
      working.push(current);
      activeField = "question";
      continue;
    }

    if (!current) continue;

    // 2. Explanation line?
    const expMatch = line.match(EXPLANATION_RE);
    if (expMatch) {
      current.explanationLines.push(expMatch[1].trim());
      activeField = "explanation";
      continue;
    }

    // 3. Explicit sample answer (for Q&A / Essay)?
    const sampleMatch = line.match(SAMPLE_ANSWER_RE);
    if (sampleMatch) {
      current.sampleAnswerLines.push(sampleMatch[1].trim());
      activeField = "sample";
      continue;
    }

    // 4. Explicit answer key line ("Đáp án: B" or "Đáp án: A, C" OR essay answer when no options)
    const ansMatch = line.match(ANSWER_KEY_RE);
    if (ansMatch) {
      const val = ansMatch[1].trim();
      // If it looks like option letters (e.g. "A", "B, D", "A. Nội dung...") AND we have options
      const lettersOnly = val.match(/^([A-F](?:\s*[,/&+]\s*[A-F])*)(?:\s*[.)\-].*)?$/i);
      if (current.options.length > 0 && lettersOnly) {
        const letters = lettersOnly[1]
          .toUpperCase()
          .split(/[,/&+\s]+/)
          .filter((x) => /^[A-F]$/.test(x));
        current.explicitKeys.push(...letters);
      } else if (current.options.length === 0) {
        // Ready-made Q&A essay pair: "Câu 1: ... \n Đáp án: ..."
        current.sampleAnswerLines.push(val);
        activeField = "sample";
      } else {
        current.explanationLines.push(val);
        activeField = "explanation";
      }
      continue;
    }

    // 5. Option line(s)?
    const opts = extractInlineOptions(para);
    if (opts && opts.length > 0) {
      // Only treat as options if sequence makes sense (A..F and not duplicate A unless single)
      for (const opt of opts) {
        const existingIdx = current.options.findIndex((o) => o.id === opt.id);
        if (existingIdx >= 0) {
          current.options[existingIdx] = opt;
        } else {
          current.options.push(opt);
        }
      }
      activeField = "option";
      continue;
    }

    // 6. Continuation line
    if (activeField === "explanation") {
      current.explanationLines.push(line);
    } else if (activeField === "sample") {
      current.sampleAnswerLines.push(line);
    } else if (activeField === "option" && current.options.length > 0) {
      const lastOpt = current.options[current.options.length - 1];
      lastOpt.text = `${lastOpt.text} ${line}`.trim();
      if (para.segments.some((s) => s.isMarked && s.text.trim())) {
        lastOpt.markedByStyle = true;
      }
    } else {
      current.questionLines.push(line);
    }
  }

  // Convert working questions into clean normalized questions
  const questions: AzotaParsedQuestion[] = [];
  for (let i = 0; i < Math.min(working.length, MAX_QUESTIONS); i++) {
    const w = working[i];
    const qText = w.questionLines.join(" ").replace(/\s+/g, " ").trim().slice(0, 1500);
    if (qText.length < 4) continue;

    if (inspectPromptInjection(qText).detected) {
      warnings.push(`Câu #${i + 1} bị bỏ qua do chứa cú pháp bất thường.`);
      continue;
    }

    const explanation = w.explanationLines.join(" ").replace(/\s+/g, " ").trim().slice(0, 1000);
    const sampleAnswer = w.sampleAnswerLines.join("\n").trim().slice(0, 1500);

    if (w.options.length >= 2) {
      const validIds = new Set(w.options.map((o) => o.id));
      let correct: string[] = [];
      let detectedBy: AzotaParsedQuestion["detectedBy"] = "default";

      // Priority 1: Underline / Red text / Highlight from Word
      const styleMarked = w.options.filter((o) => o.markedByStyle).map((o) => o.id);
      // Priority 2: Explicit marker (*A., [x] A., <u>A.</u>)
      const textMarked = w.options.filter((o) => o.markedByText).map((o) => o.id);
      // Priority 3: Inline or global "Đáp án: X"
      const keyMarked = [
        ...w.explicitKeys,
        ...(globalAnswerKeys.get(w.num) || []),
        ...(globalAnswerKeys.get(i + 1) || []),
      ].filter((id) => validIds.has(id));
      // Priority 4: Bold option label ONLY if a strict subset of options is bolded
      const boldMarked = w.options.filter((o) => o.boldLabel).map((o) => o.id);

      if (styleMarked.length > 0 && styleMarked.length < w.options.length) {
        correct = [...new Set(styleMarked)];
        detectedBy = "underline_or_red";
      } else if (textMarked.length > 0) {
        correct = [...new Set(textMarked)];
        detectedBy = "marker";
      } else if (keyMarked.length > 0) {
        correct = [...new Set(keyMarked)];
        detectedBy = "answer_key";
      } else if (boldMarked.length > 0 && boldMarked.length < w.options.length) {
        correct = [...new Set(boldMarked)];
        detectedBy = "underline_or_red";
      } else {
        correct = [w.options[0].id];
        detectedBy = "default";
        warnings.push(
          `Câu #${questions.length + 1} chưa nhận diện được đáp án bôi đỏ/gạch chân — tạm chọn ${w.options[0].id}, vui lòng kiểm tra lại.`,
        );
      }

      questions.push({
        index: questions.length + 1,
        questionFormat: correct.length > 1 ? "MCQ_MULTI" : "MCQ_SINGLE",
        questionText: qText,
        mcqOptions: w.options.slice(0, 6).map((o) => ({
          id: o.id,
          text: o.text.slice(0, 320),
        })),
        mcqCorrectOptions: correct.sort(),
        mcqExplanation: explanation,
        sampleAnswer,
        detectedBy,
      });
    } else {
      questions.push({
        index: questions.length + 1,
        questionFormat: "ESSAY",
        questionText: qText,
        mcqOptions: [],
        mcqCorrectOptions: [],
        mcqExplanation: explanation,
        sampleAnswer,
        detectedBy: "essay",
      });
    }
  }

  // Fallback for simple plain-text lists (1 line = 1 question without "Câu 1:")
  if (questions.length === 0 && paragraphs.length > 0) {
    for (const para of paragraphs.slice(0, MAX_QUESTIONS)) {
      const cleaned = para.text.replace(/^[-•*]\s*/, "").trim().slice(0, 1500);
      if (cleaned.length < 8) continue;
      if (inspectPromptInjection(cleaned).detected) continue;
      questions.push({
        index: questions.length + 1,
        questionFormat: "ESSAY",
        questionText: cleaned,
        mcqOptions: [],
        mcqCorrectOptions: [],
        mcqExplanation: "",
        sampleAnswer: "",
        detectedBy: "essay",
      });
    }
  }

  const mcqCount = questions.filter((q) => q.questionFormat !== "ESSAY").length;
  const essayCount = questions.length - mcqCount;

  return {
    format,
    totalParsed: questions.length,
    mcqCount,
    essayCount,
    warnings,
    questions,
  };
}

export function parseAzotaInput(params: {
  fileName?: string;
  contentBase64?: string;
  rawText?: string;
}): AzotaParseResult {
  const fileName = String(params.fileName || "").trim();
  const lower = fileName.toLowerCase();

  if (params.contentBase64 && typeof params.contentBase64 === "string") {
    const cleanB64 = params.contentBase64.includes(",")
      ? params.contentBase64.slice(params.contentBase64.indexOf(",") + 1)
      : params.contentBase64;
    const buf = Buffer.from(cleanB64, "base64");
    if (!buf.length) {
      throw new Error("Tệp tải lên đang trống.");
    }
    if (buf.length > MAX_DOCX_BYTES) {
      throw new Error("Tệp vượt quá giới hạn tối đa 3 MB.");
    }
    const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
    if (lower.endsWith(".docx") || isZipMagic) {
      const paras = extractDocxParagraphs(buf);
      return parseAzotaParagraphs(paras, "docx");
    }
    const text = buf.toString("utf8");
    return parseAzotaParagraphs(buildParagraphsFromPlainText(text), "txt");
  }

  if (typeof params.rawText === "string" && params.rawText.trim()) {
    return parseAzotaParagraphs(buildParagraphsFromPlainText(params.rawText), "txt");
  }

  throw new Error("Vui lòng chọn file .docx/.txt hoặc dán nội dung bộ đề để hệ thống nhận diện.");
}

// ============================================================================
// MINIMAL ZERO-DEPENDENCY OOXML (.docx) TEMPLATE BUILDER (CRC32 + ZIP)
// ============================================================================

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const uncomp = entry.content;
    const comp = deflateRawSync(uncomp);
    const sum = crc32(uncomp);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(uncomp.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, comp);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(uncomp.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);

    offset += local.length + comp.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wParagraph(
  runs: Array<{ text: string; bold?: boolean; underline?: boolean; red?: boolean }>,
): string {
  const inner = runs
    .map((r) => {
      const props: string[] = [];
      if (r.bold) props.push("<w:b/>");
      if (r.underline) props.push('<w:u w:val="single"/>');
      if (r.red) props.push('<w:color w:val="C00000"/>');
      const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(r.text)}</w:t></w:r>`;
    })
    .join("");
  return `<w:p>${inner}</w:p>`;
}

export function buildAzotaSampleDocx(): Buffer {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const paragraphsXml = [
    wParagraph([{ text: "HƯỚNG DẪN SOẠN BỘ ĐỀ NHANH KIỂU AZOTA — HMB LIFE", bold: true }]),
    wParagraph([
      {
        text: "• Mỗi câu hỏi bắt đầu bằng 'Câu 1:', 'Câu 2:', ... — Các đáp án trắc nghiệm bắt đầu bằng A., B., C., D.",
      },
    ]),
    wParagraph([
      { text: "• Đánh dấu đáp án đúng bằng cách " },
      { text: "GẠCH CHÂN", underline: true, bold: true },
      { text: " hoặc " },
      { text: "BÔI ĐỎ", red: true, bold: true },
      { text: " chữ cái/nội dung đáp án (hoặc thêm dòng 'Đáp án: B')." },
    ]),
    wParagraph([
      {
        text: "• Với câu hỏi tự luận / phỏng vấn có sẵn câu trả lời mẫu, chỉ cần ghi thêm dòng 'Trả lời mẫu: ...' ngay dưới câu hỏi.",
      },
    ]),
    wParagraph([{ text: "" }]),
    // Question 1: Red-colored answer B
    wParagraph([
      {
        text: "Câu 1: Trong cấu trúc trả lời phỏng vấn STAR, chữ 'R' đại diện cho yếu tố nào?",
        bold: true,
      },
    ]),
    wParagraph([{ text: "A. Role — Vai trò của từng thành viên trong nhóm" }]),
    wParagraph([
      {
        text: "B. Result — Kết quả cụ thể, ưu tiên đo lường bằng số liệu thực tế",
        red: true,
        bold: true,
      },
    ]),
    wParagraph([{ text: "C. Research — Quá trình nghiên cứu trước khi làm" }]),
    wParagraph([{ text: "D. Review — Đánh giá lại từ quản lý trực tiếp" }]),
    wParagraph([
      {
        text: "Giải thích: Result là phần quan trọng nhất để chứng minh giá trị đóng góp của ứng viên bằng con số cụ thể.",
      },
    ]),
    wParagraph([{ text: "" }]),
    // Question 2: Underlined answer C
    wParagraph([
      {
        text: "Câu 2: HTTP Status Code nào cho biết máy chủ từ chối truy cập do người dùng không đủ quyền (đã đăng nhập)?",
        bold: true,
      },
    ]),
    wParagraph([{ text: "A. 400 Bad Request" }]),
    wParagraph([{ text: "B. 401 Unauthorized" }]),
    wParagraph([{ text: "C. 403 Forbidden", underline: true }]),
    wParagraph([{ text: "D. 404 Not Found" }]),
    wParagraph([
      {
        text: "Giải thích: 401 dùng khi chưa xác thực danh tính, còn 403 dùng khi đã đăng nhập nhưng không có quyền thao tác.",
      },
    ]),
    wParagraph([{ text: "" }]),
    // Question 3: Multi-select with 2 answers marked (both underlined & red)
    wParagraph([
      {
        text: "Câu 3: Chọn TẤT CẢ các biện pháp bảo mật hiệu quả để phòng chống SQL Injection (chọn 2 đáp án đúng):",
        bold: true,
      },
    ]),
    wParagraph([
      {
        text: "A. Sử dụng Prepared Statements / Parameterized Queries",
        underline: true,
        red: true,
      },
    ]),
    wParagraph([{ text: "B. Nối chuỗi trực tiếp input của người dùng sau khi đổi sang chữ thường" }]),
    wParagraph([
      {
        text: "C. Áp dụng nguyên tắc phân quyền tối thiểu (Least Privilege) cho tài khoản DB",
        underline: true,
        red: true,
      },
    ]),
    wParagraph([{ text: "D. Ẩn tên bảng bằng cách mã hóa Base64 phía trình duyệt" }]),
    wParagraph([
      {
        text: "Giải thích: Parameterized queries tách biệt dữ liệu và lệnh SQL; Least Privilege giảm thiểu thiệt hại nếu xảy ra sự cố.",
      },
    ]),
    wParagraph([{ text: "" }]),
    // Question 4: Ready-made Q&A / Essay with sample answer
    wParagraph([
      {
        text: "Câu 4: Hãy trình bày cách bạn xử lý khi một khách hàng doanh nghiệp phàn nàn về tiến độ bàn giao dự án bị chậm 3 ngày?",
        bold: true,
      },
    ]),
    wParagraph([
      {
        text: "Trả lời mẫu: Bước 1 lắng nghe và ghi nhận trách nhiệm minh bạch, không đổ lỗi. Bước 2 thông báo nguyên nhân rõ ràng kèm kế hoạch bù tiến độ cụ thể theo từng mốc giờ. Bước 3 chủ động cập nhật tiến độ mỗi ngày và thiết lập chốt kiểm soát sớm để tránh lặp lại.",
      },
    ]),
  ].join("");

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    <w:sectPr/>
  </w:body>
</w:document>`;

  return buildZipBuffer([
    { name: "[Content_Types].xml", content: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", content: Buffer.from(relsXml, "utf8") },
    { name: "word/document.xml", content: Buffer.from(documentXml, "utf8") },
  ]);
}

export function buildAzotaSampleTxt(): string {
  return [
    "HƯỚNG DẪN SOẠN ĐỀ NHANH (.TXT) — HMB LIFE (KIỂU AZOTA)",
    "- Trắc nghiệm: Đặt dấu * trước đáp án đúng (VD: *B. ...) hoặc ghi 'Đáp án: B' ở cuối câu.",
    "- Tự luận / Hỏi đáp sẵn: Ghi 'Câu 1: ...' rồi thêm dòng 'Trả lời mẫu: ...' ngay bên dưới.",
    "",
    "Câu 1: Trong cấu trúc trả lời phỏng vấn STAR, chữ 'R' đại diện cho yếu tố nào?",
    "A. Role — Vai trò của từng thành viên",
    "*B. Result — Kết quả cụ thể đo lường được bằng số liệu",
    "C. Research — Quá trình tìm hiểu thị trường",
    "D. Review — Đánh giá từ cấp trên",
    "Giải thích: Result giúp nhà tuyển dụng thấy ngay tác động thực tế của bạn.",
    "",
    "Câu 2: HTTP Status Code nào thể hiện người dùng đã đăng nhập nhưng không đủ quyền truy cập?",
    "A. 400 Bad Request",
    "B. 401 Unauthorized",
    "*C. 403 Forbidden",
    "D. 404 Not Found",
    "",
    "Câu 3: Chọn 2 kỹ thuật giúp tăng tốc tải trang web thực tế trên thiết bị di động:",
    "*A. Lazy-load hình ảnh & tối ưu kích thước WebP",
    "B. Tắt hoàn toàn caching phía trình duyệt",
    "*C. Nén phản hồi HTTP (Gzip/Brotli) và giảm kích thước bundle JS",
    "D. Chạy vòng lặp polling mỗi 100ms để kiểm tra dữ liệu",
    "",
    "Câu 4: Bạn xử lý thế nào khi khách hàng B2B không hài lòng về tiến độ triển khai?",
    "Trả lời mẫu: Lắng nghe thiện chí, xin lỗi minh bạch, đưa ra lộ trình khắc phục có mốc thời gian cụ thể và cập nhật chủ động đến khi bàn giao xong.",
    "",
  ].join("\n");
}
