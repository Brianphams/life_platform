"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Archive,
  ArrowCounterClockwise,
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle,
  EnvelopeSimple,
  FileText,
  FolderSimpleDashed,
  MagnifyingGlass,
  PaperPlaneRight,
  Paperclip,
  ShieldCheck,
  ShieldWarning,
  Sparkle,
  Trophy,
  User,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type Application = {
  id: string;
  status: string;
  appliedAt: string;
  submissionMode?: string;
  applicationMode?: string;
  cvAccessRevoked?: boolean;
  jobScamNotice?: string | null;
  job?: {
    id: string;
    title: string;
    companyName?: string | null;
    company?: {
      id?: string;
      name?: string | null;
      logoUrl?: string | null;
    } | null;
  } | null;
};

type IncidentClaim = {
  id: string;
  jobId: string;
  jobTitle?: string;
  companyName?: string;
  impactLevel: string;
  status: string;
  description: string;
  resolutionNote?: string | null;
  createdAt: string;
};

type FilterTab = "all" | "active" | "processing" | "interview" | "offer" | "closed";

const STATUS_LABEL: Record<string, string> = {
  APPLIED: "Đã nhận",
  AI_SCREENING: "Đang xử lý CV",
  HR_REVIEW: "Đang xem xét",
  INTERVIEW: "Phỏng vấn",
  OFFER: "Đề nghị tuyển dụng",
  HIRED: "Đã tuyển",
  REJECTED: "Đã kết thúc",
  WITHDRAWN: "Đã rút",
};

const CLAIM_STATUS_META: Record<string, { label: string; cls: string }> = {
  OPEN: { label: "Đã tiếp nhận", cls: "st-pill-sky" },
  UNDER_REVIEW: { label: "Đang xác minh", cls: "st-pill-sky" },
  VERIFIED: { label: "Đã xác nhận sự cố", cls: "st-pill-amber" },
  RESOLVED: { label: "Đã hoàn tất hỗ trợ", cls: "st-pill-emerald" },
  REJECTED: { label: "Không đủ cơ sở", cls: "st-pill-muted" },
};

const IMPACT_LABELS: Record<string, string> = {
  CONTACT_SPAM: "Tin nhắn rác / Làm phiền",
  DATA_EXPOSURE: "Lộ thông tin CV / SĐT",
  TIME_LOSS: "Mất thời gian / Sai thông tin",
  FINANCIAL_LOSS: "Dấu hiệu lừa đảo / Thu phí",
};

function statusGroup(st: string): Exclude<FilterTab, "all"> {
  if (st === "INTERVIEW") return "interview";
  if (st === "OFFER" || st === "HIRED") return "offer";
  if (st === "REJECTED" || st === "WITHDRAWN") return "closed";
  return "processing";
}

function statusPillClass(st: string): string {
  if (st === "OFFER") return "s-offer";
  if (st === "HIRED") return "s-hired";
  if (st === "INTERVIEW") return "s-interview";
  if (st === "HR_REVIEW" || st === "AI_SCREENING") return "s-review";
  if (st === "REJECTED") return "s-rejected";
  return "s-muted";
}

function logoTone(st: string, revoked: boolean): string {
  if (revoked) return "tone-rose";
  if (st === "OFFER" || st === "HIRED") return "tone-emerald";
  if (st === "INTERVIEW") return "tone-amber";
  if (st === "HR_REVIEW" || st === "AI_SCREENING" || st === "APPLIED") return "tone-sky";
  return "tone-muted";
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "DN";
}

function formatDateVi(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTimeVi(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })} · ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
}

export function ApplicationList() {
  const [items, setItems] = useState<Application[]>([]);
  const [claims, setClaims] = useState<IncidentClaim[]>([]);
  const [error, setError] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const toastTimerRef = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [busyAppId, setBusyAppId] = useState("");

  // Filters & search
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQ, setSearchQ] = useState("");

  // Safety Incident Report Modal state
  const [claimJob, setClaimJob] = useState<{
    jobId: string;
    title: string;
    companyName: string;
  } | null>(null);
  const [impactLevel, setImpactLevel] = useState("DATA_EXPOSURE");
  const [claimDesc, setClaimDesc] = useState("");
  const [claimValidationErr, setClaimValidationErr] = useState("");
  const [submittingClaim, setSubmittingClaim] = useState(false);

  function showToast(msg: string) {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg("");
    }, 3000);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  async function loadAll() {
    const [apps, myClaims] = await Promise.all([
      accountRequest("applications/me"),
      accountRequest("safety/claims/mine").catch(() => []),
    ]);
    setItems(Array.isArray(apps) ? apps : []);
    setClaims(Array.isArray(myClaims) ? myClaims : []);
  }

  useEffect(() => {
    loadAll()
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Không thể tải hồ sơ ứng tuyển.",
        ),
      )
      .finally(() => setReady(true));
  }, []);

  // Close safety modal on Escape
  useEffect(() => {
    if (!claimJob) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClaimJob(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [claimJob]);

  const counts = useMemo(() => {
    let processing = 0;
    let interview = 0;
    let offer = 0;
    let closed = 0;
    let activeReviewOrInterview = 0;
    for (const it of items) {
      const g = statusGroup(it.status);
      if (g === "processing") processing++;
      else if (g === "interview") interview++;
      else if (g === "offer") offer++;
      else closed++;
      if (["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(it.status)) {
        activeReviewOrInterview++;
      }
    }
    return {
      total: items.length,
      processing,
      interview,
      offer,
      closed,
      activeReviewOrInterview,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return items.filter((item) => {
      if (filterTab === "active") {
        if (!["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(item.status)) {
          return false;
        }
      } else if (filterTab !== "all" && statusGroup(item.status) !== filterTab) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.job?.title,
        item.job?.company?.name,
        item.job?.companyName,
        STATUS_LABEL[item.status],
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, filterTab, searchQ]);

  async function handleWithdraw(appId: string) {
    setBusyAppId(appId);
    setError("");
    try {
      await accountRequest(`applications/${appId}/withdraw`, "POST", {});
      await loadAll();
      showToast("Đã rút hồ sơ ứng tuyển thành công.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể rút hồ sơ.");
    } finally {
      setBusyAppId("");
    }
  }

  async function handleReapply(appId: string) {
    setBusyAppId(appId);
    setError("");
    try {
      await accountRequest(`applications/${appId}/reapply`, "POST", {});
      await loadAll();
      showToast("Đã nộp lại hồ sơ ứng tuyển thành công.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể nộp lại hồ sơ.");
    } finally {
      setBusyAppId("");
    }
  }

  async function submitClaim(e: FormEvent) {
    e.preventDefault();
    if (!claimJob) return;
    const clean = claimDesc.trim();
    if (clean.length < 15) {
      setClaimValidationErr("Vui lòng nhập mô tả tối thiểu 15 ký tự để đội ngũ An toàn xác minh.");
      return;
    }
    setClaimValidationErr("");
    setSubmittingClaim(true);
    setError("");
    try {
      await accountRequest("safety/claims", "POST", {
        jobId: claimJob.jobId,
        impactLevel,
        description: clean,
      });
      setClaimJob(null);
      setClaimDesc("");
      await loadAll();
      showToast("Đã gửi báo cáo sự cố. Đội ngũ An toàn HMB Life sẽ xác minh trong 24 giờ.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi yêu cầu hỗ trợ.");
    } finally {
      setSubmittingClaim(false);
    }
  }

  return (
    <div className="st-page">
      {/* Page Header */}
      <section className="st-app-head">
        <div className="st-app-head-left">
          <span className="st-pill st-pill-emerald" style={{ alignSelf: "flex-start" }}>
            <ShieldCheck size={15} weight="fill" />
            Bảo vệ dữ liệu CV &amp; Theo dõi minh bạch
          </span>
          <h1 className="st-h1">Hồ sơ ứng tuyển</h1>
          <p className="st-sub">
            Theo dõi tiến độ phản hồi từ nhà tuyển dụng và bảo vệ an toàn dữ liệu của bạn.
          </p>
        </div>

        <Link href="/jobs" className="st-btn st-btn-primary">
          <span>Tìm thêm việc làm</span>
          <ArrowRight size={17} weight="bold" />
        </Link>
      </section>

      {/* 4 Interactive Executive KPI Cards (Click to filter directly) */}
      <section aria-label="Tổng quan hồ sơ ứng tuyển" className="st-app-kpi-grid">
        <button
          type="button"
          className={`st-app-kpi-tile tone-emerald ${filterTab === "all" ? "is-active" : ""}`}
          aria-pressed={filterTab === "all"}
          onClick={() => setFilterTab("all")}
        >
          <div className="st-app-kpi-top">
            <span className="st-kpi-icon emerald" aria-hidden="true">
              <FileText size={19} weight="fill" />
            </span>
            <strong className="st-app-kpi-num st-tabular">{formatDotNumber(counts.total)}</strong>
          </div>
          <div className="st-app-kpi-meta">
            <span className="st-app-kpi-title">Tổng hồ sơ đã nộp</span>
            <small className="st-app-kpi-hint">Xem toàn bộ danh sách</small>
          </div>
        </button>

        <button
          type="button"
          className={`st-app-kpi-tile tone-sky ${filterTab === "active" || filterTab === "processing" || filterTab === "interview" ? "is-active" : ""}`}
          aria-pressed={filterTab === "active"}
          onClick={() => setFilterTab(filterTab === "active" ? "all" : "active")}
        >
          <div className="st-app-kpi-top">
            <span className="st-kpi-icon sky" aria-hidden="true">
              <CalendarCheck size={19} weight="fill" />
            </span>
            <strong className="st-app-kpi-num st-tabular" style={{ color: "var(--st-sky-ink)" }}>
              {formatDotNumber(counts.activeReviewOrInterview)}
            </strong>
          </div>
          <div className="st-app-kpi-meta">
            <span className="st-app-kpi-title">Đang xem xét &amp; Phỏng vấn</span>
            <small className="st-app-kpi-hint">
              {counts.interview > 0
                ? `${formatDotNumber(counts.interview)} lịch phỏng vấn`
                : "Đang chờ HR phản hồi"}
            </small>
          </div>
        </button>

        <button
          type="button"
          className={`st-app-kpi-tile tone-amber ${filterTab === "offer" ? "is-active" : ""}`}
          aria-pressed={filterTab === "offer"}
          onClick={() => setFilterTab(filterTab === "offer" ? "all" : "offer")}
        >
          <div className="st-app-kpi-top">
            <span className="st-kpi-icon emerald" aria-hidden="true">
              <Trophy size={19} weight="fill" />
            </span>
            <strong className="st-app-kpi-num st-tabular" style={{ color: "var(--st-emerald)" }}>
              {formatDotNumber(counts.offer)}
            </strong>
          </div>
          <div className="st-app-kpi-meta">
            <span className="st-app-kpi-title">Đề nghị / Trúng tuyển</span>
            <small className="st-app-kpi-hint">Offer &amp; kết quả trúng tuyển</small>
          </div>
        </button>

        <button
          type="button"
          className={`st-app-kpi-tile tone-muted ${filterTab === "closed" ? "is-active" : ""}`}
          aria-pressed={filterTab === "closed"}
          onClick={() => setFilterTab(filterTab === "closed" ? "all" : "closed")}
        >
          <div className="st-app-kpi-top">
            <span
              className="st-kpi-icon"
              style={{ background: "var(--st-muted)", color: "var(--st-ink-2)" }}
              aria-hidden="true"
            >
              <Archive size={19} weight="fill" />
            </span>
            <strong className="st-app-kpi-num st-tabular">{formatDotNumber(counts.closed)}</strong>
          </div>
          <div className="st-app-kpi-meta">
            <span className="st-app-kpi-title">Đã kết thúc / Đã rút</span>
            <small className="st-app-kpi-hint">Lưu trữ &amp; nộp lại khi cần</small>
          </div>
        </button>
      </section>

      {error && (
        <p className="form-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {/* Filter Pills & Search Toolbar */}
      {items.length > 0 && (
        <section className="st-app-toolbar">
          <div role="tablist" aria-label="Lọc theo tiến độ hồ sơ" className="st-app-tabs">
            {(
              [
                { id: "all", label: "Tất cả", count: counts.total },
                { id: "processing", label: "Đang xử lý", count: counts.processing },
                { id: "interview", label: "Phỏng vấn", count: counts.interview },
                { id: "offer", label: "Có Offer", count: counts.offer },
                { id: "closed", label: "Đã kết thúc", count: counts.closed },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filterTab === t.id}
                className="st-app-tab st-tabular"
                onClick={() => setFilterTab(t.id)}
              >
                {t.label} ({formatDotNumber(t.count)})
              </button>
            ))}
          </div>

          <div className="st-app-search">
            <MagnifyingGlass size={17} style={{ color: "var(--st-ink-2)", flexShrink: 0 }} />
            <input
              type="search"
              aria-label="Tìm theo tên công việc hoặc công ty"
              placeholder="Tìm theo tên công việc hoặc công ty..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
          </div>
        </section>
      )}

      {/* Loading State */}
      {!ready && (
        <div className="st-card" style={{ padding: 28, textAlign: "center", color: "var(--st-ink-2)" }} role="status">
          Đang tải danh sách hồ sơ ứng tuyển…
        </div>
      )}

      {/* Empty State: No Applications Yet */}
      {ready && !error && items.length === 0 && (
        <section
          className="st-card"
          style={{
            padding: "44px 24px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span
            style={{
              width: 52,
              height: 52,
              borderRadius: 9999,
              background: "var(--st-muted)",
              color: "var(--st-ink-2)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FolderSimpleDashed size={26} />
          </span>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--st-ink)" }}>
            Bạn chưa ứng tuyển công việc nào
          </h2>
          <p style={{ margin: 0, fontSize: 14, color: "var(--st-ink-2)", maxWidth: 420 }}>
            Khám phá hàng chục vị trí đã xác thực trên HMB Life và theo dõi mọi cập nhật minh bạch ngay tại đây.
          </p>
          <Link href="/jobs" className="st-btn st-btn-primary" style={{ marginTop: 4 }}>
            Khám phá việc làm <ArrowRight size={16} weight="bold" />
          </Link>
        </section>
      )}

      {/* Empty Filter State */}
      {ready && items.length > 0 && filteredItems.length === 0 && (
        <section
          className="st-card"
          style={{
            padding: "36px 24px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span
            style={{
              width: 48,
              height: 48,
              borderRadius: 9999,
              background: "var(--st-muted)",
              color: "var(--st-ink-2)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FolderSimpleDashed size={24} />
          </span>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
            Không có hồ sơ phù hợp với bộ lọc
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--st-ink-2)", maxWidth: 420 }}>
            Thử chọn tab trạng thái khác hoặc xóa từ khóa tìm kiếm để xem toàn bộ hồ sơ đã nộp.
          </p>
          <button
            type="button"
            className="st-btn st-btn-primary"
            onClick={() => {
              setFilterTab("all");
              setSearchQ("");
            }}
          >
            Xem tất cả hồ sơ
          </button>
        </section>
      )}

      {/* Applications List */}
      {filteredItems.length > 0 && (
        <section aria-label="Danh sách hồ sơ đã nộp" className="st-app-list">
          {filteredItems.map((item) => {
            const jobId = item.job?.id || "";
            const jobTitle = item.job?.title || "Vị trí tuyển dụng";
            const companyName =
              item.job?.company?.name || item.job?.companyName || "Doanh nghiệp";
            const logoUrl = item.job?.company?.logoUrl || "";
            const isInfoOnly =
              item.submissionMode === "INFO_ONLY" ||
              item.applicationMode === "INFO_ONLY";
            const revoked = Boolean(item.cvAccessRevoked || item.jobScamNotice);
            const isOffer = item.status === "OFFER";
            const canWithdraw = ["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(
              item.status,
            );
            const canReapply = item.status === "WITHDRAWN" && !revoked;
            const isBusy = busyAppId === item.id;

            return (
              <article
                key={item.id}
                className={`st-app-card ${isOffer ? "is-offer" : ""} ${revoked ? "is-revoked" : ""}`}
              >
                <div className="st-app-card-top">
                  <div className="st-app-card-ident">
                    <div className={`st-app-logo ${logoTone(item.status, revoked)}`}>
                      {revoked ? (
                        <ShieldWarning size={22} weight="fill" />
                      ) : logoUrl ? (
                        <img src={logoUrl} alt={companyName} loading="lazy" />
                      ) : (
                        <span>{initialsFrom(companyName)}</span>
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                        <h2 className="st-app-title">
                          {jobId ? (
                            <Link href={`/jobs/${jobId}`}>{jobTitle}</Link>
                          ) : (
                            jobTitle
                          )}
                        </h2>
                        {isOffer && (
                          <span className="st-pill st-pill-emerald" style={{ fontSize: 11.5, padding: "2px 9px" }}>
                            <EnvelopeSimple size={13} weight="fill" /> Cần phản hồi Offer
                          </span>
                        )}
                      </div>

                      <div className="st-app-meta-row">
                        <strong style={{ color: "var(--st-ink)", fontWeight: 600 }}>
                          {companyName}
                        </strong>
                        <span aria-hidden="true">·</span>
                        <span className="st-app-mode-chip">
                          {isInfoOnly ? (
                            <User size={13} weight="bold" />
                          ) : (
                            <Paperclip size={13} weight="bold" />
                          )}
                          {isInfoOnly ? "Nộp thông tin trực tiếp" : "Kèm file CV"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="st-mono st-tabular" style={{ fontSize: 12 }}>
                          Nộp ngày {formatDateVi(item.appliedAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className={`st-app-status-pill ${statusPillClass(item.status)}`}>
                    <span className="dot" aria-hidden="true" />
                    {STATUS_LABEL[item.status] || item.status}
                  </span>
                </div>

                {/* Safety Alert Banner */}
                {revoked && (
                  <div role="alert" className="st-app-alert-box">
                    <ShieldWarning size={18} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      {item.jobScamNotice ||
                        "Tin tuyển dụng đã bị gỡ do vi phạm. Quyền truy cập CV đã bị thu hồi ngay lập tức."}
                    </span>
                  </div>
                )}

                {/* Card Footer Actions */}
                <div className="st-app-card-foot">
                  <div className="st-app-foot-group">
                    <Link
                      href={`/applications/${item.id}`}
                      className={`st-btn ${isOffer || !["REJECTED", "WITHDRAWN"].includes(item.status) ? "st-btn-primary" : "st-btn-secondary"}`}
                      style={{ padding: "8px 16px", fontSize: 13 }}
                    >
                      {isOffer ? "Xem chi tiết & Phản hồi Offer" : "Xem chi tiết"}
                    </Link>

                    {!revoked && !["REJECTED", "WITHDRAWN"].includes(item.status) && jobId && (
                      <Link
                        href={`/career-growth?mode=mock&jobId=${encodeURIComponent(jobId)}`}
                        className="st-btn st-btn-secondary"
                        style={{ padding: "8px 14px", fontSize: 13 }}
                      >
                        <Sparkle size={15} weight="fill" style={{ color: "var(--st-emerald)" }} />
                        Chuẩn bị phỏng vấn
                      </Link>
                    )}
                  </div>

                  <div className="st-app-foot-group">
                    {canWithdraw && (
                      <button
                        type="button"
                        className="st-btn st-btn-secondary"
                        style={{ padding: "6px 12px", fontSize: 12.5 }}
                        disabled={isBusy}
                        onClick={() => void handleWithdraw(item.id)}
                      >
                        {isBusy ? "Đang xử lý…" : "Rút hồ sơ"}
                      </button>
                    )}

                    {canReapply && (
                      <button
                        type="button"
                        className="st-btn st-btn-secondary"
                        style={{
                          padding: "6px 12px",
                          fontSize: 12.5,
                          background: "var(--st-emerald-soft)",
                          borderColor: "var(--st-emerald-border)",
                          color: "var(--st-emerald)",
                        }}
                        disabled={isBusy}
                        onClick={() => void handleReapply(item.id)}
                      >
                        <ArrowCounterClockwise size={14} weight="bold" />
                        {isBusy ? "Đang nộp lại…" : "Nộp lại"}
                      </button>
                    )}

                    {jobId && (
                      <button
                        type="button"
                        className="st-btn st-btn-secondary"
                        style={{
                          padding: "6px 12px",
                          fontSize: 12.5,
                          ...(revoked
                            ? {
                                background: "var(--st-rose-soft)",
                                borderColor: "transparent",
                                color: "var(--st-rose-ink)",
                              }
                            : {}),
                        }}
                        onClick={() => {
                          setClaimValidationErr("");
                          setClaimDesc("");
                          setImpactLevel("DATA_EXPOSURE");
                          setClaimJob({ jobId, title: jobTitle, companyName });
                        }}
                      >
                        <ShieldWarning size={14} weight="bold" />
                        Báo sự cố an toàn
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Submitted Safety Claims Section */}
      {claims.length > 0 && (
        <section
          aria-labelledby="safety-claims-heading"
          className="st-card"
          style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 9999,
                  background: "var(--st-emerald-soft)",
                  color: "var(--st-emerald)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={20} weight="fill" />
              </span>
              <div>
                <h2 id="safety-claims-heading" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
                  Yêu cầu hỗ trợ sự cố đã gửi
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--st-ink-2)" }}>
                  HMB Life xác minh và thu hồi quyền truy cập dữ liệu trong vòng 24 giờ.
                </p>
              </div>
            </div>
            <span className="st-mono st-tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
              Tổng cộng: {formatDotNumber(claims.length)} yêu cầu
            </span>
          </div>

          <div className="st-app-claims-grid">
            {claims.map((c) => {
              const stMeta = CLAIM_STATUS_META[c.status] || {
                label: c.status,
                cls: "st-pill-muted",
              };
              return (
                <article key={c.id} className="st-app-claim-card">
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 15, color: "var(--st-ink)" }}>
                        {c.jobTitle || "Tin tuyển dụng"}
                      </strong>
                      <span style={{ fontSize: 12.5, color: "var(--st-ink-2)" }}>
                        {c.companyName || "Doanh nghiệp"} · {IMPACT_LABELS[c.impactLevel] || c.impactLevel}
                      </span>
                    </div>
                    <span className={`st-pill ${stMeta.cls}`} style={{ flexShrink: 0, fontSize: 11.5 }}>
                      {stMeta.label}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: "var(--st-ink-2)" }}>
                    {c.description}
                  </p>

                  {c.resolutionNote ? (
                    <div className="st-app-claim-resolution">
                      <CheckCircle size={16} weight="fill" style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>Phản hồi An toàn: {c.resolutionNote}</span>
                    </div>
                  ) : (
                    <span className="st-mono st-tabular" style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                      Gửi lúc {formatDateTimeVi(c.createdAt)}
                    </span>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Safety Incident Report Modal */}
      {claimJob && (
        <div
          className="st-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="safety-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClaimJob(null);
          }}
        >
          <div className="st-modal-card">
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 9999,
                    background: "var(--st-rose-soft)",
                    color: "var(--st-rose-ink)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <ShieldWarning size={20} weight="fill" />
                </span>
                <div>
                  <h2 id="safety-modal-title" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
                    Báo sự cố an toàn tuyển dụng
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--st-ink-2)" }}>
                    {claimJob.title} · {claimJob.companyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                aria-label="Đóng hộp thoại"
                onClick={() => setClaimJob(null)}
              >
                <X size={17} weight="bold" />
              </button>
            </div>

            <form onSubmit={submitClaim} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="st-modal-field">
                <label htmlFor="safety-impact-level">Mức độ ảnh hưởng</label>
                <select
                  id="safety-impact-level"
                  value={impactLevel}
                  onChange={(e) => setImpactLevel(e.target.value)}
                >
                  <option value="CONTACT_SPAM">Bị liên hệ làm phiền / mời việc sai sự thật</option>
                  <option value="DATA_EXPOSURE">Lo ngại lộ thông tin CV / SĐT cá nhân</option>
                  <option value="TIME_LOSS">Mất thời gian phỏng vấn / di chuyển sai thông tin</option>
                  <option value="FINANCIAL_LOSS">Đã bị yêu cầu / chuyển tiền hoặc đặt cọc</option>
                </select>
              </div>

              <div className="st-modal-field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <label htmlFor="safety-incident-desc">Mô tả sự cố (tối thiểu 15 ký tự)</label>
                  <span className="st-mono st-tabular" style={{ fontSize: 12, color: claimDesc.trim().length >= 15 ? "var(--st-emerald)" : "var(--st-ink-2)" }}>
                    {claimDesc.trim().length}/15
                  </span>
                </div>
                <textarea
                  id="safety-incident-desc"
                  required
                  minLength={15}
                  rows={4}
                  value={claimDesc}
                  onChange={(e) => {
                    setClaimDesc(e.target.value);
                    if (claimValidationErr && e.target.value.trim().length >= 15) {
                      setClaimValidationErr("");
                    }
                  }}
                  placeholder="Ghi rõ thời gian, nội dung trao đổi, kênh liên hệ hoặc bằng chứng (nếu có)…"
                />
                {claimValidationErr && (
                  <small style={{ color: "var(--st-rose-ink)", fontWeight: 600 }}>
                    {claimValidationErr}
                  </small>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 8,
                  paddingTop: 10,
                  borderTop: "1px solid var(--st-line)",
                }}
              >
                <button
                  type="button"
                  className="st-btn st-btn-secondary"
                  onClick={() => setClaimJob(null)}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="st-btn"
                  style={{ background: "var(--st-rose)", color: "#fff" }}
                  disabled={submittingClaim}
                >
                  <PaperPlaneRight size={15} weight="fill" />
                  {submittingClaim ? "Đang gửi…" : "Gửi báo cáo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Pop-up Toast */}
      {toastMsg && (
        <div role="status" aria-live="polite" className="st-floating-toast">
          <Check size={16} weight="bold" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
