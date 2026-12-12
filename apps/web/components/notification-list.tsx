"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { accountRequest } from "../lib/account";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
};

function target(item: Notification) {
  const custom = item.data?.url;
  if (
    typeof custom === "string" &&
    custom.startsWith("/") &&
    !custom.startsWith("//") &&
    !custom.includes("\\")
  )
    return custom;
  if (
    typeof item.data?.applicationId === "string" &&
    /^[a-f0-9-]{36}$/i.test(item.data.applicationId)
  )
    return `/applications/${item.data.applicationId}`;
  return null;
}

export function NotificationList() {
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");

  async function load() {
    try {
      const res = await accountRequest("notifications");
      setItems(Array.isArray(res) ? res : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được thông báo.");
    }
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function mark(id?: string) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        id ? `notifications/${id}/read` : "notifications/read-all",
        "PATCH",
      );
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Chưa đánh dấu được thông báo.",
      );
    } finally {
      setBusy(false);
    }
  }

  const unreadCount = items.filter((item) => !item.isRead).length;
  const readCount = items.filter((item) => item.isRead).length;
  const filtered =
    filter === "unread"
      ? items.filter((item) => !item.isRead)
      : filter === "read"
        ? items.filter((item) => item.isRead)
        : items;

  return (
    <div className="portal-container" style={{ maxWidth: 840 }}>
      {/* Header & Breadcrumb */}
      <div className="portal-header">
        <nav className="portal-breadcrumb" aria-label="Đường dẫn">
          <Link href="/" className="hover:text-brand-600 transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <span style={{ color: "var(--ink)", fontWeight: 600 }}>
            Thông báo
          </span>
        </nav>

        <div className="portal-title-row">
          <div>
            <div className="portal-title-group">
              <h1 className="portal-title">Thông báo</h1>
              {unreadCount > 0 && (
                <span className="portal-badge notification-count">
                  {unreadCount} chưa đọc
                </span>
              )}
            </div>
            <p className="portal-desc">
              Cập nhật về tiến trình tuyển dụng, phản hồi hồ sơ, kết nối mới và
              tin tức thị trường công nghệ.
            </p>
          </div>

          <div className="portal-actions">
            <button
              type="button"
              className="btn btn-outline"
              disabled={!unreadCount || busy}
              onClick={() => void mark()}
              style={{ fontSize: 13 }}
            >
              ✓ Đánh dấu tất cả đã đọc
            </button>
          </div>
        </div>
      </div>

      {/* High-Contrast Segmented Filter Tabs */}
      <div
        className="notif-tabs-bar"
        role="tablist"
        aria-label="Lọc danh sách thông báo"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filter === "all"}
          className={`notif-tab-btn ${filter === "all" ? "is-active" : ""}`}
          onClick={() => setFilter("all")}
        >
          Tất cả thông báo
          <span className="notif-tab-count">{items.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "unread"}
          className={`notif-tab-btn ${filter === "unread" ? "is-active" : ""}`}
          onClick={() => setFilter("unread")}
        >
          Chưa đọc
          <span className={`notif-tab-count ${unreadCount > 0 ? "is-alert" : ""}`}>
            {unreadCount}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "read"}
          className={`notif-tab-btn ${filter === "read" ? "is-active" : ""}`}
          onClick={() => setFilter("read")}
        >
          Đã đọc
          <span className="notif-tab-count">{readCount}</span>
        </button>
      </div>

      {error && (
        <div className="form-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Notification List */}
      <div
        className="notification-items-stack"
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        {filtered.map((item) => {
          const href = target(item);
          return (
            <div
              key={item.id}
              className={`notification-item-card ${item.isRead ? "read" : "unread"}`}
              style={{
                background: item.isRead
                  ? "var(--surface)"
                  : "var(--accent-light)",
                border: item.isRead
                  ? "1px solid var(--line)"
                  : "1px solid var(--accent-border)",
                borderRadius: 16,
                padding: "18px 22px",
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 16,
                boxShadow: "var(--shadow-soft)",
                transition: "all 0.15s",
              }}
            >
              <div
                style={{ display: "flex", gap: 14, alignItems: "flex-start" }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: item.isRead
                      ? "var(--accent-light)"
                      : "var(--life-color)",
                    color: item.isRead ? "var(--accent)" : "#fff",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                    fontSize: 18,
                  }}
                >
                  {item.type === "APPLICATION_STATUS"
                    ? "📋"
                    : item.type === "CONNECTION_ACCEPTED"
                      ? "🤝"
                      : item.type === "JOB_ALERT"
                        ? "🔔"
                        : "💡"}
                </div>

                <div>
                  <h4
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      margin: "0 0 4px 0",
                      color: "var(--ink)",
                    }}
                  >
                    {item.title}
                  </h4>
                  <p
                    style={{
                      fontSize: 13,
                      color: "var(--muted)",
                      margin: "0 0 8px 0",
                      lineHeight: 1.5,
                    }}
                  >
                    {item.body}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      fontSize: 11,
                      color: "var(--muted)",
                    }}
                  >
                    <span>
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(item.createdAt))}
                    </span>
                    {href && (
                      <Link
                        href={href}
                        style={{ color: "var(--brand-600)", fontWeight: 700 }}
                      >
                        Xem ngay →
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {!item.isRead ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "5px 10px", fontSize: 12, flexShrink: 0 }}
                  onClick={() => void mark(item.id)}
                >
                  Đánh dấu đã đọc
                </button>
              ) : (
                <span className="notif-read-pill">Đã đọc</span>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="panel" style={{ textAlign: "center", padding: "36px 20px", color: "var(--muted)" }}>
            {filter === "unread"
              ? "Bạn đã đọc hết toàn bộ thông báo."
              : filter === "read"
                ? "Chưa có thông báo nào ở mục Đã đọc."
                : "Hiện chưa có thông báo mới."}
          </div>
        )}
      </div>
    </div>
  );
}
