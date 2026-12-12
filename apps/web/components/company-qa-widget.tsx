"use client";
import { useEffect, useState, type FormEvent } from "react";
import {
  BookOpenText,
  ChatCircleDots,
  CheckCircle,
  ClipboardText,
  Info,
  PaperPlaneRight,
  Plus,
  Sparkle,
  ThumbsDown,
  ThumbsUp,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

type Citation = {
  id: string;
  sourceId: string;
  title: string;
  topic: string;
  trustTier: "OFFICIAL" | "JOB_AGGREGATED" | "COMMUNITY_VERIFIED" | "INTERNAL_ONBOARDING";
  trustTierLabel: string;
  sourceUrl: string;
  crawledAt: string;
};

type KeyPoint = {
  label: string;
  detail: string;
  sourceIds: string[];
  trustTier: string;
};

type IntelSummary = {
  companyId: string;
  companyName: string;
  industry: string | null;
  isVerified: boolean;
  chunkCount: number;
  lastUpdatedAt: string | null;
  suggestedQuestions: string[];
  interviewStats?: {
    reportCount: number;
    avgRounds: number | null;
    avgDifficulty: number | null;
    avgResponseDays: number | null;
  };
};

type QaResponse = {
  answer: string;
  grounded: boolean;
  abstained: boolean;
  keyPoints: KeyPoint[];
  questionsToAskInterviewer: string[];
  missingInfoNote: string | null;
  evalLogId: string | null;
  citations: Citation[];
};

type BriefResponse = {
  abstained: boolean;
  summary: string;
  keyPoints: KeyPoint[];
  questionsToAskInterviewer: string[];
  citations: Citation[];
};

type InterviewReport = {
  id: string;
  roleTitle: string;
  industry: string;
  level: string;
  roundsCount: number;
  difficulty: number;
  responseDays: number | null;
  outcome: string;
  processSummary: string;
  sampleQuestions: string[];
  tips: string | null;
  createdAt: string;
};

const LEVEL_LABELS: Record<string, string> = {
  FRESHER: "Thực tập / Mới ra trường",
  JUNIOR: "Junior",
  MID: "Mid-Level",
  SENIOR: "Senior",
  MANAGER: "Quản lý",
};

const TRUST_BADGE_CLASS: Record<string, string> = {
  OFFICIAL: "is-official",
  JOB_AGGREGATED: "is-job",
  COMMUNITY_VERIFIED: "is-community",
};

const TRUST_SHORT_LABEL: Record<string, string> = {
  OFFICIAL: "Chính thức",
  JOB_AGGREGATED: "Tin tuyển dụng",
  COMMUNITY_VERIFIED: "Trải nghiệm ứng viên",
};

export function CompanyQaWidget({
  companyId,
  companyName,
}: {
  companyId: string;
  companyName: string;
}) {
  const [tab, setTab] = useState<"qa" | "brief" | "reports">("qa");
  const [intel, setIntel] = useState<IntelSummary | null>(null);
  const [question, setQuestion] = useState("");
  const [qaRes, setQaRes] = useState<QaResponse | null>(null);
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [brief, setBrief] = useState<BriefResponse | null>(null);
  const [reports, setReports] = useState<InterviewReport[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formRole, setFormRole] = useState("");
  const [formLevel, setFormLevel] = useState("MID");
  const [formRounds, setFormRounds] = useState(2);
  const [formDiff, setFormDiff] = useState(3);
  const [formDays, setFormDays] = useState("");
  const [formSummary, setFormSummary] = useState("");
  const [formQuestions, setFormQuestions] = useState("");
  const [formTips, setFormTips] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/v1/companies/${encodeURIComponent(companyId)}/intelligence`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setIntel(data);
      })
      .catch(() => {});
  }, [companyId]);

  async function loadBrief() {
    if (brief) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/v1/companies/${encodeURIComponent(companyId)}/brief`, {
        cache: "no-store",
      });
      if (!r.ok) throw new Error("Chưa thể tạo bản tóm tắt lúc này.");
      setBrief(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa thể tải bản tóm tắt.");
    } finally {
      setBusy(false);
    }
  }

  async function loadReports() {
    if (reports !== null) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        `/api/v1/companies/${encodeURIComponent(companyId)}/interview-reports`,
        { cache: "no-store" },
      );
      if (!r.ok) throw new Error("Không tải được chia sẻ quy trình phỏng vấn.");
      const data = await r.json();
      setReports(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được dữ liệu.");
    } finally {
      setBusy(false);
    }
  }

  function switchTab(next: "qa" | "brief" | "reports") {
    setTab(next);
    setError("");
    if (next === "brief") void loadBrief();
    if (next === "reports") void loadReports();
  }

  async function ask(qText: string) {
    const clean = qText.trim();
    if (!clean) return;
    setQuestion(clean);
    setBusy(true);
    setError("");
    setRating(null);
    try {
      const res: QaResponse = await accountRequest(`companies/${companyId}/ask`, "POST", {
        question: clean,
      });
      setQaRes(res);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Chưa thể tra cứu thông tin lúc này. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendRating(value: 1 | -1) {
    if (!qaRes?.evalLogId || rating === value) return;
    setRating(value);
    try {
      await accountRequest("ai/feedback", "POST", {
        evalLogId: qaRes.evalLogId,
        rating: value,
      });
    } catch {
      // Non-blocking telemetry
    }
  }

  async function submitReport(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const sampleQuestions = formQuestions
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 5);
      const res = await accountRequest(
        `companies/${companyId}/interview-reports`,
        "POST",
        {
          roleTitle: formRole,
          industry: intel?.industry || "BUSINESS",
          level: formLevel,
          roundsCount: formRounds,
          difficulty: formDiff,
          responseDays: formDays ? Number(formDays) : null,
          processSummary: formSummary,
          sampleQuestions,
          tips: formTips,
        },
      );
      setNotice(
        res.message ||
          "Cảm ơn bạn đã chia sẻ! Bài viết sẽ hiển thị sau khi được duyệt.",
      );
      setShowForm(false);
      setFormRole("");
      setFormSummary("");
      setFormQuestions("");
      setFormTips("");
      setFormDays("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Vui lòng đăng nhập và điền đầy đủ thông tin trước khi gửi.",
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  const stats = intel?.interviewStats;

  return (
    <section
      id="interview-reports"
      className="company-rag-box"
      aria-label={`Tìm hiểu về ${companyName}`}
    >
      <div className="company-rag-head">
        <div>
          <span className="rag-chip">
            <Sparkle size={14} weight="fill" /> Tìm hiểu công ty
          </span>
          <h2>Hỏi đáp & Chuẩn bị phỏng vấn tại {companyName}</h2>
          <p>
            Tra cứu nhanh thông tin doanh nghiệp, vị trí đang mở, đãi ngộ và kinh
            nghiệm phỏng vấn thực tế kèm nguồn đối chiếu.
          </p>
        </div>
        <div className="company-rag-meta">
          {intel && <span>{intel.chunkCount} mục dữ liệu</span>}
          {stats && stats.reportCount > 0 && (
            <span>
              {stats.reportCount} chia sẻ phỏng vấn
              {stats.avgRounds ? ` · TB ${stats.avgRounds} vòng` : ""}
            </span>
          )}
          <a
            href={`/career-growth?mode=mock&companyId=${encodeURIComponent(companyId)}`}
            className="company-rag-secondary"
            style={{ textDecoration: "none", height: 30, fontSize: 12, padding: "0 11px" }}
          >
            Luyện phỏng vấn vào {companyName} →
          </a>
        </div>
      </div>

      <div className="company-rag-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "qa"}
          className={tab === "qa" ? "is-active" : ""}
          onClick={() => switchTab("qa")}
        >
          <ChatCircleDots size={16} /> Hỏi đáp nhanh
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "brief"}
          className={tab === "brief" ? "is-active" : ""}
          onClick={() => switchTab("brief")}
        >
          <BookOpenText size={16} /> Tóm tắt 3 phút
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "reports"}
          className={tab === "reports" ? "is-active" : ""}
          onClick={() => switchTab("reports")}
        >
          <ClipboardText size={16} /> Quy trình phỏng vấn
          {stats && stats.reportCount > 0 ? ` (${stats.reportCount})` : ""}
        </button>
      </div>

      {error && (
        <p role="alert" className="form-error" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="company-rag-notice">
          <CheckCircle size={16} weight="fill" /> {notice}
        </p>
      )}

      {tab === "qa" && (
        <div>
          {intel && intel.suggestedQuestions.length > 0 && (
            <div className="company-rag-suggestions">
              {intel.suggestedQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form className="company-rag-form" onSubmit={handleSubmit}>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Hỏi về vị trí tuyển dụng, lương thưởng, môi trường hay phỏng vấn tại ${companyName}…`}
              maxLength={400}
            />
            <button
              type="submit"
              className="company-rag-submit"
              disabled={busy || !question.trim()}
            >
              <PaperPlaneRight size={17} /> {busy ? "Đang tra cứu…" : "Tra cứu"}
            </button>
          </form>

          {qaRes && (
            <div
              className={`company-rag-answer${qaRes.abstained ? " is-abstained" : ""}`}
              role="region"
              aria-live="polite"
            >
              {qaRes.abstained && (
                <div className="company-rag-abstain-head">
                  <Info size={16} weight="fill" /> Chưa có dữ liệu xác thực cho câu hỏi này
                </div>
              )}
              <div className="preserve-lines">{qaRes.answer}</div>

              {qaRes.citations.length > 0 && (
                <div className="company-rag-citations">
                  <strong>
                    <CheckCircle size={15} weight="fill" /> Nguồn đối chiếu:
                  </strong>
                  <ul>
                    {qaRes.citations.map((c) => (
                      <li key={c.id}>
                        <span className="company-rag-sid">[{c.sourceId}]</span>
                        <span
                          className={`company-rag-tier ${TRUST_BADGE_CLASS[c.trustTier] || ""}`}
                        >
                          {TRUST_SHORT_LABEL[c.trustTier] || c.trustTierLabel}
                        </span>{" "}
                        {c.title} · Cập nhật{" "}
                        {new Date(c.crawledAt).toLocaleDateString("vi-VN")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {qaRes.questionsToAskInterviewer.length > 0 && (
                <div className="company-rag-followup">
                  <strong>Gợi ý câu nên hỏi ngược nhà tuyển dụng:</strong>
                  <ul>
                    {qaRes.questionsToAskInterviewer.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {qaRes.evalLogId && (
                <div className="company-rag-feedback">
                  <span>Câu trả lời này có hữu ích không?</span>
                  <button
                    type="button"
                    className={rating === 1 ? "is-active" : ""}
                    onClick={() => void sendRating(1)}
                  >
                    <ThumbsUp size={14} /> Hữu ích
                  </button>
                  <button
                    type="button"
                    className={rating === -1 ? "is-active" : ""}
                    onClick={() => void sendRating(-1)}
                  >
                    <ThumbsDown size={14} /> Chưa chính xác
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "brief" && (
        <div className="company-rag-brief">
          {busy && !brief && <p className="company-rag-empty">Đang tổng hợp thông tin…</p>}
          {brief && (
            <>
              {brief.keyPoints.length > 0 ? (
                <div className="company-rag-points">
                  {brief.keyPoints.map((kp, i) => (
                    <div key={`${kp.label}-${i}`} className="company-rag-point">
                      <div className="company-rag-point-head">
                        <strong>{kp.label}</strong>
                        <span
                          className={`company-rag-tier ${TRUST_BADGE_CLASS[kp.trustTier] || ""}`}
                        >
                          {TRUST_SHORT_LABEL[kp.trustTier] || "Thông tin công ty"}
                        </span>
                      </div>
                      <p>{kp.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="company-rag-empty">{brief.summary}</p>
              )}

              {brief.questionsToAskInterviewer.length > 0 && (
                <div className="company-rag-followup">
                  <strong>Câu hỏi thông minh nên hỏi cuối buổi phỏng vấn:</strong>
                  <ul>
                    {brief.questionsToAskInterviewer.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "reports" && (
        <div className="company-rag-reports">
          <div className="company-rag-reports-bar">
            <div className="company-rag-report-stats">
              {stats && stats.reportCount > 0 ? (
                <>
                  <span>
                    <strong>{stats.avgRounds ?? "–"}</strong> vòng TB
                  </span>
                  <span>
                    Độ khó <strong>{stats.avgDifficulty ?? "–"}/5</strong>
                  </span>
                  {stats.avgResponseDays !== null && (
                    <span>
                      Phản hồi TB <strong>{stats.avgResponseDays} ngày</strong>
                    </span>
                  )}
                </>
              ) : (
                <span>Chưa có chia sẻ quy trình phỏng vấn được duyệt.</span>
              )}
            </div>
            <button
              type="button"
              className="company-rag-secondary"
              onClick={() => setShowForm((v) => !v)}
            >
              <Plus size={15} /> {showForm ? "Đóng biểu mẫu" : "Chia sẻ trải nghiệm"}
            </button>
          </div>

          {showForm && (
            <form className="company-rag-report-form" onSubmit={submitReport}>
              <div className="company-rag-form-grid">
                <label>
                  <span>Vị trí ứng tuyển *</span>
                  <input
                    required
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    placeholder="VD: Chuyên viên Kinh doanh B2B, Kế toán tổng hợp…"
                  />
                </label>
                <label>
                  <span>Cấp bậc</span>
                  <select value={formLevel} onChange={(e) => setFormLevel(e.target.value)}>
                    {Object.entries(LEVEL_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Số vòng phỏng vấn</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={formRounds}
                    onChange={(e) => setFormRounds(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>Độ khó (1–5)</span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={formDiff}
                    onChange={(e) => setFormDiff(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>Thời gian phản hồi (ngày)</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={formDays}
                    onChange={(e) => setFormDays(e.target.value)}
                    placeholder="VD: 5"
                  />
                </label>
              </div>
              <label>
                <span>Mô tả các vòng phỏng vấn *</span>
                <textarea
                  required
                  minLength={20}
                  rows={3}
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  placeholder="Mô tả ngắn gọn từng vòng (HR, bài test nghiệp vụ, trưởng bộ phận…)"
                />
              </label>
              <label>
                <span>Câu hỏi bạn đã gặp (mỗi dòng 1 câu)</span>
                <textarea
                  rows={2}
                  value={formQuestions}
                  onChange={(e) => setFormQuestions(e.target.value)}
                  placeholder="VD: Bạn xử lý thế nào khi khách hàng chê giá cao?"
                />
              </label>
              <label>
                <span>Mẹo chuẩn bị cho ứng viên sau</span>
                <input
                  value={formTips}
                  onChange={(e) => setFormTips(e.target.value)}
                  placeholder="VD: Nên chuẩn bị số liệu KPI rõ ràng và tìm hiểu sản phẩm chính"
                />
              </label>
              <div className="company-rag-form-actions">
                <small>
                  Bài chia sẻ sẽ được kiểm duyệt để ẩn thông tin cá nhân và đảm bảo khách quan.
                </small>
                <button type="submit" className="company-rag-submit" disabled={busy}>
                  {busy ? "Đang gửi…" : "Gửi chia sẻ"}
                </button>
              </div>
            </form>
          )}

          {reports && reports.length > 0 && (
            <div className="company-rag-report-list">
              {reports.map((r) => (
                <article key={r.id} className="company-rag-report-card">
                  <div className="company-rag-point-head">
                    <strong>
                      {r.roleTitle} · {LEVEL_LABELS[r.level] || r.level}
                    </strong>
                    <span className="company-rag-tier is-community">
                      {r.roundsCount} vòng · Độ khó {r.difficulty}/5
                    </span>
                  </div>
                  <p>{r.processSummary}</p>
                  {r.sampleQuestions.length > 0 && (
                    <div className="company-rag-report-qs">
                      <strong>Câu hỏi thực tế:</strong>
                      <ul>
                        {r.sampleQuestions.map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {r.tips && (
                    <p className="company-rag-report-tip">
                      <strong>Mẹo chuẩn bị:</strong> {r.tips}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
