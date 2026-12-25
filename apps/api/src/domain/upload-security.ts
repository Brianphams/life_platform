import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import type { Database } from "./database.js";

export type UploadThreatCode =
  | "UPLOAD_THROTTLED"
  | "INVALID_FILENAME"
  | "DISALLOWED_TYPE"
  | "MAGIC_MISMATCH"
  | "CORRUPT_IMAGE"
  | "PIXEL_BOMB"
  | "MALWARE_SIGNATURE"
  | "POLYGLOT_PAYLOAD"
  | "PDF_ACTIVE_EXPLOIT"
  | "OOXML_MACRO_OR_EMBED"
  | "OOXML_XXE"
  | "ZIP_BOMB"
  | "ZIP_TRAVERSAL"
  | "MALICIOUS_LINK"
  | "SSRF_LINK";

export type UploadInspectionResult = {
  safe: boolean;
  code?: UploadThreatCode;
  reason?: string;
  sha256: string;
  meta?: {
    width?: number;
    height?: number;
    mime?: string;
    linksFound?: number;
  };
};

// Standard benign industry antivirus test string (EICAR) — used strictly for detection
const EICAR_SIGNATURE =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

const MAX_IMAGE_DIMENSION = 6000;
const MAX_IMAGE_PIXELS = 25_000_000; // 25 MP pixel bomb ceiling
const MAX_ZIP_ENTRIES = 350;
const MAX_ZIP_ENTRY_BYTES = 6 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 24 * 1024 * 1024;
const MAX_ZIP_RATIO = 120;

const DANGEROUS_EXTENSIONS = new Set([
  "exe",
  "msi",
  "bat",
  "cmd",
  "ps1",
  "vbs",
  "vbe",
  "js",
  "jse",
  "wsf",
  "wsh",
  "scr",
  "pif",
  "com",
  "dll",
  "sys",
  "drv",
  "apk",
  "ipa",
  "dmg",
  "pkg",
  "iso",
  "img",
  "jar",
  "war",
  "hta",
  "lnk",
  "php",
  "phtml",
  "phar",
  "asp",
  "aspx",
  "jsp",
  "jspx",
  "cgi",
  "pl",
  "py",
  "sh",
  "bash",
  "zsh",
  "svg",
  "svgz",
  "html",
  "htm",
  "xhtml",
  "mhtml",
  "swf",
]);

const EXECUTABLE_URL_EXT_RE =
  /\.(?:exe|msi|bat|cmd|ps1|vbs|scr|dll|apk|dmg|iso|jar|hta|lnk|pif|com|sh|php)(?:[?#]|$)/i;

// Per-user malicious upload strike tracker (10-minute window, 15-minute cooldown after 5 strikes)
const uploadStrikes = new Map<
  string,
  { count: number; windowStart: number; lockedUntil: number }
>();

export function assertUploadNotThrottled(userId?: string | null): void {
  if (!userId) return;
  const now = Date.now();
  const rec = uploadStrikes.get(userId);
  if (!rec) return;
  if (rec.lockedUntil > now) {
    const mins = Math.max(1, Math.ceil((rec.lockedUntil - now) / 60_000));
    throw new Error(
      `Tài khoản đang bị tạm khóa tải tệp ${mins} phút do nhiều lần gửi tệp hoặc liên kết không an toàn.`,
    );
  }
  if (now - rec.windowStart > 10 * 60_000) {
    uploadStrikes.delete(userId);
  }
}

export function recordUploadStrike(userId?: string | null): void {
  if (!userId) return;
  const now = Date.now();
  const prev = uploadStrikes.get(userId);
  if (!prev || now - prev.windowStart > 10 * 60_000) {
    uploadStrikes.set(userId, { count: 1, windowStart: now, lockedUntil: 0 });
  } else {
    const nextCount = prev.count + 1;
    uploadStrikes.set(userId, {
      count: nextCount,
      windowStart: prev.windowStart,
      lockedUntil: nextCount >= 5 ? now + 15 * 60_000 : prev.lockedUntil,
    });
  }
  if (uploadStrikes.size > 4000) {
    for (const [k, v] of uploadStrikes.entries()) {
      if (now - v.windowStart > 20 * 60_000 && v.lockedUntil <= now) {
        uploadStrikes.delete(k);
      }
    }
  }
}

export function clearUploadStrikesForTest(): void {
  uploadStrikes.clear();
}

export function validateUploadFilename(
  fileName: string,
  allowedExtensions: string[],
): { ok: boolean; code?: UploadThreatCode; reason?: string; ext?: string } {
  if (typeof fileName !== "string" || !fileName.trim() || fileName.length > 255) {
    return { ok: false, code: "INVALID_FILENAME", reason: "Tên tệp không hợp lệ." };
  }
  if (/[\x00-\x1f\x7f]/.test(fileName) || fileName.includes("..") || /[\\/]/.test(fileName)) {
    return {
      ok: false,
      code: "INVALID_FILENAME",
      reason: "Tên tệp chứa ký tự hoặc đường dẫn không hợp lệ.",
    };
  }
  const lower = fileName.trim().toLowerCase();
  const parts = lower.split(".").filter(Boolean);
  if (parts.length < 2) {
    return {
      ok: false,
      code: "DISALLOWED_TYPE",
      reason: "Tệp tải lên phải có phần mở rộng hợp lệ.",
    };
  }
  const finalExt = parts[parts.length - 1];
  const allowedSet = new Set(allowedExtensions.map((e) => e.toLowerCase().replace(/^\./, "")));
  if (!allowedSet.has(finalExt)) {
    return {
      ok: false,
      code: "DISALLOWED_TYPE",
      reason: `Định dạng .${finalExt} không được phép tải lên ở mục này.`,
    };
  }
  // Block dangerous double extensions such as shell.php.jpg or payload.exe.pdf
  if (parts.length >= 3) {
    for (let i = 1; i < parts.length - 1; i++) {
      if (DANGEROUS_EXTENSIONS.has(parts[i])) {
        return {
          ok: false,
          code: "INVALID_FILENAME",
          reason: `Tên tệp chứa phần mở rộng kép nguy hiểm (.${parts[i]}.${finalExt}) và đã bị chặn.`,
        };
      }
    }
  }
  return { ok: true, ext: finalExt };
}

function sha256Of(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function scanMalwareAndPolyglotBytes(
  bytes: Buffer,
  opts: { allowHtmlMarkup?: boolean; isBinaryImage?: boolean },
): { code: UploadThreatCode; reason: string } | null {
  const sampleLen = Math.min(bytes.length, 4 * 1024 * 1024);
  const latin = bytes.subarray(0, sampleLen).toString("latin1");

  if (
    latin.includes(EICAR_SIGNATURE) ||
    latin.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE")
  ) {
    return {
      code: "MALWARE_SIGNATURE",
      reason: "Phát hiện chữ ký tệp mã độc (EICAR/Malware Signature). Tệp đã bị chặn ngay lập tức.",
    };
  }

  // Executable headers (PE MZ+PE, ELF, Mach-O)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4d &&
    bytes[1] === 0x5a // MZ at start
  ) {
    return {
      code: "MALWARE_SIGNATURE",
      reason: "Phát hiện tệp thực thi Windows (EXE/DLL) giả mạo định dạng. Đã bị chặn.",
    };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return {
      code: "MALWARE_SIGNATURE",
      reason: "Phát hiện tệp thực thi Linux (ELF) không được phép tải lên.",
    };
  }
  // Embedded PE header hidden inside polyglot payload
  const mzIdx = latin.indexOf("MZ");
  if (mzIdx >= 0 && mzIdx < latin.length - 64) {
    const windowStr = latin.slice(mzIdx, Math.min(latin.length, mzIdx + 512));
    if (windowStr.includes("PE\x00\x00") || windowStr.includes("This program cannot be run in DOS mode")) {
      return {
        code: "POLYGLOT_PAYLOAD",
        reason: "Phát hiện mã thực thi (PE/DOS) ẩn bên trong tệp tải lên.",
      };
    }
  }

  // Server-side webshell or active script tags embedded in images/PDFs
  if (/(?:<\?php|<\?=|<%\s*@?\s*page\b)/i.test(latin)) {
    return {
      code: "POLYGLOT_PAYLOAD",
      reason: "Phát hiện mã nguồn Webshell (PHP/JSP) ẩn bên trong tệp tải lên.",
    };
  }

  if (opts.isBinaryImage && !opts.allowHtmlMarkup) {
    if (
      /(?:<script[\s>]|<iframe[\s>]|<svg[\s>]|<object[\s>]|<embed[\s>]|onerror\s*=|onload\s*=|javascript\s*:)/i.test(
        latin,
      )
    ) {
      return {
        code: "POLYGLOT_PAYLOAD",
        reason: "Phát hiện mã kịch bản HTML/SVG/XSS nhúng trong tệp ảnh (Image Polyglot). Đã bị chặn.",
      };
    }
  }

  return null;
}

function isPrivateOrSsrfHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "localhost.localdomain" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    host === "metadata.google.internal" ||
    host === "metadata"
  ) {
    return true;
  }
  // Integer / octal / hex IP obfuscation (e.g., 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  if (/^0[0-7]+\./.test(host)) return true;

  // IPv6 loopback / unique local / link-local / IPv4-mapped
  if (
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("::ffff:127.") ||
    host.startsWith("::ffff:10.") ||
    host.startsWith("::ffff:192.168.") ||
    host.startsWith("::ffff:169.254.") ||
    host.startsWith("::ffff:0.")
  ) {
    return true;
  }

  // IPv4 literal check
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    // Raw public IP links in user documents/jobs are high phishing/malware risk
    return true;
  }

  return false;
}

export type LinkScanReport = {
  safe: boolean;
  code?: UploadThreatCode;
  reason?: string;
  flaggedUrl?: string;
  linksFound: number;
};

/**
 * Scans raw text or an explicit list of URLs for dangerous protocols, SSRF private/metadata
 * hosts, direct executable download links, credential phishing, homograph lookalikes, and
 * optionally Admin-managed scam_blocklist domains.
 */
export async function scanMaliciousLinks(
  input: string | string[],
  opts?: { db?: Database | null; allowRawTextExtraction?: boolean },
): Promise<LinkScanReport> {
  const urls: string[] = [];
  if (Array.isArray(input)) {
    for (const u of input) {
      if (typeof u === "string" && u.trim()) urls.push(u.trim());
    }
  } else if (typeof input === "string" && input.trim()) {
    const raw = input.slice(0, 200_000);
    // Catch dangerous non-http protocols explicitly
    const dangerousProtoRe =
      /\b(?:javascript|vbscript|file|gopher)\s*:[^\s"'<>)]{0,160}|data\s*:\s*(?:text\/html|image\/svg\+xml|application\/x-msdownload)/gi;
    const protoMatch = dangerousProtoRe.exec(raw);
    if (protoMatch) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: `Phát hiện giao thức liên kết nguy hiểm (${protoMatch[0].slice(0, 48)}) trong nội dung.`,
        flaggedUrl: protoMatch[0].slice(0, 120),
        linksFound: 1,
      };
    }
    const httpRe = /https?:\/\/[^\s"'<>)\]]{4,320}/gi;
    let m: RegExpExecArray | null;
    while ((m = httpRe.exec(raw)) !== null && urls.length < 60) {
      urls.push(m[0].replace(/[.,;:!?]+$/, ""));
    }
  }

  if (urls.length === 0) {
    return { safe: true, linksFound: 0 };
  }

  let blockedDomains = new Set<string>();
  if (opts?.db) {
    const rows = await opts.db
      .all(
        "SELECT value_norm FROM scam_blocklist WHERE is_active=1 AND kind IN ('DOMAIN','URL') LIMIT 500",
      )
      .catch(() => []);
    blockedDomains = new Set(
      rows
        .map((r) => String(r.value_norm || "").trim().toLowerCase())
        .filter(Boolean),
    );
  }

  for (const candidate of urls) {
    const lower = candidate.toLowerCase();
    if (
      /^(?:javascript|vbscript|file|gopher|ftp):/i.test(lower) ||
      /^data:(?:text\/html|image\/svg|application\/x-)/i.test(lower)
    ) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: "Phát hiện liên kết chứa giao thức nguy hiểm bị cấm.",
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }

    if (!["http:", "https:"].includes(parsed.protocol)) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: `Giao thức ${parsed.protocol} không được phép trong liên kết.`,
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    if (parsed.username || parsed.password) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: "Phát hiện liên kết giả mạo chứa thông tin đăng nhập (user:pass@host).",
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    const hostname = parsed.hostname.toLowerCase();
    if (isPrivateOrSsrfHost(hostname)) {
      return {
        safe: false,
        code: "SSRF_LINK",
        reason: `Liên kết trỏ về địa chỉ nội bộ hoặc IP trần (${hostname}) bị chặn để chống tấn công SSRF/Phishing.`,
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    if (hostname.includes("xn--")) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: `Tên miền mã hóa Punycode (${hostname}) bị chặn để phòng chống giả mạo tên miền (Homograph Phishing).`,
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    if (EXECUTABLE_URL_EXT_RE.test(parsed.pathname)) {
      return {
        safe: false,
        code: "MALICIOUS_LINK",
        reason: `Liên kết dẫn tới tệp thực thi nguy hiểm (${parsed.pathname.slice(-24)}) đã bị chặn.`,
        flaggedUrl: candidate.slice(0, 120),
        linksFound: urls.length,
      };
    }

    if (blockedDomains.size > 0) {
      const domainMatch = Array.from(blockedDomains).some(
        (d) => hostname === d || hostname.endsWith(`.${d}`) || lower.includes(d),
      );
      if (domainMatch) {
        return {
          safe: false,
          code: "MALICIOUS_LINK",
          reason: `Tên miền ${hostname} nằm trong danh sách đen lừa đảo / mã độc của HMB Life.`,
          flaggedUrl: candidate.slice(0, 120),
          linksFound: urls.length,
        };
      }
    }
  }

  return { safe: true, linksFound: urls.length };
}

function parsePngDimensions(bytes: Buffer): { width: number; height: number; hasIend: boolean } | null {
  if (
    bytes.length < 33 ||
    !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
  ) {
    return null;
  }
  if (bytes.subarray(12, 16).toString("ascii") !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  // Confirm IEND chunk exists near the end
  const tailStart = Math.max(0, bytes.length - 64);
  const hasIend = bytes.subarray(tailStart).includes(Buffer.from("IEND", "ascii"));
  return { width, height, hasIend };
}

function parseJpegDimensions(bytes: Buffer): { width: number; height: number; hasEoi: boolean } | null {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return null;
  }
  // Check trailing EOI (FF D9) within the last 16 bytes
  let hasEoi = false;
  for (let i = bytes.length - 2; i >= Math.max(2, bytes.length - 16); i--) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
      hasEoi = true;
      break;
    }
  }
  let offset = 2;
  let width = 0;
  let height = 0;
  let steps = 0;
  while (offset + 4 < bytes.length && steps < 400) {
    steps++;
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];
    // Standalone markers without length
    if (marker === 0xd9 || marker === 0xda) break;
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
    if (offset + 2 > bytes.length) break;
    const segLen = bytes.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 7 <= bytes.length) {
      height = bytes.readUInt16BE(offset + 3);
      width = bytes.readUInt16BE(offset + 5);
      break;
    }
    offset += segLen;
  }
  return { width, height, hasEoi };
}

function parseWebpDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (
    bytes.length < 30 ||
    bytes.subarray(0, 4).toString("ascii") !== "RIFF" ||
    bytes.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    return null;
  }
  const chunk = bytes.subarray(12, 16).toString("ascii");
  if (chunk === "VP8 " && bytes.length >= 30) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunk === "VP8X" && bytes.length >= 30) {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  return null;
}

/**
 * Deep structural inspection for uploaded JPG/PNG/WebP images:
 * Magic bytes + structure integrity + real dimensions + Pixel Bomb guard + Polyglot/Malware scan.
 */
export function inspectUploadedImage(
  bytes: Buffer,
  expectedMime?: "image/jpeg" | "image/png" | "image/webp" | null,
): UploadInspectionResult {
  const sha256 = sha256Of(bytes);
  if (!bytes || bytes.length < 16) {
    return {
      safe: false,
      code: "CORRUPT_IMAGE",
      reason: "Tệp ảnh rỗng hoặc bị hỏng cấu trúc.",
      sha256,
    };
  }

  const threat = scanMalwareAndPolyglotBytes(bytes, { isBinaryImage: true });
  if (threat) {
    return { safe: false, code: threat.code, reason: threat.reason, sha256 };
  }

  let detectedMime: "image/jpeg" | "image/png" | "image/webp" | null = null;
  let width = 0;
  let height = 0;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedMime = "image/jpeg";
    const info = parseJpegDimensions(bytes);
    if (!info || !info.hasEoi || info.width <= 0 || info.height <= 0) {
      return {
        safe: false,
        code: "CORRUPT_IMAGE",
        reason: "Ảnh JPEG bị hỏng, cắt cụt hoặc thiếu thông số khung hình hợp lệ.",
        sha256,
      };
    }
    width = info.width;
    height = info.height;
  } else if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    detectedMime = "image/png";
    const info = parsePngDimensions(bytes);
    if (!info || !info.hasIend || info.width <= 0 || info.height <= 0) {
      return {
        safe: false,
        code: "CORRUPT_IMAGE",
        reason: "Ảnh PNG không hợp lệ, bị hỏng hoặc thiếu phần kết thúc IEND.",
        sha256,
      };
    }
    width = info.width;
    height = info.height;
  } else if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    detectedMime = "image/webp";
    const info = parseWebpDimensions(bytes);
    if (!info || info.width <= 0 || info.height <= 0) {
      return {
        safe: false,
        code: "CORRUPT_IMAGE",
        reason: "Ảnh WebP bị hỏng cấu trúc VP8/VP8L/VP8X.",
        sha256,
      };
    }
    width = info.width;
    height = info.height;
  }

  if (!detectedMime) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Nội dung tệp không phải ảnh JPG, PNG hoặc WebP hợp lệ.",
      sha256,
    };
  }
  if (expectedMime && expectedMime !== detectedMime) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Định dạng ảnh thực tế không khớp với kiểu tệp khai báo.",
      sha256,
    };
  }

  if (
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return {
      safe: false,
      code: "PIXEL_BOMB",
      reason: `Ảnh vượt quá giới hạn kích thước an toàn (${width}x${height}px — tối đa ${MAX_IMAGE_DIMENSION}px / 25MP để tránh treo thiết bị).`,
      sha256,
      meta: { width, height, mime: detectedMime },
    };
  }

  return {
    safe: true,
    sha256,
    meta: { width, height, mime: detectedMime },
  };
}

/**
 * Deep PDF security inspection:
 * Magic-byte + EOF check + Malware/Polyglot + Active PDF exploit objects + Embedded URI scanner.
 */
export async function inspectUploadedPdf(
  bytes: Buffer,
  opts?: { db?: Database | null },
): Promise<UploadInspectionResult> {
  const sha256 = sha256Of(bytes);
  if (!bytes || bytes.length < 32) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Tệp PDF rỗng hoặc không hợp lệ.",
      sha256,
    };
  }

  const threat = scanMalwareAndPolyglotBytes(bytes, { isBinaryImage: false });
  if (threat) {
    return { safe: false, code: threat.code, reason: threat.reason, sha256 };
  }

  const head = bytes.subarray(0, Math.min(bytes.length, 1024)).toString("latin1");
  if (!head.includes("%PDF-")) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Nội dung tệp không khớp chữ ký %PDF- hợp lệ.",
      sha256,
    };
  }
  const tail = bytes.subarray(Math.max(0, bytes.length - 4096)).toString("latin1");
  if (!tail.includes("%%EOF")) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Tệp PDF bị hỏng hoặc cắt cụt cấu trúc (thiếu %%EOF).",
      sha256,
    };
  }

  const fullLatin = bytes.subarray(0, Math.min(bytes.length, 8 * 1024 * 1024)).toString("latin1");

  // Active exploit PDF dictionary keys
  const activePdfPattern =
    /\/(?:JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|RichMedia|XFA|SubmitForm|ImportData|GoToR)\b/;
  const activeMatch = activePdfPattern.exec(fullLatin);
  if (activeMatch) {
    return {
      safe: false,
      code: "PDF_ACTIVE_EXPLOIT",
      reason: `Tệp PDF chứa thành phần thực thi/tự kích hoạt nguy hiểm (${activeMatch[0]}) và đã bị chặn để bảo vệ hệ thống.`,
      sha256,
    };
  }

  // Extract PDF /URI (...) annotations & inspect every link
  const uriUrls: string[] = [];
  const uriRe = /\/URI\s*\(([^)]{1,400})\)/g;
  let m: RegExpExecArray | null;
  while ((m = uriRe.exec(fullLatin)) !== null && uriUrls.length < 80) {
    uriUrls.push(m[1].replace(/\\([()\\])/g, "$1").trim());
  }
  if (uriUrls.length > 0) {
    const linkCheck = await scanMaliciousLinks(uriUrls, { db: opts?.db });
    if (!linkCheck.safe) {
      return {
        safe: false,
        code: linkCheck.code,
        reason: `Phát hiện liên kết nguy hiểm bên trong PDF: ${linkCheck.reason}`,
        sha256,
        meta: { linksFound: linkCheck.linksFound },
      };
    }
  }

  return { safe: true, sha256, meta: { linksFound: uriUrls.length } };
}

/**
 * Deep OOXML (.docx / .pptx / .xlsx) security inspection:
 * ZIP magic + EOCD + Traversal + Macro/Executable entries + ZIP Bomb ratio + XXE + External _rels links.
 */
export async function inspectUploadedOoxml(
  bytes: Buffer,
  opts?: { db?: Database | null },
): Promise<UploadInspectionResult> {
  const sha256 = sha256Of(bytes);
  if (
    !bytes ||
    bytes.length < 22 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Tệp không đúng cấu trúc nén OpenXML (.docx/.pptx/.xlsx).",
      sha256,
    };
  }

  const threat = scanMalwareAndPolyglotBytes(bytes, { isBinaryImage: false });
  if (threat) {
    return { safe: false, code: threat.code, reason: threat.reason, sha256 };
  }

  // Find EOCD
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
  if (eocdOffset < 0) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Cấu trúc nén của tệp tài liệu bị hỏng.",
      sha256,
    };
  }

  const totalEntries = bytes.readUInt16LE(eocdOffset + 10);
  const cdSize = bytes.readUInt32LE(eocdOffset + 12);
  const cdOffset = bytes.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    return {
      safe: false,
      code: "ZIP_BOMB",
      reason: `Tệp chứa quá nhiều thành phần lồng nhau (${totalEntries} > ${MAX_ZIP_ENTRIES}), bị chặn để chống ZIP Bomb.`,
      sha256,
    };
  }
  if (cdOffset + cdSize > bytes.length) {
    return {
      safe: false,
      code: "MAGIC_MISMATCH",
      reason: "Mục lục nén của tệp bị sai lệch kích thước.",
      sha256,
    };
  }

  let totalUncompressed = 0;
  let cursor = cdOffset;
  const externalLinks: string[] = [];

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

    // Path traversal inside ZIP
    if (entryName.includes("..") || entryName.startsWith("/") || /^[a-z]:/i.test(entryName)) {
      return {
        safe: false,
        code: "ZIP_TRAVERSAL",
        reason: `Phát hiện đường dẫn thoát thư mục nguy hiểm (${entryName.slice(0, 60)}) bên trong tệp nén.`,
        sha256,
      };
    }

    const lowerName = entryName.toLowerCase();
    // Block VBA macros, ActiveX, embedded OLE executables, dangerous extensions inside archive
    if (
      lowerName.includes("vbaproject") ||
      lowerName.includes("activex/") ||
      lowerName.includes("oleobject") ||
      /\.(?:exe|msi|bat|cmd|ps1|vbs|scr|dll|apk|jar|hta|lnk|php|svg|html|htm|bin)$/i.test(lowerName)
    ) {
      return {
        safe: false,
        code: "OOXML_MACRO_OR_EMBED",
        reason: `Phát hiện Macro VBA hoặc tệp nhúng nguy hiểm (${entryName.slice(0, 64)}) bên trong tài liệu Office.`,
        sha256,
      };
    }

    // ZIP bomb checks (absolute limits + extreme compression ratio)
    if (uncompSize > MAX_ZIP_ENTRY_BYTES) {
      return {
        safe: false,
        code: "ZIP_BOMB",
        reason: "Thành phần bên trong tệp vượt giới hạn giải nén an toàn (6 MB/mục).",
        sha256,
      };
    }
    if (uncompSize >= 65_536 && compSize > 0 && uncompSize / compSize > MAX_ZIP_RATIO) {
      return {
        safe: false,
        code: "ZIP_BOMB",
        reason: "Phát hiện tỉ lệ nén bất thường (nghi vấn ZIP Bomb). Tệp đã bị chặn.",
        sha256,
      };
    }
    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) {
      return {
        safe: false,
        code: "ZIP_BOMB",
        reason: "Tổng dung lượng giải nén vượt giới hạn an toàn (24 MB).",
        sha256,
      };
    }

    // Inspect XML & .rels entries for XXE, EICAR, script, and malicious external hyperlinks
    if (/\.(?:xml|rels)$/i.test(lowerName) && localHeaderOffset + 30 <= bytes.length) {
      if (bytes.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
      const localNameLen = bytes.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = bytes.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd > bytes.length) continue;

      const rawSlice = bytes.subarray(dataStart, dataEnd);
      let inflated: Buffer;
      try {
        inflated =
          method === 0
            ? rawSlice
            : method === 8
              ? inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES })
              : Buffer.alloc(0);
      } catch {
        return {
          safe: false,
          code: "ZIP_BOMB",
          reason: "Dữ liệu nén bên trong tài liệu vượt giới hạn bộ nhớ an toàn.",
          sha256,
        };
      }

      const xml = inflated.toString("utf8");
      if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
        return {
          safe: false,
          code: "OOXML_XXE",
          reason: "Phát hiện cấu trúc XML độc hại (XXE / DOCTYPE Entity) trong tài liệu Office.",
          sha256,
        };
      }
      if (xml.includes(EICAR_SIGNATURE)) {
        return {
          safe: false,
          code: "MALWARE_SIGNATURE",
          reason: "Phát hiện chữ ký tệp mã độc bên trong tài liệu Office.",
          sha256,
        };
      }
      if (lowerName.endsWith(".rels")) {
        const targetRe = /Target="([^"]{4,400})"/gi;
        let m: RegExpExecArray | null;
        while ((m = targetRe.exec(xml)) !== null && externalLinks.length < 80) {
          const val = m[1].trim();
          if (/^(?:https?|javascript|vbscript|file|ftp|data):/i.test(val)) {
            externalLinks.push(val);
          }
        }
      }
    }
  }

  if (externalLinks.length > 0) {
    const linkCheck = await scanMaliciousLinks(externalLinks, { db: opts?.db });
    if (!linkCheck.safe) {
      return {
        safe: false,
        code: linkCheck.code,
        reason: `Phát hiện liên kết độc hại trong tài liệu Office: ${linkCheck.reason}`,
        sha256,
        meta: { linksFound: linkCheck.linksFound },
      };
    }
  }

  return { safe: true, sha256, meta: { linksFound: externalLinks.length } };
}

/**
 * Persists a blocked upload security event to content_safety_events (NEVER stores malicious bytes).
 */
export async function logUploadSecurityBlock(
  db: Database | null | undefined,
  opts: {
    userId?: string | null;
    endpoint: string;
    fileName?: string;
    result: UploadInspectionResult | LinkScanReport;
  },
): Promise<void> {
  recordUploadStrike(opts.userId);
  if (!db) return;
  try {
    const code = opts.result.code || "UPLOAD_BLOCKED";
    const reason = opts.result.reason || "Tệp tải lên bị tường lửa bảo mật chặn.";
    const sha = "sha256" in opts.result ? opts.result.sha256 : "";
    const excerpt = [
      `[${code}]`,
      opts.endpoint,
      opts.fileName ? `file=${opts.fileName.slice(0, 80)}` : "",
      sha ? `sha256=${sha.slice(0, 16)}` : "",
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 260);
    await db.write("content_safety_events", {
      userId: opts.userId || null,
      scope: "UPLOAD_SECURITY",
      targetId: null,
      action: "BLOCKED",
      severity: "HIGH",
      categories: [code],
      reason: reason.slice(0, 500),
      source: "UPLOAD_FIREWALL",
      contentExcerpt: excerpt,
    });
  } catch {
    // Telemetry failures never mask the security rejection itself
  }
}
