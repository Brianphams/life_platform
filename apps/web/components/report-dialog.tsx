"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CheckCircle, Flag, ShieldWarning, X } from "@phosphor-icons/react";
import { REPORT_CATEGORIES, type ReportCategoryCode } from "@talentflow/contracts";
import { accountRequest } from "../lib/account";

export type ReportTargetType =
  | "POST"
  | "COMMENT"
  | "PROFILE"
  | "JOB"
  | "COMPANY"
  | "MESSAGE"
  | "AI_QUESTION";

const TARGET_LABELS: Record<ReportTargetType, string> = {
  POST: "bài viết",
  COMMENT: "bình luận",
  PROFILE: "hồ sơ người dùng",
  JOB: "tin tuyển dụng",
  COMPANY: "trang doanh nghiệp",
  MESSAGE: "tin nhắn",
  AI_QUESTION: "câu hỏi luyện AI",
};

export function ReportDialog({
  open,
  targetType,
  targetId,
  targetPreview,
  onClose,
  onReported,
}: {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetPreview?: string;
  onClose: () => void;
  onReported?: (result: { hiddenFromFeed: boolean; message: string }) => void;
}) {
  const [category, setCategory] = useState<ReportCategoryCode>(
    targetType === "JOB" ? "SCAM_JOB" : "SPAM",
  );
  const [detail, setDetail] = useState("");
  const [hideFromFeed, setHideFromFeed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  useEffect(() => {
    setCategory(targetType === "JOB" ? "SCAM_JOB" : "SPAM");
    setDetail("");
    setHideFromFeed(false);
    setBusy(false);
    setError("");
    setDoneMsg("");
  }, [open, targetType, targetId]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open || typeof document === "undefined") return null;

  const selectedMeta =
    REPORT_CATEGORIES.find((c) => c.code === category) || REPORT_CATEGORIES[0];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await accountRequest("moderation/reports", "POST", {
        contentType: targetType,
        targetId,
        category,
        reason: selectedMeta.label,
        detail: detail.trim() || undefined,
        hideFromFeed: targetType === "POST" ? hideFromFeed : false,
      });
      const msg =
        typeof res?.message === "string" && res.message
          ? res.message
          : "Đã gửi báo cáo thành công. Cảm ơn bạn đã góp phần giữ cộng đồng an toàn.";
      setDoneMsg(msg);
      onReported?.({
        hiddenFromFeed: targetType === "POST" && hideFromFeed,
        message: msg,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Chưa gửi được báo cáo lúc này. Vui lòng đăng nhập và thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="rpt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rpt-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="rpt-modal">
        <div className="rpt-drag-handle" aria-hidden="true">
          <span />
        </div>

        <div className="rpt-modal-head">
          <div className="rpt-modal-title-wrap">
            <span className="rpt-icon-badge" aria-hidden="true">
              <ShieldWarning size={19} weight="fill" />
            </span>
            <div>
              <h3 id="rpt-modal-title">
                Báo cáo {TARGET_LABELS[targetType] || "nội dung"}
              </h3>
              <p>Danh tính người báo cáo luôn được bảo mật với người bị báo cáo.</p>
            </div>
          </div>
          <button
            type="button"
            className="rpt-close-btn"
            aria-label="Đóng hộp thoại báo cáo"
            onClick={onClose}
            disabled={busy}
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {doneMsg ? (
          <div className="rpt-done-box">
            <CheckCircle size={40} weight="fill" />
            <h4>Đã tiếp nhận báo cáo</h4>
            <p>{doneMsg}</p>
            <button
              type="button"
              className="btn btn-primary rpt-done-close-btn"
              onClick={onClose}
            >
              Hoàn tất
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rpt-form">
            <div className="rpt-body-scroll">
              {targetPreview && (
                <div className="rpt-preview-box">
                  <small>Nội dung đang báo cáo:</small>
                  <p>
                    {targetPreview.slice(0, 180)}
                    {targetPreview.length > 180 ? "…" : ""}
                  </p>
                </div>
              )}

              <fieldset className="rpt-reasons">
                <legend>Chọn lý do phù hợp nhất</legend>
                {REPORT_CATEGORIES.map((item) => (
                  <label
                    key={item.code}
                    className={`rpt-reason-option ${category === item.code ? "is-selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="reportCategory"
                      value={item.code}
                      checked={category === item.code}
                      onChange={() => setCategory(item.code)}
                    />
                    <div>
                      <strong>{item.label}</strong>
                      <span>{item.hint}</span>
                    </div>
                  </label>
                ))}
              </fieldset>

              <label className="rpt-detail-field">
                <span>Chi tiết bổ sung (không bắt buộc)</span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="Mô tả ngắn dấu hiệu vi phạm để quản trị viên xử lý chính xác hơn…"
                />
              </label>

              {targetType === "POST" && (
                <label className="rpt-check-row">
                  <input
                    type="checkbox"
                    checked={hideFromFeed}
                    onChange={(e) => setHideFromFeed(e.target.checked)}
                  />
                  <span>
                    Chỉ ẩn riêng khỏi bảng tin cá nhân của tôi (bài viết không bị
                    xóa cho tới khi Quản trị viên xử lý)
                  </span>
                </label>
              )}

              {error && (
                <p role="alert" className="form-error" style={{ margin: 0 }}>
                  {error}
                </p>
              )}
            </div>

            <div className="rpt-actions">
              <button
                type="button"
                className="btn btn-outline rpt-cancel-btn"
                onClick={onClose}
                disabled={busy}
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rpt-submit-btn"
                disabled={busy}
              >
                <Flag size={16} weight="fill" />
                <span>{busy ? "Đang gửi báo cáo…" : "Gửi báo cáo"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ReportTriggerButton({
  targetType,
  targetId,
  targetPreview,
  label,
  className = "rpt-inline-trigger",
}: {
  targetType: ReportTargetType;
  targetId: string;
  targetPreview?: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(false);

  useEffect(() => {
    setReported(false);
    setOpen(false);
  }, [targetType, targetId]);

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={reported}
        onClick={() => setOpen(true)}
      >
        <Flag size={15} weight={reported ? "fill" : "regular"} />
        <span>
          {reported
            ? "Đã báo cáo"
            : label || `Báo cáo ${TARGET_LABELS[targetType] || "nội dung"}`}
        </span>
      </button>
      <ReportDialog
        open={open}
        targetType={targetType}
        targetId={targetId}
        targetPreview={targetPreview}
        onClose={() => setOpen(false)}
        onReported={() => setReported(true)}
      />
    </>
  );
}
