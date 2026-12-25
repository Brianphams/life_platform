"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowSquareOut,
  ArrowsInSimple,
  ArrowsOutSimple,
  Briefcase,
  CheckCircle,
  DownloadSimple,
  EnvelopeSimple,
  Eye,
  FileDoc,
  FilePdf,
  FileText,
  MagnifyingGlass,
  Phone,
  Scales,
  Sparkle,
  Trophy,
  UserCircle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatFileSizeDot } from "../lib/format";
import type { WorkspaceOverview } from "./workspace-types";

export type CompanySubmittedApplication = {
  id: string;
  jobId: string;
  status: string;
  appliedAt: string;
  applicationMode?: string;
  assignedHrId?: string | null;
  slaDueAt?: string | null;
  firstContactedAt?: string | null;
  coverLetter?: string | null;
  cvAccessRevoked?: boolean;
  contactMasked?: boolean;
  job?: {
    id: string;
    title: string;
    status?: string;
    location?: string | null;
  } | null;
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
    fileSize?: number | null;
    extractedText?: string | null;
  } | null;
  candidate?: {
    id: string;
    username?: string | null;
    profile?: {
      fullName?: string | null;
      headline?: string | null;
      avatarUrl?: string | null;
    } | null;
  } | null;
  assignedHr?: {
    id: string;
    fullName: string;
  } | null;
  aiResult?: {
    overallScore?: number | null;
    skillScore?: number | null;
    experienceScore?: number | null;
    educationScore?: number | null;
    otherScore?: number | null;
    grade?: string | null;
    recommendation?: string | null;
    matchedSkills?: string[];
    missingSkills?: string[];
    strengths?: string[];
    concerns?: string[];
    explanation?: string | null;
    interviewQuestions?: string[];
  } | null;
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  APPLIED: { label: "Mới nộp", cls: "adm-status-warn" },
  AI_SCREENING: { label: "Đang sàng lọc", cls: "adm-status-warn" },
  HR_REVIEW: { label: "Đang xem xét", cls: "adm-status-info" },
  INTERVIEW: { label: "Phỏng vấn", cls: "adm-status-ok" },
  OFFER: { label: "Đã gửi Offer", cls: "adm-status-ok" },
  HIRED: { label: "Đã tuyển", cls: "adm-status-ok" },
  REJECTED: { label: "Từ chối", cls: "adm-status-err" },
  WITHDRAWN: { label: "Ứng viên rút", cls: "adm-status-err" },
};

function formatFileSize(bytes?: number | null): string {
  return formatFileSizeDot(bytes);
}

function getCandidateDisplayName(app: CompanySubmittedApplication): string {
  return (
    app.candidateSnapshot?.fullName ||
    app.candidate?.profile?.fullName ||
    app.candidate?.username ||
    "Ứng viên"
  );
}

function isNewCv(app: CompanySubmittedApplication): boolean {
  return ["APPLIED", "AI_SCREENING"].includes(app.status);
}

function isViewedCv(app: CompanySubmittedApplication): boolean {
  return !isNewCv(app);
}

function isOverdue(app: CompanySubmittedApplication): boolean {
  if (app.firstContactedAt || !app.slaDueAt) return false;
  if (!["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(app.status)) return false;
  return Date.parse(app.slaDueAt) < Date.now();
}

export function WorkspaceSubmittedCvsTab({
  companyId,
  overview,
  jobs,
  onReloadWorkspace,
  onNotice,
  onError,
}: {
  companyId: string;
  overview: WorkspaceOverview;
  jobs: Record<string, any>[];
  onReloadWorkspace: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [items, setItems] = useState<CompanySubmittedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [viewFilter, setViewFilter] = useState<"ALL" | "NEW" | "VIEWED">("ALL");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [onlyCv, setOnlyCv] = useState(false);

  // Active CV Inspector Modal state
  const [activeAppId, setActiveAppId] = useState("");
  const [previewTab, setPreviewTab] = useState<"file" | "text">("file");
  const [cvExpanded, setCvExpanded] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState("");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [cvText, setCvText] = useState("");
  const [cvTextLoading, setCvTextLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Side-by-Side Candidate Comparison (2..4 applicants)
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareScoring, setCompareScoring] = useState(false);

  const compareApps = useMemo(
    () =>
      compareIds
        .map((cid) => items.find((it) => it.id === cid))
        .filter(Boolean) as CompanySubmittedApplication[],
    [compareIds, items],
  );

  function toggleCompare(appId: string) {
    setCompareIds((prev) => {
      if (prev.includes(appId)) return prev.filter((id) => id !== appId);
      if (prev.length >= 4) {
        onError("Chỉ có thể so sánh tối đa 4 ứng viên cùng lúc.");
        return prev;
      }
      return [...prev, appId];
    });
  }

  async function screenSelectedForComparison() {
    const unscored = compareApps.filter((a) => typeof a.aiResult?.overallScore !== "number");
    if (!unscored.length) return;
    setCompareScoring(true);
    try {
      for (const app of unscored) {
        await accountRequest(`applications/${app.id}/ai-screen`, "POST", { force: false }).catch(
          () => {},
        );
      }
      await loadApplications();
      onNotice(`Đã chấm điểm AI cho ${unscored.length} hồ sơ đang so sánh.`);
    } finally {
      setCompareScoring(false);
    }
  }

  const loadApplications = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await accountRequest(
        `workspace/companies/${companyId}/applications`,
      );
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách CV đã nộp của doanh nghiệp.",
      );
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [companyId, onError]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const activeApp = useMemo(
    () => items.find((it) => it.id === activeAppId) || null,
    [items, activeAppId],
  );

  // Load PDF Blob Preview & Extracted Text whenever activeApp changes
  useEffect(() => {
    let cancelled = false;
    let createdBlobUrl = "";

    setPdfError("");
    setPdfBlobUrl("");
    setCvText(activeApp?.cvFile?.extractedText || "");

    if (!activeApp || !activeApp.cvFile || activeApp.cvAccessRevoked) {
      setPdfLoading(false);
      setCvTextLoading(false);
      return;
    }

    const fileNameLower = String(activeApp.cvFile.fileName || "").toLowerCase();
    const isPdf = fileNameLower.endsWith(".pdf");
    setPreviewTab(isPdf ? "file" : "text");

    if (isPdf) {
      setPdfLoading(true);
      const inlineUrl = `${activeApp.cvFile.fileUrl}${activeApp.cvFile.fileUrl.includes("?") ? "&" : "?"}inline=1`;
      const fallbackUrl = `/api/v1/cv/${encodeURIComponent(activeApp.cvFile.id)}/preview-pdf?inline=1`;
      fetch(inlineUrl, { credentials: "include" })
        .then(async (res) => {
          if (res.ok) return res.blob();
          const fbRes = await fetch(fallbackUrl, { credentials: "include" });
          if (!fbRes.ok) throw new Error(`Không mở được tệp PDF (HTTP ${fbRes.status}).`);
          return fbRes.blob();
        })
        .then((blob) => URL.createObjectURL(blob))
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          createdBlobUrl = url;
          setPdfBlobUrl(url);
        })
        .catch((err) => {
          if (!cancelled) {
            setPdfError(
              err instanceof Error
                ? err.message
                : "Không hiển thị được bản xem trước PDF. Bạn vẫn có thể tải tệp CV gốc hoặc xem văn bản bóc tách.",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setPdfLoading(false);
        });
    } else {
      setPdfLoading(false);
    }

    if (!activeApp.cvFile.extractedText) {
      setCvTextLoading(true);
      accountRequest(
        `workspace/companies/${companyId}/applications/${activeApp.id}/cv-text`,
      )
        .then((res) => {
          if (!cancelled && typeof res?.text === "string") {
            setCvText(res.text);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setCvTextLoading(false);
        });
    }

    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [activeApp, companyId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((app) => {
      if (viewFilter === "NEW" && !isNewCv(app)) return false;
      if (viewFilter === "VIEWED" && !isViewedCv(app)) return false;
      if (jobFilter !== "ALL" && app.jobId !== jobFilter) return false;
      if (statusFilter !== "ALL" && app.status !== statusFilter) return false;
      if (onlyCv && !app.cvFile) return false;
      if (!q) return true;
      const hay = [
        getCandidateDisplayName(app),
        app.candidate?.username,
        app.candidateSnapshot?.email,
        app.candidateSnapshot?.phone,
        app.candidateSnapshot?.headline,
        app.candidate?.profile?.headline,
        app.job?.title,
        app.cvFile?.fileName,
        ...(app.aiResult?.matchedSkills || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return q
        .split(/\s+/)
        .filter(Boolean)
        .every((term) => hay.includes(term));
    });
  }, [items, search, viewFilter, jobFilter, statusFilter, onlyCv]);

  const stats = useMemo(() => {
    const total = items.length;
    const newCvs = items.filter(isNewCv).length;
    const viewedCvs = items.filter(isViewedCv).length;
    const interviewOrOffer = items.filter((a) =>
      ["INTERVIEW", "OFFER", "HIRED"].includes(a.status),
    ).length;
    return { total, newCvs, viewedCvs, interviewOrOffer };
  }, [items]);

  async function markViewedSilently(app: CompanySubmittedApplication) {
    if (!isNewCv(app)) return;
    setItems((prev) =>
      prev.map((it) => (it.id === app.id ? { ...it, status: "HR_REVIEW" } : it)),
    );
    try {
      await accountRequest(`applications/${app.id}/status`, "PATCH", {
        status: "HR_REVIEW",
      });
      await onReloadWorkspace();
    } catch {
      // Keep UI responsive; user can retry manually if needed
    }
  }

  function openCvInspector(app: CompanySubmittedApplication) {
    setActiveAppId(app.id);
    if (isNewCv(app)) {
      void markViewedSilently(app);
    }
  }

  async function updateStatus(appId: string, nextStatus: string) {
    setActionBusy(true);
    try {
      await accountRequest(`applications/${appId}/status`, "PATCH", {
        status: nextStatus,
      });
      onNotice(
        `Đã chuyển hồ sơ sang trạng thái ${STATUS_META[nextStatus]?.label || nextStatus}.`,
      );
      await loadApplications();
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không cập nhật được trạng thái hồ sơ.");
    } finally {
      setActionBusy(false);
    }
  }

  async function assignHr(appId: string, hrId: string) {
    setActionBusy(true);
    try {
      await accountRequest(
        `workspace/companies/${companyId}/applications/${appId}/assign`,
        "PATCH",
        { assignedHrId: hrId || null },
      );
      onNotice("Đã phân công HR phụ trách hồ sơ.");
      await loadApplications();
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể phân công HR.");
    } finally {
      setActionBusy(false);
    }
  }

  async function runAiScreen(appId: string, force: boolean) {
    setActionBusy(true);
    try {
      const res = await accountRequest(`applications/${appId}/ai-screen`, "POST", { force });
      onNotice(
        `AI đã chấm hồ sơ: ${res?.overallScore ?? "—"}/100 (${res?.grade || "—"}).`,
      );
      await loadApplications();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Chưa thể chấm điểm AI cho CV này.");
    } finally {
      setActionBusy(false);
    }
  }

  const activeIsPdf = Boolean(
    activeApp?.cvFile?.fileName &&
      String(activeApp.cvFile.fileName).toLowerCase().endsWith(".pdf"),
  );

  return (
    <div className="admin-stack">
      {/* KPI Overview Strip */}
      <div className="ws-cv-kpi-grid">
        <button
          type="button"
          className="panel ws-cv-kpi-card"
          style={{
            textAlign: "left",
            cursor: "pointer",
            borderColor: viewFilter === "ALL" ? "var(--accent)" : undefined,
          }}
          onClick={() => setViewFilter("ALL")}
        >
          <span>Tổng hồ sơ đã nộp</span>
          <strong className="mono">{formatDotNumber(stats.total)}</strong>
        </button>
        <button
          type="button"
          className="panel ws-cv-kpi-card"
          style={{
            textAlign: "left",
            cursor: "pointer",
            borderColor: viewFilter === "NEW" ? "#d97706" : undefined,
          }}
          onClick={() => setViewFilter("NEW")}
        >
          <span>CV mới (Chưa xem)</span>
          <strong className="mono" style={{ color: "#d97706" }}>
            {formatDotNumber(stats.newCvs)}
          </strong>
        </button>
        <button
          type="button"
          className="panel ws-cv-kpi-card"
          style={{
            textAlign: "left",
            cursor: "pointer",
            borderColor: viewFilter === "VIEWED" ? "#0284c7" : undefined,
          }}
          onClick={() => setViewFilter("VIEWED")}
        >
          <span>CV đã xem</span>
          <strong className="mono" style={{ color: "#0284c7" }}>
            {formatDotNumber(stats.viewedCvs)}
          </strong>
        </button>
        <div className="panel ws-cv-kpi-card">
          <span>Phỏng vấn / Offer / Tuyển</span>
          <strong className="mono" style={{ color: "#059669" }}>
            {formatDotNumber(stats.interviewOrOffer)}
          </strong>
        </div>
      </div>

      {/* Main Submitted CVs Panel */}
      <section className="panel">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0 }}>Danh sách các CV &amp; Hồ sơ đã nộp vào {overview.company.name}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)" }}>
              Bấm trực tiếp vào từng hồ sơ để xem trước file CV (PDF/DOCX), tự động chuyển sang mục CV đã xem và xử lý trạng thái tuyển dụng.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline"
            disabled={loading}
            onClick={() => void loadApplications()}
          >
            {loading ? "Đang tải…" : "Làm mới danh sách"}
          </button>
        </div>

        {/* CV mới / CV đã xem Quick Switcher */}
        <div
          role="tablist"
          aria-label="Phân loại CV mới và CV đã xem"
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
        >
          {(
            [
              { id: "ALL", label: "Tất cả CV", count: stats.total },
              { id: "NEW", label: "CV mới", count: stats.newCvs },
              { id: "VIEWED", label: "CV đã xem", count: stats.viewedCvs },
            ] as const
          ).map((t) => {
            const active = viewFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? "st-btn st-btn-primary" : "st-btn st-btn-secondary"}
                style={{ padding: "6px 13px", fontSize: 13 }}
                onClick={() => setViewFilter(t.id)}
              >
                <span>{t.label}</span>
                <span className="st-tabular" style={{ opacity: active ? 0.92 : 0.72 }}>
                  ({formatDotNumber(t.count)})
                </span>
              </button>
            );
          })}
        </div>

        {/* Filter Toolbar */}
        <div className="ws-cv-filter-bar">
          <div className="ws-cv-search-wrap">
            <MagnifyingGlass size={16} />
            <input
              type="search"
              placeholder="Tìm tên ứng viên, vị trí, tên file CV, kỹ năng, email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Lọc theo vị trí tuyển dụng"
            className="input-field"
            style={{ width: "auto" }}
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
          >
            <option value="ALL">Tất cả vị trí ({formatDotNumber(jobs.length)} tin)</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo trạng thái"
            className="input-field"
            style={{ width: "auto" }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Mọi trạng thái</option>
            <option value="APPLIED">Mới nộp</option>
            <option value="HR_REVIEW">Đang xem xét</option>
            <option value="INTERVIEW">Phỏng vấn</option>
            <option value="OFFER">Đã gửi Offer</option>
            <option value="HIRED">Đã tuyển</option>
            <option value="REJECTED">Từ chối</option>
          </select>

          <label className="adm-check-inline" style={{ whiteSpace: "nowrap" }}>
            <input
              type="checkbox"
              checked={onlyCv}
              onChange={(e) => setOnlyCv(e.target.checked)}
            />
            <span>Chỉ hiện có file CV</span>
          </label>
        </div>

        {/* Sticky Candidate Comparison Selection Bar */}
        {compareApps.length > 0 && (
          <div className="st-compare-bar" role="region" aria-label="Thanh so sánh ứng viên">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="st-pill st-pill-emerald">
                <Scales size={14} weight="fill" /> Đã chọn {compareApps.length}/4 ứng viên
              </span>
              {compareApps.map((ca) => (
                <span key={ca.id} className="st-compare-chip">
                  <span>{getCandidateDisplayName(ca)}</span>
                  <button
                    type="button"
                    aria-label={`Bỏ chọn ${getCandidateDisplayName(ca)}`}
                    onClick={() => toggleCompare(ca.id)}
                  >
                    <X size={12} weight="bold" />
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="st-btn st-btn-primary"
                style={{ padding: "7px 14px", fontSize: 13 }}
                disabled={compareApps.length < 2}
                onClick={() => setCompareOpen(true)}
              >
                <Scales size={15} weight="bold" />
                {compareApps.length < 2
                  ? "Chọn thêm ít nhất 1 ứng viên"
                  : `So sánh ngay (${compareApps.length})`}
              </button>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "7px 12px", fontSize: 12.5 }}
                onClick={() => setCompareIds([])}
              >
                Bỏ chọn
              </button>
            </div>
          </div>
        )}

        {/* Submitted CV Cards */}
        {loading ? (
          <p role="status" style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>
            Đang tải toàn bộ CV đã nộp…
          </p>
        ) : !filtered.length ? (
          <div className="tf-empty" style={{ padding: 32 }}>
            <FileText size={36} />
            <h3>Chưa tìm thấy CV / hồ sơ nào</h3>
            <p>
              {items.length > 0
                ? "Thử xóa từ khóa tìm kiếm hoặc nới lỏng bộ lọc vị trí / trạng thái."
                : "Khi ứng viên nộp CV vào bất kỳ tin tuyển dụng nào của công ty, hồ sơ sẽ tự động hiển thị tại đây để bạn bấm xem ngay."}
            </p>
          </div>
        ) : (
          <div className="ws-cv-list">
            {filtered.map((app) => {
              const name = getCandidateDisplayName(app);
              const meta = STATUS_META[app.status] || {
                label: app.status,
                cls: "adm-status-info",
              };
              const hasPdf = Boolean(
                app.cvFile?.fileName?.toLowerCase().endsWith(".pdf"),
              );
              const overdue = isOverdue(app);
              const score = app.aiResult?.overallScore;
              const appIsNew = isNewCv(app);
              const isSelectedCompare = compareIds.includes(app.id);

              return (
                <article
                  key={app.id}
                  className="ws-cv-row"
                  style={
                    isSelectedCompare
                      ? { borderColor: "var(--st-emerald)", background: "var(--st-emerald-soft)" }
                      : undefined
                  }
                  role="button"
                  tabIndex={0}
                  onClick={() => openCvInspector(app)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openCvInspector(app);
                    }
                  }}
                >
                  <div className="ws-cv-row-main">
                    <div className="ws-cv-row-top">
                      <label
                        className="st-compare-check"
                        onClick={(e) => e.stopPropagation()}
                        title="Chọn để so sánh ứng viên cạnh nhau (tối đa 4 người)"
                      >
                        <input
                          type="checkbox"
                          checked={isSelectedCompare}
                          onChange={() => toggleCompare(app.id)}
                        />
                        <span>So sánh</span>
                      </label>
                      <strong className="ws-cv-name">{name}</strong>
                      {app.candidate?.username && (
                        <span className="inline-handle">@{app.candidate.username}</span>
                      )}
                      <span
                        className={`st-pill ${appIsNew ? "st-pill-amber" : "st-pill-sky"}`}
                        style={{ fontSize: 11, padding: "2px 8px" }}
                      >
                        {appIsNew ? "CV mới" : "Đã xem"}
                      </span>
                      <span className={`adm-status ${meta.cls}`}>{meta.label}</span>
                      {typeof score === "number" && (
                        <span className="ws-cv-ai-pill">
                          <Sparkle size={12} weight="fill" /> AI {score}/100
                        </span>
                      )}
                      {overdue && (
                        <span className="sla-badge-overdue">⚠ Quá hạn 48h</span>
                      )}
                    </div>

                    <div className="ws-cv-row-sub">
                      <span className="ws-cv-job-tag">
                        <Briefcase size={13} /> {app.job?.title || "Vị trí tuyển dụng"}
                      </span>
                      <span>·</span>
                      <span>
                        Nộp lúc {new Date(app.appliedAt).toLocaleString("vi-VN")}
                      </span>
                      {app.assignedHr && (
                        <>
                          <span>·</span>
                          <span>HR: {app.assignedHr.fullName}</span>
                        </>
                      )}
                    </div>

                    <div className="ws-cv-file-chip-row">
                      {app.cvAccessRevoked ? (
                        <span className="ws-cv-file-chip is-warn">
                          <WarningCircle size={14} weight="fill" /> Quyền xem CV đã bị thu hồi
                        </span>
                      ) : app.cvFile ? (
                        <span className="ws-cv-file-chip is-file">
                          {hasPdf ? (
                            <FilePdf size={15} weight="fill" />
                          ) : (
                            <FileDoc size={15} weight="fill" />
                          )}
                          <span>{app.cvFile.fileName}</span>
                          {formatFileSize(app.cvFile.fileSize) && (
                            <small>({formatFileSize(app.cvFile.fileSize)})</small>
                          )}
                        </span>
                      ) : (
                        <span className="ws-cv-file-chip is-info">
                          <UserCircle size={15} /> Nộp hồ sơ thông tin trực tiếp
                        </span>
                      )}

                      {(app.candidateSnapshot?.headline || app.candidate?.profile?.headline) && (
                        <span className="ws-cv-headline">
                          {app.candidateSnapshot?.headline || app.candidate?.profile?.headline}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="ws-cv-row-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => openCvInspector(app)}
                    >
                      <Eye size={15} weight="bold" /> Xem CV
                    </button>
                    {appIsNew && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={actionBusy}
                        onClick={() => void updateStatus(app.id, "HR_REVIEW")}
                      >
                        Đánh dấu đã xem
                      </button>
                    )}
                    {app.cvFile && !app.cvAccessRevoked && (
                      <a
                        href={
                          app.cvFile.fileName.toLowerCase().endsWith(".pdf")
                            ? `/api/v1/cv/${encodeURIComponent(app.cvFile.id)}/preview-pdf?inline=0`
                            : app.cvFile.fileUrl
                        }
                        download={app.cvFile.fileName}
                        className="btn btn-outline"
                        title={`Tải xuống ${app.cvFile.fileName}`}
                      >
                        <DownloadSimple size={15} /> Tải tệp
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Split-Pane Interactive CV & Candidate Inspector Modal */}
      {activeApp && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Xem CV của ${getCandidateDisplayName(activeApp)}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveAppId("");
          }}
        >
          <div className="ws-cv-modal">
            <header className="ws-cv-modal-head">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h3>{getCandidateDisplayName(activeApp)}</h3>
                  <span
                    className={`adm-status ${
                      STATUS_META[activeApp.status]?.cls || "adm-status-info"
                    }`}
                  >
                    {STATUS_META[activeApp.status]?.label || activeApp.status}
                  </span>
                </div>
                <p>
                  Ứng tuyển vị trí <strong>{activeApp.job?.title || "—"}</strong> · Nộp lúc{" "}
                  {new Date(activeApp.appliedAt).toLocaleString("vi-VN")}
                </p>
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {activeApp.cvFile && !activeApp.cvAccessRevoked && (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setCvExpanded((v) => !v)}
                      title={cvExpanded ? "Hiện lại cột thông tin ứng viên" : "Ẩn cột trái để phóng to tối đa CV"}
                    >
                      {cvExpanded ? <ArrowsInSimple size={15} /> : <ArrowsOutSimple size={15} />}
                      {cvExpanded ? "Hiện thông tin" : "Phóng to CV"}
                    </button>
                    {activeIsPdf && (
                      <a
                        href={`/api/v1/cv/${encodeURIComponent(activeApp.cvFile.id)}/preview-pdf?inline=1#navpanes=0&view=FitH&toolbar=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-outline"
                      >
                        <ArrowSquareOut size={15} /> Mở tab mới
                      </a>
                    )}
                    <a
                      href={
                        activeIsPdf
                          ? `/api/v1/cv/${encodeURIComponent(activeApp.cvFile.id)}/preview-pdf?inline=0`
                          : activeApp.cvFile.fileUrl
                      }
                      download={activeApp.cvFile.fileName}
                      className="btn btn-primary"
                    >
                      <DownloadSimple size={15} /> Tải xuống CV
                    </a>
                  </>
                )}
                <button
                  type="button"
                  className="adm-icon-btn"
                  aria-label="Đóng cửa sổ xem CV"
                  onClick={() => setActiveAppId("")}
                >
                  <X size={17} weight="bold" />
                </button>
              </div>
            </header>

            <div className={`ws-cv-modal-grid ${cvExpanded ? "is-pdf-expanded" : ""}`}>
              {/* LEFT: Candidate Info, AI Summary & Status Controls */}
              <aside className="ws-cv-modal-left">
                <section className="ws-cv-detail-box">
                  <h4>Thông tin ứng viên</h4>
                  <div className="ws-cv-info-rows">
                    {(activeApp.candidateSnapshot?.headline ||
                      activeApp.candidate?.profile?.headline) && (
                      <div>
                        <strong>Chuyên môn:</strong>{" "}
                        {activeApp.candidateSnapshot?.headline ||
                          activeApp.candidate?.profile?.headline}
                      </div>
                    )}
                    {activeApp.candidateSnapshot?.yearsExperience && (
                      <div>
                        <strong>Kinh nghiệm:</strong>{" "}
                        {activeApp.candidateSnapshot.yearsExperience}
                      </div>
                    )}
                    {activeApp.candidateSnapshot?.expectedSalary && (
                      <div>
                        <strong>Mức lương mong muốn:</strong>{" "}
                        {activeApp.candidateSnapshot.expectedSalary}
                      </div>
                    )}
                    {activeApp.candidateSnapshot?.phone && (
                      <div>
                        <Phone size={13} style={{ verticalAlign: "-2px" }} />{" "}
                        <strong>SĐT:</strong> {activeApp.candidateSnapshot.phone}
                      </div>
                    )}
                    {activeApp.candidateSnapshot?.email && (
                      <div>
                        <EnvelopeSimple size={13} style={{ verticalAlign: "-2px" }} />{" "}
                        <strong>Email:</strong> {activeApp.candidateSnapshot.email}
                      </div>
                    )}
                    {activeApp.contactMasked && (
                      <small style={{ color: "#b45309" }}>
                        SĐT/Email đang được che ẩn (Cấp 0). Hãy xác thực Email công ty trong 10s ở đầu trang để xem đầy đủ.
                      </small>
                    )}
                    {activeApp.candidateSnapshot?.portfolioUrl && (
                      <div>
                        <strong>Portfolio:</strong>{" "}
                        <a
                          href={activeApp.candidateSnapshot.portfolioUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {activeApp.candidateSnapshot.portfolioUrl} ↗
                        </a>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                      {activeApp.candidate?.username && (
                        <Link
                          href={`/u/${activeApp.candidate.username}`}
                          className="btn btn-outline"
                          style={{ fontSize: 12.5, padding: "5px 10px" }}
                        >
                          Hồ sơ @{activeApp.candidate.username} ↗
                        </Link>
                      )}
                      <Link
                        href={`/applications/${activeApp.id}`}
                        className="btn btn-outline"
                        style={{ fontSize: 12.5, padding: "5px 10px" }}
                      >
                        Trang chi tiết / Gửi Offer ↗
                      </Link>
                    </div>
                  </div>
                </section>

                {(activeApp.coverLetter || activeApp.candidateSnapshot?.notes) && (
                  <section className="ws-cv-detail-box">
                    <h4>Thư giới thiệu & Ghi chú</h4>
                    {activeApp.coverLetter && (
                      <p className="preserve-lines" style={{ margin: 0, fontSize: 13 }}>
                        {activeApp.coverLetter}
                      </p>
                    )}
                    {activeApp.candidateSnapshot?.notes && (
                      <p
                        className="preserve-lines"
                        style={{ margin: activeApp.coverLetter ? "8px 0 0" : 0, fontSize: 13 }}
                      >
                        {activeApp.candidateSnapshot.notes}
                      </p>
                    )}
                  </section>
                )}

                {/* Quick Pipeline & HR Assignment */}
                <section className="ws-cv-detail-box">
                  <h4>Xử lý & Điều phối hồ sơ</h4>
                  <div style={{ display: "grid", gap: 8 }}>
                    {overview.hrPerformance.length > 0 && (
                      <label style={{ fontSize: 12.5 }}>
                        <span>HR phụ trách</span>
                        <select
                          className="input-field"
                          style={{ width: "100%", marginTop: 4 }}
                          disabled={actionBusy}
                          value={activeApp.assignedHrId || ""}
                          onChange={(e) => void assignHr(activeApp.id, e.target.value)}
                        >
                          <option value="">-- Chưa phân công --</option>
                          {overview.hrPerformance.map((hr) => (
                            <option key={hr.hrId} value={hr.hrId}>
                              {hr.fullName} ({hr.role})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {["APPLIED", "AI_SCREENING"].includes(activeApp.status) && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          disabled={actionBusy}
                          onClick={() => void updateStatus(activeApp.id, "HR_REVIEW")}
                        >
                          Đưa vào Đang xem xét
                        </button>
                      )}
                      {["APPLIED", "HR_REVIEW"].includes(activeApp.status) && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={actionBusy}
                          onClick={() => void updateStatus(activeApp.id, "INTERVIEW")}
                        >
                          <CheckCircle size={15} weight="fill" /> Mời Phỏng vấn
                        </button>
                      )}
                      {!["HIRED", "REJECTED", "WITHDRAWN"].includes(activeApp.status) && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          disabled={actionBusy}
                          onClick={() => void updateStatus(activeApp.id, "REJECTED")}
                        >
                          Từ chối
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                {/* AI Screening Section */}
                <section className="ws-cv-detail-box">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <h4 style={{ margin: 0 }}>Đánh giá AI sàng lọc</h4>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ fontSize: 12, padding: "4px 10px" }}
                      disabled={actionBusy}
                      onClick={() =>
                        void runAiScreen(activeApp.id, Boolean(activeApp.aiResult))
                      }
                    >
                      <Sparkle size={13} weight="fill" />{" "}
                      {activeApp.aiResult ? "Chấm lại AI" : "Chấm AI ngay"}
                    </button>
                  </div>
                  {activeApp.aiResult ? (
                    <div style={{ display: "grid", gap: 6, marginTop: 8, fontSize: 13 }}>
                      <div>
                        <strong>Điểm phù hợp:</strong>{" "}
                        <span className="mono">
                          {activeApp.aiResult.overallScore ?? "—"}/100 (
                          {activeApp.aiResult.grade || "—"})
                        </span>
                      </div>
                      {activeApp.aiResult.explanation && (
                        <p style={{ margin: 0, lineHeight: 1.5, color: "var(--muted)" }}>
                          {activeApp.aiResult.explanation}
                        </p>
                      )}
                      {(activeApp.aiResult.matchedSkills || []).length > 0 && (
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          {(activeApp.aiResult.matchedSkills || []).slice(0, 8).map((s) => (
                            <span key={s} className="ws-cv-ai-pill">
                              ✓ {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
                      Chưa chạy AI sàng lọc cho hồ sơ này.
                    </p>
                  )}
                </section>
              </aside>

              {/* RIGHT: Live CV Document Viewer (PDF iframe or Extracted DOCX Text) */}
              <div className="ws-cv-modal-right">
                {activeApp.cvAccessRevoked ? (
                  <div className="ws-cv-empty-viewer">
                    <WarningCircle size={36} style={{ color: "#ef4444" }} />
                    <h4>Quyền xem CV đã bị thu hồi</h4>
                    <p>Hồ sơ này bị tạm khóa truy cập tệp đính kèm do cảnh báo an toàn hệ thống.</p>
                  </div>
                ) : activeApp.cvFile ? (
                  <>
                    <div className="ws-cv-viewer-bar">
                      <span className="ws-cv-viewer-fname">
                        {activeIsPdf ? <FilePdf size={16} weight="fill" /> : <FileDoc size={16} weight="fill" />}
                        <strong>{activeApp.cvFile.fileName}</strong>
                        {formatFileSize(activeApp.cvFile.fileSize) && (
                          <small>({formatFileSize(activeApp.cvFile.fileSize)})</small>
                        )}
                      </span>
                      {activeIsPdf && (
                        <div className="ws-cv-viewer-tabs">
                          <button
                            type="button"
                            className={previewTab === "file" ? "is-active" : ""}
                            onClick={() => setPreviewTab("file")}
                          >
                            Xem bản PDF gốc
                          </button>
                          <button
                            type="button"
                            className={previewTab === "text" ? "is-active" : ""}
                            onClick={() => setPreviewTab("text")}
                          >
                            Nội dung chữ
                          </button>
                        </div>
                      )}
                    </div>

                    {activeIsPdf && previewTab === "file" ? (
                      pdfLoading ? (
                        <div className="ws-cv-empty-viewer">
                          <p>Đang tải bản xem trước PDF…</p>
                        </div>
                      ) : pdfError ? (
                        <div className="ws-cv-empty-viewer">
                          <WarningCircle size={30} style={{ color: "#d97706" }} />
                          <p>{pdfError}</p>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                            <a
                              href={
                                activeIsPdf
                                  ? `/api/v1/cv/${encodeURIComponent(activeApp.cvFile.id)}/preview-pdf?inline=0`
                                  : activeApp.cvFile.fileUrl
                              }
                              download={activeApp.cvFile.fileName}
                              className="btn btn-primary"
                            >
                              <DownloadSimple size={15} /> Tải tệp PDF
                            </a>
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => setPreviewTab("text")}
                            >
                              Đọc văn bản bóc tách
                            </button>
                          </div>
                        </div>
                      ) : pdfBlobUrl ? (
                        <iframe
                          src={`${pdfBlobUrl}#navpanes=0&view=FitH&toolbar=1`}
                          title={`Xem CV ${activeApp.cvFile.fileName}`}
                          className="ws-cv-pdf-iframe"
                        />
                      ) : null
                    ) : (
                      <div className="ws-cv-text-viewer">
                        {cvTextLoading ? (
                          <p style={{ color: "var(--muted)" }}>Đang trích xuất nội dung văn bản từ tệp CV…</p>
                        ) : cvText.trim() ? (
                          <pre className="ws-cv-text-pre">{cvText}</pre>
                        ) : (
                          <div className="ws-cv-empty-viewer">
                            <FileText size={32} />
                            <p>
                              Tệp CV này ở dạng ảnh scan hoặc không có lớp văn bản thuần. Hãy bấm <strong>Tải xuống CV</strong> để mở trực tiếp trên máy.
                            </p>
                            <a
                              href={activeApp.cvFile.fileUrl}
                              download={activeApp.cvFile.fileName}
                              className="btn btn-primary"
                            >
                              <DownloadSimple size={15} /> Tải xuống {activeApp.cvFile.fileName}
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="ws-cv-empty-viewer">
                    <UserCircle size={40} />
                    <h4>Hồ sơ nộp thông tin trực tiếp (không đính kèm tệp)</h4>
                    <p>
                      Ứng viên đã nộp đầy đủ thông tin liên hệ, kinh nghiệm và lời giới thiệu ở cột bên trái.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Candidate Comparison Modal (2..4 Applicants) */}
      {compareOpen && compareApps.length >= 2 && (() => {
        const bestScore = Math.max(
          ...compareApps.map((a) =>
            typeof a.aiResult?.overallScore === "number" ? a.aiResult.overallScore : -1,
          ),
        );
        const hasUnscored = compareApps.some(
          (a) => typeof a.aiResult?.overallScore !== "number",
        );
        const REC_LABELS: Record<string, { label: string; cls: string }> = {
          STRONG_YES: { label: "Rất khuyến nghị PV", cls: "st-pill-emerald" },
          RECOMMEND_INTERVIEW: { label: "Khuyến nghị PV", cls: "st-pill-emerald" },
          YES: { label: "Phù hợp", cls: "st-pill-sky" },
          CONSIDER: { label: "Cân nhắc sơ vấn", cls: "st-pill-amber" },
          MAYBE: { label: "Cân nhắc", cls: "st-pill-amber" },
          NOT_SUITABLE: { label: "Chưa phù hợp", cls: "st-pill-rose" },
        };
        return (
          <div
            className="adm-rbac-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="So sánh ứng viên cạnh nhau"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCompareOpen(false);
            }}
          >
            <div className="st-compare-modal">
              <header className="ws-cv-modal-head">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Scales size={20} weight="fill" style={{ color: "var(--st-emerald)" }} />
                    <h3 style={{ margin: 0 }}>
                      So sánh {compareApps.length} ứng viên cạnh nhau
                    </h3>
                  </div>
                  <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--st-ink-2)" }}>
                    Đối chiếu điểm AI 4 trục (Kỹ năng 40% · Kinh nghiệm 30% · Học vấn 15% · Hồ sơ 15%), kỹ năng khớp/thiếu và mức lương mong muốn.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {hasUnscored && (
                    <button
                      type="button"
                      className="st-btn st-btn-primary"
                      style={{ padding: "7px 14px", fontSize: 13 }}
                      disabled={compareScoring}
                      onClick={() => void screenSelectedForComparison()}
                    >
                      <Sparkle size={15} weight="fill" />
                      {compareScoring ? "Đang chấm AI…" : "Chấm AI hồ sơ chưa có điểm"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="adm-icon-btn"
                    aria-label="Đóng bảng so sánh"
                    onClick={() => setCompareOpen(false)}
                  >
                    <X size={17} weight="bold" />
                  </button>
                </div>
              </header>

              <div className="st-compare-scroll">
                <table className="st-compare-table">
                  <thead>
                    <tr>
                      <th style={{ width: 170 }}>Tiêu chí đánh giá</th>
                      {compareApps.map((app) => {
                        const score = app.aiResult?.overallScore;
                        const isBest =
                          typeof score === "number" && score === bestScore && bestScore > 0;
                        return (
                          <th key={app.id} className={isBest ? "is-winner" : ""}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>
                                  {getCandidateDisplayName(app)}
                                </strong>
                                {isBest && (
                                  <span className="st-pill st-pill-emerald" style={{ fontSize: 11, padding: "2px 8px" }}>
                                    <Trophy size={12} weight="fill" /> Nổi bật nhất
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: 12, fontWeight: 500, color: "var(--st-ink-2)" }}>
                                {app.job?.title || "Vị trí ứng tuyển"}
                              </span>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th>Điểm AI &amp; Khuyến nghị</th>
                      {compareApps.map((app) => {
                        const sc = app.aiResult?.overallScore;
                        const rec =
                          REC_LABELS[String(app.aiResult?.recommendation || "")] || null;
                        return (
                          <td key={app.id}>
                            {typeof sc === "number" ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                                  <strong
                                    className="st-tabular"
                                    style={{ fontSize: 22, color: sc >= 80 ? "var(--st-emerald)" : sc >= 65 ? "var(--st-sky-ink)" : "var(--st-amber-ink)" }}
                                  >
                                    {sc}/100
                                  </strong>
                                  {app.aiResult?.grade && (
                                    <span className="st-pill st-pill-emerald" style={{ fontSize: 11.5 }}>
                                      Hạng {app.aiResult.grade}
                                    </span>
                                  )}
                                </div>
                                {rec && (
                                  <span className={`st-pill ${rec.cls}`} style={{ alignSelf: "flex-start", fontSize: 11.5 }}>
                                    {rec.label}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="st-btn st-btn-secondary"
                                style={{ padding: "5px 10px", fontSize: 12 }}
                                disabled={actionBusy}
                                onClick={() => void runAiScreen(app.id, false)}
                              >
                                <Sparkle size={13} weight="fill" /> Chấm AI ngay
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th>Chi tiết 4 trục điểm</th>
                      {compareApps.map((app) => {
                        const ai = app.aiResult;
                        const dims = [
                          { label: "Kỹ năng (40%)", val: ai?.skillScore },
                          { label: "Kinh nghiệm (30%)", val: ai?.experienceScore },
                          { label: "Học vấn (15%)", val: ai?.educationScore },
                          { label: "Hồ sơ (15%)", val: ai?.otherScore },
                        ];
                        return (
                          <td key={app.id}>
                            {ai ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {dims.map((d) => (
                                  <div key={d.label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                                      <span style={{ color: "var(--st-ink-2)" }}>{d.label}</span>
                                      <strong className="st-tabular">{d.val ?? "—"}</strong>
                                    </div>
                                    <div className="st-dim-bar">
                                      <div
                                        className="st-dim-fill"
                                        style={{ width: `${Math.max(0, Math.min(100, Number(d.val || 0)))}%` }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span style={{ fontSize: 12.5, color: "var(--st-ink-2)" }}>Chưa có dữ liệu</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th>Kinh nghiệm &amp; Lương kỳ vọng</th>
                      {compareApps.map((app) => (
                        <td key={app.id}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
                            <div>
                              <strong>KN:</strong> {app.candidateSnapshot?.yearsExperience || "Chưa nêu"}
                            </div>
                            <div>
                              <strong>Lương:</strong> {app.candidateSnapshot?.expectedSalary || "Thỏa thuận"}
                            </div>
                            <div>
                              <span className={`adm-status ${STATUS_META[app.status]?.cls || "adm-status-info"}`}>
                                {STATUS_META[app.status]?.label || app.status}
                              </span>
                            </div>
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Kỹ năng khớp</th>
                      {compareApps.map((app) => (
                        <td key={app.id}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {(app.aiResult?.matchedSkills || []).length ? (
                              (app.aiResult?.matchedSkills || []).slice(0, 8).map((s) => (
                                <span key={s} className="st-pill st-pill-emerald" style={{ fontSize: 11, padding: "2px 7px" }}>
                                  ✓ {s}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: 12.5, color: "var(--st-ink-2)" }}>—</span>
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Kỹ năng còn thiếu</th>
                      {compareApps.map((app) => (
                        <td key={app.id}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {(app.aiResult?.missingSkills || []).length ? (
                              (app.aiResult?.missingSkills || []).slice(0, 6).map((s) => (
                                <span key={s} className="st-pill st-pill-amber" style={{ fontSize: 11, padding: "2px 7px" }}>
                                  {s}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: 12.5, color: "var(--st-emerald)", fontWeight: 600 }}>
                                Đủ kỹ năng trọng tâm
                              </span>
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Điểm mạnh &amp; Lưu ý</th>
                      {compareApps.map((app) => (
                        <td key={app.id}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, lineHeight: 1.45 }}>
                            {(app.aiResult?.strengths || []).slice(0, 2).map((s, i) => (
                              <div key={`st-${i}`} style={{ color: "var(--st-ink)" }}>• {s}</div>
                            ))}
                            {(app.aiResult?.concerns || []).slice(0, 2).map((c, i) => (
                              <div key={`cn-${i}`} style={{ color: "var(--st-amber-ink)" }}>⚠ {c}</div>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Thao tác nhanh</th>
                      {compareApps.map((app) => (
                        <td key={app.id}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <button
                              type="button"
                              className="st-btn st-btn-secondary"
                              style={{ padding: "6px 10px", fontSize: 12.5, width: "100%" }}
                              onClick={() => {
                                setCompareOpen(false);
                                openCvInspector(app);
                              }}
                            >
                              <Eye size={14} weight="bold" /> Mở xem CV
                            </button>
                            {["APPLIED", "HR_REVIEW"].includes(app.status) && (
                              <button
                                type="button"
                                className="st-btn st-btn-primary"
                                style={{ padding: "6px 10px", fontSize: 12.5, width: "100%" }}
                                disabled={actionBusy}
                                onClick={() => void updateStatus(app.id, "INTERVIEW")}
                              >
                                <CheckCircle size={14} weight="fill" /> Mời Phỏng vấn
                              </button>
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
