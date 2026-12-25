"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ClipboardText, Copy, WarningCircle } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { HrAiScreeningPanel, type HrApplicantItem } from "./hr-ai-screening-panel";
import {
  KIT_INDUSTRIES,
  KIT_LEVELS,
  KIT_TYPE_LABELS,
  ROLE_LABELS,
  type HrInterviewKit,
  type WorkspaceOverview,
} from "./workspace-types";

export function WorkspaceHrTab({
  selectedId,
  overview,
  jobs,
  selectedJobId,
  setSelectedJobId,
  initialShowKit = false,
  initialAutoKitJobId = "",
  onClearAutoKit,
  onReloadWorkspace,
  onNotice,
  onError,
}: {
  selectedId: string;
  overview: WorkspaceOverview;
  jobs: Record<string, any>[];
  selectedJobId: string;
  setSelectedJobId: (id: string) => void;
  initialShowKit?: boolean;
  initialAutoKitJobId?: string;
  onClearAutoKit: () => void;
  onReloadWorkspace: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [applicants, setApplicants] = useState<Record<string, any>[]>([]);
  const [busy, setBusy] = useState(false);

  const [scorecardAppId, setScorecardAppId] = useState("");
  const [techScore, setTechScore] = useState(4);
  const [commScore, setCommScore] = useState(4);
  const [cultScore, setCultScore] = useState(4);
  const [recDecision, setRecDecision] = useState("HIRE");
  const [scoreNote, setScoreNote] = useState("");

  const [showInterviewKit, setShowInterviewKit] = useState(initialShowKit);
  const [kitIndustry, setKitIndustry] = useState("");
  const [kitLevel, setKitLevel] = useState("");
  const [kitCount, setKitCount] = useState(5);
  const [interviewKit, setInterviewKit] = useState<HrInterviewKit | null>(null);
  const [kitRatings, setKitRatings] = useState<Record<string, number>>({});
  const [kitCopied, setKitCopied] = useState(false);
  const [manualKitQText, setManualKitQText] = useState("");
  const [manualKitQSkill, setManualKitQSkill] = useState("");

  function openManualInterviewKit() {
    const activeJob = jobs.find((j) => j.id === selectedJobId);
    setInterviewKit({
      companyId: selectedId,
      companyName: overview.company.name,
      jobId: activeJob?.id || null,
      jobTitle: activeJob?.title || "Bộ câu hỏi phỏng vấn tự nhập",
      industry: kitIndustry || "CUSTOM",
      industryLabel: "Tự soạn thủ công (Không cần AI gen)",
      level: kitLevel || "MID",
      levelLabel: kitLevel || "Tùy chọn",
      roundName: "Vòng phỏng vấn thủ công",
      biasNotice: null,
      scoringScale: [
        { score: 1, label: "1 - Chưa đạt", meaning: "Thiếu kiến thức nền hoặc không trả lời được." },
        { score: 2, label: "2 - Dưới chuẩn", meaning: "Trả lời sơ sài, thiếu ví dụ thực tế." },
        { score: 3, label: "3 - Đạt chuẩn", meaning: "Đáp ứng đủ yêu cầu vị trí." },
        { score: 4, label: "4 - Khá giỏi", meaning: "Chắc tay, xử lý tốt tình huống thực chiến." },
        { score: 5, label: "5 - Xuất sắc", meaning: "Vượt kỳ vọng, có tư duy hệ thống." },
      ],
      questions: [],
    });
    setKitRatings({});
    setShowInterviewKit(true);
  }

  function addManualKitQuestion() {
    const text = manualKitQText.trim();
    if (text.length < 5) {
      onError("Câu hỏi tự nhập cần tối thiểu 5 ký tự.");
      return;
    }
    const base: HrInterviewKit = interviewKit || {
      companyId: selectedId,
      companyName: overview.company.name,
      jobId: selectedJobId || null,
      jobTitle: jobs.find((j) => j.id === selectedJobId)?.title || "Bộ câu hỏi tự nhập",
      industry: "CUSTOM",
      industryLabel: "Tự soạn thủ công",
      level: kitLevel || "MID",
      levelLabel: kitLevel || "Tùy chọn",
      roundName: "Vòng phỏng vấn thủ công",
      biasNotice: null,
      scoringScale: [
        { score: 1, label: "1 - Chưa đạt", meaning: "Chưa đáp ứng yêu cầu." },
        { score: 3, label: "3 - Đạt chuẩn", meaning: "Đáp ứng đủ yêu cầu." },
        { score: 5, label: "5 - Xuất sắc", meaning: "Vượt kỳ vọng." },
      ],
      questions: [],
    };
    const nextCount = base.questions.length + 1;
    const weight = Math.max(10, Math.round(100 / nextCount));
    const nextQ = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      questionType: "DOMAIN",
      questionText: text,
      intent: "Câu hỏi tự soạn thủ công bởi nhà tuyển dụng.",
      answerFramework: "Đánh giá theo tiêu chí thực tế của doanh nghiệp.",
      skillTag: manualKitQSkill.trim() || "Tự nhập",
      rubric: {
        below: "Chưa nắm vững yêu cầu.",
        meets: "Trả lời rõ ràng, đúng trọng tâm.",
        exceeds: "Giải quyết xuất sắc, có kinh nghiệm thực tế.",
      },
      commonPitfalls: [],
      suggestedWeight: weight,
    };
    setInterviewKit({
      ...base,
      questions: [...base.questions, nextQ].map((q) => ({ ...q, suggestedWeight: weight })),
    });
    setManualKitQText("");
    setManualKitQSkill("");
    setShowInterviewKit(true);
    onNotice("Đã thêm câu hỏi thủ công vào bộ đề phỏng vấn.");
  }

  function removeKitQuestion(qId: string) {
    if (!interviewKit) return;
    const rem = interviewKit.questions.filter((q) => q.id !== qId);
    setInterviewKit({ ...interviewKit, questions: rem });
  }

  useEffect(() => {
    if (!selectedJobId) {
      setApplicants([]);
      return;
    }
    accountRequest(`applications/job/${selectedJobId}`)
      .then((rows) => setApplicants(Array.isArray(rows) ? rows : []))
      .catch(() => setApplicants([]));
  }, [selectedJobId]);

  async function assignApplicantHr(appId: string, hrId: string) {
    if (!selectedId) return;
    setBusy(true);
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/applications/${appId}/assign`,
        "PATCH",
        { assignedHrId: hrId || null },
      );
      onNotice("Đã phân công HR phụ trách ứng viên.");
      const rows = await accountRequest(`applications/job/${selectedJobId}`);
      setApplicants(Array.isArray(rows) ? rows : []);
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể phân công HR.");
    } finally {
      setBusy(false);
    }
  }

  async function submitScorecard(e: FormEvent) {
    e.preventDefault();
    if (!scorecardAppId) return;
    setBusy(true);
    try {
      await accountRequest(`workspace/applications/${scorecardAppId}/scorecards`, "POST", {
        roundName: "Vòng phỏng vấn chuyên môn",
        technicalScore: techScore,
        communicationScore: commScore,
        cultureScore: cultScore,
        recommendation: recDecision,
        notes: scoreNote,
      });
      setScorecardAppId("");
      setScoreNote("");
      onNotice("Đã lưu Phiếu chấm điểm phỏng vấn (Scorecard) chuẩn hóa.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không lưu được phiếu chấm điểm.");
    } finally {
      setBusy(false);
    }
  }

  const handleGenerateInterviewKit = useCallback(
    async (overrideJobId?: string) => {
      if (!selectedId) return;
      const targetJobId = overrideJobId ?? selectedJobId;
      setBusy(true);
      onError("");
      onNotice("");
      try {
        const res = await accountRequest(
          `workspace/companies/${selectedId}/interview-kit`,
          "POST",
          {
            jobId: targetJobId || undefined,
            industry: kitIndustry || undefined,
            level: kitLevel || undefined,
            questionCount: kitCount,
          },
        );
        setInterviewKit(res);
        setShowInterviewKit(true);
        setKitRatings({});
        setKitCopied(false);
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : "Chưa thể tạo bộ câu hỏi phỏng vấn chuẩn hóa.",
        );
      } finally {
        setBusy(false);
      }
    },
    [selectedId, selectedJobId, kitIndustry, kitLevel, kitCount, onError, onNotice],
  );

  useEffect(() => {
    if (selectedId && initialAutoKitJobId && jobs.some((j) => j.id === initialAutoKitJobId)) {
      void handleGenerateInterviewKit(initialAutoKitJobId);
      onClearAutoKit();
    }
  }, [selectedId, initialAutoKitJobId, jobs, handleGenerateInterviewKit, onClearAutoKit]);

  function applyKitRatingsToScorecard(nextRatings: Record<string, number>) {
    setKitRatings(nextRatings);
    if (!interviewKit) return;
    const entries = interviewKit.questions
      .map((q) => ({ q, score: nextRatings[q.id] }))
      .filter((item) => typeof item.score === "number" && item.score >= 1);
    if (!entries.length) return;

    const avgOf = (list: number[]) =>
      list.length
        ? Math.max(1, Math.min(5, Math.round(list.reduce((a, b) => a + b, 0) / list.length)))
        : null;

    const domainScores = entries
      .filter((e) => ["DOMAIN", "CASE"].includes(e.q.questionType))
      .map((e) => e.score);
    const commScores = entries
      .filter((e) => ["BEHAVIORAL", "ROLEPLAY"].includes(e.q.questionType))
      .map((e) => e.score);
    const cultScores = entries
      .filter((e) => e.q.questionType === "CULTURE")
      .map((e) => e.score);
    const allScores = entries.map((e) => e.score);
    const overall = avgOf(allScores) || 4;

    setTechScore(avgOf(domainScores) ?? overall);
    setCommScore(avgOf(commScores) ?? overall);
    setCultScore(avgOf(cultScores) ?? overall);

    const avgExact = allScores.reduce((a, b) => a + b, 0) / allScores.length;
    setRecDecision(
      avgExact >= 4.4
        ? "STRONG_HIRE"
        : avgExact >= 3.4
          ? "HIRE"
          : avgExact >= 2.5
            ? "LEAN_NO"
            : "NO_HIRE",
    );

    const summaryLines = entries.map(
      (e, idx) =>
        `Câu ${idx + 1} [${e.q.skillTag}]: ${e.score}/5 — ${e.q.questionText.slice(0, 90)}`,
    );
    setScoreNote(
      `Đánh giá theo Bộ câu hỏi chuẩn (${interviewKit.industryLabel} · ${interviewKit.levelLabel}):\n${summaryLines.join("\n")}`,
    );
  }

  async function copyInterviewKitText() {
    if (!interviewKit || typeof navigator === "undefined" || !navigator.clipboard) return;
    const text = [
      `BỘ CÂU HỎI & THANG CHẤM PHỎNG VẤN — ${interviewKit.jobTitle} (${interviewKit.companyName})`,
      `Ngành: ${interviewKit.industryLabel} | Cấp bậc: ${interviewKit.levelLabel}`,
      "",
      ...interviewKit.questions.map(
        (q, i) =>
          `${i + 1}. [${KIT_TYPE_LABELS[q.questionType] || q.questionType} · ${q.skillTag}] ${q.questionText}\n   • Ý đồ: ${q.intent}\n   • Đạt (3-4/5): ${q.rubric.meets}\n   • Xuất sắc (5/5): ${q.rubric.exceeds}`,
      ),
    ].join("\n");
    await navigator.clipboard.writeText(text).catch(() => {});
    setKitCopied(true);
    setTimeout(() => setKitCopied(false), 2500);
  }

  return (
              <div className="admin-stack">
                <section className="panel">
                  <h2>
                    Bảng Theo dõi Hiệu suất & Tiến độ Xử lý Hồ sơ của từng HR
                  </h2>
                  <p style={{ color: "var(--muted)", fontSize: 13 }}>
                    Theo dõi thời gian thực từng chuyên viên tuyển dụng đã tiếp
                    nhận bao nhiêu CV, đã liên hệ sơ vấn, xếp lịch phỏng vấn,
                    gửi Offer và hồ sơ tồn đọng quá hạn 48h.
                  </p>
                  <div className="hr-kpi-table-wrap">
                    <table className="hr-kpi-table">
                      <thead>
                        <tr>
                          <th>Nhân sự phụ trách</th>
                          <th>Vai trò</th>
                          <th>CV tiếp nhận</th>
                          <th>Đã liên hệ</th>
                          <th>Phỏng vấn</th>
                          <th>Offer</th>
                          <th>Đã tuyển</th>
                          <th>Phản hồi TB</th>
                          <th>Quá hạn SLA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.hrPerformance.map((hr) => (
                          <tr key={hr.hrId}>
                            <td>
                              <strong>{hr.fullName}</strong>
                              {hr.username && (
                                <span className="inline-handle">
                                  {" "}
                                  @{hr.username}
                                </span>
                              )}
                            </td>
                            <td>{hr.role}</td>
                            <td>
                              <strong>{formatDotNumber(hr.totalAssigned)}</strong>
                            </td>
                            <td>{formatDotNumber(hr.contactedCount)}</td>
                            <td>{formatDotNumber(hr.interviewCount)}</td>
                            <td>{formatDotNumber(hr.offerCount)}</td>
                            <td>{formatDotNumber(hr.hiredCount)}</td>
                            <td>
                              {hr.avgResponseHours != null
                                ? `${formatDotNumber(hr.avgResponseHours, 1)} giờ`
                                : "—"}
                            </td>
                            <td>
                              {hr.overdueSlaCount > 0 ? (
                                <span className="sla-badge-overdue">
                                  ⚠ {formatDotNumber(hr.overdueSlaCount)} hồ sơ
                                </span>
                              ) : (
                                <span className="sla-badge-ok">Đúng hạn</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="panel">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      marginBottom: 12,
                    }}
                  >
                    <h2>Điều phối CV & Chấm điểm Phỏng vấn (Scorecard)</h2>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        className="input-field"
                        style={{ width: "auto" }}
                        value={selectedJobId}
                        onChange={(e) => setSelectedJobId(e.target.value)}
                      >
                        <option value="">-- Chọn vị trí tuyển dụng --</option>
                        {jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} ({j.status})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary hr-kit-trigger"
                        disabled={busy}
                        onClick={() => void handleGenerateInterviewKit()}
                      >
                        <ClipboardText size={16} /> Tạo bộ câu hỏi & Phiếu chấm
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={busy}
                        onClick={openManualInterviewKit}
                      >
                        ✍️ Tự soạn đề thủ công
                      </button>
                      <Link className="btn btn-outline" href="/recruiter/dashboard">
                        Kanban chi tiết →
                      </Link>
                    </div>
                  </div>

                  {showInterviewKit && interviewKit && (
                    <div className="hr-kit-panel">
                      <div className="hr-kit-head">
                        <div>
                          <span className="rag-chip">
                            <ClipboardText size={13} weight="fill" /> Bộ câu hỏi chuẩn hóa · {interviewKit.industryLabel}
                          </span>
                          <h3>
                            {interviewKit.jobTitle} — {interviewKit.levelLabel}
                          </h3>
                          <p>
                            Rút từ ngân hàng 120 câu hỏi đa ngành có sẵn thang đánh giá 3 mức giúp
                            hội đồng phỏng vấn chấm điểm công bằng, nhất quán theo cấp bậc.
                          </p>
                        </div>
                        <div className="hr-kit-actions">
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() => void copyInterviewKitText()}
                          >
                            <Copy size={14} /> {kitCopied ? "Đã sao chép!" : "Sao chép bộ câu hỏi"}
                          </button>
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() => setShowInterviewKit(false)}
                          >
                            Thu gọn
                          </button>
                        </div>
                      </div>

                      <div className="hr-kit-controls">
                        <select
                          aria-label="Chọn ngành nghề cho bộ câu hỏi"
                          className="ciq-select"
                          value={kitIndustry}
                          onChange={(e) => setKitIndustry(e.target.value)}
                        >
                          {KIT_INDUSTRIES.map((i) => (
                            <option key={i.code} value={i.code}>
                              {i.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Chọn cấp bậc cho bộ câu hỏi"
                          className="ciq-select"
                          value={kitLevel}
                          onChange={(e) => setKitLevel(e.target.value)}
                        >
                          {KIT_LEVELS.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Số lượng câu hỏi"
                          className="ciq-select"
                          value={kitCount}
                          onChange={(e) => setKitCount(Number(e.target.value))}
                        >
                          <option value={4}>4 câu hỏi</option>
                          <option value={5}>5 câu hỏi (Tiêu chuẩn)</option>
                          <option value={6}>6 câu hỏi</option>
                          <option value={8}>8 câu hỏi (Chuyên sâu)</option>
                        </select>
                        <button
                          type="button"
                          className="mock-primary-btn"
                          disabled={busy}
                          onClick={() => void handleGenerateInterviewKit()}
                        >
                          Cập nhật bộ câu hỏi
                        </button>
                      </div>

                      {interviewKit.biasNotice && (
                        <div className="mock-cv-gap-note" role="status">
                          <WarningCircle size={16} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>{interviewKit.biasNotice}</div>
                        </div>
                      )}

                      <div className="hr-kit-scale-bar">
                        {interviewKit.scoringScale.map((sc) => (
                          <div key={sc.score} className="hr-kit-scale-cell">
                            <strong>{sc.label}</strong>
                            <span>{sc.meaning}</span>
                          </div>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr auto auto",
                          gap: 8,
                          marginTop: 10,
                          marginBottom: 10,
                          padding: 10,
                          borderRadius: 10,
                          border: "1px dashed var(--line)",
                          background: "var(--surface-soft, rgba(148,163,184,0.06))",
                        }}
                      >
                        <input
                          className="input-field"
                          placeholder="Nhập câu hỏi thủ công (không cần AI gen) để thêm vào phiếu chấm…"
                          value={manualKitQText}
                          onChange={(e) => setManualKitQText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addManualKitQuestion();
                            }
                          }}
                        />
                        <input
                          className="input-field"
                          style={{ width: 150 }}
                          placeholder="Kỹ năng (VD: SQL)"
                          value={manualKitQSkill}
                          onChange={(e) => setManualKitQSkill(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={addManualKitQuestion}
                        >
                          + Thêm câu
                        </button>
                      </div>

                      <div className="hr-kit-q-list">
                        {!interviewKit.questions.length && (
                          <p style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0" }}>
                            Chưa có câu hỏi nào. Hãy nhập câu hỏi thủ công ở ô phía trên để tạo bộ đề riêng (không cần AI gen).
                          </p>
                        )}
                        {interviewKit.questions.map((q, idx) => (
                          <article key={q.id} className="hr-kit-q-card">
                            <div className="ciq-card-top">
                              <div className="ciq-badges">
                                <span className="ciq-badge is-level">
                                  Câu {idx + 1} · {q.suggestedWeight}%
                                </span>
                                <span className="ciq-badge is-type">
                                  {KIT_TYPE_LABELS[q.questionType] || q.questionType}
                                </span>
                                <span className="ciq-badge is-industry">{q.skillTag}</span>
                                <button
                                  type="button"
                                  className="ciq-toggle-btn"
                                  style={{ padding: "2px 7px", fontSize: 11 }}
                                  onClick={() => removeKitQuestion(q.id)}
                                  title="Xóa câu hỏi này khỏi bộ đề"
                                >
                                  Xóa
                                </button>
                              </div>
                              {scorecardAppId && (
                                <div className="hr-kit-rate-pills" aria-label={`Chấm điểm câu ${idx + 1}`}>
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      type="button"
                                      className={`hr-kit-rate-btn ${kitRatings[q.id] === star ? "is-active" : ""}`}
                                      onClick={() =>
                                        applyKitRatingsToScorecard({
                                          ...kitRatings,
                                          [q.id]: star,
                                        })
                                      }
                                    >
                                      {star}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <h4 className="hr-kit-q-text">{q.questionText}</h4>
                            <p className="hr-kit-q-intent">
                              <strong>Mục tiêu kiểm tra:</strong> {q.intent}
                            </p>

                            <div className="ciq-rubric-grid">
                              <div className="ciq-rubric-cell is-below">
                                <strong>Chưa đạt (1–2 điểm)</strong>
                                <p>{q.rubric.below}</p>
                              </div>
                              <div className="ciq-rubric-cell is-meets">
                                <strong>Đạt chuẩn (3–4 điểm)</strong>
                                <p>{q.rubric.meets}</p>
                              </div>
                              <div className="ciq-rubric-cell is-exceeds">
                                <strong>Xuất sắc (5 điểm)</strong>
                                <p>{q.rubric.exceeds}</p>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  )}

                  {!selectedJobId ? (
                    <p style={{ color: "var(--muted)" }}>
                      Hãy chọn một vị trí tuyển dụng ở góc trên để lọc CV, chấm điểm AI và điều phối phỏng vấn.
                    </p>
                  ) : !applicants.length ? (
                    <p style={{ color: "var(--muted)" }}>
                      Chưa có hồ sơ ứng tuyển ở vị trí đang chọn.
                    </p>
                  ) : (
                    <HrAiScreeningPanel
                      jobId={selectedJobId}
                      jobTitle={jobs.find((j) => j.id === selectedJobId)?.title}
                      applicants={applicants as HrApplicantItem[]}
                      hrList={overview.hrPerformance.map((h) => ({
                        hrId: h.hrId,
                        fullName: h.fullName,
                      }))}
                      onReload={async () => {
                        const rows = await accountRequest(`applications/job/${selectedJobId}`);
                        setApplicants(Array.isArray(rows) ? rows : []);
                        await onReloadWorkspace();
                      }}
                      onAssignHr={assignApplicantHr}
                      onOpenScorecard={(appId, presetQuestions) => {
                        setScorecardAppId(appId);
                        if (presetQuestions?.length) {
                          setScoreNote(
                            `Câu hỏi phỏng vấn AI gợi ý cho ứng viên:\n${presetQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}\n\nNhận xét thực tế: `,
                          );
                        }
                      }}
                      onNotice={onNotice}
                      onError={onError}
                    />
                  )}

                  {scorecardAppId && (
                    <form
                      className="account-form"
                      style={{
                        marginTop: 16,
                        padding: 16,
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                      }}
                      onSubmit={submitScorecard}
                    >
                      <h3>Phiếu Đánh giá Phỏng vấn có Cấu trúc (Scorecard 1–5)</h3>
                      <div className="scorecard-grid-three">
                        <label>
                          Năng lực Kỹ thuật (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={techScore}
                            onChange={(e) => setTechScore(Number(e.target.value))}
                          />
                        </label>
                        <label>
                          Giao tiếp & Giải quyết vấn đề (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={commScore}
                            onChange={(e) => setCommScore(Number(e.target.value))}
                          />
                        </label>
                        <label>
                          Phù hợp Văn hóa (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={cultScore}
                            onChange={(e) => setCultScore(Number(e.target.value))}
                          />
                        </label>
                      </div>
                      <label>
                        Đề xuất tuyển dụng
                        <select
                          value={recDecision}
                          onChange={(e) => setRecDecision(e.target.value)}
                        >
                          <option value="STRONG_HIRE">
                            🌟 Rất nên tuyển (Strong Hire)
                          </option>
                          <option value="HIRE">✅ Đồng ý tuyển (Hire)</option>
                          <option value="LEAN_NO">🤔 Cân nhắc thêm (Lean No)</option>
                          <option value="NO_HIRE">❌ Không phù hợp (No Hire)</option>
                        </select>
                      </label>
                      <label>
                        Nhận xét chi tiết của người phỏng vấn
                        <textarea
                          rows={3}
                          value={scoreNote}
                          onChange={(e) => setScoreNote(e.target.value)}
                          placeholder="Điểm mạnh cốt lõi, kiến thức thực tế và mức cấp bậc đề xuất..."
                        />
                      </label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Lưu phiếu chấm điểm
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setScorecardAppId("")}
                        >
                          Đóng
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
  );
}
