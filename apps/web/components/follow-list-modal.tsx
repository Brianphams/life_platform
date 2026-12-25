"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ChatCircleText,
  MagnifyingGlass,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { UserStarBadge } from "./user-star-badge";

type FollowPersonItem = {
  id: string;
  username?: string | null;
  publicSlug?: string | null;
  fullName: string;
  headline?: string | null;
  location?: string | null;
  avatarUrl?: string | null;
  isVerified?: boolean;
  verificationStatus?: string;
  starTier?: string;
  isFollowing: boolean;
  followsViewer: boolean;
  isSelf: boolean;
  followedAt?: string | null;
};

type FollowListResponse = {
  ownerId: string;
  isOwner: boolean;
  tab: "followers" | "following";
  followerCount: number;
  followingCount: number;
  items: FollowPersonItem[];
};

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "ND"
  );
}

export function FollowListModal({
  open,
  userId,
  ownerName,
  initialTab,
  initialFollowerCount,
  initialFollowingCount,
  onClose,
  onCountsChange,
}: {
  open: boolean;
  userId: string;
  ownerName: string;
  initialTab: "followers" | "following";
  initialFollowerCount: number;
  initialFollowingCount: number;
  onClose: () => void;
  onCountsChange?: (counts: {
    followerCount: number;
    followingCount: number;
  }) => void;
}) {
  const [tab, setTab] = useState<"followers" | "following">(initialTab);
  const [items, setItems] = useState<FollowPersonItem[]>([]);
  const [followerCount, setFollowerCount] = useState(initialFollowerCount);
  const [followingCount, setFollowingCount] = useState(initialFollowingCount);
  const [isOwner, setIsOwner] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadedTab, setLoadedTab] = useState<string>("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const reqSeqRef = useRef(0);
  const onCountsChangeRef = useRef(onCountsChange);
  onCountsChangeRef.current = onCountsChange;

  const loadList = useCallback(
    async (activeTab: "followers" | "following") => {
      if (!userId) return;
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError("");
      try {
        const res = (await accountRequest(
          `social/users/${encodeURIComponent(userId)}/follows?tab=${activeTab}&limit=150`,
        )) as FollowListResponse;
        if (seq !== reqSeqRef.current) return;
        setItems(Array.isArray(res.items) ? res.items : []);
        setFollowerCount(Number(res.followerCount || 0));
        setFollowingCount(Number(res.followingCount || 0));
        setIsOwner(Boolean(res.isOwner));
        setLoadedTab(activeTab);
        onCountsChangeRef.current?.({
          followerCount: Number(res.followerCount || 0),
          followingCount: Number(res.followingCount || 0),
        });
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : "Chưa tải được danh sách theo dõi.",
        );
        setLoadedTab(activeTab);
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (!open) return;
    void loadList(tab);
  }, [open, tab, loadList]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.username || "").toLowerCase().includes(q) ||
        (p.headline || "").toLowerCase().includes(q),
    );
  }, [items, query]);

  async function toggleFollow(person: FollowPersonItem) {
    setBusyId(person.id);
    setError("");
    try {
      const res = await accountRequest(
        `social/users/${encodeURIComponent(person.id)}/follow`,
        person.isFollowing ? "DELETE" : "POST",
      );
      const nextFollowing = Boolean(res.following);
      setItems((prev) =>
        prev.map((item) =>
          item.id === person.id
            ? { ...item, isFollowing: nextFollowing }
            : item,
        ),
      );
      if (isOwner) {
        const delta = nextFollowing ? 1 : -1;
        setFollowingCount((c) => {
          const next = Math.max(0, c + delta);
          onCountsChange?.({ followerCount, followingCount: next });
          return next;
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái theo dõi.",
      );
    } finally {
      setBusyId("");
    }
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="flm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Danh sách theo dõi của ${ownerName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flm-modal"
        data-loaded-tab={loading ? "loading" : loadedTab}
      >
        <div className="rpt-drag-handle" aria-hidden="true">
          <span />
        </div>
        <header className="flm-head">
          <div>
            <h3>{ownerName}</h3>
            <p>Quản lý và xem kết nối theo dõi</p>
          </div>
          <button
            type="button"
            className="flm-close-btn"
            aria-label="Đóng danh sách"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="flm-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "followers"}
            className={`flm-tab ${tab === "followers" ? "is-active" : ""}`}
            onClick={() => setTab("followers")}
          >
            <span>Người theo dõi</span>
            <span className="flm-tab-badge">
              {formatDotNumber(followerCount)}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "following"}
            className={`flm-tab ${tab === "following" ? "is-active" : ""}`}
            onClick={() => setTab("following")}
          >
            <span>Đang theo dõi</span>
            <span className="flm-tab-badge">
              {formatDotNumber(followingCount)}
            </span>
          </button>
        </div>

        <div className="flm-search-box">
          <MagnifyingGlass size={16} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên, @handle hoặc chức danh…"
          />
        </div>

        {error && (
          <p className="form-error" style={{ margin: "0 16px 8px" }} role="alert">
            {error}
          </p>
        )}

        <div className="flm-list">
          {loading ? (
            <div className="flm-empty">Đang tải danh sách…</div>
          ) : filtered.length === 0 ? (
            <div className="flm-empty">
              <Users size={28} weight="duotone" />
              <p>
                {query.trim()
                  ? `Không tìm thấy ai khớp với “${query.trim()}”.`
                  : tab === "followers"
                    ? "Chưa có người theo dõi nào."
                    : "Chưa theo dõi thành viên nào."}
              </p>
            </div>
          ) : (
            filtered.map((person) => {
              const slug = person.username || person.publicSlug || person.id;
              return (
                <div className="flm-row" key={person.id}>
                  <Link
                    href={`/u/${encodeURIComponent(slug)}`}
                    className="flm-avatar-link"
                    onClick={onClose}
                  >
                    <div className="flm-avatar">
                      {person.avatarUrl ? (
                        <img src={person.avatarUrl} alt={person.fullName} />
                      ) : (
                        <span>{getInitials(person.fullName)}</span>
                      )}
                    </div>
                  </Link>

                  <div className="flm-info">
                    <div className="flm-name-line">
                      <Link
                        href={`/u/${encodeURIComponent(slug)}`}
                        className="flm-name"
                        onClick={onClose}
                      >
                        {person.fullName}
                      </Link>
                      <UserStarBadge
                        starTier={person.starTier}
                        verificationStatus={person.verificationStatus}
                        isVerified={person.isVerified}
                        size={15}
                      />
                    </div>
                    <div className="flm-sub-line">
                      {person.username && <span>@{person.username}</span>}
                      {person.headline && (
                        <>
                          {person.username && <span>·</span>}
                          <span>{person.headline}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {!person.isSelf && (
                    <div className="flm-actions">
                      <button
                        type="button"
                        className={`btn btn-sm ${person.isFollowing ? "btn-outline" : "btn-primary"}`}
                        disabled={busyId === person.id}
                        onClick={() => void toggleFollow(person)}
                      >
                        {person.isFollowing ? (
                          <>
                            <UserCheck size={14} weight="bold" />
                            <span>Đang theo dõi</span>
                          </>
                        ) : (
                          <>
                            <UserPlus size={14} weight="bold" />
                            <span>
                              {person.followsViewer ? "Theo dõi lại" : "Theo dõi"}
                            </span>
                          </>
                        )}
                      </button>
                      <Link
                        href={`/messages?to=${encodeURIComponent(person.id)}`}
                        className="fb-search-icon-btn"
                        title={`Nhắn tin cho ${person.fullName}`}
                        aria-label={`Nhắn tin cho ${person.fullName}`}
                        onClick={onClose}
                      >
                        <ChatCircleText size={16} />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
