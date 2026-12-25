"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DownloadSimple,
  Funnel,
  Scales,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

export type HrApplicantItem = {
  id: string;
  status: string;
  appliedAt: string;
  applicationMode?: string;
  assignedHrId?: string | null;
  slaDueAt?: string | null;
  firstContactedAt?: string | null;
  coverLetter?: string | null;
  cvAccessRevoked?: boolean;
  contactMasked?: boolean;
  candidateSnapshot?: {
    fullName?: string | null;
    phone?: string | null;
    email?: string | null;
    headline?: string | null;
    yearsExperience?: string | null;
    expectedSalary?: string | null;
    portfolioUrl?: string | null;
    notes?: string | null;
  } | null;
  cvFile?: {
    id: string;
    fileName: string;
    fileUrl: string;
    extractedText?: string | null;
  } | null;
  candidate?: {
    id: string;
    username?: string | null;
    profile?: {
      fullName?: string | null;
      headline?: string | null;
    } | null;
  };
  aiResult?: {
    overallScore?: number | null;
    skillScore?: number | null;
    experienceScore?: number | null;
    educationScore?: number | null;
    otherScore?: number | null;
    grade?: string | null;
    recommendation?: string | null;
    promptInjectionFlag?: boolean | number | null;
    matchedSkills?: string[];
    missingSkills?: string[];
    strengths?: string[];
    concerns?: string[];
    interviewQuestions?: string[];
    explanation?: string | null;
    modelVersion?: string | null;
  } | null;
  scorecards?: unknown[];
};

const STATUS_LABELS: Record<string, string> = {
  APPLIED: "Đã nhận",
  AI_SCREENING: "Đang sàng lọc",
  HR_REVIEW: "Đang xem xét",
  INTERVIEW: "Phỏng vấn",
  OFFER: "Đề nghị tuyển dụng",
  HIRED: "Đã tuyển",
  REJECTED: "Từ chối",
  WITHDRAWN: "Đã rút",
};

const REC_LABELS: Record<string, { label: string; cls: string }> = {
  RECOMMEND_INTERVIEW: { label: "Nên phỏng vấn", cls: "is-high" },
  CONSIDER: { label: "Cân nhắc thêm", cls: "is-mid" },
  NOT_SUITABLE: { label: "Chưa phù hợp", cls: "is-low" },
};

function parseYears(app: HrApplicantItem): number {
  const txt = `${app.candidateSnapshot?.yearsExperience || ""} ${(app.cvFile?.extractedText || "").slice(0, 1800)}`;
  const matches = [...txt.matchAll(/(\d+(?:[.,]\d+)?)\s*\+?\s*(?:năm|years?|yrs?)/gi)];
  const nums = matches
    .map((m) => Number(String(m[1]).replace(",", ".")))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 40);
  return nums.length ? Math.max(...nums) : 0;
}

function isSlaOverdue(app: HrApplicantItem): boolean {
  if (app.firstContactedAt || !app.slaDueAt) return false;
  if (!["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(app.status)) return false;
  return Date.parse(app.slaDueAt) < Date.now();
}

function scoreClass(score?: number | null): string {
  if (typeof score !== "number") return "";
  if (score >= 75) return "is-high";
  if (score >= 55) return "is-mid";
  return "is-low";
}

function candidateName(app: HrApplicantItem): string {
  return app.candidateSnapshot?.fullName || app.candidate?.profile?.fullName || "Ứng viên";
}

function deriveRec(ai?: HrApplicantItem["aiResult"]): string {
  if (!ai) return "";
  if (ai.recommendation) return ai.recommendation;
  if (typeof ai.overallScore === "number") {
    return ai.overallScore >= 75
      ? "RECOMMEND_INTERVIEW"
      : ai.overallScore >= 55
        ? "CONSIDER"
        : "NOT_SUITABLE";
  }
  return "";
}

export function HrAiScreeningPanel({
  jobId,
  jobTitle,
  applicants,
  hrList = [],
  onReload,
  onAssignHr,
  onOpenScorecard,
  onStatusChange,
  onScheduleInterview,
  onNotice,
  onError,
}: {
  jobId: string;
  jobTitle?: string;
  applicants: HrApplicantItem[];
  hrList?: Array<{ hrId: string; fullName: string }>;
  onReload: () => Promise<void>;
  onAssignHr?: (appId: string, hrId: string) => Promise<void>;
  onOpenScorecard?: (appId: string, presetQuestions?: string[]) => void;
  onStatusChange?: (appId: string, status: string) => Promise<void>;
  onScheduleInterview?: (e: React.FormEvent<HTMLFormElement>, appId: string) => Promise<void>;
  onNotice?: (msg: string) => void;
  onError?: (err: string) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [scoreBand, setScoreBand] = useState("ALL");
  const [recFilter, setRecFilter] = useState("ALL");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [minYears, setMinYears] = useState(0);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [sortBy, setSortBy] = useState<"SCORE_DESC" | "NEWEST" | "SLA_URGENT">("SCORE_DESC");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string>("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  const [localMsg, setLocalMsg] = useState("");
  const [localErr, setLocalErr] = useState("");

  const emitNotice = (msg: string) => {
    setLocalMsg(msg);
    setLocalErr("");
    onNotice?.(msg);
  };
  const emitError = (err: string) => {
    setLocalErr(err);
    onError?.(err);
  };

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list = applicants.filter((app) => {
      const score = typeof app.aiResult?.overallScore === "number" ? app.aiResult.overallScore : null;
      const rec = deriveRec(app.aiResult);
      const hasCv = Boolean(app.cvFile);
      const mode = app.applicationMode || (hasCv ? "CV_ONLY" : "INFO_ONLY");

      if (scoreBand === "85+" && (score === null || score < 85)) return false;
      if (scoreBand === "70-84" && (score === null || score < 70 || score >= 85)) return false;
      if (scoreBand === "50-69" && (score === null || score < 50 || score >= 70)) return false;
      if (scoreBand === "<50" && (score === null || score >= 50)) return false;
      if (scoreBand === "UNSCREENED" && score !== null) return false;

      if (recFilter !== "ALL" && rec !== recFilter) return false;
      if (modeFilter === "HAS_CV" && !hasCv) return false;
      if (modeFilter === "INFO_ONLY" && mode !== "INFO_ONLY") return false;
      if (statusFilter !== "ALL" && app.status !== statusFilter) return false;
      if (minYears > 0 && parseYears(app) < minYears) return false;
      if (onlyOverdue && !isSlaOverdue(app)) return false;
      if (onlyFlagged && !app.aiResult?.promptInjectionFlag) return false;

      if (q) {
        const hay = [
          candidateName(app),
          app.candidate?.username,
          app.candidateSnapshot?.headline,
          app.candidate?.profile?.headline,
          app.candidateSnapshot?.notes,
          app.candidateSnapshot?.expectedSalary,
          app.coverLetter,
          app.cvFile?.fileName,
          app.cvFile?.extractedText,
          ...(app.aiResult?.matchedSkills || []),
          ...(app.aiResult?.missingSkills || []),
          app.aiResult?.explanation,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const terms = q.split(/\s+/).filter(Boolean);
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "SCORE_DESC") {
        const sa = typeof a.aiResult?.overallScore === "number" ? a.aiResult.overallScore : -1;
        const sb = typeof b.aiResult?.overallScore === "number" ? b.aiResult.overallScore : -1;
        if (sb !== sa) return sb - sa;
      } else if (sortBy === "SLA_URGENT") {
        const oa = isSlaOverdue(a) ? 1 : 0;
        const ob = isSlaOverdue(b) ? 1 : 0;
        if (ob !== oa) return ob - oa;
      }
      return Date.parse(b.appliedAt || "") - Date.parse(a.appliedAt || "");
    });
  }, [
    applicants,
    keyword,
    scoreBand,
    recFilter,
    modeFilter,
    statusFilter,
    minYears,
    onlyOverdue,
    onlyFlagged,
    sortBy,
  ]);

  const unscreenedCount = useMemo(
    () => applicants.filter((a) => typeof a.aiResult?.overallScore !== "number").length,
    [applicants],
  );
  const compareItems = useMemo(
    () => applicants.filter((a) => selectedIds.includes(a.id)).slice(0, 3),
    [applicants, selectedIds],
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function screenOne(appId: string, force = false) {
    setBusyId(appId);
    setLocalErr("");
    try {
      const res = await accountRequest(`applications/${appId}/ai-screen`, "POST", { force });
      emitNotice(
        `AI đã chấm hồ sơ: ${res?.overallScore ?? "—"}/100 (${res?.grade || ""})${res?.cached ? " · Từ bộ nhớ đệm" : ""}.`,
      );
      setExpandedId(appId);
      await onReload();
    } catch (e) {
      emitError(e instanceof Error ? e.message : "Chưa thể chạy AI sàng lọc hồ sơ này.");
    } finally {
      setBusyId("");
    }
  }

  async function screenBatch() {
    if (!jobId) return;
    setBatchBusy(true);
    setLocalErr("");
    try {
      const payload =
        selectedIds.length > 0 ? { applicationIds: selectedIds, force: false } : { force: false };
      const res = await accountRequest(`jobs/${jobId}/ai-screen-batch`, "POST", payload);
      emitNotice(
        `Đã sàng lọc AI xong ${res?.screenedCount || 0}/${res?.totalRequested || 0} hồ sơ ứng viên.`,
      );
      await onReload();
    } catch (e) {
      emitError(e instanceof Error ? e.message : "Chưa thể chạy AI sàng lọc hàng loạt.");
    } finally {
      setBatchBusy(false);
    }
  }

  async function bulkMoveStatus(status: "INTERVIEW" | "HR_REVIEW" | "REJECTED") {
    if (!jobId || !selectedIds.length) return;
    setBatchBusy(true);
    setLocalErr("");
    try {
      const res = await accountRequest(`jobs/${jobId}/applications/bulk-status`, "PATCH", {
        applicationIds: selectedIds,
        status,
      });
      emitNotice(
        `Đã cập nhật ${res?.updatedCount || 0} hồ sơ sang trạng thái ${STATUS_LABELS[status] || status}.`,
      );
      setSelectedIds([]);
      await onReload();
    } catch (e) {
      emitError(e instanceof Error ? e.message : "Không cập nhật được hàng loạt.");
    } finally {
      setBatchBusy(false);
    }
  }

  function exportShortlistCsv() {
    const rows = (selectedIds.length ? filtered.filter((a) => selectedIds.includes(a.id)) : filtered);
    if (!rows.length) return;
    const escCsv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = [
      "Họ tên",
      "Trạng thái",
      "Điểm AI",
      "Xếp hạng",
      "Khuyến nghị AI",
      "Kinh nghiệm (ước lượng)",
      "Mức lương mong muốn",
      "Kỹ năng khớp",
      "Kỹ năng thiếu",
      "Email",
      "Điện thoại",
      "Nhận xét AI",
    ];
    const lines = [
      header.map(escCsv).join(","),
      ...rows.map((app) =>
        [
          candidateName(app),
          STATUS_LABELS[app.status] || app.status,
          app.aiResult?.overallScore ?? "",
          app.aiResult?.grade ?? "",
          REC_LABELS[deriveRec(app.aiResult)]?.label || "",
          app.candidateSnapshot?.yearsExperience || `${parseYears(app)} năm`,
          app.candidateSnapshot?.expectedSalary || "",
          (app.aiResult?.matchedSkills || []).join("; "),
          (app.aiResult?.missingSkills || []).join("; "),
          app.candidateSnapshot?.email || "",
          app.candidateSnapshot?.phone || "",
          app.aiResult?.explanation || "",
        ]
          .map(escCsv)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shortlist-${(jobTitle || jobId).replace(/[^a-z0-9-_]+/gi, "_").slice(0, 40)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      {/* Multi-Criteria CV Filter & AI Batch Action Bar */}
      <div className="hr-filter-bar" role="region" aria-label="Bộ lọc CV và AI Sàng lọc hồ sơ">
        <div className="hr-filter-row" style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <Funnel size={16} weight="duotone" /> Bộ lọc CV &amp; Sàng lọc AI
            </strong>
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              Hiển thị <strong>{formatDotNumber(filtered.length)}</strong> / {formatDotNumber(applicants.length)} hồ sơ
              {unscreenedCount > 0 ? ` · ${unscreenedCount} hồ sơ chưa chấm AI` : ""}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={batchBusy || !applicants.length}
              onClick={() => void screenBatch()}
            >
              <Sparkle size={15} weight="fill" />{" "}
              {batchBusy
                ? "AI đang sàng lọc…"
                : selectedIds.length > 0
                  ? `AI Sàng lọc (${selectedIds.length} đã chọn)`
                  : `AI Sàng lọc hàng loạt (${unscreenedCount > 0 ? unscreenedCount : Math.min(applicants.length, 20)})`}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={compareItems.length < 2}
              onClick={() => setCompareOpen((v) => !v)}
            >
              <Scales size={15} /> So sánh ({compareItems.length}/3)
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={!filtered.length}
              onClick={exportShortlistCsv}
            >
              <DownloadSimple size={15} /> Xuất CSV Shortlist
            </button>
          </div>
        </div>

        <div className="hr-filter-row">
          <input
            type="search"
            className="input-field"
            style={{ flex: "1 1 240px" }}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm từ khóa xuyên nội dung CV (VD: React, Node.js, B2B, Bách Khoa, IELTS…)"
          />
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={scoreBand}
            onChange={(e) => setScoreBand(e.target.value)}
            aria-label="Lọc theo điểm AI"
          >
            <option value="ALL">Điểm AI: Tất cả</option>
            <option value="85+">≥ 85đ · Xuất sắc</option>
            <option value="70-84">70–84đ · Tiềm năng</option>
            <option value="50-69">50–69đ · Cân nhắc</option>
            <option value="<50">&lt; 50đ · Độ khớp thấp</option>
            <option value="UNSCREENED">Chưa chấm AI</option>
          </select>
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={recFilter}
            onChange={(e) => setRecFilter(e.target.value)}
            aria-label="Lọc theo khuyến nghị AI"
          >
            <option value="ALL">Khuyến nghị: Tất cả</option>
            <option value="RECOMMEND_INTERVIEW">Nên phỏng vấn</option>
            <option value="CONSIDER">Cân nhắc thêm</option>
            <option value="NOT_SUITABLE">Chưa phù hợp</option>
          </select>
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            aria-label="Lọc theo chế độ nộp"
          >
            <option value="ALL">Hình thức nộp: Tất cả</option>
            <option value="HAS_CV">Có file CV (PDF/DOCX)</option>
            <option value="INFO_ONLY">Nộp thông tin trực tiếp</option>
          </select>
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Lọc theo trạng thái"
          >
            <option value="ALL">Trạng thái: Tất cả</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={minYears}
            onChange={(e) => setMinYears(Number(e.target.value))}
            aria-label="Kinh nghiệm tối thiểu"
          >
            <option value={0}>KN: Mọi mức</option>
            <option value={1}>≥ 1 năm KN</option>
            <option value={2}>≥ 2 năm KN</option>
            <option value={3}>≥ 3 năm KN</option>
            <option value={5}>≥ 5 năm KN</option>
          </select>
          <select
            className="input-field"
            style={{ width: "auto" }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sắp xếp"
          >
            <option value="SCORE_DESC">Sắp xếp: Điểm AI cao nhất</option>
            <option value="NEWEST">Sắp xếp: Mới nộp nhất</option>
            <option value="SLA_URGENT">Sắp xếp: Quá hạn SLA trước</option>
          </select>
        </div>

        <div className="hr-filter-row" style={{ justifyContent: "space-between", fontSize: 12.5 }}>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={onlyOverdue}
                onChange={(e) => setOnlyOverdue(e.target.checked)}
              />
              Chỉ hồ sơ quá hạn SLA 48h
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={onlyFlagged}
                onChange={(e) => setOnlyFlagged(e.target.checked)}
              />
              Chỉ hồ sơ có cảnh báo CV Prompt Injection
            </label>
          </div>
          {selectedIds.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <span>Đã chọn {selectedIds.length}:</span>
              <button
                type="button"
                className="btn btn-outline"
                disabled={batchBusy}
                onClick={() => void bulkMoveStatus("INTERVIEW")}
              >
                Chuyển Phỏng vấn
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={batchBusy}
                onClick={() => void bulkMoveStatus("REJECTED")}
              >
                Từ chối hàng loạt
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setSelectedIds([])}
              >
                Bỏ chọn
              </button>
            </div>
          )}
        </div>
      </div>

      {localMsg && (
        <p role="status" style={{ color: "#047857", fontWeight: 600, fontSize: 13.5, marginBottom: 10 }}>
          {localMsg}
        </p>
      )}
      {localErr && (
        <p role="alert" className="form-error" style={{ marginBottom: 10 }}>
          {localErr}
        </p>
      )}

      {/* Side-by-Side Candidate Comparison Table */}
      {compareOpen && compareItems.length >= 2 && (
        <div className="hr-compare-table-wrap">
          <table className="hr-compare-table">
            <thead>
              <tr>
                <th style={{ width: 160 }}>Tiêu chí so sánh</th>
                {compareItems.map((c) => (
                  <th key={c.id}>
                    {candidateName(c)}
                    {typeof c.aiResult?.overallScore === "number" && (
                      <span
                        className={`hr-ai-score-pill ${scoreClass(c.aiResult.overallScore)}`}
                        style={{ marginLeft: 8 }}
                      >
                        {c.aiResult.overallScore}/100 ({c.aiResult.grade || "—"})
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Khuyến nghị AI</strong></td>
                {compareItems.map((c) => {
                  const rec = REC_LABELS[deriveRec(c.aiResult)];
                  return <td key={c.id}>{rec ? rec.label : "Chưa chấm AI"}</td>;
                })}
              </tr>
              <tr>
                <td><strong>Điểm thành phần</strong></td>
                {compareItems.map((c) => (
                  <td key={c.id}>
                    {c.aiResult
                      ? `Kỹ năng ${c.aiResult.skillScore ?? "—"} · KN ${c.aiResult.experienceScore ?? "—"} · Học vấn ${c.aiResult.educationScore ?? "—"}`
                      : "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Kỹ năng khớp</strong></td>
                {compareItems.map((c) => (
                  <td key={c.id}>{(c.aiResult?.matchedSkills || []).join(", ") || "—"}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Kỹ năng còn thiếu</strong></td>
                {compareItems.map((c) => (
                  <td key={c.id}>{(c.aiResult?.missingSkills || []).join(", ") || "Không rõ"}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Kinh nghiệm &amp; Lương</strong></td>
                {compareItems.map((c) => (
                  <td key={c.id}>
                    {c.candidateSnapshot?.yearsExperience || `${parseYears(c)} năm`}
                    {c.candidateSnapshot?.expectedSalary ? ` · ${c.candidateSnapshot.expectedSalary}` : ""}
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Nhận xét AI</strong></td>
                {compareItems.map((c) => (
                  <td key={c.id}>{c.aiResult?.explanation || "Chưa có phân tích AI."}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Filtered Applicants List */}
      {!filtered.length ? (
        <div className="empty" style={{ padding: 20 }}>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Không có hồ sơ nào khớp bộ lọc hiện tại. Thử nới rộng điểm AI hoặc xóa từ khóa tìm kiếm.
          </p>
        </div>
      ) : (
        <div className="admin-table-list">
          {filtered.map((app) => {
            const snap = app.candidateSnapshot || null;
            const ai = app.aiResult || null;
            const recInfo = REC_LABELS[deriveRec(ai)];
            const isExpanded = expandedId === app.id;
            const checked = selectedIds.includes(app.id);
            const overdue = isSlaOverdue(app);

            return (
              <article
                key={app.id}
                className="admin-item-row"
                style={{
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 10,
                  borderLeft: checked ? "3px solid var(--accent)" : undefined,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flex: "1 1 320px" }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(app.id)}
                      aria-label={`Chọn ${candidateName(app)}`}
                      style={{ marginTop: 4 }}
                    />
                    <div style={{ display: "grid", gap: 4 }}>
                      <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                        <strong>{candidateName(app)}</strong>
                        {app.candidate?.username && (
                          <span className="inline-handle">@{app.candidate.username}</span>
                        )}
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: app.cvFile
                              ? "rgba(16,185,129,0.12)"
                              : "rgba(14,165,233,0.12)",
                            color: app.cvFile ? "#059669" : "#0284c7",
                            fontWeight: 600,
                          }}
                        >
                          {app.cvFile ? "Kèm file CV" : "Nộp thông tin trực tiếp"}
                        </span>
                        <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>
                          {STATUS_LABELS[app.status] || app.status}
                        </span>
                        {overdue && (
                          <span className="sla-badge-overdue">⚠ Quá hạn SLA 48h</span>
                        )}
                        {Boolean(ai?.promptInjectionFlag) && (
                          <span
                            className="sla-badge-overdue"
                            title="Phát hiện mẫu chuỗi nghi vấn cố tình điều hướng AI chấm điểm"
                          >
                            <WarningCircle size={13} weight="fill" /> Nghi vấn CV Injection
                          </span>
                        )}
                      </div>

                      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                        {snap?.headline || app.candidate?.profile?.headline || "Chưa có tiêu đề hồ sơ"}
                        {snap?.yearsExperience ? ` · ${snap.yearsExperience}` : ""}
                        {snap?.expectedSalary ? ` · Lương mong muốn: ${snap.expectedSalary}` : ""}
                      </p>

                      {typeof ai?.overallScore === "number" ? (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 2 }}>
                          <span className={`hr-ai-score-pill ${scoreClass(ai.overallScore)}`}>
                            ✨ AI: {ai.overallScore}/100 ({ai.grade || "—"})
                          </span>
                          {recInfo && (
                            <span className={`hr-ai-score-pill ${recInfo.cls}`}>
                              {recInfo.label}
                            </span>
                          )}
                          {(ai.matchedSkills || []).slice(0, 4).map((sk) => (
                            <span
                              key={sk}
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 6,
                                background: "rgba(16,185,129,0.1)",
                                color: "#047857",
                                fontWeight: 600,
                              }}
                            >
                              ✓ {sk}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <small style={{ color: "var(--muted)" }}>
                          Chưa sàng lọc AI — bấm &quot;AI Sàng lọc&quot; để chấm điểm &amp; sinh câu hỏi phỏng vấn.
                        </small>
                      )}
                    </div>
                  </div>

                  <div className="admin-row-actions" style={{ flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === app.id || batchBusy}
                      onClick={() => void screenOne(app.id, Boolean(ai))}
                    >
                      <Sparkle size={14} weight="fill" />{" "}
                      {busyId === app.id
                        ? "Đang chấm…"
                        : ai
                          ? "Chấm lại AI"
                          : "AI Sàng lọc"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setExpandedId(isExpanded ? "" : app.id)}
                    >
                      {isExpanded ? "Thu gọn" : "Xem phân tích & CV"}
                    </button>
                    {onAssignHr && hrList.length > 0 && (
                      <select
                        aria-label="Giao cho HR phụ trách"
                        className="input-field"
                        style={{ width: "auto", fontSize: 12 }}
                        value={app.assignedHrId || ""}
                        onChange={(e) => void onAssignHr(app.id, e.target.value)}
                      >
                        <option value="">-- Giao HR --</option>
                        {hrList.map((hr) => (
                          <option key={hr.hrId} value={hr.hrId}>
                            HR: {hr.fullName}
                          </option>
                        ))}
                      </select>
                    )}
                    {onOpenScorecard && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() =>
                          onOpenScorecard(app.id, ai?.interviewQuestions || undefined)
                        }
                      >
                        Chấm Scorecard
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded AI Report, Candidate Snapshot & Quick Recruiter Actions */}
                {isExpanded && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "var(--canvas)",
                      display: "grid",
                      gap: 12,
                    }}
                  >
                    {snap && (
                      <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
                        {(snap.phone || snap.email) && (
                          <div>
                            <strong>Liên hệ:</strong>{" "}
                            {[snap.phone, snap.email].filter(Boolean).join(" · ")}
                            {app.contactMasked && (
                              <span style={{ marginLeft: 8, color: "#b45309", fontSize: 12 }}>
                                (Đang che ẩn — <Link href="/workspace">Xác thực Email công ty trong 10s</Link>)
                              </span>
                            )}
                          </div>
                        )}
                        {snap.portfolioUrl && (
                          <div>
                            <strong>Portfolio:</strong>{" "}
                            <a href={snap.portfolioUrl} target="_blank" rel="noreferrer">
                              {snap.portfolioUrl}
                            </a>
                          </div>
                        )}
                        {snap.notes && (
                          <div>
                            <strong>Ghi chú ứng viên:</strong> {snap.notes}
                          </div>
                        )}
                      </div>
                    )}

                    {app.coverLetter && (
                      <p style={{ margin: 0, fontSize: 13 }}>
                        <strong>Thư ứng tuyển:</strong> {app.coverLetter}
                      </p>
                    )}

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      {app.cvAccessRevoked ? (
                        <span style={{ fontSize: 12.5, color: "#dc2626" }}>
                          Quyền tải CV đã bị thu hồi do cảnh báo an toàn.
                        </span>
                      ) : app.cvFile ? (
                        <>
                          {app.cvFile.fileName.toLowerCase().endsWith(".pdf") && (
                            <a
                              href={`/api/v1/cv/${encodeURIComponent(app.cvFile.id)}/preview-pdf?inline=1`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-primary"
                              style={{ display: "inline-flex" }}
                            >
                              Xem trực tiếp CV (PDF): {app.cvFile.fileName} ↗
                            </a>
                          )}
                          <a
                            href={
                              app.cvFile.fileName.toLowerCase().endsWith(".pdf")
                                ? `/api/v1/cv/${encodeURIComponent(app.cvFile.id)}/preview-pdf?inline=0`
                                : app.cvFile.fileUrl
                            }
                            download={app.cvFile.fileName}
                            className="btn btn-outline"
                            style={{ display: "inline-flex" }}
                          >
                            Tải xuống tệp CV ({app.cvFile.fileName})
                          </a>
                        </>
                      ) : (
                        <small style={{ color: "var(--muted)" }}>
                          Ứng viên nộp thông tin trực tiếp (không đính kèm tệp CV).
                        </small>
                      )}
                      <Link
                        href={`/applications/${app.id}`}
                        className="btn btn-outline"
                        style={{ display: "inline-flex" }}
                      >
                        Chi tiết hồ sơ &amp; Offer ↗
                      </Link>
                    </div>

                    {ai && (
                      <div style={{ display: "grid", gap: 10 }}>
                        <div className="hr-ai-breakdown-grid">
                          <div className="hr-ai-metric-card">
                            <span>Kỹ năng chuyên môn (40%)</span>
                            <strong>{ai.skillScore ?? "—"}/100</strong>
                          </div>
                          <div className="hr-ai-metric-card">
                            <span>Kinh nghiệm &amp; Cấp bậc (30%)</span>
                            <strong>{ai.experienceScore ?? "—"}/100</strong>
                          </div>
                          <div className="hr-ai-metric-card">
                            <span>Học vấn &amp; Chứng chỉ (15%)</span>
                            <strong>{ai.educationScore ?? "—"}/100</strong>
                          </div>
                          <div className="hr-ai-metric-card">
                            <span>Độ rõ ràng &amp; Ngữ cảnh (15%)</span>
                            <strong>{ai.otherScore ?? "—"}/100</strong>
                          </div>
                        </div>

                        {ai.explanation && (
                          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>
                            <strong>Nhận định tổng quan AI:</strong> {ai.explanation}
                          </p>
                        )}

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                          <div>
                            <strong style={{ fontSize: 12.5, color: "#047857" }}>✓ Điểm mạnh &amp; Kỹ năng khớp</strong>
                            <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13 }}>
                              {(ai.strengths || []).map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <strong style={{ fontSize: 12.5, color: "#b45309" }}>⚠ Điểm cần làm rõ / Kỹ năng thiếu</strong>
                            <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13 }}>
                              {(ai.concerns || []).map((c, i) => (
                                <li key={i}>{c}</li>
                              ))}
                              {(ai.missingSkills || []).length > 0 && (
                                <li>Thiếu trong hồ sơ: {(ai.missingSkills || []).join(", ")}</li>
                              )}
                            </ul>
                          </div>
                        </div>

                        {Array.isArray(ai.interviewQuestions) && ai.interviewQuestions.length > 0 && (
                          <div
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                              background: "rgba(37,99,235,0.06)",
                              border: "1px solid rgba(37,99,235,0.18)",
                            }}
                          >
                            <strong style={{ fontSize: 13, color: "#1d4ed8" }}>
                              💬 3 câu hỏi phỏng vấn AI gợi ý riêng cho ứng viên này:
                            </strong>
                            <ol style={{ margin: "6px 0 0", paddingLeft: 20, fontSize: 13, display: "grid", gap: 4 }}>
                              {ai.interviewQuestions.map((q, i) => (
                                <li key={i}>{q}</li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    )}

                    {onStatusChange && (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 6, borderTop: "1px dashed var(--line)" }}>
                        {["APPLIED", "AI_SCREENING"].includes(app.status) && (
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => void onStatusChange(app.id, "HR_REVIEW")}
                          >
                            Đưa vào Đang xem xét
                          </button>
                        )}
                        {["APPLIED", "HR_REVIEW"].includes(app.status) && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => void onStatusChange(app.id, "INTERVIEW")}
                          >
                            Mời Phỏng vấn
                          </button>
                        )}
                        {!["HIRED", "REJECTED", "WITHDRAWN"].includes(app.status) && (
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => void onStatusChange(app.id, "REJECTED")}
                          >
                            Từ chối hồ sơ
                          </button>
                        )}
                      </div>
                    )}

                    {onScheduleInterview &&
                      ["APPLIED", "HR_REVIEW", "INTERVIEW"].includes(app.status) && (
                        <form
                          onSubmit={(e) => void onScheduleInterview(e, app.id)}
                          style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
                        >
                          <input
                            type="datetime-local"
                            name="interviewAt"
                            required
                            className="input-field"
                            style={{ width: "auto" }}
                          />
                          <input
                            name="note"
                            placeholder="Ghi chú lịch phỏng vấn (Online/Văn phòng)…"
                            className="input-field"
                            style={{ flex: "1 1 200px" }}
                          />
                          <button type="submit" className="btn btn-outline">
                            Đặt lịch phỏng vấn
                          </button>
                        </form>
                      )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
