import type { InterviewIndustryCode, InterviewLevelCode } from "./interview-taxonomy.js";

export const MAX_VOICE_BYTES = 8 * 1024 * 1024; // 8 MB binary (~3 min lossless 16kHz WAV or 30 min Opus)
export const MIN_VOICE_BYTES = 512;
export const MAX_VOICE_DURATION_SEC = 195;

export type ValidatedAudio = {
  bytes: Buffer;
  mimeType: string;
  extension: "webm" | "mp4" | "ogg" | "wav" | "mp3";
};

/**
 * Validate base64 audio payload using actual container Magic Bytes (defense-in-depth against spoofed MIME/extensions).
 */
export function validateAudioPayload(
  rawBase64: string,
  declaredMime = "",
): ValidatedAudio {
  if (typeof rawBase64 !== "string" || !rawBase64.trim()) {
    throw new Error("Không nhận được dữ liệu âm thanh ghi âm.");
  }
  const stripped = rawBase64
    .trim()
    .replace(/^data:[^,]+;base64,/i, "")
    .replace(/\s+/g, "");

  if (stripped.length > Math.ceil((MAX_VOICE_BYTES * 4) / 3) + 64) {
    throw new Error("Đoạn ghi âm vượt quá giới hạn 8 MB. Hãy nói ngắn gọn dưới 3 phút.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
    throw new Error("Định dạng dữ liệu âm thanh không hợp lệ.");
  }

  const bytes = Buffer.from(stripped, "base64");
  if (bytes.length < MIN_VOICE_BYTES) {
    throw new Error("Đoạn ghi âm quá ngắn hoặc trống. Hãy kiểm tra micro và thử nói lại.");
  }
  if (bytes.length > MAX_VOICE_BYTES) {
    throw new Error("Đoạn ghi âm vượt quá giới hạn 8 MB.");
  }

  // Detect real container by Magic Bytes
  const isWebm =
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3;
  const isMp4 =
    bytes.length >= 12 &&
    bytes.subarray(4, 8).toString("ascii") === "ftyp";
  const isOgg =
    bytes.length >= 4 &&
    bytes.subarray(0, 4).toString("ascii") === "OggS";
  const isWav =
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WAVE";
  const isMp3 =
    bytes.length >= 4 &&
    (bytes.subarray(0, 3).toString("ascii") === "ID3" ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));

  if (isWebm) return { bytes, mimeType: "audio/webm", extension: "webm" };
  if (isMp4) {
    const mime = /m4a/i.test(declaredMime) ? "audio/mp4" : "audio/mp4";
    return { bytes, mimeType: mime, extension: "mp4" };
  }
  if (isOgg) return { bytes, mimeType: "audio/ogg", extension: "ogg" };
  if (isWav) return { bytes, mimeType: "audio/wav", extension: "wav" };
  if (isMp3) return { bytes, mimeType: "audio/mpeg", extension: "mp3" };

  throw new Error(
    "Tệp âm thanh không đúng định dạng hỗ trợ (WebM, MP4/M4A, OGG, WAV hoặc MP3).",
  );
}

const WHISPER_HALLUCINATION_PATTERNS: RegExp[] = [
  /c[aả]m\s*[oơ]n\s*(c[aá]c\s*b[aạ]n|qu[yý]\s*v[iị]|m[oọ]i\s*ng[uư][oờ]i)\s*[dđ][aã]\s*(theo\s*d[oõ]i|l[aắ]ng\s*nghe|xem)/i,
  /(h[aã]y|nh[oớ])\s*(subscribe|[dđ][aă]ng\s*k[yý]\s*k[eê]nh|like\s*v[aà]\s*share)/i,
  /ph[uụ]\s*[dđ][eề]\s*([dđ][uư][oợ]c\s*)?(th[uự]c\s*hi[eệ]n|bi[eê]n\s*d[iị]ch)\s*b[oở]i/i,
  /h[eẹ]n\s*g[aặ]p\s*l[aạ]i\s*(c[aá]c\s*b[aạ]n\s*)?(trong|ở)\s*(nh[uữ]ng\s*)?video/i,
  /^thank\s+you(\s+very\s+much)?(\s+for\s+watching)?[.!?\s]*$/i,
  /^subtitles?\s+by\b/i,
  /^mbc\s+news\b/i,
];

export function detectWhisperHallucination(
  transcript: string,
  durationSec: number,
  silenceRatio = 0,
): { isHallucination: boolean; reason?: string } {
  const clean = String(transcript || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);

  if (!clean || words.length < 2) {
    return {
      isHallucination: true,
      reason: "Không ghi nhận được giọng nói rõ ràng. Hãy kiểm tra micro và nói gần hơn.",
    };
  }
  if (silenceRatio >= 0.97 && words.length <= 6) {
    return {
      isHallucination: true,
      reason: "Âm thanh micro quá nhỏ hoặc bị tắt tiếng. Hãy bật micro và thử ghi âm lại.",
    };
  }
  if (
    words.length <= 24 &&
    WHISPER_HALLUCINATION_PATTERNS.some((re) => re.test(clean))
  ) {
    return {
      isHallucination: true,
      reason: "Micro không thu được câu trả lời rõ ràng (chỉ có tạp âm nền). Hãy thử nói lại gần micro hơn.",
    };
  }
  if (durationSec > 0 && durationSec < 1.5 && words.length < 4) {
    return {
      isHallucination: true,
      reason: "Đoạn ghi âm quá ngắn. Hãy giữ ghi âm và trình bày đầy đủ ý của bạn.",
    };
  }
  return { isHallucination: false };
}

const INDUSTRY_STT_GLOSSARY: Record<InterviewIndustryCode, string> = {
  SALES_RETAIL: "B2B, B2C, KPI, CRM, pipeline, ROI, SLA, chốt hợp đồng, chiết khấu, doanh thu, công nợ.",
  FINANCE_BANKING: "VAS, IFRS, báo cáo tài chính, khấu hao, dòng tiền, kiểm toán, thuế GTGT, TNDN, tín dụng, CIC, CASA, NIM.",
  MARKETING_MEDIA: "ROAS, CPA, CPC, CTR, CPM, SEO, SEM, branding, funnel, retention, chuyển đổi, ngân sách.",
  HR_OPERATIONS: "C&B, BHXH, KPI, OKR, SLA, tuyển dụng, onboarding, PIP, HRBP, đánh giá năng lực, P&L.",
  HEALTHCARE_PHARMA: "GPP, GSP, WWHAM, dược lâm sàng, tương tác thuốc, phác đồ, tuân thủ điều trị, y đức.",
  EDUCATION_TRAINING: "IELTS, sư phạm, giáo án, đánh giá năng lực, lộ trình học tập, phản hồi phụ huynh.",
  LEGAL_LOGISTICS: "Incoterms, FOB, CIF, EXW, L/C, vận đơn B/L, hải quan, hợp đồng thương mại, phạt vi phạm 8%.",
  TECH_PRODUCT: "API, backend, frontend, latency, throughput, SLA, microservice, database, cache, CI/CD, sprint, trade-off.",
};

export function buildSttIndustryPrompt(
  industry?: string,
  skillTag?: string,
): string {
  // Pure Vietnamese domain glossary without meta-instructions so transcribe models
  // never truncate or summarize long real-mic answers across natural pauses.
  const glossary =
    industry && industry in INDUSTRY_STT_GLOSSARY
      ? INDUSTRY_STT_GLOSSARY[industry as InterviewIndustryCode]
      : "KPI, ROI, SLA, quy trình, kết quả, kinh nghiệm, dự án.";
  const skill = skillTag ? `${skillTag}. ` : "";
  return `${skill}${glossary}`.trim().slice(0, 260);
}

export type VoiceMetrics = {
  durationSec: number;
  wordCount: number;
  wpm: number;
  wpmBand: "SLOW" | "IDEAL" | "FAST";
  fillerCount: number;
  fillerRate: number;
  topFillers: Array<{ word: string; count: number }>;
  pauseCount: number;
  silenceRatio: number;
  durationBand: "TOO_SHORT" | "IDEAL" | "TOO_LONG";
  deliveryScore: number;
  deliveryFeedback: string[];
};

const MULTI_WORD_FILLERS: Array<{ label: string; re: RegExp }> = [
  { label: "kiểu như", re: /(?<![\p{L}\p{N}])ki[eể]u\s+nh[uư](?![\p{L}\p{N}])/giu },
  { label: "kiểu là", re: /(?<![\p{L}\p{N}])ki[eể]u\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "nói chung là", re: /(?<![\p{L}\p{N}])n[oó]i\s+chung\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "thực ra thì", re: /(?<![\p{L}\p{N}])th[uự]c\s+ra\s+th[iì](?![\p{L}\p{N}])/giu },
  { label: "thật ra thì", re: /(?<![\p{L}\p{N}])th[aậ]t\s+ra\s+th[iì](?![\p{L}\p{N}])/giu },
  { label: "cơ bản là", re: /(?<![\p{L}\p{N}])c[oơ]\s+b[aả]n\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "gọi là", re: /(?<![\p{L}\p{N}])g[oọ]i\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "thì là", re: /(?<![\p{L}\p{N}])th[iì]\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "mà là", re: /(?<![\p{L}\p{N}])m[aà]\s+l[aà](?![\p{L}\p{N}])/giu },
  { label: "đúng không ạ", re: /(?<![\p{L}\p{N}])[dđ][uú]ng\s+kh[oô]ng\s+[aạ](?![\p{L}\p{N}])/giu },
];

const SINGLE_WORD_FILLERS: Array<{ label: string; re: RegExp }> = [
  { label: "ờm / ừm", re: /(?<![\p{L}\p{N}])(ờm|ừm|ầm|um+|uh+|ah+)(?![\p{L}\p{N}])/giu },
  { label: "ờ / à", re: /(?:^|[,.…;!?—-]\s*)(ờ|à)(?![\p{L}\p{N}])/giu },
];

/**
 * Deterministic zero-cost Vietnamese speaking delivery analytics:
 * WPM calibration, Vietnamese hesitation/filler detection, pause/duration grading.
 */
export function analyzeVoiceDelivery(params: {
  transcript: string;
  durationSec: number;
  pauseCount?: number;
  silenceRatio?: number;
  level?: InterviewLevelCode | string;
}): VoiceMetrics {
  const clean = String(params.transcript || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // Clamp plausible duration (at least 1s, up to 300s)
  const rawDur = Number(params.durationSec);
  const durationSec = Number.isFinite(rawDur) && rawDur >= 1
    ? Math.min(300, Math.round(rawDur * 10) / 10)
    : Math.max(5, Math.round((wordCount / 130) * 60));

  const pauseCount = Math.max(0, Math.min(50, Math.round(Number(params.pauseCount || 0))));
  const silenceRatio = Math.max(
    0,
    Math.min(1, Math.round(Number(params.silenceRatio || 0) * 100) / 100),
  );

  // Compute speaking rate over net speaking time (exclude excessive silence so WPM reflects real cadence)
  const effectiveSec = Math.max(
    durationSec * 0.45,
    durationSec * (1 - Math.min(0.55, silenceRatio * 0.7)),
  );
  const wpm = effectiveSec > 0 ? Math.round((wordCount / effectiveSec) * 60) : 0;
  const wpmBand: VoiceMetrics["wpmBand"] =
    wpm < 95 ? "SLOW" : wpm > 165 ? "FAST" : "IDEAL";

  // Count Vietnamese filler words cleanly
  const fillerMap = new Map<string, number>();
  for (const { label, re } of [...MULTI_WORD_FILLERS, ...SINGLE_WORD_FILLERS]) {
    const matches = clean.match(re);
    if (matches && matches.length > 0) {
      fillerMap.set(label, (fillerMap.get(label) || 0) + matches.length);
    }
  }
  const topFillers = [...fillerMap.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const fillerCount = [...fillerMap.values()].reduce((a, b) => a + b, 0);
  const fillerRate =
    wordCount > 0 ? Math.round((fillerCount / wordCount) * 1000) / 10 : 0; // percent (e.g., 3.5%)

  const isHigherLevel = ["MID", "SENIOR", "MANAGER"].includes(
    String(params.level || "").toUpperCase(),
  );
  const minIdealSec = isHigherLevel ? 35 : 20;
  const maxIdealSec = 165;
  const durationBand: VoiceMetrics["durationBand"] =
    durationSec < minIdealSec
      ? "TOO_SHORT"
      : durationSec > maxIdealSec
        ? "TOO_LONG"
        : "IDEAL";

  // Score delivery 0..100 cleanly
  let score = 92;
  if (wpmBand === "FAST") score -= Math.min(18, Math.round((wpm - 165) * 0.4) + 6);
  if (wpmBand === "SLOW") score -= Math.min(18, Math.round((95 - wpm) * 0.4) + 6);
  if (fillerRate > 2) score -= Math.min(24, Math.round((fillerRate - 2) * 3.5) + 4);
  if (pauseCount >= 4) score -= Math.min(14, (pauseCount - 3) * 3);
  if (durationBand === "TOO_SHORT") score -= wordCount < 25 ? 24 : 12;
  if (durationBand === "TOO_LONG") score -= 10;

  const deliveryScore = Math.max(25, Math.min(98, Math.round(score)));

  const feedback: string[] = [];
  if (wpmBand === "IDEAL") {
    feedback.push(`Tốc độ nói ${wpm} từ/phút nằm trong vùng rõ ràng, dễ nghe (95–165 từ/phút).`);
  } else if (wpmBand === "FAST") {
    feedback.push(
      `Tốc độ nói ${wpm} từ/phút hơi nhanh — hãy hít nhẹ và ngắt nghỉ 1 giây sau mỗi ý chính để người phỏng vấn kịp nắm số liệu.`,
    );
  } else {
    feedback.push(
      `Tốc độ nói ${wpm} từ/phút hơi chậm — hãy chốt dàn ý 3 bước trong 5 giây trước khi mở lời để mạch nói tự tin hơn.`,
    );
  }

  if (fillerCount === 0) {
    feedback.push("Trình bày rất gãy gọn, không phát hiện từ đệm thừa (ờ, à, kiểu như…).");
  } else if (fillerRate > 2.5 || fillerCount >= 3) {
    const sample = topFillers.map((f) => `"${f.word}" (${f.count} lần)`).join(", ");
    feedback.push(
      `Phát hiện ${fillerCount} lần dùng từ đệm (${sample}) — hãy thay bằng khoảng nghỉ ngắn 0,5 giây để tăng độ thuyết phục.`,
    );
  } else {
    feedback.push(`Số từ đệm ở mức thấp (${fillerCount} lần), giữ tốt sự tự nhiên khi trao đổi.`);
  }

  if (durationBand === "TOO_SHORT") {
    feedback.push(
      `Thời lượng ${Math.round(durationSec)} giây hơi ngắn so với kỳ vọng — nên dành 45–120 giây để nêu rõ bối cảnh, hành động và kết quả đo được.`,
    );
  } else if (durationBand === "TOO_LONG") {
    feedback.push(
      `Thời lượng ${Math.round(durationSec)} giây khá dài — nên cô đọng câu trả lời dưới 2 phút 30 giây và mở đầu bằng kết luận chính.`,
    );
  } else if (pauseCount >= 4) {
    feedback.push(
      `Có ${pauseCount} khoảng ngập ngừng dài trên 1,5 giây — bạn nên luyện nói lại 1 lần nữa cho trôi chảy hơn.`,
    );
  }

  return {
    durationSec,
    wordCount,
    wpm,
    wpmBand,
    fillerCount,
    fillerRate,
    topFillers,
    pauseCount,
    silenceRatio,
    durationBand,
    deliveryScore,
    deliveryFeedback: feedback.slice(0, 3),
  };
}
