"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { uploadImage } from "../lib/media";
import { ActionMenu, useIsMobileViewport } from "./mobile-action-sheet";
import { PostMedia } from "./post-media";
import { ReportDialog, type ReportTargetType } from "./report-dialog";
import { UserStarBadge } from "./user-star-badge";
import {
  Crown,
  DotsThree,
  EyeSlash,
  Flag,
  Image as ImageIcon,
  LinkSimple,
  PaperPlaneTilt,
  Sparkle,
  Trash,
  X,
} from "@phosphor-icons/react";

type Comment = {
  id: string;
  content: string;
  authorId?: string;
  author?: {
    id?: string;
    username?: string | null;
    profile?: { fullName?: string } | null;
  };
};

type Post = {
  id: string;
  content: string;
  visibility: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  feedScore?: number;
  isSponsored?: boolean;
  isVipAd?: boolean;
  adTier?: "VIP" | "SPONSORED";
  adPinned?: boolean;
  adHotScore?: number;
  adCampaignId?: string | null;
  userReaction?: string | null;
  company?: { id: string; name: string } | null;
  author?: {
    id: string;
    username?: string | null;
    isVerified?: boolean;
    verificationStatus?: string | null;
    starTier?: string | null;
    profile?: {
      fullName?: string;
      headline?: string;
      avatarUrl?: string;
      publicSlug?: string;
    } | null;
  };
  comments: Comment[];
  tags?: string[];
  mediaUrls?: string[];
};
type OwnProfile = {
  fullName: string;
  publicSlug?: string | null;
  headline?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
};
type ConnectionPeer = {
  id: string;
  fullName: string;
  username?: string | null;
};
type AudienceList = {
  id: string;
  name: string;
  memberCount: number;
};
type MyCompany = {
  companyId: string;
  companyName: string;
  role: string;
};

const VISIBILITY_LABELS: Record<string, string> = {
  PUBLIC: "🌐 Công khai",
  CONNECTIONS: "👥 Người kết nối",
  CONNECTIONS_EXCEPT: "🙈 Kết nối (trừ một số người)",
  SPECIFIC_USERS: "🎯 Người được chỉ định",
  CUSTOM_LIST: "⭐ Danh sách thân thiết",
  COMPANY_INTERNAL: "🏢 Nội bộ công ty",
  PRIVATE: "🔒 Chỉ mình tôi",
};

const QUICK_TAGS = [
  "#tuyendung",
  "#react",
  "#golang",
  "#devcareers",
  "#cloud",
];

function isLongPostContent(text?: string) {
  if (!text) return false;
  return text.length > 340 || text.split("\n").length > 6;
}

export function Feed() {
  const isMobile = useIsMobileViewport(768);
  const [posts, setPosts] = useState<Post[]>([]);
  const [content, setContent] = useState("");
  const [visibility, setVisibility] = useState("PUBLIC");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedListId, setSelectedListId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [audienceLists, setAudienceLists] = useState<AudienceList[]>([]);
  const [newListName, setNewListName] = useState("");
  const [peers, setPeers] = useState<ConnectionPeer[]>([]);
  const [myCompanies, setMyCompanies] = useState<MyCompany[]>([]);
  const [ownHandle, setOwnHandle] = useState("");
  const [ownUserId, setOwnUserId] = useState("");
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null,
  );
  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    preview: string;
  } | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<
    Record<string, boolean>
  >({});
  const [expandedBodies, setExpandedBodies] = useState<Record<string, boolean>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [feedFilter, setFeedFilter] = useState<"top" | "recent">("top");
  const [ownProfile, setOwnProfile] = useState<OwnProfile | null>(null);
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  }

  const load = useCallback(
    async (mode: "top" | "recent" = feedFilter) => {
      const data = await accountRequest(`feed?limit=30&mode=${mode}`);
      if (!Array.isArray(data)) throw new Error("Dữ liệu bảng tin không hợp lệ.");
      setPosts(data);
      return data as Post[];
    },
    [feedFilter],
  );

  useEffect(() => {
    void load(feedFilter).catch((cause) =>
      setError(
        cause instanceof Error ? cause.message : "Không tải được bảng tin.",
      ),
    );
  }, [load, feedFilter]);

  // Close desktop post menu on click outside or Escape
  useEffect(() => {
    if (!openMenuPostId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".mas-backdrop")) return;
      if (!target?.closest("[data-feed-post-menu]")) {
        setOpenMenuPostId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuPostId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuPostId]);

  // Lock body scroll when mobile composer or delete sheet is open
  useEffect(() => {
    if (
      typeof document === "undefined" ||
      (!confirmDeletePostId && !(isComposerOpen && isMobile))
    ) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmDeletePostId(null);
        if (isComposerOpen && isMobile) setIsComposerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [confirmDeletePostId, isComposerOpen, isMobile]);

  useEffect(() => {
    let mounted = true;
    void fetch("/api/v1/users/me/profile", { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        setOwnProfile(data.profile || null);
        setOwnHandle(data.user?.username || data.profile?.publicSlug || "");
      })
      .catch(() => {});
    void fetch("/api/v1/auth/me", { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((me) => {
        if (!mounted || !me) return;
        if (me.id) setOwnUserId(String(me.id));
        if (Array.isArray(me.companies)) setMyCompanies(me.companies);
        void accountRequest("social/connections")
          .then((rows) => {
            if (!mounted || !Array.isArray(rows)) return;
            const list: ConnectionPeer[] = rows
              .filter((r: Record<string, unknown>) => r.status === "ACCEPTED")
              .map((r: Record<string, any>) => {
                const peer =
                  r.requesterId === me.id ? r.addressee : r.requester;
                return {
                  id: String(peer?.id || ""),
                  fullName:
                    peer?.profile?.fullName || peer?.username || "Thành viên",
                  username: peer?.username || peer?.profile?.publicSlug || null,
                };
              })
              .filter((p: ConnectionPeer) => Boolean(p.id));
            setPeers(list);
          })
          .catch(() => {});
        void accountRequest("social/audience-lists")
          .then((lists) => {
            if (mounted && Array.isArray(lists)) setAudienceLists(lists);
          })
          .catch(() => {});
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  async function createQuickAudienceList() {
    if (!newListName.trim() || selectedUserIds.length === 0) return;
    setBusy(true);
    try {
      const created = await accountRequest("social/audience-lists", "POST", {
        name: newListName.trim(),
        memberIds: selectedUserIds,
      });
      const nextLists = await accountRequest("social/audience-lists");
      if (Array.isArray(nextLists)) setAudienceLists(nextLists);
      setSelectedListId(created.id);
      setNewListName("");
      showToast(
        `Đã lưu danh sách "${created.name}" (${selectedUserIds.length} thành viên).`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được danh sách.");
    } finally {
      setBusy(false);
    }
  }

  async function submitPost(event?: React.FormEvent) {
    if (event) event.preventDefault();
    if (!content.trim() && !mediaUrls.length) return;
    setBusy(true);
    setError("");
    try {
      const created = (await accountRequest("social/posts", "POST", {
        content: content.trim(),
        visibility,
        mediaUrls,
        targetUserIds: ["SPECIFIC_USERS", "CONNECTIONS_EXCEPT"].includes(
          visibility,
        )
          ? selectedUserIds
          : undefined,
        audienceListId:
          visibility === "CUSTOM_LIST" ? selectedListId : undefined,
        companyId:
          visibility === "COMPANY_INTERNAL" && selectedCompanyId
            ? selectedCompanyId
            : undefined,
      })) as Post & { moderationNotice?: string | null };
      if (!created?.id) throw new Error("Máy chủ chưa xác nhận bài viết.");
      if (created.moderationNotice) {
        setContent("");
        setMediaUrls([]);
        setSelectedUserIds([]);
        setIsComposerOpen(false);
        showToast(created.moderationNotice);
        return;
      }
      setPosts((current) => [
        created,
        ...current.filter((post) => post.id !== created.id),
      ]);
      setContent("");
      setMediaUrls([]);
      setSelectedUserIds([]);
      setIsComposerOpen(false);
      try {
        const refreshed = await load();
        if (!refreshed.some((post) => post.id === created.id))
          setPosts((current) => [
            created,
            ...current.filter((post) => post.id !== created.id),
          ]);
        showToast("Bài viết đã được đăng và phân phối trên bảng tin.");
      } catch {
        setError(
          "Bài đã được lưu, nhưng bảng tin chưa tải lại. Bài vẫn hiển thị ở đây; hãy thử làm mới trang sau.",
        );
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Chưa đăng được bài viết. Nội dung vẫn được giữ lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addImages(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files);
    if (selected.length + mediaUrls.length > 10) {
      setError("Mỗi bài viết nhận tối đa 10 ảnh.");
      return;
    }
    setIsComposerOpen(true);
    setUploadingImages(true);
    setError("");
    try {
      for (const file of selected) {
        const url = await uploadImage(file);
        setMediaUrls((current) => [...current, url]);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể tải ảnh lên.",
      );
    } finally {
      setUploadingImages(false);
      if (imageInput.current) imageInput.current.value = "";
    }
  }

  function removeDraftImage(url: string) {
    setMediaUrls((items) => items.filter((item) => item !== url));
    if (url.startsWith("/api/v1/files/media/"))
      void accountRequest(
        `files/media/${url.split("/").at(-1)}`,
        "DELETE",
      ).catch(() => {});
  }

  async function react(post: Post) {
    setBusy(true);
    setError("");
    const isLiked = post.userReaction === "LIKE";
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === post.id) {
          return {
            ...p,
            userReaction: isLiked ? null : "LIKE",
            likeCount: isLiked ? Math.max(0, p.likeCount - 1) : p.likeCount + 1,
          };
        }
        return p;
      }),
    );
    try {
      await accountRequest(`social/posts/${post.id}/reactions`, "POST", {
        reactionType: "LIKE",
      });
    } catch (e) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
      setError(e instanceof Error ? e.message : "Chưa cập nhật được cảm xúc.");
    } finally {
      setBusy(false);
    }
  }

  async function comment(event: React.FormEvent<HTMLFormElement>, post: Post) {
    event.preventDefault();
    const value = comments[post.id]?.trim();
    if (!value) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(`social/posts/${post.id}/comments`, "POST", {
        content: value,
      });
      setComments((old) => ({ ...old, [post.id]: "" }));
      await load();
      showToast("Đã gửi bình luận!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa gửi được bình luận.");
    } finally {
      setBusy(false);
    }
  }

  async function handleShare(post: Post, forceCopy = false) {
    const shareUrl = `${window.location.origin}/feed#${post.id}`;
    const authorName =
      post.author?.profile?.fullName || "Thành viên HMB Life";
    if (
      !forceCopy &&
      isMobile &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: `Bài viết của ${authorName} trên HMB Life`,
          text: (post.content || "").slice(0, 140),
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Đã sao chép liên kết bài viết.");
    } catch {
      setError(
        "Không thể sao chép liên kết. Hãy kiểm tra quyền truy cập bộ nhớ tạm.",
      );
    }
  }

  async function handleHidePost(postId: string) {
    setOpenMenuPostId(null);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await accountRequest(`social/posts/${postId}/engagement`, "POST", {
        eventType: "HIDE",
      });
      showToast("Đã ẩn bài viết khỏi bảng tin của bạn.");
    } catch {
      // ignore
    }
  }

  async function handleDeletePost(postId: string) {
    setOpenMenuPostId(null);
    setConfirmDeletePostId(null);
    setBusy(true);
    try {
      await accountRequest(`social/posts/${postId}`, "DELETE");
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast("Đã xóa bài viết.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa xóa được bài viết.");
    } finally {
      setBusy(false);
    }
  }

  function toggleComments(postId: string) {
    setExpandedComments((prev) => ({
      ...prev,
      [postId]: !prev[postId],
    }));
  }

  const getInitials = (name?: string) => {
    if (!name) return "ND";
    const parts = name.trim().split(" ");
    if (parts.length >= 2)
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return name.substring(0, 2).toUpperCase();
  };

  const canPublish =
    !busy && !uploadingImages && Boolean(content.trim() || mediaUrls.length);

  const composerAudienceAndBody = (
    <>
      <div className="composer-author-row">
        <div className="composer-avatar-sm">
          {ownProfile?.avatarUrl ? (
            <img
              className="feed-inline-avatar"
              src={ownProfile.avatarUrl}
              alt=""
            />
          ) : (
            getInitials(ownProfile?.fullName)
          )}
        </div>
        <div className="composer-author-meta">
          <strong>{ownProfile?.fullName || "Hồ sơ của bạn"}</strong>
          <select
            aria-label="Quyền xem bài viết"
            className="composer-visibility-select"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="PUBLIC">🌐 Mọi người (Công khai)</option>
            <option value="CONNECTIONS">👥 Người kết nối</option>
            <option value="CONNECTIONS_EXCEPT">
              🙈 Người kết nối ngoại trừ...
            </option>
            <option value="SPECIFIC_USERS">🎯 Chỉ người được chỉ định</option>
            <option value="CUSTOM_LIST">
              ⭐ Danh sách thân thiết (Close Friends)
            </option>
            {myCompanies.length > 0 && (
              <option value="COMPANY_INTERNAL">
                🏢 Chỉ thành viên trong công ty
              </option>
            )}
            <option value="PRIVATE">🔒 Chỉ mình tôi</option>
          </select>
        </div>
      </div>

      {(visibility === "SPECIFIC_USERS" ||
        visibility === "CONNECTIONS_EXCEPT" ||
        visibility === "CUSTOM_LIST") && (
        <div className="audience-picker-box">
          {visibility === "CUSTOM_LIST" && (
            <div style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Chọn danh sách thân thiết:
              </label>
              <select
                value={selectedListId}
                onChange={(e) => setSelectedListId(e.target.value)}
                className="input-field"
                style={{ marginTop: 4, fontSize: 13 }}
              >
                <option value="">-- Chọn danh sách --</option>
                {audienceLists.map((l) => (
                  <option key={l.id} value={l.id}>
                    ⭐ {l.name} ({l.memberCount} người)
                  </option>
                ))}
              </select>
            </div>
          )}
          <p style={{ fontSize: 12, fontWeight: 600, margin: "0 0 6px" }}>
            {visibility === "CONNECTIONS_EXCEPT"
              ? "Chọn những người KHÔNG được thấy bài viết này:"
              : visibility === "SPECIFIC_USERS"
                ? "Chọn những người ĐƯỢC chỉ định xem bài viết:"
                : "Hoặc chọn người bên dưới để tạo nhanh danh sách mới:"}
          </p>
          {peers.length > 0 ? (
            <div className="audience-peer-chips">
              {peers.map((peer) => {
                const checked = selectedUserIds.includes(peer.id);
                return (
                  <button
                    key={peer.id}
                    type="button"
                    className={`audience-chip ${checked ? "selected" : ""}`}
                    onClick={() =>
                      setSelectedUserIds((curr) =>
                        curr.includes(peer.id)
                          ? curr.filter((x) => x !== peer.id)
                          : [...curr, peer.id],
                      )
                    }
                  >
                    {checked ? "✓ " : "+ "}
                    {peer.fullName}
                    {peer.username ? ` (@${peer.username})` : ""}
                  </button>
                );
              })}
            </div>
          ) : (
            <small style={{ color: "var(--muted)" }}>
              Hãy kết nối với bạn bè trong mục Mạng lưới để chọn danh sách người
              xem cụ thể.
            </small>
          )}
          {visibility === "CUSTOM_LIST" && selectedUserIds.length > 0 && (
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <input
                className="input-field"
                placeholder="Tên danh sách mới (VD: Anh em Tech Lead)"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                style={{ fontSize: 13 }}
              />
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || !newListName.trim()}
                onClick={() => void createQuickAudienceList()}
              >
                Lưu danh sách
              </button>
            </div>
          )}
        </div>
      )}

      {visibility === "COMPANY_INTERNAL" && myCompanies.length > 0 && (
        <div className="audience-picker-box">
          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Chọn công ty hiển thị nội bộ:
          </label>
          <select
            className="input-field"
            value={selectedCompanyId}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            style={{ marginTop: 4, fontSize: 13 }}
          >
            <option value="">-- Chọn công ty của bạn --</option>
            {myCompanies.map((c) => (
              <option key={c.companyId} value={c.companyId}>
                🏢 {c.companyName} ({c.role})
              </option>
            ))}
          </select>
        </div>
      )}

      <textarea
        rows={isMobile ? 6 : 5}
        className="input-field composer-textarea"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Bạn đang muốn chia sẻ điều gì về công nghệ, bài học hoặc cơ hội tuyển dụng?"
        autoFocus
      />

      {mediaUrls.length > 0 && (
        <div className="composer-media-preview">
          {mediaUrls.map((url) => (
            <div key={url} className="composer-media-item">
              <img src={url} alt="Ảnh chuẩn bị đăng" />
              <button
                type="button"
                onClick={() => removeDraftImage(url)}
                aria-label="Bỏ ảnh khỏi bài viết"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="composer-tags-row">
        {QUICK_TAGS.map((tag) => (
          <button
            key={tag}
            type="button"
            className="composer-tag-btn"
            onClick={() => setContent((c) => (c ? `${c} ${tag}` : tag))}
          >
            {tag}
          </button>
        ))}
      </div>
    </>
  );

  return (
    <div className="portal-container feed-portal-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="portal-toast" role="status">
          <svg
            width="18"
            height="18"
            fill="none"
            stroke="#34d399"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
              d="M5 13l4 4L19 7"
            />
          </svg>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header (Desktop full hero; compactly hidden on mobile so posts start immediately like Facebook/Instagram) */}
      <div className="portal-header feed-portal-header">
        <nav className="portal-breadcrumb" aria-label="Đường dẫn">
          <Link href="/" className="hover:text-brand-600 transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <span style={{ color: "var(--ink)", fontWeight: 600 }}>
            Bảng tin cộng đồng IT
          </span>
        </nav>
        <div className="portal-title-row">
          <div>
            <p
              className="eyebrow"
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--brand-600)",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                margin: "0 0 4px 0",
              }}
            >
              CỘNG ĐỒNG LIFE
            </p>
            <h1 className="portal-title">Bảng tin nghề nghiệp</h1>
            <p className="portal-desc">
              Chia sẻ điều bạn đang học, xây dựng, kiến thức chuyên môn và cơ
              hội nghề nghiệp trong cộng đồng công nghệ.
            </p>
          </div>
          <div className="portal-actions">
            <Link href="/network" className="btn btn-outline">
              Mở rộng mạng lưới
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div className="form-error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      {/* LinkedIn 3-Column Layout */}
      <div className="feed-three-col-layout">
        {/* Left Column: User Profile Card & Navigation */}
        <aside>
          <div className="feed-user-card">
            <div className="feed-user-cover">
              {ownProfile?.coverUrl && (
                <img src={ownProfile.coverUrl} alt="" />
              )}
            </div>
            <div className="feed-user-info">
              <div className="feed-user-avatar">
                {ownProfile?.avatarUrl ? (
                  <img src={ownProfile.avatarUrl} alt="" />
                ) : (
                  getInitials(ownProfile?.fullName)
                )}
              </div>
              <h3>{ownProfile?.fullName || "Hồ sơ của bạn"}</h3>
              {ownHandle && (
                <span
                  className="inline-handle"
                  style={{ display: "block", marginBottom: 4 }}
                >
                  @{ownHandle}
                </span>
              )}
              <p>
                {ownProfile?.headline ||
                  "Giới thiệu kinh nghiệm và kỹ năng của bạn."}
              </p>
              <nav className="feed-user-stats" aria-label="Sự nghiệp của bạn">
                <Link className="feed-stat-row" href="/profile">
                  Chỉnh sửa hồ sơ <span className="feed-stat-num">→</span>
                </Link>
                <Link className="feed-stat-row" href="/network">
                  Kết nối của bạn <span className="feed-stat-num">→</span>
                </Link>
                <Link className="feed-stat-row" href="/workspace">
                  Không gian Doanh nghiệp{" "}
                  <span className="feed-stat-num">→</span>
                </Link>
                {!myCompanies.some(
                  (c) => String(c.role || "").toUpperCase() === "OWNER",
                ) && (
                  <Link className="feed-stat-row" href="/saved-jobs">
                    Việc làm quan tâm <span className="feed-stat-num">→</span>
                  </Link>
                )}
              </nav>
            </div>
          </div>
          <section className="panel" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 14 }}>Tìm cơ hội theo kỹ năng</h3>
            <nav className="tf-topic-links" aria-label="Chủ đề nghề nghiệp">
              <Link href="/jobs?q=React">React &amp; Next.js</Link>
              <Link href="/jobs?q=AI">AI &amp; Machine Learning</Link>
              <Link href="/jobs?q=DevOps">Cloud &amp; DevOps</Link>
            </nav>
          </section>
        </aside>

        {/* Center Column: Feed Composer + Filter Tabs + Posts */}
        <section
          aria-label="Bài viết cộng đồng"
          style={{ minWidth: 0, maxWidth: "100%" }}
        >
          {/* Post Composer Box (Facebook Mobile compact trigger bar) */}
          <div className="feed-composer-box">
            <input
              ref={imageInput}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => void addImages(event.target.files)}
              aria-label="Chọn ảnh cho bài viết"
            />
            <div className="composer-top-row">
              <div className="composer-avatar-main">
                {ownProfile?.avatarUrl ? (
                  <img
                    className="feed-inline-avatar"
                    src={ownProfile.avatarUrl}
                    alt=""
                  />
                ) : (
                  getInitials(ownProfile?.fullName)
                )}
              </div>
              <button
                type="button"
                className="composer-trigger-btn"
                onClick={() => setIsComposerOpen(true)}
              >
                Bạn đang nghĩ gì? Chia sẻ kiến thức, dự án…
              </button>
              <button
                type="button"
                className="composer-quick-photo-btn"
                aria-label="Thêm ảnh nhanh"
                onClick={() => imageInput.current?.click()}
              >
                <ImageIcon size={22} weight="duotone" aria-hidden="true" />
              </button>
            </div>

            {/* Quick Media Triggers */}
            <div className="composer-tools-row">
              <button
                type="button"
                className="composer-tool-btn"
                onClick={() => imageInput.current?.click()}
              >
                <ImageIcon size={18} weight="duotone" color="#10b981" />
                <span>Ảnh</span>
              </button>
              <button
                type="button"
                className="composer-tool-btn"
                onClick={() => setIsComposerOpen(true)}
              >
                <svg
                  width="18"
                  height="18"
                  fill="none"
                  stroke="#0ea5e9"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <span>Kinh nghiệm</span>
              </button>

              <button
                type="button"
                className="composer-tool-btn"
                onClick={() => {
                  setContent(
                    "📢 Đội ngũ chúng tôi đang tìm kiếm nhân sự tài năng:\n- Vị trí: \n- Yêu cầu: \n- Mức lương: \n#tuyendung #hiring",
                  );
                  setIsComposerOpen(true);
                }}
              >
                <svg
                  width="18"
                  height="18"
                  fill="none"
                  stroke="#10b981"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
                <span>Tuyển dụng</span>
              </button>

              <button
                type="button"
                className="composer-tool-btn"
                onClick={() => setIsComposerOpen(true)}
              >
                <svg
                  width="18"
                  height="18"
                  fill="none"
                  stroke="#f59e0b"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                  />
                </svg>
                <span>Phân tích</span>
              </button>
            </div>
          </div>

          {/* Desktop Expanded Composer In-place */}
          {isComposerOpen && !isMobile && (
            <div className="feed-composer-box feed-composer-expanded">
              <div className="composer-expanded-head">
                <strong>Tạo bài viết mới</strong>
                <button
                  type="button"
                  className="composer-close-x"
                  aria-label="Đóng khung soạn bài"
                  onClick={() => setIsComposerOpen(false)}
                >
                  <X size={18} weight="bold" />
                </button>
              </div>

              {composerAudienceAndBody}

              <div className="composer-media-tools">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={uploadingImages || mediaUrls.length >= 10}
                  onClick={() => imageInput.current?.click()}
                >
                  ＋ Thêm ảnh
                </button>
                <span>
                  {uploadingImages
                    ? "Đang tải ảnh lên…"
                    : `${mediaUrls.length}/10 ảnh`}
                </span>
              </div>

              <div className="composer-desktop-footer">
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {formatDotNumber(content.length)}/5.000 ký tự
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setIsComposerOpen(false)}
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canPublish}
                    onClick={() => void submitPost()}
                  >
                    {busy ? "Đang đăng..." : "Đăng bài"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Full-Screen Facebook/Instagram Composer Sheet */}
          {isComposerOpen &&
            isMobile &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                className="mcomposer-overlay"
                role="dialog"
                aria-modal="true"
                aria-label="Tạo bài viết"
              >
                <div className="mcomposer-head">
                  <button
                    type="button"
                    className="mas-close-btn"
                    aria-label="Đóng"
                    onClick={() => setIsComposerOpen(false)}
                  >
                    <X size={18} weight="bold" />
                  </button>
                  <strong>Tạo bài viết</strong>
                  <button
                    type="button"
                    className="btn btn-primary mcomposer-publish-btn"
                    disabled={!canPublish}
                    onClick={() => void submitPost()}
                  >
                    {busy ? "Đang đăng…" : "Đăng"}
                  </button>
                </div>

                <div className="mcomposer-scroll">
                  {composerAudienceAndBody}
                </div>

                <div className="mcomposer-foot">
                  <button
                    type="button"
                    className="mcomposer-photo-btn"
                    disabled={uploadingImages || mediaUrls.length >= 10}
                    onClick={() => imageInput.current?.click()}
                  >
                    <ImageIcon size={20} weight="duotone" color="#10b981" />
                    <span>
                      {uploadingImages
                        ? "Đang tải ảnh…"
                        : `Ảnh (${mediaUrls.length}/10)`}
                    </span>
                  </button>
                  <span className="mcomposer-char-count">
                    {formatDotNumber(content.length)}/5.000
                  </span>
                </div>
              </div>,
              document.body,
            )}

          {/* Feed Filter Sort Bar */}
          <div className="feed-sort-bar">
            <div className="feed-sort-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={feedFilter === "top"}
                className={`feed-sort-tab ${feedFilter === "top" ? "is-active" : ""}`}
                onClick={() => setFeedFilter("top")}
              >
                Nổi bật nhất
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={feedFilter === "recent"}
                className={`feed-sort-tab ${feedFilter === "recent" ? "is-active" : ""}`}
                onClick={() => setFeedFilter("recent")}
              >
                Mới nhất
              </button>
            </div>

            <span className="feed-sort-count">
              {formatDotNumber(posts.length)} bài viết
            </span>
          </div>

          {/* Post Stream */}
          <div className="feed-stream-list">
            {!posts.length && (
              <div className="tf-empty">
                <h3>Bắt đầu câu chuyện nghề nghiệp của bạn</h3>
                <p>
                  Chia sẻ kinh nghiệm hoặc mở rộng mạng lưới để có thêm nội
                  dung.
                </p>
                <Link href="/network">Khám phá mạng lưới</Link>
              </div>
            )}
            {posts.map((post) => {
              const authorName =
                post.author?.profile?.fullName || "Chuyên gia công nghệ";
              const authorHandle =
                post.author?.username ||
                post.author?.profile?.publicSlug ||
                null;
              const authorHref = post.author?.id
                ? `/u/${encodeURIComponent(authorHandle || post.author.id)}`
                : null;
              const initials = getInitials(authorName);
              const isLiked = post.userReaction === "LIKE";
              const isOwnPost = Boolean(
                ownUserId && post.author?.id === ownUserId,
              );
              const showCommentsList = !!expandedComments[post.id];
              const isLong = isLongPostContent(post.content);
              const isExpanded = !!expandedBodies[post.id];
              const messageHref =
                post.author?.id && !isOwnPost
                  ? `/messages?to=${encodeURIComponent(post.author.id)}`
                  : "/messages";

              return (
                <article
                  key={post.id}
                  className={`feed-post-card ${
                    post.isVipAd
                      ? "feed-post-sponsored feed-post-vip is-vip-ad"
                      : post.isSponsored
                        ? "feed-post-sponsored"
                        : ""
                  }`}
                  id={post.id}
                >
                  {post.isSponsored && (
                    <div
                      className={`sponsored-ribbon ${post.isVipAd ? "is-vip" : ""}`}
                    >
                      <div className="sponsored-ribbon-left">
                        {post.isVipAd ? (
                          <>
                            <span className="vip-ad-badge">
                              <Crown size={14} weight="fill" />
                              <span>Quảng cáo VIP</span>
                            </span>
                            <span className="vip-ribbon-co">
                              Đề xuất hàng đầu
                              {post.company?.name
                                ? ` · ${post.company.name}`
                                : ""}
                            </span>
                          </>
                        ) : (
                          <span className="sponsored-ad-badge">
                            <Sparkle size={13} weight="fill" />
                            <span>
                              Được tài trợ
                              {post.company?.name
                                ? ` · ${post.company.name}`
                                : ""}
                            </span>
                          </span>
                        )}
                      </div>
                      {post.adCampaignId && (
                        <Link
                          className={post.isVipAd ? "vip-ribbon-cta" : ""}
                          href={
                            post.company?.id
                              ? `/company/${post.company.id}`
                              : "/jobs"
                          }
                          onClick={() => {
                            void accountRequest(
                              `workspace/campaigns/${post.adCampaignId}/click`,
                              "POST",
                            ).catch(() => {});
                          }}
                        >
                          {post.isVipAd
                            ? "Khám phá ưu tiên →"
                            : "Tìm hiểu cơ hội →"}
                        </Link>
                      )}
                    </div>
                  )}

                  {/* Author Header — clean overflow-safe flex layout */}
                  <div className="post-author-header">
                    <div className="post-author-left">
                      <div className="avatar-wrap post-author-avatar">
                        {post.author?.profile?.avatarUrl ? (
                          <img
                            className="feed-inline-avatar"
                            src={post.author.profile.avatarUrl}
                            alt=""
                          />
                        ) : (
                          initials
                        )}
                      </div>
                      <div className="post-author-meta">
                        <h4 className="post-author-name-line">
                          <span className="post-author-name-text">
                            {authorHref ? (
                              <Link href={authorHref}>{authorName}</Link>
                            ) : (
                              authorName
                            )}
                          </span>
                          <UserStarBadge
                            starTier={post.author?.starTier}
                            verificationStatus={post.author?.verificationStatus}
                            isVerified={post.author?.isVerified}
                            size={14}
                          />
                          {authorHandle && (
                            <span className="inline-handle post-author-handle">
                              @{authorHandle}
                            </span>
                          )}
                        </h4>
                        <p className="post-author-headline">
                          {post.author?.profile?.headline || "Thành viên Life"}
                        </p>
                        <span className="post-time-badge">
                          {new Intl.DateTimeFormat("vi-VN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(post.createdAt))}{" "}
                          •{" "}
                          {VISIBILITY_LABELS[post.visibility] || "🌐 Công khai"}
                        </span>
                      </div>
                    </div>

                    <div className="post-more-anchor" data-feed-post-menu>
                      <button
                        type="button"
                        className="post-more-btn"
                        aria-label="Tùy chọn bài viết"
                        aria-expanded={openMenuPostId === post.id}
                        onClick={() =>
                          setOpenMenuPostId((cur) =>
                            cur === post.id ? null : post.id,
                          )
                        }
                      >
                        <DotsThree size={22} weight="bold" />
                      </button>
                      <ActionMenu
                        open={openMenuPostId === post.id}
                        onClose={() => setOpenMenuPostId(null)}
                        title="Tùy chọn bài viết"
                        subtitle={authorName}
                        desktopClassName="post-more-menu"
                        items={[
                          {
                            key: "copy-link",
                            label: "Sao chép liên kết",
                            hint: "Lấy đường dẫn để gửi cho đồng nghiệp",
                            icon: <LinkSimple size={18} />,
                            onClick: () => void handleShare(post, true),
                          },
                          ...(isOwnPost
                            ? [
                                {
                                  key: "delete",
                                  label: "Xóa bài viết",
                                  hint: "Gỡ vĩnh viễn bài viết này khỏi bảng tin",
                                  icon: <Trash size={18} />,
                                  danger: true,
                                  onClick: () => setConfirmDeletePostId(post.id),
                                },
                              ]
                            : [
                                {
                                  key: "hide",
                                  label: "Ẩn bài viết này",
                                  hint: "Ít hiển thị bài viết tương tự trên bảng tin của bạn",
                                  icon: <EyeSlash size={18} />,
                                  onClick: () => void handleHidePost(post.id),
                                },
                                {
                                  key: "report",
                                  label: "Báo cáo bài viết",
                                  hint: "Báo cáo spam, lừa đảo hoặc nội dung vi phạm",
                                  icon: <Flag size={18} />,
                                  danger: true,
                                  onClick: () =>
                                    setReportTarget({
                                      targetType: "POST",
                                      targetId: post.id,
                                      preview:
                                        post.content ||
                                        "(Bài viết đính kèm hình ảnh)",
                                    }),
                                },
                              ]),
                        ]}
                      />
                    </div>
                  </div>

                  {/* Post Content with smart "Xem thêm" */}
                  {post.content && (
                    <div className="post-body-wrap">
                      <div
                        className={`post-body-text ${isLong && !isExpanded ? "is-clamped" : ""}`}
                      >
                        {post.content}
                      </div>
                      {isLong && (
                        <button
                          type="button"
                          className="post-read-more-btn"
                          onClick={() =>
                            setExpandedBodies((prev) => ({
                              ...prev,
                              [post.id]: !prev[post.id],
                            }))
                          }
                        >
                          {isExpanded ? "Thu gọn" : "Xem thêm"}
                        </button>
                      )}
                    </div>
                  )}

                  <PostMedia urls={post.mediaUrls} author={authorName} />

                  {/* Reaction Counts Row */}
                  <div className="post-reaction-counts">
                    <div className="post-reaction-left">
                      <span aria-hidden="true" style={{ fontSize: 14 }}>
                        👍❤️
                      </span>
                      <span>{formatDotNumber(post.likeCount)} lượt thích</span>
                    </div>
                    <button
                      type="button"
                      className="post-comment-count-btn"
                      onClick={() => toggleComments(post.id)}
                    >
                      {formatDotNumber(post.commentCount)} bình luận
                    </button>
                  </div>

                  {/* Action Bar (Like, Comment, Share, Message) */}
                  <div className="post-action-toolbar">
                    <button
                      type="button"
                      className={`post-action-btn ${isLiked ? "liked" : ""}`}
                      onClick={() => void react(post)}
                      disabled={busy}
                    >
                      <svg
                        width="18"
                        height="18"
                        fill={isLiked ? "currentColor" : "none"}
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5"
                        />
                      </svg>
                      <span>{isLiked ? "Đã thích" : "Thích"}</span>
                    </button>

                    <button
                      type="button"
                      className={`post-action-btn ${showCommentsList ? "is-open" : ""}`}
                      onClick={() => toggleComments(post.id)}
                    >
                      <svg
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                        />
                      </svg>
                      <span>
                        Bình luận
                        {post.comments.length > 0 && (
                          <em className="post-action-count">
                            {" "}
                            ({formatDotNumber(post.comments.length)})
                          </em>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="post-action-btn"
                      onClick={() => void handleShare(post)}
                    >
                      <svg
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                        />
                      </svg>
                      <span>Chia sẻ</span>
                    </button>

                    <Link href={messageHref} className="post-action-btn">
                      <PaperPlaneTilt size={18} aria-hidden="true" />
                      <span>Nhắn tin</span>
                    </Link>
                  </div>

                  {/* Comment Thread (Facebook-style bubble comments) */}
                  {showCommentsList && (
                    <div className="post-comments-wrap">
                      {post.comments.length === 0 && (
                        <p className="post-comments-empty">
                          Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ ý
                          kiến!
                        </p>
                      )}
                      {post.comments.map((item) => (
                        <div key={item.id} className="post-comment-item">
                          <div className="post-comment-avatar">
                            {getInitials(
                              item.author?.profile?.fullName || "User",
                            )}
                          </div>
                          <div className="post-comment-bubble">
                            <div className="post-comment-head">
                              <strong className="post-comment-author">
                                {item.author?.profile?.fullName ||
                                  "Thành viên Life"}
                              </strong>
                              {(!ownUserId ||
                                (item.author?.id || item.authorId) !==
                                  ownUserId) && (
                                <button
                                  type="button"
                                  className="post-comment-report-btn"
                                  onClick={() =>
                                    setReportTarget({
                                      targetType: "COMMENT",
                                      targetId: item.id,
                                      preview: item.content,
                                    })
                                  }
                                >
                                  <Flag size={13} />
                                  <span>Báo cáo</span>
                                </button>
                              )}
                            </div>
                            <p className="post-comment-body">{item.content}</p>
                          </div>
                        </div>
                      ))}

                      {/* Comment Input Box */}
                      <form
                        onSubmit={(e) => void comment(e, post)}
                        className="post-comment-form"
                      >
                        <input
                          className="input-field post-comment-input"
                          placeholder="Viết bình luận…"
                          value={comments[post.id] || ""}
                          onChange={(e) =>
                            setComments((old) => ({
                              ...old,
                              [post.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="submit"
                          className="post-comment-send-btn"
                          aria-label="Gửi bình luận"
                          disabled={busy || !comments[post.id]?.trim()}
                        >
                          <PaperPlaneTilt size={18} weight="fill" />
                        </button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* Right Column: Trending IT News & Follow Suggestions */}
        <aside className="tf-network-aside">
          <section className="panel">
            <h2>Mở rộng góc nhìn nghề nghiệp</h2>
            <p>
              Kết nối với người cùng chuyên môn để trao đổi kinh nghiệm và tìm
              cơ hội mới.
            </p>
            <Link href="/network">Khám phá mạng lưới</Link>
          </section>
          <section className="panel">
            {myCompanies.some(
              (c) => String(c.role || "").toUpperCase() === "OWNER",
            ) ? (
              <>
                <h2>Quản trị tuyển dụng doanh nghiệp</h2>
                <p>
                  Đăng tin tuyển dụng, quản lý đội ngũ nhân sự và theo dõi chiến
                  dịch quảng bá thương hiệu tuyển dụng.
                </p>
                <Link href="/workspace">Không gian Doanh nghiệp</Link>
                <br />
                <Link href="/recruiter/jobs/new">Đăng tin tuyển dụng</Link>
              </>
            ) : (
              <>
                <h2>Sẵn sàng cho cơ hội tiếp theo</h2>
                <p>
                  Cập nhật CV, lưu công việc bạn quan tâm và theo dõi tiến độ
                  ứng tuyển.
                </p>
                <Link href="/saved-jobs">Việc làm quan tâm</Link>
                <br />
                <Link href="/cv-builder">Chuẩn bị CV</Link>
              </>
            )}
          </section>
        </aside>
      </div>

      {/* Confirm Delete Sheet (prevents accidental tap-delete on mobile) */}
      {confirmDeletePostId &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="mas-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận xóa bài viết"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy)
                setConfirmDeletePostId(null);
            }}
          >
            <div className="mas-sheet mas-confirm-sheet">
              <div className="mas-handle-wrap" aria-hidden="true">
                <span className="mas-handle" />
              </div>
              <div className="mas-head">
                <div className="mas-head-text">
                  <h3>Xóa bài viết này?</h3>
                  <p>
                    Bài viết và toàn bộ bình luận đi kèm sẽ bị gỡ khỏi bảng tin.
                  </p>
                </div>
              </div>
              <div className="mas-confirm-actions">
                <button
                  type="button"
                  className="mas-cancel-btn"
                  disabled={busy}
                  onClick={() => setConfirmDeletePostId(null)}
                >
                  Giữ lại
                </button>
                <button
                  type="button"
                  className="rpt-submit-btn"
                  disabled={busy}
                  onClick={() => void handleDeletePost(confirmDeletePostId)}
                >
                  <Trash size={16} weight="fill" />
                  <span>{busy ? "Đang xóa…" : "Xóa bài viết"}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {reportTarget && (
        <ReportDialog
          key={`${reportTarget.targetType}:${reportTarget.targetId}`}
          open={true}
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetPreview={reportTarget.preview}
          onClose={() => setReportTarget(null)}
          onReported={({ hiddenFromFeed, message }) => {
            if (hiddenFromFeed && reportTarget.targetType === "POST") {
              setPosts((prev) =>
                prev.filter((p) => p.id !== reportTarget.targetId),
              );
            }
            showToast(message);
          }}
        />
      )}
    </div>
  );
}
