"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { uploadImage } from "../lib/media";
import { PostMedia } from "./post-media";
import { ReportDialog, type ReportTargetType } from "./report-dialog";
import { UserStarBadge } from "./user-star-badge";
import { Crown, DotsThree, EyeSlash, Flag, Sparkle, Trash } from "@phosphor-icons/react";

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

export function Feed() {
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
  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    preview: string;
  } | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<
    Record<string, boolean>
  >({});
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

  const load = useCallback(async (mode: "top" | "recent" = feedFilter) => {
    const data = await accountRequest(`feed?limit=30&mode=${mode}`);
    if (!Array.isArray(data)) throw new Error("Dữ liệu bảng tin không hợp lệ.");
    setPosts(data);
    return data as Post[];
  }, [feedFilter]);

  useEffect(() => {
    void load(feedFilter).catch((cause) =>
      setError(
        cause instanceof Error ? cause.message : "Không tải được bảng tin.",
      ),
    );
  }, [load, feedFilter]);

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
                const peer = r.requesterId === me.id ? r.addressee : r.requester;
                return {
                  id: String(peer?.id || ""),
                  fullName: peer?.profile?.fullName || peer?.username || "Thành viên",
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
      showToast(`Đã lưu danh sách "${created.name}" (${selectedUserIds.length} thành viên).`);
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
        audienceListId: visibility === "CUSTOM_LIST" ? selectedListId : undefined,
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
    // Optimistic UI update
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

  async function handleShare(post: Post) {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/feed#${post.id}`,
      );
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

  return (
    <div className="portal-container">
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

      {/* Top Header */}
      <div className="portal-header">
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
        <div className="form-error" role="alert" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {/* LinkedIn 3-Column Layout */}
      <div className="feed-three-col-layout">
        {/* Left Column: User Profile Card & Navigation */}
        <aside>
          <div className="feed-user-card">
            <div className="feed-user-cover">
              {ownProfile?.coverUrl && <img src={ownProfile.coverUrl} alt="" />}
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
                <span className="inline-handle" style={{ display: "block", marginBottom: 4 }}>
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
                  Không gian Doanh nghiệp <span className="feed-stat-num">→</span>
                </Link>
                {!myCompanies.some(
                  (c) => String(c.role || "").toUpperCase() === "OWNER",
                ) && (
                  <Link className="feed-stat-row" href="/saved-jobs">
                    Việc làm đã lưu <span className="feed-stat-num">→</span>
                  </Link>
                )}
              </nav>
            </div>
          </div>
          <section className="panel" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 14 }}>Tìm cơ hội theo kỹ năng</h3>
            <nav className="tf-topic-links" aria-label="Chủ đề nghề nghiệp">
              <Link href="/jobs?q=React">React & Next.js</Link>
              <Link href="/jobs?q=AI">AI & Machine Learning</Link>
              <Link href="/jobs?q=DevOps">Cloud & DevOps</Link>
            </nav>
          </section>
        </aside>

        {/* Center Column: Feed Composer + Filter Tabs + Posts */}
        <section
          aria-label="Bài viết cộng đồng"
          style={{ minWidth: 0, maxWidth: "100%" }}
        >
          {/* Post Composer Box */}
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
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "var(--brand-600)",
                  color: "#fff",
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 700,
                  fontSize: 15,
                  flexShrink: 0,
                }}
              >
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
                Chia sẻ kiến thức, tin tuyển dụng hoặc cập nhật dự án...
              </button>
            </div>

            {/* Quick Media Triggers */}
            <div className="composer-tools-row">
              <button
                type="button"
                className="composer-tool-btn"
                onClick={() => imageInput.current?.click()}
              >
                <span aria-hidden="true">📷</span>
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
                <span>Chia sẻ kinh nghiệm</span>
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
                <span>Đăng cơ hội việc làm</span>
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
                <span>Viết bài phân tích</span>
              </button>
            </div>
          </div>

          {/* Expanded Composer In-place */}
          {isComposerOpen && (
            <div
              className="feed-composer-box feed-composer-expanded"
              style={{ border: "2px solid var(--brand-600)", marginBottom: 20 }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "var(--brand-600)",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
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
                  <div>
                    <strong style={{ fontSize: 14 }}>
                      {ownProfile?.fullName || "Hồ sơ của bạn"}
                    </strong>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
                    >
                      <select
                        aria-label="Quyền xem bài viết"
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value)}
                        style={{
                          fontSize: 11.5,
                          padding: "4px 8px",
                          borderRadius: 6,
                          border: "1px solid var(--line)",
                          background: "var(--surface)",
                          color: "var(--ink)",
                        }}
                      >
                        <option value="PUBLIC">🌐 Mọi người (Công khai)</option>
                        <option value="CONNECTIONS">👥 Người kết nối</option>
                        <option value="CONNECTIONS_EXCEPT">
                          🙈 Người kết nối ngoại trừ...
                        </option>
                        <option value="SPECIFIC_USERS">
                          🎯 Chỉ người được chỉ định
                        </option>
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
                </div>

                <button
                  type="button"
                  onClick={() => setIsComposerOpen(false)}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: 18,
                    color: "var(--muted)",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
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
                        style={{ marginTop: 4, fontSize: 12.5 }}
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
                      Hãy kết nối với bạn bè trong mục Mạng lưới để chọn danh sách người xem cụ thể.
                    </small>
                  )}
                  {visibility === "CUSTOM_LIST" && selectedUserIds.length > 0 && (
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <input
                        className="input-field"
                        placeholder="Tên danh sách mới (VD: Anh em Tech Lead)"
                        value={newListName}
                        onChange={(e) => setNewListName(e.target.value)}
                        style={{ fontSize: 12 }}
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
                    style={{ marginTop: 4, fontSize: 12.5 }}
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
                rows={5}
                className="input-field"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Bạn đang muốn chia sẻ điều gì về công nghệ, bài học hoặc cơ hội tuyển dụng?"
                style={{ resize: "vertical", marginBottom: 10 }}
                autoFocus
              />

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

              {/* Hashtag Quick Suggestions */}
              <div
                className="composer-tags-row"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  marginBottom: 14,
                }}
              >
                {[
                  "#tuyendung",
                  "#react",
                  "#golang",
                  "#devcareers",
                  "#cloud",
                ].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="composer-tag-btn"
                    onClick={() => setContent((c) => (c ? `${c} ${tag}` : tag))}
                    style={{
                      padding: "3px 8px",
                      borderRadius: 6,
                      background: "#f1f5f9",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--brand-600)",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: 11, color: "var(--muted)" }}>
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
                    disabled={
                      busy ||
                      uploadingImages ||
                      (!content.trim() && !mediaUrls.length)
                    }
                    onClick={() => void submitPost()}
                  >
                    {busy ? "Đang đăng..." : "Đăng bài"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Feed Filter Sort Bar */}
          <div
            className="feed-sort-bar"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              margin: "16px 0 14px",
              borderBottom: "1px solid var(--line)",
              paddingBottom: 10,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <button
                type="button"
                onClick={() => setFeedFilter("top")}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: 13,
                  fontWeight: 700,
                  color:
                    feedFilter === "top" ? "var(--brand-600)" : "var(--muted)",
                  borderBottom:
                    feedFilter === "top"
                      ? "2px solid var(--brand-600)"
                      : "2px solid transparent",
                  paddingBottom: 8,
                  cursor: "pointer",
                }}
              >
                Nổi bật nhất
              </button>
              <button
                type="button"
                onClick={() => setFeedFilter("recent")}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: 13,
                  fontWeight: 700,
                  color:
                    feedFilter === "recent"
                      ? "var(--brand-600)"
                      : "var(--muted)",
                  borderBottom:
                    feedFilter === "recent"
                      ? "2px solid var(--brand-600)"
                      : "2px solid transparent",
                  paddingBottom: 8,
                  cursor: "pointer",
                }}
              >
                Mới nhất
              </button>
            </div>

            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              {formatDotNumber(posts.length)} bài thảo luận
            </span>
          </div>

          {/* Post Stream */}
          <div>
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
                  post.author?.username || post.author?.profile?.publicSlug || null;
                const authorHref = post.author?.id
                  ? `/u/${encodeURIComponent(authorHandle || post.author.id)}`
                  : null;
                const initials = getInitials(authorName);
                const isLiked = post.userReaction === "LIKE";
                const showCommentsList = !!expandedComments[post.id];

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
                                {post.company?.name ? ` · ${post.company.name}` : ""}
                              </span>
                            </>
                          ) : (
                            <span className="sponsored-ad-badge">
                              <Sparkle size={13} weight="fill" />
                              <span>
                                Được tài trợ
                                {post.company?.name ? ` · ${post.company.name}` : ""}
                              </span>
                            </span>
                          )}
                        </div>
                        {post.adCampaignId && (
                          <Link
                            className={post.isVipAd ? "vip-ribbon-cta" : ""}
                            href={post.company?.id ? `/company/${post.company.id}` : "/jobs"}
                            onClick={() => {
                              void accountRequest(
                                `workspace/campaigns/${post.adCampaignId}/click`,
                                "POST",
                              ).catch(() => {});
                            }}
                          >
                            {post.isVipAd ? "Khám phá ưu tiên →" : "Tìm hiểu cơ hội →"}
                          </Link>
                        )}
                      </div>
                    )}
                    {/* Author Header */}
                    <div className="post-author-header" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <div
                          className="avatar-wrap"
                          style={{ width: 44, height: 44, fontSize: 14 }}
                        >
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
                          <h4>
                            {authorHref ? (
                              <Link href={authorHref}>{authorName}</Link>
                            ) : (
                              authorName
                            )}
                            <UserStarBadge
                              starTier={post.author?.starTier}
                              verificationStatus={post.author?.verificationStatus}
                              isVerified={post.author?.isVerified}
                              size={14}
                            />
                            {authorHandle && (
                              <span className="inline-handle">
                                {" "}
                                @{authorHandle}
                              </span>
                            )}
                          </h4>
                          <p>
                            {post.author?.profile?.headline ||
                              "Thành viên Life"}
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
                      <div className="post-more-anchor">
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
                        {openMenuPostId === post.id && (
                          <div className="post-more-menu" role="menu">
                            {ownUserId && post.author?.id === ownUserId ? (
                              <button
                                type="button"
                                role="menuitem"
                                className="is-danger"
                                onClick={() => void handleDeletePost(post.id)}
                              >
                                <Trash size={15} /> Xóa bài viết
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => void handleHidePost(post.id)}
                                >
                                  <EyeSlash size={15} /> Ẩn bài viết này
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="is-danger"
                                  onClick={() => {
                                    setOpenMenuPostId(null);
                                    setReportTarget({
                                      targetType: "POST",
                                      targetId: post.id,
                                      preview: post.content || "(Bài viết đính kèm hình ảnh)",
                                    });
                                  }}
                                >
                                  <Flag size={15} /> Báo cáo bài viết
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Post Content */}
                    <div className="post-body-text">{post.content}</div>
                    <PostMedia urls={post.mediaUrls} author={authorName} />

                    {/* Reaction Counts Row */}
                    <div className="post-reaction-counts">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 14 }}>👍❤️</span>
                        <span>{formatDotNumber(post.likeCount)} lượt thích</span>
                      </div>
                      <div>
                        <span>{formatDotNumber(post.commentCount)} bình luận</span>
                      </div>
                    </div>

                    {/* Action Bar (Like, Comment, Share, Send) */}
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
                        className="post-action-btn"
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
                        <span>Bình luận ({formatDotNumber(post.comments.length)})</span>
                      </button>

                      <button
                        type="button"
                        className="post-action-btn"
                        onClick={() => handleShare(post)}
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

                      <Link href="/messages" className="post-action-btn">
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
                            d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                          />
                        </svg>
                        <span>Gửi tin nhắn</span>
                      </Link>
                    </div>

                    {/* Comment Thread (Collapsible / Active) */}
                    {showCommentsList && (
                      <div className="post-comments-wrap">
                        {/* Comments List */}
                        {post.comments.map((item) => (
                          <div key={item.id} className="post-comment-item">
                            <div
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: "50%",
                                background: "#0f172a",
                                color: "#fff",
                                display: "grid",
                                placeItems: "center",
                                fontWeight: 700,
                                fontSize: 12,
                                flexShrink: 0,
                              }}
                            >
                              {getInitials(
                                item.author?.profile?.fullName || "User",
                              )}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="post-comment-head">
                                <strong
                                  style={{ fontSize: 13, color: "var(--ink)" }}
                                >
                                  {item.author?.profile?.fullName ||
                                    "Thành viên Life"}
                                </strong>
                                {(!ownUserId ||
                                  (item.author?.id || item.authorId) !== ownUserId) && (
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
                                    <Flag size={12} /> Báo cáo
                                  </button>
                                )}
                              </div>
                              <p
                                style={{
                                  fontSize: 13,
                                  color: "var(--ink)",
                                  margin: "2px 0 0 0",
                                  lineHeight: 1.4,
                                }}
                              >
                                {item.content}
                              </p>
                            </div>
                          </div>
                        ))}

                        {/* Comment Input Box */}
                        <form
                          onSubmit={(e) => void comment(e, post)}
                          style={{ display: "flex", gap: 10, marginTop: 10 }}
                        >
                          <input
                            className="input-field"
                            placeholder="Viết bình luận của bạn..."
                            value={comments[post.id] || ""}
                            onChange={(e) =>
                              setComments((old) => ({
                                ...old,
                                [post.id]: e.target.value,
                              }))
                            }
                            style={{ fontSize: 13 }}
                          />
                          <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={busy || !comments[post.id]?.trim()}
                            style={{ padding: "8px 16px", fontSize: 13 }}
                          >
                            Gửi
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
                <Link href="/saved-jobs">Việc làm đã lưu</Link>
                <br />
                <Link href="/cv-builder">Chuẩn bị CV</Link>
              </>
            )}
          </section>
        </aside>
      </div>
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
              setPosts((prev) => prev.filter((p) => p.id !== reportTarget.targetId));
            }
            showToast(message);
          }}
        />
      )}
    </div>
  );
}
