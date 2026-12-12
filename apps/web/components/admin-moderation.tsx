"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { accountRequest } from "../lib/account";

type Report = {
  id: string;
  targetType: string;
  targetId: string;
  categoryLabel?: string;
  severity?: string;
  source?: string;
  autoHidden?: boolean;
  groupReportCount?: number;
  reason: string;
  details?: string | null;
  status: string;
  createdAt: string;
  reporter?: { fullName?: string; username?: string | null } | null;
  targetSummary?: {
    excerpt?: string;
    authorId?: string | null;
    authorName?: string;
    authorHandle?: string | null;
    authorSuspended?: boolean;
    href?: string | null;
  } | null;
};

type Recovery = {
  id: string;
  email?: string | null;
  phone?: string | null;
  status: string;
  createdAt: string;
};

const TARGET_LABELS: Record<string, string> = {
  POST: "Bài đăng",
  COMMENT: "Bình luận",
  PROFILE: "Hồ sơ",
  JOB: "Việc làm",
  COMPANY: "Doanh nghiệp",
  MESSAGE: "Tin nhắn",
};

export function AdminModeration() {
  const [reports, setReports] = useState<Report[]>([]);
  const [recoveries, setRecoveries] = useState<Recovery[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    const [reportRows, recoveryRows] = await Promise.all([
      accountRequest("moderation/reports"),
      accountRequest("moderation/recovery-requests"),
    ]);
    setReports(Array.isArray(reportRows) ? reportRows : []);
    setRecoveries(Array.isArray(recoveryRows) ? recoveryRows : []);
  }, []);

  useEffect(() => {
    void load().catch((cause) =>
      setError(
        cause instanceof Error
          ? cause.message
          : "Không tải được danh sách kiểm duyệt.",
      ),
    );
  }, [load]);

  async function resolve(path: string, id: string, body?: unknown) {
    setBusyId(id);
    setError("");
    try {
      await accountRequest(path, "PATCH", body);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể cập nhật trạng thái.",
      );
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="moderation-page">
      <div className="moderation-heading">
        <div>
          <Link href="/admin">← Tổng quan quản trị & Bộ lọc thông minh</Link>
          <p className="eyebrow">KHÔNG GIAN QUẢN TRỊ</p>
          <h1>Quản trị kiểm duyệt nội dung</h1>
          <p>Xem xét báo cáo cộng đồng, gắn cờ tự động và yêu cầu hỗ trợ tài khoản.</p>
        </div>
        <button className="secondary" type="button" onClick={() => void load()}>
          Làm mới dữ liệu
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="moderation-section" aria-labelledby="reports-title">
        <div className="moderation-section-heading">
          <div>
            <p className="eyebrow">AN TOÀN CỘNG ĐỒNG</p>
            <h2 id="reports-title">Báo cáo vi phạm</h2>
          </div>
          <span>
            {reports.filter((report) => report.status === "PENDING").length}{" "}
            đang chờ
          </span>
        </div>
        {!reports.length && (
          <div className="feed-empty">
            <h3>Chưa có báo cáo nào</h3>
            <p>Các báo cáo mới sẽ xuất hiện ở đây để đội ngũ xem xét.</p>
          </div>
        )}
        <div className="moderation-list">
          {reports.map((report) => (
            <article className="moderation-item" key={report.id}>
              <header>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="moderation-kind">
                    {TARGET_LABELS[report.targetType] || report.targetType}
                  </span>
                  <span
                    className={`moderation-status status-${report.status.toLowerCase()}`}
                  >
                    {report.status === "PENDING"
                      ? "Đang chờ"
                      : report.status === "DISMISSED"
                        ? "Đã giữ"
                        : "Đã xử lý"}
                  </span>
                  {Number(report.groupReportCount || 1) > 1 && (
                    <span className="adm-status adm-status-err">
                      ×{report.groupReportCount} báo cáo
                    </span>
                  )}
                </div>
                <time dateTime={report.createdAt}>
                  {new Intl.DateTimeFormat("vi-VN", {
                    dateStyle: "medium",
                  }).format(new Date(report.createdAt))}
                </time>
              </header>
              <p className="moderation-reason">
                {report.categoryLabel || report.reason}
              </p>
              {report.details && (
                <p className="moderation-detail">{report.details}</p>
              )}
              {report.targetSummary && (
                <div className="adm-report-target-box" style={{ margin: "8px 0" }}>
                  <div className="adm-report-target-meta">
                    <span>
                      Tác giả: <strong>{report.targetSummary.authorName}</strong>
                      {report.targetSummary.authorHandle ? ` (@${report.targetSummary.authorHandle})` : ""}
                    </span>
                    {report.targetSummary.href && (
                      <Link href={report.targetSummary.href} target="_blank">
                        Mở nội dung ↗
                      </Link>
                    )}
                  </div>
                  <p className="adm-report-excerpt">“{report.targetSummary.excerpt}”</p>
                </div>
              )}
              {report.status === "PENDING" && (
                <>
                  <input
                    type="text"
                    className="adm-note-input"
                    style={{ marginBottom: 8, width: "100%" }}
                    placeholder="Ghi chú xử lý / cảnh cáo gửi tác giả (tùy chọn)…"
                    value={notes[report.id] || ""}
                    onChange={(e) =>
                      setNotes((old) => ({ ...old, [report.id]: e.target.value }))
                    }
                  />
                  <div className="moderation-actions">
                    <button
                      className="secondary"
                      type="button"
                      disabled={!!busyId}
                      onClick={() =>
                        void resolve(
                          `moderation/reports/${report.id}`,
                          report.id,
                          { action: "KEEP", note: notes[report.id] || undefined },
                        )
                      }
                    >
                      {report.autoHidden ? "Giữ & Khôi phục" : "Giữ nội dung"}
                    </button>
                    <button
                      className="moderation-delete"
                      type="button"
                      disabled={!!busyId}
                      onClick={() =>
                        void resolve(
                          `moderation/reports/${report.id}`,
                          report.id,
                          { action: "HIDE_CONTENT", note: notes[report.id] || undefined },
                        )
                      }
                    >
                      Gỡ nội dung
                    </button>
                    <button
                      className="adm-btn adm-btn-warn"
                      type="button"
                      disabled={!!busyId}
                      onClick={() =>
                        void resolve(
                          `moderation/reports/${report.id}`,
                          report.id,
                          { action: "WARN_AUTHOR", note: notes[report.id] || undefined },
                        )
                      }
                    >
                      Gỡ & Cảnh cáo
                    </button>
                    {report.targetSummary?.authorId && !report.targetSummary?.authorSuspended && (
                      <button
                        className="adm-btn adm-btn-danger"
                        type="button"
                        disabled={!!busyId}
                        onClick={() =>
                          void resolve(
                            `moderation/reports/${report.id}`,
                            report.id,
                            { action: "SUSPEND_AUTHOR", note: notes[report.id] || undefined },
                          )
                        }
                      >
                        Gỡ & Khóa TK
                      </button>
                    )}
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="moderation-section" aria-labelledby="recovery-title">
        <div className="moderation-section-heading">
          <div>
            <p className="eyebrow">HỖ TRỢ TÀI KHOẢN</p>
            <h2 id="recovery-title">Yêu cầu khôi phục</h2>
          </div>
          <span>
            {recoveries.filter((item) => item.status === "PENDING").length} đang
            chờ
          </span>
        </div>
        {!recoveries.length && (
          <div className="feed-empty">
            <h3>Không có yêu cầu khôi phục</h3>
            <p>Các yêu cầu tài khoản cần hỗ trợ sẽ xuất hiện tại đây.</p>
          </div>
        )}
        <div className="moderation-list">
          {recoveries.map((item) => (
            <article className="moderation-item recovery-item" key={item.id}>
              <div>
                <strong>
                  {item.email || item.phone || "Không có thông tin liên hệ"}
                </strong>
                <p>
                  {item.status === "PENDING" ? "Đang chờ xử lý" : "Đã xử lý"}
                </p>
              </div>
              {item.status === "PENDING" && (
                <button
                  className="secondary"
                  type="button"
                  disabled={!!busyId}
                  onClick={() =>
                    void resolve(
                      `moderation/recovery-requests/${item.id}`,
                      item.id,
                    )
                  }
                >
                  Đánh dấu đã xử lý
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
