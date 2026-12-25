"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Buildings,
  Check,
  Checks,
  Crown,
  FunnelSimple,
  SlidersHorizontal,
  Sparkle,
  UserPlus,
  Users,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
};

type NotificationPrefs = {
  applicationUpdates: boolean;
  orgApprovals: boolean;
  networkInvites: boolean;
  aiPracticeReminders: boolean;
  emailDigest: boolean;
};

type TopicKey = "all" | "org" | "network" | "system";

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

function classifyTopic(item: Notification): Exclude<TopicKey, "all"> {
  const t = `${item.type || ""} ${item.title || ""} ${item.body || ""}`.toUpperCase();
  if (
    t.includes("CONNECTION") ||
    t.includes("FOLLOW") ||
    t.includes("KẾT NỐI") ||
    t.includes("MESSAGE")
  ) {
    return "network";
  }
  if (
    t.includes("APPLICATION") ||
    t.includes("OFFER") ||
    t.includes("COMPANY") ||
    t.includes("ORG") ||
    t.includes("JOB") ||
    t.includes("TỔ CHỨC") ||
    t.includes("ỨNG TUYỂN") ||
    t.includes("ONBOARDING")
  ) {
    return "org";
  }
  return "system";
}

function isSameLocalDay(iso: string): boolean {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function formatNotifTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const day = d.getDate();
  const mon = d.getMonth() + 1;
  const yr = d.getFullYear();
  return `${hh}:${mm} · ${day} thg ${mon}, ${yr}`;
}

export function NotificationList() {
  const [items, setItems] = useState<Notification[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    applicationUpdates: true,
    orgApprovals: true,
    networkInvites: true,
    aiPracticeReminders: false,
    emailDigest: true,
  });
  const [prefsSavedMsg, setPrefsSavedMsg] = useState("");
  const toastTimerRef = useRef<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [topic, setTopic] = useState<TopicKey>("all");

  async function load() {
    try {
      const [listRes, prefRes] = await Promise.all([
        accountRequest("notifications"),
        accountRequest("notifications/preferences").catch(() => null),
      ]);
      setItems(Array.isArray(listRes) ? listRes : []);
      if (prefRes && typeof prefRes === "object") {
        setPrefs({
          applicationUpdates: prefRes.applicationUpdates !== false,
          orgApprovals: prefRes.orgApprovals !== false,
          networkInvites: prefRes.networkInvites !== false,
          aiPracticeReminders: Boolean(prefRes.aiPracticeReminders),
          emailDigest: prefRes.emailDigest !== false,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được thông báo.");
    }
  }

  useEffect(() => {
    load().catch(() => undefined);
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(msg: string) {
    setPrefsSavedMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setPrefsSavedMsg("");
      toastTimerRef.current = null;
    }, 2400);
  }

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

  async function togglePref(key: keyof NotificationPrefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await accountRequest("notifications/preferences", "PATCH", { [key]: next[key] });
      showToast("Đã lưu tùy chọn thông báo.");
    } catch {
      setPrefs(prefs);
    }
  }

  const unreadCount = items.filter((item) => !item.isRead).length;
  const readCount = items.filter((item) => item.isRead).length;

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const matchStatus =
        filter === "all" ||
        (filter === "unread" && !item.isRead) ||
        (filter === "read" && item.isRead);
      const matchTopic = topic === "all" || classifyTopic(item) === topic;
      return matchStatus && matchTopic;
    });
  }, [items, filter, topic]);

  const todayItems = useMemo(
    () => filtered.filter((item) => isSameLocalDay(item.createdAt)),
    [filtered],
  );
  const earlierItems = useMemo(
    () => filtered.filter((item) => !isSameLocalDay(item.createdAt)),
    [filtered],
  );

  function renderCard(item: Notification) {
    const href = target(item);
    const kind = classifyTopic(item);
    const badgeLabel =
      kind === "org" ? "Tổ chức" : kind === "network" ? "Kết nối" : "Hệ thống";
    const badgeCls =
      kind === "org"
        ? "st-pill-emerald"
        : kind === "network"
          ? "st-pill-sky"
          : "st-pill-amber";
    const iconBg = !item.isRead
      ? kind === "network"
        ? { background: "var(--st-sky-ink)", color: "#fff" }
        : { background: "var(--st-emerald)", color: "var(--st-on-emerald)" }
      : kind === "system"
        ? { background: "var(--st-amber-soft)", color: "var(--st-amber-ink)" }
        : { background: "var(--st-muted)", color: "var(--st-ink-2)" };

    return (
      <article
        key={item.id}
        className={`st-notif-card ${item.isRead ? "" : "unread"}`}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0, flex: "1 1 320px" }}>
          <span
            style={{
              width: 40,
              height: 40,
              borderRadius: 9999,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              ...iconBg,
            }}
            aria-hidden="true"
          >
            {kind === "org" ? (
              <Buildings size={20} weight="fill" />
            ) : kind === "network" ? (
              <UserPlus size={20} weight="fill" />
            ) : (
              <Crown size={20} weight="fill" />
            )}
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {!item.isRead && (
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 9999,
                    background: "var(--st-emerald)",
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                />
              )}
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--st-ink)" }}>
                {item.title}
              </h2>
              <span className={`st-pill ${badgeCls}`}>{badgeLabel}</span>
            </div>
            <p
              style={{
                margin: 0,
                fontSize: 14,
                lineHeight: 1.5,
                color: item.isRead ? "var(--st-ink-2)" : "var(--st-ink)",
              }}
            >
              {item.body}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, paddingTop: 2 }}>
              <span className="st-tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                {formatNotifTime(item.createdAt)}
              </span>
              {href && (
                <Link
                  href={href}
                  style={{ fontSize: 12, fontWeight: 700, color: "var(--st-emerald)", textDecoration: "none" }}
                >
                  Xem chi tiết →
                </Link>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {!item.isRead ? (
            <button
              type="button"
              className="st-btn st-btn-secondary"
              style={{ padding: "6px 12px", fontSize: 12 }}
              disabled={busy}
              onClick={() => void mark(item.id)}
            >
              <Check size={14} weight="bold" /> Đánh dấu đã đọc
            </button>
          ) : (
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
              Đã đọc
            </span>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="st-page">
      {/* Page Header */}
      <section
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <nav aria-label="Đường dẫn" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
            <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>
              Trang chủ
            </Link>{" "}
            / <span style={{ color: "var(--st-ink)" }}>Thông báo</span>
          </nav>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <h1 style={{ margin: 0, fontSize: 28, lineHeight: "34px", fontWeight: 700, color: "var(--st-ink)" }}>
              Thông báo
            </h1>
            {unreadCount > 0 && (
              <span className="st-pill st-pill-rose st-tabular">
                {formatDotNumber(unreadCount)} chưa đọc
              </span>
            )}
          </div>
          <p style={{ margin: 0, fontSize: 14, color: "var(--st-ink-2)" }}>
            Cập nhật về tiến trình tuyển dụng, phê duyệt tổ chức, lời mời kết nối và các gói dịch vụ của bạn.
          </p>
        </div>

        <button
          type="button"
          className="st-btn st-btn-secondary"
          disabled={!unreadCount || busy}
          onClick={() => void mark()}
        >
          <Checks size={17} style={{ color: "var(--st-emerald)" }} />
          Đánh dấu tất cả đã đọc
        </button>
      </section>

      {error && (
        <p role="alert" className="form-error" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {/* 12-Col Grid: 8 Cols Feed + 4 Cols Preferences Sidebar */}
      <section className="st-notif-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Status Tabs & Topic Filter */}
          <div className="st-notif-toolbar">
            <div role="tablist" aria-label="Lọc trạng thái thông báo" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  { id: "all", label: `Tất cả (${formatDotNumber(items.length)})` },
                  { id: "unread", label: `Chưa đọc (${formatDotNumber(unreadCount)})` },
                  { id: "read", label: `Đã đọc (${formatDotNumber(readCount)})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={
                    filter === tab.id ? "st-btn st-btn-primary st-tabular" : "st-btn st-btn-secondary st-tabular"
                  }
                  style={{ padding: "6px 14px", fontSize: 13 }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 9999,
                background: "var(--st-canvas)",
                border: "1px solid var(--st-line)",
              }}
            >
              <FunnelSimple size={15} style={{ color: "var(--st-ink-2)" }} />
              <label htmlFor="notif-topic-select" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                Chủ đề:
              </label>
              <select
                id="notif-topic-select"
                value={topic}
                onChange={(e) => setTopic(e.target.value as TopicKey)}
                style={{
                  border: 0,
                  background: "transparent",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--st-ink)",
                  outline: "none",
                }}
              >
                <option value="all">Tất cả chủ đề</option>
                <option value="org">Tổ chức &amp; Tuyển dụng</option>
                <option value="network">Kết nối</option>
                <option value="system">Hệ thống &amp; Gói Pro</option>
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="st-card" style={{ padding: 36, textAlign: "center" }}>
              <Bell size={34} style={{ color: "var(--st-ink-2)", marginBottom: 8 }} />
              <p style={{ margin: "0 0 6px", fontWeight: 700, color: "var(--st-ink)" }}>
                Chưa có thông báo nào phù hợp bộ lọc
              </p>
              <p style={{ margin: 0, fontSize: 13, color: "var(--st-ink-2)" }}>
                Khi có cập nhật về hồ sơ ứng tuyển, lời mời kết nối hoặc phê duyệt tổ chức, bạn sẽ thấy ngay tại đây.
              </p>
            </div>
          ) : (
            <>
              {todayItems.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--st-ink-2)", paddingLeft: 4 }}>
                    HÔM NAY
                  </span>
                  {todayItems.map(renderCard)}
                </div>
              )}

              {earlierItems.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: todayItems.length > 0 ? 6 : 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--st-ink-2)", paddingLeft: 4 }}>
                    TRƯỚC ĐÓ
                  </span>
                  {earlierItems.map(renderCard)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Sidebar: Persisted Preferences & Quick AI Studio Jump */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="st-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="st-kpi-icon emerald">
                <SlidersHorizontal size={18} />
              </span>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
                Tùy chọn nhận thông báo
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--st-ink-2)" }}>
              Chọn các loại cập nhật bạn muốn ưu tiên hiển thị và gửi qua email.
            </p>

            <div style={{ display: "flex", flexDirection: "column" }}>
              {(
                [
                  {
                    key: "applicationUpdates",
                    title: "Tiến trình ứng tuyển & CV",
                    sub: "Phản hồi từ nhà tuyển dụng",
                  },
                  {
                    key: "orgApprovals",
                    title: "Phê duyệt tổ chức & HR",
                    sub: "Yêu cầu xác thực doanh nghiệp",
                  },
                  {
                    key: "networkInvites",
                    title: "Lời mời kết nối mới",
                    sub: "Đồng nghiệp & chuyên gia",
                  },
                  {
                    key: "aiPracticeReminders",
                    title: "Nhắc luyện phỏng vấn AI",
                    sub: "Giữ chuỗi luyện tập mỗi ngày",
                  },
                  {
                    key: "emailDigest",
                    title: "Tổng hợp qua Email",
                    sub: "Gửi tóm tắt cập nhật quan trọng",
                  },
                ] as const
              ).map((row, idx) => (
                <label
                  key={row.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "11px 0",
                    borderTop: idx > 0 ? "1px solid var(--st-line)" : "none",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "var(--st-ink)" }}>
                      {row.title}
                    </span>
                    <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                      {row.sub}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs[row.key]}
                    onChange={() => void togglePref(row.key)}
                    style={{ width: 17, height: 17, accentColor: "var(--st-emerald)" }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="st-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--st-ink)" }}>
              Chuẩn bị cho buổi phỏng vấn?
            </h3>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--st-ink-2)" }}>
              Miu Công Sở luôn sẵn sàng giúp bạn ôn nhanh câu hỏi STAR và chấm điểm ngay.
            </p>
            <Link href="/ai-coach" className="st-btn st-btn-primary" style={{ width: "100%" }}>
              <Sparkle size={17} weight="fill" /> Mở khu Luyện AI
            </Link>
            <Link href="/network" className="st-btn st-btn-secondary" style={{ width: "100%" }}>
              <Users size={17} /> Xem mạng lưới kết nối
            </Link>
          </div>
        </aside>
      </section>

      {prefsSavedMsg && (
        <div role="status" aria-live="polite" className="st-floating-toast">
          <Check size={16} weight="bold" />
          <span>{prefsSavedMsg}</span>
        </div>
      )}
    </div>
  );
}
