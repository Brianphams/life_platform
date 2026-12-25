"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle,
  CheckSquare,
  Clock,
  ListChecks,
  PlayCircle,
  RadioButton,
  Sparkle,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { ReportTriggerButton } from "./report-dialog";

type DomainOption = {
  id: string;
  code: string;
  name: string;
  shortLabel?: string | null;
  subdomains: Array<{ id: string; code: string; name: string }>;
};

type McqOption = {
  id: string;
  text: string;
};

type PracticeTestItem = {
  id: string;
  title: string;
  description?: string | null;
  domainId?: string | null;
  subdomainId?: string | null;
  domainName?: string | null;
  subdomainName?: string | null;
  industry: string;
  level: string;
  testFormat?: "ESSAY" | "MCQ" | "MIXED" | string;
  durationMinutes: number;
  passScore: number;
  questionLimit: number;
  linkedQuestionCount?: number;
  mcqQuestionCount?: number;
  sourceType: string;
  companyName?: string | null;
};

type SessionTurn = {
  id: string;
  turnOrder: number;
  sourceQuestionId?: string | null;
  questionType: string;
  questionFormat?: "ESSAY" | "MCQ_SINGLE" | "MCQ_MULTI" | string;
  mcqOptions?: McqOption[] | null;
  mcqCorrectOptions?: string[] | null;
  mcqExplanation?: string | null;
  selectedOptions?: string[] | null;
  questionText: string;
  whyAsked?: string | null;
  answerFramework?: string | null;
  rubricHidden?: boolean;
  skillTag?: string;
  userAnswer?: string | null;
  score?: number | null;
  band?: string | null;
  evaluation?: Record<string, any> | null;
};

type ActiveTestSession = {
  id: string;
  roleTitle: string;
  level: string;
  status: string;
  sessionMode?: string;
  expiresAt?: string | null;
  remainingSeconds?: number | null;
  overallScore?: number | null;
  brief?: {
    passScore?: number;
    durationMinutes?: number;
    testTitle?: string;
    testFormat?: "ESSAY" | "MCQ" | "MIXED" | string;
  };
  answeredCount: number;
  totalTurns: number;
  turns: SessionTurn[];
};

const LEVEL_LABELS: Record<string, string> = {
  FRESHER: "Fresher",
  JUNIOR: "Junior",
  MID: "Mid-Level",
  SENIOR: "Senior",
  MANAGER: "Manager",
};

const FORMAT_META: Record<string, { label: string; bg: string; color: string }> = {
  MCQ: {
    label: "Trắc nghiệm tích chọn",
    bg: "rgba(16,185,129,0.14)",
    color: "#059669",
  },
  MIXED: {
    label: "Trắc nghiệm + Tự luận",
    bg: "rgba(14,165,233,0.14)",
    color: "#0284c7",
  },
  ESSAY: {
    label: "Tự luận chấm AI",
    bg: "rgba(148,163,184,0.16)",
    color: "var(--ink)",
  },
};

function isMcqTurn(turn?: SessionTurn | null): boolean {
  const f = String(turn?.questionFormat || "ESSAY").toUpperCase();
  return (f === "MCQ_SINGLE" || f === "MCQ_MULTI") && Array.isArray(turn?.mcqOptions) && turn!.mcqOptions!.length >= 2;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function AiPracticeTestsView({
  domains,
  highlightedTestId = "",
}: {
  domains: DomainOption[];
  highlightedTestId?: string;
}) {
  const [domainId, setDomainId] = useState("");
  const [subdomainId, setSubdomainId] = useState("");
  const [level, setLevel] = useState("");
  const [tests, setTests] = useState<PracticeTestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Active timed test session
  const [session, setSession] = useState<ActiveTestSession | null>(null);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);
  const [draft, setDraft] = useState("");
  const [mcqSelections, setMcqSelections] = useState<Record<string, string[]>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const turnStartedAtRef = useRef<number>(Date.now());

  const loadTests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (domainId) sp.set("domainId", domainId);
      if (subdomainId) sp.set("subdomainId", subdomainId);
      if (level) sp.set("level", level);
      const res = await fetch(`/api/v1/interview/tests?${sp.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Không tải được danh sách bài kiểm tra Luyện AI.");
      const data = await res.json();
      setTests(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách bài kiểm tra.");
    } finally {
      setLoading(false);
    }
  }, [domainId, subdomainId, level]);

  useEffect(() => {
    void loadTests();
  }, [loadTests]);

  useEffect(() => {
    if (!session || session.status !== "IN_PROGRESS" || !session.expiresAt) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(
        0,
        Math.floor((Date.parse(String(session.expiresAt)) - Date.now()) / 1000),
      );
      setSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session]);

  async function startTest(testId: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created: ActiveTestSession = await accountRequest(
        "interview/sessions",
        "POST",
        { testId },
      );
      setSession(created);
      setActiveTurnIdx(0);
      setDraft("");
      const initSel: Record<string, string[]> = {};
      for (const t of created.turns || []) {
        if (Array.isArray(t.selectedOptions) && t.selectedOptions.length) {
          initSel[t.id] = t.selectedOptions;
        }
      }
      setMcqSelections(initSel);
      turnStartedAtRef.current = Date.now();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể bắt đầu bài kiểm tra. Vui lòng đăng nhập để làm bài.",
      );
    } finally {
      setBusy(false);
    }
  }

  function toggleMcqOption(turn: SessionTurn, optionId: string) {
    const isMulti = String(turn.questionFormat || "").toUpperCase() === "MCQ_MULTI";
    setMcqSelections((prev) => {
      const cur = prev[turn.id] || [];
      if (!isMulti) {
        return { ...prev, [turn.id]: [optionId] };
      }
      const next = cur.includes(optionId)
        ? cur.filter((x) => x !== optionId)
        : [...cur, optionId].sort();
      return { ...prev, [turn.id]: next };
    });
  }

  async function submitTurnAnswer(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    const turn = session.turns[activeTurnIdx];
    if (!turn) return;

    const mcq = isMcqTurn(turn);
    const chosen = mcqSelections[turn.id] || [];
    if (mcq && !chosen.length) {
      setError("Vui lòng tích chọn ít nhất 1 đáp án trước khi nộp.");
      return;
    }
    if (!mcq && draft.trim().length < 10) {
      setError("Câu trả lời tự luận cần tối thiểu 10 ký tự để chấm điểm.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const elapsedMs = Math.max(100, Date.now() - turnStartedAtRef.current);
      const res = await accountRequest(
        `interview/sessions/${session.id}/turns/${turn.id}/answer`,
        "POST",
        mcq
          ? { selectedOptions: chosen, elapsedMs }
          : { answer: draft.trim(), inputMode: "TEXT", elapsedMs },
      );
      if (res?.session) {
        setSession(res.session);
        setDraft("");
        turnStartedAtRef.current = Date.now();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nộp câu trả lời.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAllMcqBatch() {
    if (!session) return;
    const mcqTurns = session.turns.filter((t) => isMcqTurn(t));
    const answeredLocal = mcqTurns.filter(
      (t) => (mcqSelections[t.id] || t.selectedOptions || []).length > 0,
    ).length;
    if (
      answeredLocal < mcqTurns.length &&
      typeof window !== "undefined" &&
      !window.confirm(
        `Bạn mới chọn ${answeredLocal}/${mcqTurns.length} câu trắc nghiệm. Các câu chưa chọn sẽ tính 0 điểm. Bạn vẫn muốn nộp toàn bộ bài?`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await accountRequest(
        `interview/sessions/${session.id}/submit-mcq`,
        "POST",
        { answers: mcqSelections },
      );
      if (res?.session) {
        setSession(res.session);
        setNotice(
          res.passed
            ? `Chúc mừng! Bạn trả lời đúng ${res.correctCount}/${res.totalMcqCount} câu (${res.overallScore}/100) — ĐẠT CHUẨN! Kết quả đã được tính vào tiến độ Tích xanh luyện thi.`
            : `Bạn trả lời đúng ${res.correctCount}/${res.totalMcqCount} câu (${res.overallScore}/100, yêu cầu ≥ ${res.passScore}). Xem lại đáp án và giải thích từng câu bên dưới.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nộp toàn bộ bài trắc nghiệm.");
    } finally {
      setBusy(false);
    }
  }

  const activeDomain = domains.find((d) => d.id === domainId) || null;

  // --- ACTIVE TIMED TEST RUNNER ---
  if (session) {
    const turn = session.turns[activeTurnIdx] || session.turns[0];
    const passScore = Number(session.brief?.passScore || 70);
    const isCompleted =
      session.status === "COMPLETED" ||
      (secondsLeft !== null && secondsLeft <= 0);
    const passed =
      typeof session.overallScore === "number" && session.overallScore >= passScore;
    const mcqTurns = session.turns.filter((t) => isMcqTurn(t));
    const isAllMcq = mcqTurns.length > 0 && mcqTurns.length === session.turns.length;
    const selectedMcqCount = mcqTurns.filter(
      (t) => (mcqSelections[t.id] || t.selectedOptions || []).length > 0,
    ).length;
    const currentIsMcq = isMcqTurn(turn);
    const currentIsMulti = String(turn?.questionFormat || "").toUpperCase() === "MCQ_MULTI";
    const currentSelected = turn
      ? (Array.isArray(turn.selectedOptions) && typeof turn.score === "number"
          ? turn.selectedOptions
          : mcqSelections[turn.id] || [])
      : [];
    const correctList = Array.isArray(turn?.mcqCorrectOptions)
      ? turn.mcqCorrectOptions.map((c) => String(c).toUpperCase())
      : Array.isArray(turn?.evaluation?.correctOptions)
        ? turn.evaluation.correctOptions.map((c: string) => String(c).toUpperCase())
        : [];
    const turnAnswered = typeof turn?.score === "number";
    const showReview = turnAnswered || isCompleted;

    return (
      <div className="aic-quick-wrap">
        <div
          className="panel"
          style={{
            padding: 16,
            marginBottom: 14,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              <span className="rag-chip">
                {isAllMcq ? (
                  <>
                    <ListChecks size={13} weight="fill" /> Đề Trắc nghiệm tích chọn
                  </>
                ) : (
                  <>
                    <Sparkle size={13} weight="fill" /> Chế độ Kiểm tra tính giờ
                  </>
                )}
              </span>
            </div>
            <h2 style={{ margin: "4px 0 2px", fontSize: 18 }}>{session.roleTitle}</h2>
            <small style={{ color: "var(--muted)" }}>
              {isAllMcq && !isCompleted ? (
                <>
                  Đã chọn: <b>{selectedMcqCount}/{session.totalTurns}</b> câu · Điểm đạt ≥{" "}
                  <b>{passScore}/100</b>
                </>
              ) : (
                <>
                  Tiến độ: <b>{session.answeredCount}/{session.totalTurns}</b> câu · Điểm đạt ≥{" "}
                  <b>{passScore}/100</b>
                </>
              )}
            </small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {secondsLeft !== null && !isCompleted && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                  background:
                    secondsLeft <= 120
                      ? "rgba(239,68,68,0.14)"
                      : "rgba(14,165,233,0.12)",
                  color: secondsLeft <= 120 ? "#dc2626" : "#0284c7",
                }}
              >
                <Clock size={16} weight="bold" />
                {formatCountdown(secondsLeft)}
              </span>
            )}
            {isAllMcq && !isCompleted && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void submitAllMcqBatch()}
              >
                {busy
                  ? "Đang chấm bài…"
                  : `Nộp bài (${selectedMcqCount}/${session.totalTurns})`}
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setSession(null);
                setDraft("");
                setMcqSelections({});
                setNotice("");
              }}
            >
              ← Quay lại danh sách bài
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        {isCompleted && (
          <div
            className="panel"
            style={{
              padding: 16,
              marginBottom: 14,
              border: `1px solid ${passed ? "rgba(16,185,129,0.45)" : "rgba(245,158,11,0.45)"}`,
              background: passed ? "rgba(16,185,129,0.08)" : "rgba(245,158,11,0.08)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {passed ? (
                <CheckCircle size={22} weight="fill" color="#059669" />
              ) : (
                <WarningCircle size={22} weight="fill" color="#d97706" />
              )}
              <strong>
                Kết quả bài kiểm tra: {session.overallScore ?? 0}/100 —{" "}
                {passed ? "ĐẠT CHUẨN" : "CẦN ÔN THÊM"}
              </strong>
            </div>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--muted)" }}>
              {notice ||
                (passed
                  ? "Chúc mừng bạn đã vượt qua bài kiểm tra! Thành tích này được ghi nhận vào tiến độ Tích xanh luyện thi trên hồ sơ của bạn."
                  : "Bạn có thể bấm từng câu hỏi bên dưới để xem đáp án đúng, giải thích chi tiết và ôn luyện lại.")}
            </p>
          </div>
        )}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {session.turns.map((t, idx) => {
            const answered = typeof t.score === "number";
            const localSelected = (mcqSelections[t.id] || []).length > 0;
            const isCorrect = answered && Number(t.score) >= 70;
            return (
              <button
                key={t.id}
                type="button"
                className={idx === activeTurnIdx ? "button" : "secondary"}
                style={{
                  padding: "6px 12px",
                  fontSize: 12.5,
                  borderColor:
                    answered && idx !== activeTurnIdx
                      ? isCorrect
                        ? "rgba(16,185,129,0.55)"
                        : "rgba(239,68,68,0.55)"
                      : localSelected && !answered && idx !== activeTurnIdx
                        ? "rgba(14,165,233,0.55)"
                        : undefined,
                }}
                onClick={() => {
                  setActiveTurnIdx(idx);
                  setDraft(t.userAnswer || "");
                  turnStartedAtRef.current = Date.now();
                }}
              >
                Câu {t.turnOrder}{" "}
                {answered
                  ? isMcqTurn(t)
                    ? Number(t.score) >= 100
                      ? "✓"
                      : "✗"
                    : `(${t.score}đ)`
                  : localSelected
                    ? "•"
                    : ""}
              </button>
            );
          })}
        </div>

        {turn && (
          <section className="mock-turn-card">
            <div className="aic-question-head">
              <div>
                {currentIsMcq && (
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      marginBottom: 6,
                      background: "rgba(16,185,129,0.12)",
                      color: "#059669",
                    }}
                  >
                    {currentIsMulti
                      ? "Chọn NHIỀU đáp án đúng (Tích tất cả ô đúng)"
                      : "Chọn 1 đáp án đúng nhất"}
                  </span>
                )}
                <h3 className="mock-question-text" style={{ margin: 0 }}>
                  Câu {turn.turnOrder}: {turn.questionText}
                </h3>
              </div>
              {turn.sourceQuestionId && (
                <ReportTriggerButton
                  targetType="AI_QUESTION"
                  targetId={turn.sourceQuestionId}
                  targetPreview={turn.questionText.slice(0, 80)}
                  label="Báo lỗi câu hỏi"
                />
              )}
            </div>

            {turn.rubricHidden && !currentIsMcq && (
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "6px 0 12px" }}>
                Chế độ kiểm tra: Khung gợi ý trả lời và Rubric đang được ẩn để đảm bảo tính khách quan. Hệ thống sẽ mở sau khi bạn nộp câu trả lời.
              </p>
            )}

            {/* MCQ QUESTION UI */}
            {currentIsMcq ? (
              <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
                {(turn.mcqOptions || []).map((opt) => {
                  const optId = String(opt.id).toUpperCase();
                  const isChosen = currentSelected.includes(optId);
                  const isCorrectOpt = showReview && correctList.includes(optId);
                  const isWrongChosen = showReview && isChosen && !isCorrectOpt;

                  const cls = [
                    "mcq-option-btn",
                    isChosen ? "is-selected" : "",
                    isCorrectOpt ? "is-correct" : "",
                    isWrongChosen ? "is-wrong" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <button
                      key={optId}
                      type="button"
                      className={cls}
                      disabled={showReview || busy}
                      onClick={() => toggleMcqOption(turn, optId)}
                    >
                      <span className="mcq-option-indicator" aria-hidden="true">
                        {currentIsMulti ? (
                          <CheckSquare
                            size={20}
                            weight={isChosen ? "fill" : "regular"}
                          />
                        ) : (
                          <RadioButton
                            size={20}
                            weight={isChosen ? "fill" : "regular"}
                          />
                        )}
                      </span>
                      <span className="mcq-option-key">{optId}</span>
                      <span className="mcq-option-text">{opt.text}</span>
                      {showReview && isCorrectOpt && (
                        <span className="mcq-option-tag is-ok">
                          <CheckCircle size={15} weight="fill" /> Đáp án đúng
                        </span>
                      )}
                      {showReview && isWrongChosen && (
                        <span className="mcq-option-tag is-err">
                          <XCircle size={15} weight="fill" /> Bạn chọn
                        </span>
                      )}
                    </button>
                  );
                })}

                {!showReview ? (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      flexWrap: "wrap",
                      marginTop: 6,
                    }}
                  >
                    <div style={{ display: "flex", gap: 8 }}>
                      {activeTurnIdx > 0 && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setActiveTurnIdx((i) => Math.max(0, i - 1))}
                        >
                          ← Câu trước
                        </button>
                      )}
                      {activeTurnIdx + 1 < session.turns.length && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() =>
                            setActiveTurnIdx((i) =>
                              Math.min(session.turns.length - 1, i + 1),
                            )
                          }
                        >
                          Câu tiếp theo →
                        </button>
                      )}
                    </div>

                    {isAllMcq ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() => void submitAllMcqBatch()}
                      >
                        {busy
                          ? "Đang chấm bài…"
                          : `Nộp toàn bộ bài (${selectedMcqCount}/${session.totalTurns})`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy || !currentSelected.length}
                        onClick={(e) => void submitTurnAnswer(e as unknown as FormEvent)}
                      >
                        {busy ? "Đang chấm…" : "Chốt đáp án câu này"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ marginTop: 8, display: "grid", gap: 10 }}>
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: `1px solid ${
                          Number(turn.score || 0) >= 100
                            ? "rgba(16,185,129,0.4)"
                            : "rgba(239,68,68,0.35)"
                        }`,
                        background:
                          Number(turn.score || 0) >= 100
                            ? "rgba(16,185,129,0.08)"
                            : "rgba(239,68,68,0.06)",
                      }}
                    >
                      <strong
                        style={{
                          color: Number(turn.score || 0) >= 100 ? "#059669" : "#dc2626",
                        }}
                      >
                        {Number(turn.score || 0) >= 100
                          ? "✓ Chính xác (+100 điểm)"
                          : `✗ Chưa chính xác (0 điểm) · Đáp án đúng: ${correctList.join(", ")}`}
                      </strong>
                      {(turn.mcqExplanation || turn.evaluation?.explanation) && (
                        <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.55 }}>
                          <strong>Giải thích:</strong>{" "}
                          {turn.mcqExplanation || turn.evaluation?.explanation}
                        </p>
                      )}
                    </div>

                    {activeTurnIdx + 1 < session.turns.length && (
                      <div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setActiveTurnIdx((i) => i + 1)}
                        >
                          Xem câu tiếp theo →
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : !showReview ? (
              /* ESSAY QUESTION INPUT */
              <form onSubmit={submitTurnAnswer} style={{ display: "grid", gap: 10, marginTop: 10 }}>
                <textarea
                  rows={6}
                  required
                  minLength={10}
                  maxLength={4000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Nhập câu trả lời chi tiết của bạn (có bối cảnh, bước xử lý và kết quả cụ thể)…"
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <small style={{ color: "var(--muted)" }}>{draft.trim().length}/4000 ký tự</small>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    {busy ? "Đang chấm điểm…" : "Nộp câu trả lời này"}
                  </button>
                </div>
              </form>
            ) : (
              /* ESSAY QUESTION RESULT */
              <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--surface-soft, rgba(148,163,184,0.08))",
                  }}
                >
                  <strong>
                    Điểm câu này: {turn.score ?? "Chưa nộp"}/100{" "}
                    {turn.band ? `(${turn.band})` : ""}
                  </strong>
                  {turn.userAnswer && (
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--muted)" }}>
                      <strong>Bài làm của bạn:</strong> {turn.userAnswer}
                    </p>
                  )}
                </div>

                {turn.evaluation && (
                  <div style={{ display: "grid", gap: 8, fontSize: 13.5 }}>
                    {Array.isArray(turn.evaluation.strengths) && turn.evaluation.strengths.length > 0 && (
                      <div>
                        <strong style={{ color: "#059669" }}>Điểm tốt:</strong>
                        <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                          {turn.evaluation.strengths.map((s: string, i: number) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {Array.isArray(turn.evaluation.gaps) && turn.evaluation.gaps.length > 0 && (
                      <div>
                        <strong style={{ color: "#d97706" }}>Cần cải thiện:</strong>
                        <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                          {turn.evaluation.gaps.map((g: string, i: number) => (
                            <li key={i}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {turn.evaluation.improvedSampleAnswer && (
                      <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line)" }}>
                        <strong>Gợi ý cách trả lời nâng cao:</strong>
                        <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>
                          {turn.evaluation.improvedSampleAnswer}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {activeTurnIdx + 1 < session.turns.length && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        const next = activeTurnIdx + 1;
                        setActiveTurnIdx(next);
                        setDraft(session.turns[next]?.userAnswer || "");
                        turnStartedAtRef.current = Date.now();
                      }}
                    >
                      Sang câu tiếp theo →
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // --- TEST CATALOG LIST ---
  return (
    <div className="aic-quick-wrap">
      <section className="aic-filter-strip" aria-label="Lọc bài kiểm tra Luyện AI">
        <label className="aic-select-field">
          <span>Lĩnh vực lớn</span>
          <select
            value={domainId}
            onChange={(e) => {
              setDomainId(e.target.value);
              setSubdomainId("");
            }}
          >
            <option value="">Tất cả lĩnh vực</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>

        <label className="aic-select-field">
          <span>Đầu mục chuyên môn</span>
          <select
            value={subdomainId}
            onChange={(e) => setSubdomainId(e.target.value)}
            disabled={!activeDomain || !activeDomain.subdomains.length}
          >
            <option value="">Tất cả chuyên môn</option>
            {(activeDomain?.subdomains || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="aic-select-field">
          <span>Cấp bậc</span>
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">Mọi cấp bậc</option>
            <option value="FRESHER">Fresher</option>
            <option value="JUNIOR">Junior</option>
            <option value="MID">Mid-Level</option>
            <option value="SENIOR">Senior</option>
            <option value="MANAGER">Manager</option>
          </select>
        </label>
      </section>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {loading ? (
        <div className="panel" style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>
          Đang tải danh sách bài kiểm tra Luyện AI…
        </div>
      ) : !tests.length ? (
        <div className="panel" style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>
          Chưa có bài kiểm tra tính giờ nào khớp bộ lọc hiện tại. Hãy thử chọn lĩnh vực khác hoặc luyện ở tab <b>Ôn nhanh 1 câu</b>.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
            gap: 14,
          }}
        >
          {[...tests]
            .sort((a, b) =>
              a.id === highlightedTestId ? -1 : b.id === highlightedTestId ? 1 : 0,
            )
            .map((t) => {
            const fmtKey = String(t.testFormat || "ESSAY").toUpperCase();
            const fmt = FORMAT_META[fmtKey] || FORMAT_META.ESSAY;
            const isAssigned = Boolean(highlightedTestId && t.id === highlightedTestId);
            return (
              <article
                key={t.id}
                className="panel"
                style={{
                  padding: 16,
                  display: "grid",
                  gap: 10,
                  alignContent: "space-between",
                  border: isAssigned ? "2px solid var(--accent)" : undefined,
                  boxShadow: isAssigned
                    ? "0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent)"
                    : undefined,
                }}
              >
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {isAssigned && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "var(--accent)",
                          color: "#fff",
                        }}
                      >
                        Đề được giao cho bạn
                      </span>
                    )}
                    <span className="rag-chip" style={{ fontSize: 11 }}>
                      {t.sourceType === "ADMIN_OFFICIAL"
                        ? "Đề chuẩn HMB Life"
                        : `Đề DN: ${t.companyName || "Đối tác"}`}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: fmt.bg,
                        color: fmt.color,
                      }}
                    >
                      {fmt.label}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "rgba(148,163,184,0.14)",
                      }}
                    >
                      {LEVEL_LABELS[t.level] || t.level}
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 16.5 }}>{t.title}</h3>
                  {(t.domainName || t.subdomainName) && (
                    <small style={{ color: "var(--muted)", fontWeight: 600 }}>
                      {[t.domainName, t.subdomainName].filter(Boolean).join(" → ")}
                    </small>
                  )}
                  {t.description && (
                    <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                      {t.description}
                    </p>
                  )}
                </div>

                <div style={{ display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", gap: 12, fontSize: 12.5, color: "var(--muted)" }}>
                    <span>⏱ {t.durationMinutes} phút</span>
                    <span>📝 {t.questionLimit} câu</span>
                    <span>🎯 Đạt ≥ {t.passScore}/100</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void startTest(t.id)}
                    style={{ width: "100%" }}
                  >
                    <PlayCircle size={16} weight="fill" />{" "}
                    {busy ? "Đang mở đề…" : "Bắt đầu làm bài kiểm tra"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
