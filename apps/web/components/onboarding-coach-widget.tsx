"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  LockSimple,
  PaperPlaneRight,
  CheckCircle,
  WarningCircle,
  BookOpen,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

type CoachCitation = {
  id: string;
  sourceId: string;
  title: string;
  topic: string;
  trustTierLabel: string;
  crawledAt?: string;
};

type CoachAnswer = {
  answer: string;
  grounded: boolean;
  abstained: boolean;
  keyPoints: Array<{ label: string; detail: string; sourceIds: string[] }>;
  nextSteps: string[];
  missingInfoNote: string | null;
  contactHint: string;
  citations: CoachCitation[];
};

export function OnboardingCoachWidget({
  onboardingId,
  companyName,
  jobTitle,
}: {
  onboardingId: string;
  companyName: string;
  jobTitle: string;
}) {
  const [docCount, setDocCount] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<CoachAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    accountRequest(`onboarding/${onboardingId}/coach-meta`)
      .then((res) => {
        if (!active || !res) return;
        setDocCount(Number(res.internalDocCount || 0));
        setSuggestions(Array.isArray(res.suggestedQuestions) ? res.suggestedQuestions : []);
      })
      .catch(() => {
        if (active) setDocCount(0);
      });
    return () => {
      active = false;
    };
  }, [onboardingId]);

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (clean.length < 2) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountRequest(`onboarding/${onboardingId}/ask`, "POST", {
        question: clean,
      });
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Chưa thể tra cứu sổ tay nội bộ lúc này.",
      );
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  return (
    <div className="ob-coach-card" aria-label={`Trợ lý sổ tay hội nhập ${companyName}`}>
      <div className="ob-coach-head">
        <div>
          <span className="ob-lock-badge">
            <LockSimple size={13} weight="fill" /> Tài liệu nội bộ · Dành riêng cho nhân sự {companyName}
          </span>
          <h3>Trợ lý giải đáp Sổ tay Hội nhập ({jobTitle})</h3>
          <p>
            Tra cứu nhanh nội quy, quy trình thử việc, chấm công, cấp thiết bị và hướng dẫn nội bộ
            chỉ từ tài liệu do {companyName} cung cấp.
          </p>
        </div>
        {docCount !== null && (
          <span className="ob-doc-count">
            <BookOpen size={14} /> {docCount > 0 ? `${docCount} mục tài liệu nội bộ` : "Chưa có sổ tay nội bộ"}
          </span>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="ob-suggest-row">
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              className="ob-suggest-chip"
              disabled={busy}
              onClick={() => {
                setQuestion(s);
                void submitQuestion(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form className="ob-coach-form" onSubmit={onSubmit}>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={`Hỏi về quy định thử việc, chấm công, nghỉ phép hoặc quy trình tại ${companyName}…`}
          maxLength={500}
          aria-label="Câu hỏi về sổ tay hội nhập nội bộ"
        />
        <button
          type="submit"
          className="mock-primary-btn"
          disabled={busy || question.trim().length < 2}
        >
          <PaperPlaneRight size={15} /> {busy ? "Đang tra cứu…" : "Hỏi sổ tay nội bộ"}
        </button>
      </form>

      {error && (
        <p role="alert" className="form-error" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}

      {result && (
        <div className={`ob-answer-box ${result.abstained ? "is-abstain" : "is-grounded"}`}>
          <div className="ob-answer-status">
            {result.abstained ? (
              <>
                <WarningCircle size={17} weight="fill" />{" "}
                <strong>Chưa có trong sổ tay nội bộ hiện tại</strong>
              </>
            ) : (
              <>
                <CheckCircle size={17} weight="fill" />{" "}
                <strong>Trích xuất từ tài liệu hội nhập nội bộ {companyName}</strong>
              </>
            )}
          </div>

          <p className="ob-answer-text">{result.answer}</p>

          {result.citations.length > 0 && !result.abstained && (
            <div className="ob-citations">
              <strong>Nguồn nội bộ tham chiếu:</strong>
              <div className="ob-citation-list">
                {result.citations.map((c) => (
                  <span key={c.id} className="ob-citation-pill">
                    <b>[{c.sourceId}]</b> {c.title} · <em>{c.trustTierLabel}</em>
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.nextSteps.length > 0 && (
            <div className="ob-next-steps">
              <strong>Gợi ý bước tiếp theo:</strong>
              <ul>
                {result.nextSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="ob-contact-hint">{result.contactHint}</p>
        </div>
      )}
    </div>
  );
}
