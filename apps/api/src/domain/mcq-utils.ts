import { inspectPromptInjection } from "./ai-guardrails.js";

export type TestFormat = "ESSAY" | "MCQ" | "MIXED";
export type QuestionFormat = "ESSAY" | "MCQ_SINGLE" | "MCQ_MULTI";

export interface McqOption {
  id: string;
  text: string;
}

export interface SanitizedMcqPayload {
  questionFormat: QuestionFormat;
  mcqOptions: McqOption[] | null;
  mcqCorrectOptions: string[] | null;
  mcqExplanation: string | null;
}

export interface McqGradeResult {
  score: 100 | 0;
  band: "EXCEEDS" | "BELOW";
  isCorrect: boolean;
  selectedOptions: string[];
  correctOptions: string[];
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

export function normalizeTestFormat(raw: unknown): TestFormat {
  const upper = String(raw || "ESSAY").trim().toUpperCase();
  if (upper === "MCQ" || upper === "MIXED" || upper === "ESSAY") {
    return upper;
  }
  return "ESSAY";
}

export function normalizeQuestionFormat(raw: unknown): QuestionFormat {
  const upper = String(raw || "ESSAY").trim().toUpperCase();
  if (upper === "MCQ_SINGLE" || upper === "MCQ_MULTI" || upper === "ESSAY") {
    return upper;
  }
  return "ESSAY";
}

export function isMcqFormat(raw: unknown): boolean {
  const fmt = normalizeQuestionFormat(raw);
  return fmt === "MCQ_SINGLE" || fmt === "MCQ_MULTI";
}

function normalizeOptionIds(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string" && raw.trim()
      ? raw.split(/[\s,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const id = String(item || "").trim().toUpperCase().slice(0, 4);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.sort();
}

export function sanitizeMcqPayload(
  input: Record<string, unknown>,
): { ok: true; data: SanitizedMcqPayload } | { ok: false; error: string } {
  const questionFormat = normalizeQuestionFormat(input.questionFormat);
  if (questionFormat === "ESSAY") {
    return {
      ok: true,
      data: {
        questionFormat: "ESSAY",
        mcqOptions: null,
        mcqCorrectOptions: null,
        mcqExplanation:
          typeof input.mcqExplanation === "string" && input.mcqExplanation.trim()
            ? input.mcqExplanation.trim().slice(0, 1200)
            : null,
      },
    };
  }

  const rawOptions = Array.isArray(input.mcqOptions) ? input.mcqOptions : [];
  const options: McqOption[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < rawOptions.length && options.length < 6; i++) {
    const item = rawOptions[i];
    let id: string = OPTION_LETTERS[options.length] || String.fromCharCode(65 + options.length);
    let text = "";
    if (typeof item === "string") {
      text = item.trim();
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const rawId = String(obj.id || "").trim().toUpperCase().replace(/[^A-F]/g, "").slice(0, 1);
      if (rawId && !usedIds.has(rawId)) id = rawId;
      text = String(obj.text ?? obj.label ?? "").trim();
    }
    if (!text) continue;
    text = text.slice(0, 400);
    const inj = inspectPromptInjection(text);
    if (inj.detected) {
      return {
        ok: false,
        error: `Nội dung đáp án ${id} chứa mẫu cú pháp bị chặn để bảo vệ hệ thống.`,
      };
    }
    if (usedIds.has(id)) {
      const nextFree = OPTION_LETTERS.find((c) => !usedIds.has(c));
      if (!nextFree) break;
      id = nextFree;
    }
    usedIds.add(id);
    options.push({ id, text });
  }

  if (options.length < 2) {
    return {
      ok: false,
      error: "Câu hỏi trắc nghiệm cần tối thiểu 2 lựa chọn đáp án không trống (VD: A và B).",
    };
  }

  const validIds = new Set(options.map((o) => o.id));
  const correctOptions = normalizeOptionIds(input.mcqCorrectOptions).filter((id) =>
    validIds.has(id),
  );

  if (questionFormat === "MCQ_SINGLE" && correctOptions.length !== 1) {
    return {
      ok: false,
      error: "Câu hỏi Trắc nghiệm chọn 1 đáp án phải chọn chính xác 1 đáp án đúng.",
    };
  }
  if (questionFormat === "MCQ_MULTI" && correctOptions.length < 1) {
    return {
      ok: false,
      error: "Câu hỏi Trắc nghiệm chọn nhiều đáp án phải chọn ít nhất 1 đáp án đúng.",
    };
  }

  let explanation: string | null = null;
  if (typeof input.mcqExplanation === "string" && input.mcqExplanation.trim()) {
    explanation = input.mcqExplanation.trim().slice(0, 1200);
    if (inspectPromptInjection(explanation).detected) {
      return {
        ok: false,
        error: "Phần giải thích đáp án chứa mẫu cú pháp bị chặn để bảo vệ hệ thống.",
      };
    }
  }

  return {
    ok: true,
    data: {
      questionFormat,
      mcqOptions: options,
      mcqCorrectOptions: correctOptions,
      mcqExplanation: explanation,
    },
  };
}

/**
 * Pure deterministic MCQ grader (0 LLM calls, immune to partial-match cheating).
 * Exact full match on normalized unique sorted option IDs => 100 / EXCEEDS, else 0 / BELOW.
 */
export function gradeMcqAnswer(
  selectedRaw: unknown,
  correctRaw: unknown,
  questionFormat: QuestionFormat = "MCQ_SINGLE",
): McqGradeResult {
  const selectedOptions = normalizeOptionIds(selectedRaw);
  const correctOptions = normalizeOptionIds(correctRaw);

  if (!correctOptions.length || !selectedOptions.length) {
    return {
      score: 0,
      band: "BELOW",
      isCorrect: false,
      selectedOptions,
      correctOptions,
    };
  }

  if (questionFormat === "MCQ_SINGLE" && selectedOptions.length !== 1) {
    return {
      score: 0,
      band: "BELOW",
      isCorrect: false,
      selectedOptions,
      correctOptions,
    };
  }

  const isCorrect =
    selectedOptions.length === correctOptions.length &&
    selectedOptions.every((id, idx) => id === correctOptions[idx]);

  return {
    score: isCorrect ? 100 : 0,
    band: isCorrect ? "EXCEEDS" : "BELOW",
    isCorrect,
    selectedOptions,
    correctOptions,
  };
}

/**
 * Anti-cheat helper: strips answer keys & rubrics from unanswered turns while TEST_MODE is IN_PROGRESS.
 */
export function stripHiddenTestTurnFields<T extends Record<string, unknown>>(
  turn: T,
  hideAnswerKey: boolean,
): T {
  if (!hideAnswerKey) return turn;
  return {
    ...turn,
    answerFramework: null,
    rubric: null,
    whyAsked: null,
    mcqCorrectOptions: null,
    mcqExplanation: null,
  };
}
