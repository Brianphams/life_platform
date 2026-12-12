"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Users,
  UserPlus,
  ChatCircle,
  MagnifyingGlass,
  ShieldCheck,
  ArrowUpRight,
  X,
  Sparkle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { UserStarBadge } from "./user-star-badge";

type Person = {
  id: string;
  username?: string | null;
  isVerified?: boolean;
  verificationStatus?: string | null;
  starTier?: string | null;
  profile?: {
    publicSlug?: string;
    fullName?: string;
    headline?: string;
    location?: string;
    avatarUrl?: string;
  } | null;
  mutualCount?: number;
  recommendationScore?: number;
  reasonLabel?: string;
};
type Connection = {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: string;
  requester: Person;
  addressee: Person;
};
const name = (p: Person) => p.profile?.fullName || "Thành viên Life";
const handleOf = (p: Person) => p.username || p.profile?.publicSlug || null;
const profileHref = (p: Person) =>
  `/u/${encodeURIComponent(handleOf(p) || p.id)}`;
const initials = (p: Person) =>
  name(p)
    .split(" ")
    .slice(-2)
    .map((v) => v[0])
    .join("");

export function Network() {
  const [connections, setConnections] = useState<Connection[]>([]),
    [suggestions, setSuggestions] = useState<Person[]>([]),
    [userId, setUserId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [tab, setTab] = useState("suggestions"),
    [notice, setNotice] = useState("");

  async function load() {
    const [rows, people, me] = await Promise.all([
      accountRequest("social/connections"),
      accountRequest("social/connections/suggestions"),
      accountRequest("auth/me"),
    ]);
    setConnections(Array.isArray(rows) ? rows : []);
    setSuggestions(Array.isArray(people) ? people : []);
    setUserId(me.id);
  }

  useEffect(() => {
    load()
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Không tải được mạng lưới."),
      )
      .finally(() => setLoading(false));
  }, []);

  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await accountRequest(path, method, body);
      setNotice("Đã cập nhật kết nối.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được kết nối.");
    } finally {
      setBusy(false);
    }
  }

  async function dismissSuggestion(targetId: string) {
    setSuggestions((prev) => prev.filter((item) => item.id !== targetId));
    try {
      await accountRequest(
        `social/connections/suggestions/${targetId}/dismiss`,
        "POST",
      );
    } catch {
      // ignore
    }
  }

  async function message(id: string) {
    setBusy(true);
    try {
      const c = await accountRequest("messages/conversations", "POST", {
        participantIds: [id],
      });
      window.location.assign(
        "/messages?conversationId=" + encodeURIComponent(c.id),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được tin nhắn.");
    } finally {
      setBusy(false);
    }
  }

  const accepted = connections.filter((c) => c.status === "ACCEPTED"),
    pending = connections.filter(
      (c) => c.status === "PENDING" && c.addresseeId === userId,
    ),
    sent = connections.filter(
      (c) => c.status === "PENDING" && c.requesterId === userId,
    );
  const matches = (p: Person) =>
    `${name(p)} @${handleOf(p) || ""} ${p.profile?.headline || ""} ${p.profile?.location || ""}`
      .toLocaleLowerCase("vi")
      .includes(query.toLocaleLowerCase("vi"));

  return (
    <div className="portal-container">
      <div className="portal-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Mạng lưới</span>
      </div>
      <header className="portal-header">
        <div className="portal-title-row">
          <div>
            <h1 className="portal-title">Mạng lưới</h1>
            <p className="portal-desc">
              Kết nối với đồng nghiệp và những người cùng lĩnh vực chuyên môn.
            </p>
          </div>
          <Link className="btn btn-outline" href="/profile">
            <Users size={18} /> Hồ sơ của tôi
          </Link>
        </div>
      </header>
      {error && (
        <div className="form-error" role="alert">
          {error}{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              void load().catch((e) => setError(e.message));
            }}
          >
            Thử lại
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="portal-kpi-grid">
        {[
          ["Kết nối", accepted.length],
          ["Lời mời nhận được", pending.length],
          ["Lời mời đã gửi", sent.length],
          ["Gợi ý thông minh", suggestions.length],
        ].map(([label, value]) => (
          <div className="portal-kpi-card" key={label}>
            <div className="kpi-header">
              {label}
              <Users size={19} />
            </div>
            <div className="kpi-val">{loading ? "…" : formatDotNumber(value)}</div>
          </div>
        ))}
      </div>
      <div className="tf-network-layout">
        <div>
          <section className="network-section">
            <div className="network-section-head">
              <h2 className="network-section-title">Lời mời kết nối</h2>
              <span>{pending.length}</span>
            </div>
            {loading ? (
              <p role="status">Đang tải mạng lưới…</p>
            ) : pending.length ? (
              pending.map((c) => (
                <article className="invitation-card" key={c.id}>
                  <div className="person-profile-row">
                    <div className="avatar-wrap">{initials(c.requester)}</div>
                    <div className="person-details">
                      <h3>
                        <Link href={profileHref(c.requester)}>
                          {name(c.requester)}
                        </Link>
                        {handleOf(c.requester) && (
                          <span className="inline-handle">
                            {" "}
                            @{handleOf(c.requester)}
                          </span>
                        )}
                      </h3>
                      <p>{c.requester.profile?.headline}</p>
                    </div>
                  </div>
                  <div className="invitation-actions">
                    <button
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          `social/connections/${c.id}/status`,
                          "PATCH",
                          { status: "ACCEPTED" },
                        )
                      }
                    >
                      Chấp nhận
                    </button>
                    <button
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() =>
                        void mutate(`social/connections/${c.id}`, "DELETE")
                      }
                    >
                      Bỏ qua
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="tf-empty">
                <h3>Bạn đã xem hết lời mời</h3>
                <p>Các lời mời kết nối mới sẽ xuất hiện tại đây.</p>
              </div>
            )}
          </section>
          <section className="network-section">
            <div className="portal-island-bar">
              <div className="island-search-input">
                <MagnifyingGlass size={19} />
                <input
                  aria-label="Tìm trong mạng lưới"
                  placeholder="Tìm theo tên, tên người dùng hoặc địa điểm…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="saved-tabs-row" aria-label="Nhóm kết nối">
              {[
                ["suggestions", "Gợi ý"],
                ["connected", "Đã kết nối"],
                ["sent", "Đã gửi"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={`saved-tab-btn ${tab === value ? "active" : ""}`}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === "suggestions" ? (
              <div className="suggestions-grid">
                {suggestions.filter(matches).map((p) => (
                  <article className="suggestion-card" key={p.id}>
                    <div className="card-cover">
                      <button
                        type="button"
                        className="suggestion-dismiss-btn"
                        aria-label={`Ẩn gợi ý ${name(p)}`}
                        title="Ẩn gợi ý này"
                        onClick={() => void dismissSuggestion(p.id)}
                      >
                        <X size={14} weight="bold" />
                      </button>
                    </div>
                    <div className="card-body">
                      <div className="card-avatar-float">
                        {p.profile?.avatarUrl ? (
                          <img
                            src={p.profile.avatarUrl}
                            alt=""
                            style={{
                              width: "100%",
                              height: "100%",
                              borderRadius: "50%",
                              objectFit: "cover",
                            }}
                          />
                        ) : (
                          initials(p)
                        )}
                      </div>
                      <h3 className="card-name" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                        <Link href={profileHref(p)}>{name(p)}</Link>
                        <UserStarBadge
                          starTier={p.starTier}
                          verificationStatus={p.verificationStatus}
                          isVerified={p.isVerified}
                          size={14}
                        />
                      </h3>
                      {handleOf(p) && (
                        <span className="card-handle">@{handleOf(p)}</span>
                      )}
                      <p className="card-role">
                        {p.profile?.headline || "Thành viên Life"}
                      </p>
                      <p className="card-mutual">
                        <Sparkle size={13} weight="fill" />{" "}
                        {p.reasonLabel ||
                          p.profile?.location ||
                          "Gợi ý mở rộng mạng lưới"}
                      </p>
                      <button
                        className="card-connect-btn"
                        disabled={
                          busy || sent.some((c) => c.addresseeId === p.id)
                        }
                        onClick={() =>
                          void mutate("social/connections", "POST", {
                            addresseeId: p.id,
                          })
                        }
                      >
                        <UserPlus size={18} />{" "}
                        {sent.some((c) => c.addresseeId === p.id)
                          ? "Đã gửi lời mời"
                          : "Kết nối"}
                      </button>
                    </div>
                  </article>
                ))}
                {!loading && !suggestions.filter(matches).length && (
                  <div className="tf-empty">
                    <h3>Chưa có gợi ý phù hợp</h3>
                    <p>
                      Thêm kinh nghiệm và kỹ năng để thuật toán gợi ý đồng
                      nghiệp chính xác hơn.
                    </p>
                    <Link href="/profile">Cập nhật hồ sơ</Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="invitation-list">
                {(tab === "sent" ? sent : accepted)
                  .filter((c) =>
                    matches(
                      c.requesterId === userId ? c.addressee : c.requester,
                    ),
                  )
                  .map((c) => {
                    const p =
                      c.requesterId === userId ? c.addressee : c.requester;
                    return (
                      <article className="invitation-card" key={c.id}>
                        <div className="person-profile-row">
                          <div className="avatar-wrap">{initials(p)}</div>
                          <div className="person-details">
                            <h3>
                              <Link href={profileHref(p)}>{name(p)}</Link>
                              {handleOf(p) && (
                                <span className="inline-handle">
                                  {" "}
                                  @{handleOf(p)}
                                </span>
                              )}
                            </h3>
                            <p>{p.profile?.headline}</p>
                          </div>
                        </div>
                        <div className="invitation-actions">
                          {tab === "connected" && (
                            <button
                              className="btn btn-primary"
                              disabled={busy}
                              onClick={() => void message(p.id)}
                            >
                              <ChatCircle size={18} /> Nhắn tin
                            </button>
                          )}
                          <button
                            className="btn btn-outline"
                            disabled={busy}
                            onClick={() =>
                              void mutate(
                                `social/connections/${c.id}`,
                                "DELETE",
                              )
                            }
                          >
                            {tab === "sent" ? "Thu hồi lời mời" : "Hủy kết nối"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                {!(tab === "sent" ? sent : accepted).length && (
                  <div className="tf-empty">
                    {tab === "sent"
                      ? "Bạn chưa gửi lời mời kết nối."
                      : "Kết nối đầu tiên sẽ xuất hiện tại đây."}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
        <aside className="tf-network-aside">
          <section className="panel">
            <UserPlus size={25} color="var(--accent)" />
            <h2>Một hồ sơ, nhiều cơ hội</h2>
            <p>
              Kinh nghiệm, dự án và kỹ năng giúp người cùng chuyên môn dễ dàng
              kết nối với bạn.
            </p>
            <Link href="/career-growth">
              Lộ trình kỹ năng & Edu <ArrowUpRight size={16} />
            </Link>
          </section>
          <section className="panel">
            <ShieldCheck size={25} color="var(--accent)" />
            <h2>Kết nối theo cách của bạn</h2>
            <p>Chọn ai có thể xem hồ sơ, bài viết và gửi tin nhắn cho bạn.</p>
            <Link href="/settings/privacy">Cài đặt quyền riêng tư</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
