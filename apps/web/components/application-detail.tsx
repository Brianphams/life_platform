"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  CaretDown,
  CaretUp,
  Check,
  CheckCircle,
  Confetti,
  DownloadSimple,
  Eye,
  FilePdf,
  FileText,
  LockSimple,
  PaperPlaneRight,
  ShieldCheck,
  ShieldWarning,
  Sparkle,
  Trophy,
  XCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatFileSizeDot } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";

type Application = {
  id: string;
  status: string;
  appliedAt: string;
  submissionMode?: string;
  applicationMode?: string;
  cvAccessRevoked?: boolean;
  jobScamNotice?: string | null;
  candidateSnapshot?: {
    fullName?: string;
    phone?: string;
    email?: string;
    headline?: string;
    yearsExperience?: string;
    expectedSalary?: string;
    portfolioUrl?: string;
  } | null;
  coverLetter?: string | null;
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
  cvFile?: {
    id?: string;
    fileName: string;
    fileUrl?: string;
    fileSize?: number | null;
  } | null;
  offer?: {
    salaryAmount: number;
    salaryCurrency: string;
    startDate?: string;
    responseDeadline?: string;
    note?: string | null;
    status: string;
  } | null;
  statusHistory: {
    id?: string;
    fromStatus?: string;
    toStatus: string;
    changedAt: string;
    note?: string | null;
  }[];
};

const LABELS: Record<string, string> = {
  APPLIED: "Đã nhận",
  AI_SCREENING: "Đang xử lý CV",
  HR_REVIEW: "Đang xem xét",
  INTERVIEW: "Phỏng vấn",
  OFFER: "Đề nghị tuyển dụng",
  HIRED: "Đã tuyển",
  REJECTED: "Đã kết thúc",
  WITHDRAWN: "Đã rút",
};

const DEFAULT_STEP_NOTE: Record<string, string> = {
  APPLIED: "Hồ sơ ứng tuyển đã được ghi nhận thành công trên hệ thống HMB Life.",
  AI_SCREENING: "Hệ thống đang chuẩn hóa và đối chiếu hồ sơ của bạn với vị trí tuyển dụng.",
  HR_REVIEW: "Nhà tuyển dụng đã tiếp nhận và đang xem xét hồ sơ đính kèm của bạn.",
  INTERVIEW: "Bạn đã được chuyển sang vòng phỏng vấn cùng doanh nghiệp.",
  OFFER: "Nhà tuyển dụng đã gửi đề nghị tuyển dụng chính thức (Offer).",
  HIRED: "Ứng viên đã xác nhận chấp nhận đề nghị tuyển dụng và hoàn tất tuyển chọn.",
  REJECTED: "Nhà tuyển dụng đã cập nhật kết quả vòng xét duyệt hồ sơ.",
  WITHDRAWN: "Ứng viên đã chủ động rút hồ sơ ứng tuyển.",
};

function statusPillClass(st: string): string {
  if (st === "OFFER") return "s-offer";
  if (st === "HIRED") return "s-hired";
  if (st === "INTERVIEW") return "s-interview";
  if (st === "HR_REVIEW" || st === "AI_SCREENING") return "s-review";
  if (st === "REJECTED") return "s-rejected";
  return "s-muted";
}

function timelineDotTone(st: string): string {
  if (st === "OFFER" || st === "HIRED") return "t-emerald";
  if (st === "INTERVIEW") return "t-amber";
  if (st === "HR_REVIEW" || st === "AI_SCREENING") return "t-sky";
  if (st === "REJECTED") return "t-rose";
  return "";
}

function timelinePillClass(st: string): string {
  if (st === "OFFER" || st === "HIRED") return "st-pill-emerald";
  if (st === "INTERVIEW") return "st-pill-amber";
  if (st === "HR_REVIEW" || st === "AI_SCREENING") return "st-pill-sky";
  if (st === "REJECTED") return "st-pill-rose";
  return "st-pill-muted";
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || "DN";
}

function shortDateVi(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function fullDateVi(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function fullDateTimeVi(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${fullDateVi(iso)} · ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
}

export function ApplicationDetail({ id }: { id: string }) {
  const [item, setItem] = useState<Application | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState("");
  const [hrFormOpen, setHrFormOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimerRef = useRef<number | null>(null);
  const [offer, setOffer] = useState({
    salaryAmount: "",
    salaryCurrency: "VND",
    startDate: "",
    responseDeadline: "",
    note: "",
  });

  function showToast(msg: string) {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg("");
    }, 3200);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  async function load() {
    setItem(await accountRequest(`applications/${id}`));
  }

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được hồ sơ."),
    );
  }, [id]);

  useEffect(() => {
    void fetch("/api/v1/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((user) => setRole(user?.role || ""))
      .catch(() => undefined);
  }, []);

  async function respond(action: "accept" | "decline") {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/offer/respond`, "POST", {
        action,
      });
      await load();
      showToast(
        action === "accept"
          ? "Chúc mừng! Bạn đã chấp nhận Offer thành công."
          : "Đã gửi phản hồi từ chối Offer tới nhà tuyển dụng.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không phản hồi được đề nghị.");
    } finally {
      setBusy(false);
    }
  }

  async function sendOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/offer`, "POST", {
        ...offer,
        startDate: offer.startDate || null,
        salaryAmount: Number(offer.salaryAmount),
      });
      await load();
      setHrFormOpen(false);
      showToast("Đã gửi đề nghị tuyển dụng (Offer) tới ứng viên.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể gửi đề nghị tuyển dụng.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdraw() {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/withdraw`, "POST", {});
      await load();
      showToast("Bạn đã rút hồ sơ ứng tuyển.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể rút hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReapply() {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/reapply`, "POST", {});
      await load();
      showToast("Đã nộp lại hồ sơ ứng tuyển thành công.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể nộp lại hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  // Compute 5-step progress stepper cleanly from real status & statusHistory
  const steps = useMemo(() => {
    if (!item) return [];
    const history = item.statusHistory || [];
    const findDate = (codes: string[]) => {
      const hit = history.find((h) => codes.includes(h.toStatus));
      return hit ? shortDateVi(hit.changedAt) : "";
    };
    const isEnded = item.status === "REJECTED" || item.status === "WITHDRAWN";
    const rankMap: Record<string, number> = {
      APPLIED: 1,
      AI_SCREENING: 1,
      HR_REVIEW: 2,
      INTERVIEW: 3,
      OFFER: 4,
      HIRED: 5,
    };
    const maxHistoricalRank = history.reduce(
      (mx, h) => Math.max(mx, rankMap[h.toStatus] || 0),
      rankMap[item.status] || 1,
    );
    const currentRank = isEnded ? maxHistoricalRank : rankMap[item.status] || 1;

    const defs = [
      { idx: 1, label: "Đã nộp", date: findDate(["APPLIED"]) || shortDateVi(item.appliedAt) },
      { idx: 2, label: "Đang xem xét", date: findDate(["HR_REVIEW", "AI_SCREENING"]) },
      { idx: 3, label: "Phỏng vấn", date: findDate(["INTERVIEW"]) },
      { idx: 4, label: "Offer", date: findDate(["OFFER"]) },
      { idx: 5, label: "Trúng tuyển", date: findDate(["HIRED"]) },
    ];

    return defs.map((d) => {
      let state: "done" | "current" | "pending" | "stopped" = "pending";
      if (item.status === "HIRED") {
        state = "done";
      } else if (isEnded) {
        if (d.idx < currentRank) state = "done";
        else if (d.idx === currentRank) state = "stopped";
        else state = "pending";
      } else {
        if (d.idx < currentRank) state = "done";
        else if (d.idx === currentRank) state = "current";
        else state = "pending";
      }
      return {
        ...d,
        state,
        subLabel:
          d.date ||
          (state === "stopped"
            ? LABELS[item.status] || "Đã dừng"
            : state === "current"
              ? "Đang thực hiện"
              : "Chờ cập nhật"),
      };
    });
  }, [item]);

  if (!item) {
    return (
      <div className="st-page">
        <Link
          href="/applications"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13.5,
            fontWeight: 600,
            color: "var(--st-ink-2)",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={16} weight="bold" /> Quay lại Hồ sơ ứng tuyển
        </Link>
        {error ? (
          <p role="alert" className="form-error">
            {error}
          </p>
        ) : (
          <div className="st-card" style={{ padding: 28, textAlign: "center", color: "var(--st-ink-2)" }} role="status">
            Đang tải chi tiết hồ sơ…
          </div>
        )}
      </div>
    );
  }

  const jobId = item.job?.id || "";
  const jobTitle = item.job?.title || "Hồ sơ ứng tuyển";
  const companyName = item.job?.company?.name || item.job?.companyName || "Doanh nghiệp";
  const logoUrl = item.job?.company?.logoUrl || "";
  const shortCode = `#APP-${item.id.slice(0, 8).toUpperCase()}`;
  const timelineItems = [...(item.statusHistory || [])].reverse();
  const showPendingOffer = item.offer?.status === "PENDING" && item.status === "OFFER";
  const showHiredBanner = item.status === "HIRED";
  const canSendOffer =
    ["RECRUITER", "ADMIN"].includes(role.toUpperCase()) &&
    !item.offer &&
    ["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(item.status);
  const canWithdraw = ["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(item.status);
  const canReapply = item.status === "WITHDRAWN" && !item.cvAccessRevoked;
  const isPdfCv = Boolean(item.cvFile?.fileName?.toLowerCase().endsWith(".pdf"));
  const cvViewUrl =
    isPdfCv && item.cvFile?.id
      ? `/api/v1/cv/${encodeURIComponent(item.cvFile.id)}/preview-pdf?inline=1#navpanes=0&view=FitH&toolbar=1`
      : item.cvFile?.fileUrl
        ? `${item.cvFile.fileUrl}${item.cvFile.fileUrl.includes("?") ? "&" : "?"}inline=1`
        : "";
  const cvDownloadUrl =
    isPdfCv && item.cvFile?.id
      ? `/api/v1/cv/${encodeURIComponent(item.cvFile.id)}/preview-pdf?inline=0`
      : item.cvFile?.fileUrl || "";

  return (
    <div className="st-page">
      {/* Back Link + Header Card + 5-Step Progress Stepper */}
      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Link
          href="/applications"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            alignSelf: "flex-start",
            fontSize: 13.5,
            fontWeight: 600,
            color: "var(--st-ink-2)",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={16} weight="bold" /> Quay lại Hồ sơ ứng tuyển
        </Link>

        <div className="st-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0, flex: "1 1 320px" }}>
              <div
                className={`st-app-logo ${item.cvAccessRevoked ? "tone-rose" : "tone-emerald"}`}
                style={{ width: 56, height: 56, fontSize: 18 }}
              >
                {logoUrl ? (
                  <img src={logoUrl} alt={companyName} loading="lazy" />
                ) : (
                  <span>{initialsFrom(companyName)}</span>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <h1 className="st-h2" style={{ margin: 0 }}>
                  {jobId ? (
                    <Link href={`/jobs/${jobId}`} style={{ color: "inherit", textDecoration: "none" }}>
                      {jobTitle}
                    </Link>
                  ) : (
                    jobTitle
                  )}
                </h1>
                <div className="st-app-meta-row" style={{ marginTop: 2 }}>
                  <strong style={{ fontSize: 14.5, color: "var(--st-ink)" }}>{companyName}</strong>
                  <span aria-hidden="true">·</span>
                  <span className="st-mono st-tabular" style={{ fontSize: 12 }}>
                    Mã hồ sơ: {shortCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="st-mono st-tabular" style={{ fontSize: 12 }}>
                    Nộp ngày {fullDateVi(item.appliedAt)}
                  </span>
                </div>
              </div>
            </div>

            <span className={`st-app-status-pill ${statusPillClass(item.status)}`}>
              <span className="dot" aria-hidden="true" />
              {LABELS[item.status] || item.status}
            </span>
          </div>

          {/* 5-Step Progress Stepper */}
          <div aria-label="Tiến trình xử lý hồ sơ" className="st-app-stepper">
            {steps.map((s) => (
              <div key={s.idx} className="st-step-item">
                <span className={`st-step-circle is-${s.state}`}>
                  {s.state === "done" ? <Check size={14} weight="bold" /> : s.idx}
                </span>
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color:
                        s.state === "current"
                          ? "var(--st-emerald)"
                          : s.state === "stopped"
                            ? "var(--st-rose-ink)"
                            : s.state === "done"
                              ? "var(--st-ink)"
                              : "var(--st-ink-2)",
                    }}
                  >
                    {s.label}
                  </span>
                  <span className="st-mono st-tabular" style={{ fontSize: 11.5, color: "var(--st-ink-2)" }}>
                    {s.subLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <p role="alert" className="form-error" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {/* Desktop 2-Column Layout (8 / 4) */}
      <div className="st-app-detail-grid">
        {/* LEFT 8 COLS: Offer Card / Hired Banner + Timeline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Pending Offer Hero Card */}
          {showPendingOffer && item.offer && (
            <section aria-labelledby="offer-heading" className="st-offer-hero">
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 9999,
                      background: "var(--st-emerald-soft)",
                      color: "var(--st-emerald)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Trophy size={22} weight="fill" />
                  </span>
                  <div>
                    <h2 id="offer-heading" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--st-ink)" }}>
                      Đề nghị tuyển dụng chính thức (Offer)
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: 13.5, color: "var(--st-ink-2)" }}>
                      Vui lòng phản hồi trước thời hạn để hoàn tất thủ tục tiếp nhận.
                    </p>
                  </div>
                </div>
                <span className="st-pill st-pill-amber">Chờ phản hồi</span>
              </div>

              <div className="st-offer-metrics">
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                    Mức lương đề nghị
                  </span>
                  <strong className="st-tabular" style={{ fontSize: 21, fontWeight: 800, color: "var(--st-emerald)" }}>
                    {formatDotNumber(item.offer.salaryAmount)} {item.offer.salaryCurrency}
                  </strong>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                    Ngày nhận việc dự kiến
                  </span>
                  <strong className="st-mono st-tabular" style={{ fontSize: 15, color: "var(--st-ink)" }}>
                    {fullDateVi(item.offer.startDate)}
                  </strong>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                    Hạn phản hồi Offer
                  </span>
                  <strong className="st-mono st-tabular" style={{ fontSize: 15, color: "var(--st-rose-ink)" }}>
                    {fullDateVi(item.offer.responseDeadline)}
                  </strong>
                </div>
              </div>

              {item.offer.note && (
                <div className="st-offer-note">
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--st-emerald)" }}>
                    Lời nhắn từ nhà tuyển dụng
                  </span>
                  <p className="preserve-lines" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--st-ink)" }}>
                    {item.offer.note}
                  </p>
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  style={{ padding: "10px 20px" }}
                  disabled={busy}
                  onClick={() => void respond("accept")}
                >
                  <CheckCircle size={18} weight="fill" />
                  {busy ? "Đang xử lý…" : "Chấp nhận Offer"}
                </button>
                <button
                  type="button"
                  className="st-btn"
                  style={{
                    padding: "10px 20px",
                    background: "var(--st-rose-soft)",
                    color: "var(--st-rose-ink)",
                  }}
                  disabled={busy}
                  onClick={() => void respond("decline")}
                >
                  <XCircle size={18} weight="fill" /> Từ chối Offer
                </button>
              </div>
            </section>
          )}

          {/* HIRED Celebration Banner */}
          {showHiredBanner && (
            <section className="st-hired-banner">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flex: "1 1 280px" }}>
                <span
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 9999,
                    background: "rgba(255,255,255,0.2)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Confetti size={24} weight="fill" />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                    Chúc mừng! Bạn đã chính thức trúng tuyển
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: 13.5, opacity: 0.92 }}>
                    {companyName} đã ghi nhận xác nhận Offer của bạn. Lộ trình hội nhập 30-60-90 ngày đã sẵn sàng.
                  </p>
                </div>
              </div>
              <Link
                href="/career-growth?tab=onboarding"
                className="st-btn"
                style={{ background: "#ffffff", color: "#0F764A", flexShrink: 0 }}
              >
                Mở lộ trình hội nhập 30-60-90 ngày <ArrowRight size={16} weight="bold" />
              </Link>
            </section>
          )}

          {/* Status History Timeline */}
          <section
            aria-labelledby="timeline-heading"
            className="st-card"
            style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <h2 id="timeline-heading" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--st-ink)" }}>
                Lịch sử xử lý hồ sơ
              </h2>
              <span className="st-mono st-tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                {formatDotNumber(timelineItems.length)} cập nhật
              </span>
            </div>

            {timelineItems.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--st-ink-2)" }}>
                Hồ sơ vừa được ghi nhận trên hệ thống.
              </p>
            ) : (
              <ol className="st-timeline">
                {timelineItems.map((step, idx) => (
                  <li
                    key={step.id || `${step.changedAt}-${step.toStatus}-${idx}`}
                    className="st-timeline-item"
                  >
                    <span className={`st-timeline-dot ${timelineDotTone(step.toStatus)}`} aria-hidden="true" />
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span className={`st-pill ${timelinePillClass(step.toStatus)}`} style={{ fontSize: 12 }}>
                        {LABELS[step.toStatus] || step.toStatus}
                      </span>
                      <span className="st-mono st-tabular" style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                        {fullDateTimeVi(step.changedAt)}
                      </span>
                    </div>
                    <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.55, color: idx === 0 ? "var(--st-ink)" : "var(--st-ink-2)" }}>
                      {step.note || DEFAULT_STEP_NOTE[step.toStatus] || "Cập nhật trạng thái hồ sơ."}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* RIGHT 4 COLS: Safety Alert, CV File, Snapshot, Cover Letter, Quick Actions, HR Offer Form */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {item.jobScamNotice && (
            <div role="alert" className="st-app-alert-box">
              <ShieldWarning size={18} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{item.jobScamNotice}</span>
            </div>
          )}

          {/* Attached CV Card */}
          <section className="st-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: "var(--st-ink)" }}>
                Tệp CV đã gửi
              </h2>
              {item.cvAccessRevoked ? (
                <span className="st-pill st-pill-rose" style={{ fontSize: 11.5 }}>
                  <ShieldWarning size={13} weight="fill" /> Đã thu hồi
                </span>
              ) : (
                <span className="st-pill st-pill-emerald" style={{ fontSize: 11.5 }}>
                  <LockSimple size={13} weight="fill" /> Đã bảo vệ
                </span>
              )}
            </div>

            {item.cvAccessRevoked ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--st-rose-ink)" }}>
                Quyền truy cập CV đã bị thu hồi tự động vì lý do an toàn dữ liệu.
              </p>
            ) : item.cvFile ? (
              <>
                <div className="st-cv-file-box">
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: isPdfCv ? "var(--st-rose-soft)" : "var(--st-sky-soft)",
                      color: isPdfCv ? "var(--st-rose-ink)" : "var(--st-sky-ink)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {isPdfCv ? <FilePdf size={22} weight="fill" /> : <FileText size={22} weight="fill" />}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "var(--st-ink)",
                        wordBreak: "break-word",
                      }}
                    >
                      {item.cvFile.fileName}
                    </div>
                    <div className="st-mono st-tabular" style={{ fontSize: 11.5, color: "var(--st-ink-2)" }}>
                      {formatFileSizeDot(item.cvFile.fileSize) || "Tệp CV"} · {isPdfCv ? "PDF" : "DOCX"}
                    </div>
                  </div>
                </div>

                {cvViewUrl && (
                  <div style={{ display: "grid", gridTemplateColumns: isPdfCv ? "1fr 1fr" : "1fr", gap: 8 }}>
                    {isPdfCv && (
                      <a
                        href={cvViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="st-btn st-btn-secondary"
                        style={{ padding: "8px 10px", fontSize: 13 }}
                      >
                        <Eye size={15} weight="bold" /> Xem CV
                      </a>
                    )}
                    <a
                      href={cvDownloadUrl}
                      download={item.cvFile.fileName}
                      className="st-btn st-btn-secondary"
                      style={{ padding: "8px 10px", fontSize: 13 }}
                    >
                      <DownloadSimple size={15} weight="bold" /> Tải tệp CV
                    </a>
                  </div>
                )}
              </>
            ) : (
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--st-ink-2)" }}>
                Nộp thông tin trực tiếp (không kèm file CV).
              </p>
            )}
          </section>

          {/* Candidate Snapshot */}
          {item.candidateSnapshot && (
            <section className="st-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: "var(--st-ink)" }}>
                Thông tin ứng viên đã gửi
              </h2>
              <dl className="st-dl-list">
                {item.candidateSnapshot.fullName && (
                  <div className="st-dl-row">
                    <dt>Họ và tên</dt>
                    <dd>{item.candidateSnapshot.fullName}</dd>
                  </div>
                )}
                {item.candidateSnapshot.email && (
                  <div className="st-dl-row">
                    <dt>Email</dt>
                    <dd>{item.candidateSnapshot.email}</dd>
                  </div>
                )}
                {item.candidateSnapshot.phone && (
                  <div className="st-dl-row">
                    <dt>Số điện thoại</dt>
                    <dd className="st-mono st-tabular">{item.candidateSnapshot.phone}</dd>
                  </div>
                )}
                {item.candidateSnapshot.headline && (
                  <div className="st-dl-row">
                    <dt>Chuyên môn</dt>
                    <dd>{item.candidateSnapshot.headline}</dd>
                  </div>
                )}
                {item.candidateSnapshot.yearsExperience && (
                  <div className="st-dl-row">
                    <dt>Kinh nghiệm</dt>
                    <dd>{item.candidateSnapshot.yearsExperience}</dd>
                  </div>
                )}
                {item.candidateSnapshot.expectedSalary && (
                  <div className="st-dl-row">
                    <dt>Lương mong muốn</dt>
                    <dd>{item.candidateSnapshot.expectedSalary}</dd>
                  </div>
                )}
                {item.candidateSnapshot.portfolioUrl && (
                  <div className="st-dl-row">
                    <dt>Portfolio</dt>
                    <dd>
                      <a
                        href={item.candidateSnapshot.portfolioUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "var(--st-emerald)", fontWeight: 600 }}
                      >
                        Mở liên kết ↗
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {/* Cover Letter */}
          {item.coverLetter && (
            <section className="st-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: "var(--st-ink)" }}>
                Thư giới thiệu / Lời nhắn
              </h2>
              <p
                className="preserve-lines"
                style={{
                  margin: 0,
                  fontSize: 13.5,
                  lineHeight: 1.55,
                  color: "var(--st-ink-2)",
                  background: "var(--st-canvas)",
                  border: "1px solid var(--st-line)",
                  borderRadius: 12,
                  padding: "12px 14px",
                }}
              >
                {item.coverLetter}
              </p>
            </section>
          )}

          {/* Quick Actions */}
          {(!item.cvAccessRevoked && jobId) || canWithdraw || canReapply ? (
            <section className="st-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: "var(--st-ink)" }}>
                Thao tác nhanh
              </h2>
              {!item.cvAccessRevoked && jobId && (
                <Link
                  href={`/career-growth?mode=mock&jobId=${encodeURIComponent(jobId)}`}
                  className="st-btn"
                  style={{
                    width: "100%",
                    background: "var(--st-emerald-soft)",
                    border: "1px solid var(--st-emerald-border)",
                    color: "var(--st-emerald)",
                  }}
                >
                  <Sparkle size={16} weight="fill" /> Chuẩn bị phỏng vấn vị trí này
                </Link>
              )}
              {canWithdraw && (
                <button
                  type="button"
                  className="st-btn st-btn-secondary"
                  style={{ width: "100%" }}
                  disabled={busy}
                  onClick={() => void handleWithdraw()}
                >
                  Rút hồ sơ ứng tuyển
                </button>
              )}
              {canReapply && (
                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  style={{ width: "100%" }}
                  disabled={busy}
                  onClick={() => void handleReapply()}
                >
                  <ArrowCounterClockwise size={16} weight="bold" /> Nộp lại hồ sơ
                </button>
              )}
            </section>
          ) : null}

          {/* Collapsible HR/Admin Send Offer Form */}
          {canSendOffer && (
            <section className="st-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <button
                type="button"
                aria-expanded={hrFormOpen}
                onClick={() => setHrFormOpen((v) => !v)}
                style={{
                  width: "100%",
                  border: 0,
                  background: "transparent",
                  padding: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  cursor: "pointer",
                  color: "var(--st-ink)",
                  textAlign: "left",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 700 }}>
                  <ShieldCheck size={18} weight="fill" style={{ color: "var(--st-sky-ink)" }} />
                  Dành cho HR/Admin: Gửi Offer
                </span>
                {hrFormOpen ? <CaretUp size={17} /> : <CaretDown size={17} />}
              </button>

              {hrFormOpen && (
                <form
                  onSubmit={sendOffer}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    paddingTop: 12,
                    borderTop: "1px solid var(--st-line)",
                  }}
                >
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                    <div className="st-modal-field">
                      <label htmlFor="hr-offer-salary">Mức lương</label>
                      <DotNumberInput
                        id="hr-offer-salary"
                        required
                        placeholder="VD: 25.000.000"
                        value={offer.salaryAmount}
                        onValueChange={(_num, rawDigits) =>
                          setOffer({ ...offer, salaryAmount: rawDigits })
                        }
                      />
                    </div>
                    <div className="st-modal-field">
                      <label htmlFor="hr-offer-currency">Đơn vị</label>
                      <select
                        id="hr-offer-currency"
                        value={offer.salaryCurrency}
                        onChange={(e) => setOffer({ ...offer, salaryCurrency: e.target.value })}
                      >
                        <option value="VND">VND</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>
                  </div>

                  <div className="st-modal-field">
                    <label htmlFor="hr-offer-start">Ngày nhận việc</label>
                    <input
                      id="hr-offer-start"
                      type="date"
                      value={offer.startDate}
                      onChange={(e) => setOffer({ ...offer, startDate: e.target.value })}
                    />
                  </div>

                  <div className="st-modal-field">
                    <label htmlFor="hr-offer-deadline">Hạn phản hồi</label>
                    <input
                      id="hr-offer-deadline"
                      type="datetime-local"
                      required
                      value={offer.responseDeadline}
                      onChange={(e) => setOffer({ ...offer, responseDeadline: e.target.value })}
                    />
                  </div>

                  <div className="st-modal-field">
                    <label htmlFor="hr-offer-note">Ghi chú kèm Offer</label>
                    <textarea
                      id="hr-offer-note"
                      rows={3}
                      maxLength={2000}
                      placeholder="Thông tin gói đãi ngộ, thưởng quý, lịch trình onboarding…"
                      value={offer.note}
                      onChange={(e) => setOffer({ ...offer, note: e.target.value })}
                    />
                  </div>

                  <button type="submit" className="st-btn st-btn-primary" style={{ width: "100%" }} disabled={busy}>
                    <PaperPlaneRight size={16} weight="fill" />
                    {busy ? "Đang gửi…" : "Gửi Offer"}
                  </button>
                </form>
              )}
            </section>
          )}
        </aside>
      </div>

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
