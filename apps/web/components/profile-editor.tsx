"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Briefcase,
  Buildings,
  Camera,
  ChatCircleText,
  Copy,
  DotsThree,
  Eye,
  FileText,
  Gear,
  Heart,
  MapPin,
  Medal,
  PencilSimple,
  SignOut,
  Sparkle,
} from "@phosphor-icons/react";
import { quickCheckPersonName } from "@talentflow/contracts";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { uploadImage } from "../lib/media";
import { CvManager } from "./cv-manager";
import { FollowListModal } from "./follow-list-modal";
import { ActionMenu } from "./mobile-action-sheet";
import { PostMedia } from "./post-media";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

type Profile = {
  fullName: string;
  publicSlug?: string | null;
  headline: string | null;
  about: string | null;
  location: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
};
type VerifiedBadge = {
  skillName: string;
  courseTitle: string;
  quizScore?: number;
};
type Post = {
  id: string;
  content: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  mediaUrls?: string[];
};

export function ProfileEditor() {
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<Profile | null>(null),
    [userId, setUserId] = useState(""),
    [username, setUsername] = useState(""),
    [isVerified, setIsVerified] = useState(false),
    [verificationStatus, setVerificationStatus] = useState<string>("UNVERIFIED"),
    [starTier, setStarTier] = useState<string>("NONE"),
    [badges, setBadges] = useState<VerifiedBadge[]>([]),
    [posts, setPosts] = useState<Post[]>([]),
    [followerCount, setFollowerCount] = useState<number | null>(null),
    [followingCount, setFollowingCount] = useState<number | null>(null),
    [socialError, setSocialError] = useState(""),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState<"avatarUrl" | "coverUrl" | null>(null),
    [activeTab, setActiveTab] = useState<"posts" | "about" | "edit" | "cv">("posts"),
    [moreOpen, setMoreOpen] = useState(false),
    [isCompanyOwner, setIsCompanyOwner] = useState(false),
    [followModalTab, setFollowModalTab] = useState<"followers" | "following" | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#chinh-sua") setActiveTab("edit");
    else if (window.location.hash === "#ho-so-cv") setActiveTab("cv");
    else if (window.location.hash === "#gioi-thieu") setActiveTab("about");
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".mas-backdrop")) return;
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    let active = true;
    accountRequest("users/me/profile")
      .then(async (data) => {
        if (!active) return;
        setProfile(data.profile);
        setUserId(data.user.id);
        setUsername(data.user.username || data.profile?.publicSlug || "");
        setIsVerified(Boolean(data.user.isVerified));
        setVerificationStatus(String(data.user.verificationStatus || (data.user.isVerified ? "FULL_VERIFIED" : "UNVERIFIED")));
        setStarTier(String(data.user.starTier || (data.user.isVerified ? "GOLD" : "NONE")));
        setBadges(Array.isArray(data.verifiedBadges) ? data.verifiedBadges : []);
        const [feedResult, followResult, meResult] = await Promise.allSettled([
          accountRequest(
            `feed?authorId=${encodeURIComponent(data.user.id)}&limit=30`,
          ),
          accountRequest(`social/users/${data.user.id}/follow`),
          fetch("/api/v1/auth/me", { cache: "no-store" }).then((r) =>
            r.ok ? r.json() : null,
          ),
        ]);
        if (!active) return;
        if (meResult.status === "fulfilled" && meResult.value) {
          const owner =
            Array.isArray(meResult.value.companies) &&
            meResult.value.companies.some(
              (c: { role?: string }) =>
                String(c.role || "").toUpperCase() === "OWNER",
            );
          setIsCompanyOwner(owner);
          if (owner) setActiveTab((prev) => (prev === "cv" ? "posts" : prev));
        }
        if (
          feedResult.status === "fulfilled" &&
          Array.isArray(feedResult.value)
        )
          setPosts(feedResult.value);
        else setSocialError("Chưa tải được bài viết. Vui lòng thử lại sau.");
        if (followResult.status === "fulfilled") {
          setFollowerCount(Number(followResult.value.followerCount) || 0);
          setFollowingCount(Number(followResult.value.followingCount) || 0);
        }
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const formPayload = Object.fromEntries(
        new FormData(event.currentTarget),
      ) as Record<string, string>;
      if (formPayload.fullName) {
        const nameCheck = quickCheckPersonName(formPayload.fullName);
        if (!nameCheck.valid) {
          throw new Error(nameCheck.reason || "Họ tên không hợp lệ.");
        }
      }
      const updated = await accountRequest(
        "users/me/profile",
        "PATCH",
        formPayload,
      );
      setProfile(updated.profile || updated);
      if (formPayload.username) {
        setUsername(
          formPayload.username.trim().replace(/^@+/, "").toLowerCase(),
        );
      }
      setStatus("Đã lưu hồ sơ.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  async function changeImage(field: "avatarUrl" | "coverUrl", file?: File) {
    if (!file) return;
    setUploading(field);
    setError("");
    setStatus("");
    try {
      const previous = profile?.[field];
      const url = await uploadImage(file);
      const updated = await accountRequest("users/me/profile", "PATCH", {
        [field]: url,
      });
      setProfile(updated.profile || updated);
      if (previous?.startsWith("/api/v1/files/media/"))
        void accountRequest(
          `files/media/${previous.split("/").at(-1)}`,
          "DELETE",
        ).catch(() => {});
      setStatus(
        field === "avatarUrl"
          ? "Đã cập nhật ảnh đại diện."
          : "Đã cập nhật ảnh bìa.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể tải ảnh lên.",
      );
    } finally {
      setUploading(null);
    }
  }

  async function removeImage(field: "avatarUrl" | "coverUrl") {
    setUploading(field);
    setError("");
    try {
      const previous = profile?.[field];
      const updated = await accountRequest("users/me/profile", "PATCH", {
        [field]: null,
      });
      setProfile(updated.profile || updated);
      if (previous?.startsWith("/api/v1/files/media/"))
        void accountRequest(
          `files/media/${previous.split("/").at(-1)}`,
          "DELETE",
        ).catch(() => {});
      setStatus("Đã gỡ ảnh.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gỡ ảnh.");
    } finally {
      setUploading(null);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await accountRequest("auth/logout", "POST");
      window.location.assign("/auth/sign-in");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể đăng xuất.");
      setBusy(false);
    }
  }

  function copyProfileLink() {
    const slug = username || userId;
    const url = `${window.location.origin}/u/${slug}`;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const initials =
    profile?.fullName
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "ND";

  if (!profile)
    return (
      <div className="social-profile-page">
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : (
          <div
            className="form-skeleton"
            role="status"
            aria-label="Đang tải hồ sơ"
          >
            <div />
            <div />
            <div />
          </div>
        )}
      </div>
    );

  return (
    <div className="fb-profile-page">
      {copied && (
        <div className="fb-profile-toast" role="status">
          <span>Đã sao chép liên kết hồ sơ công khai</span>
        </div>
      )}

      <article className="fb-profile-card">
        <div className="fb-profile-cover">
          {profile.coverUrl ? (
            <img src={profile.coverUrl} alt="Ảnh bìa hồ sơ" />
          ) : (
            <div className="fb-profile-cover-pattern" aria-hidden="true" />
          )}
          <input
            ref={coverInput}
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={!!uploading}
            onChange={(event) => {
              void changeImage("coverUrl", event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            className="fb-cover-upload-btn"
            disabled={!!uploading}
            onClick={() => coverInput.current?.click()}
          >
            <Camera size={16} weight="fill" />
            <span>{uploading === "coverUrl" ? "Đang tải…" : "Đổi ảnh bìa"}</span>
          </button>
        </div>

        <div className="fb-profile-header-inner">
          <div className="fb-profile-avatar-col">
            <div className="fb-profile-avatar">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.fullName} />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <input
              ref={avatarInput}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!!uploading}
              onChange={(event) => {
                void changeImage("avatarUrl", event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="fb-avatar-upload-btn"
              title="Đổi ảnh đại diện"
              aria-label="Đổi ảnh đại diện"
              disabled={!!uploading}
              onClick={() => avatarInput.current?.click()}
            >
              <Camera size={16} weight="fill" />
            </button>
          </div>

          <div className="fb-profile-identity-col">
            <div className="fb-profile-name-row">
              <h1>{profile.fullName}</h1>
              <UserStarBadge
                starTier={starTier}
                verificationStatus={verificationStatus}
                isVerified={isVerified}
                size={21}
              />
            </div>

            <div className="fb-profile-stats-row">
              <button
                type="button"
                className="fb-stat-trigger"
                onClick={() => setFollowModalTab("followers")}
              >
                <strong>
                  {followerCount !== null ? formatDotNumber(followerCount) : "…"}
                </strong>{" "}
                người theo dõi
              </button>
              <span className="fb-dot" aria-hidden="true">•</span>
              <button
                type="button"
                className="fb-stat-trigger"
                onClick={() => setFollowModalTab("following")}
              >
                <strong>
                  {followingCount !== null ? formatDotNumber(followingCount) : "…"}
                </strong>{" "}
                đang theo dõi
              </button>
              <span className="fb-dot" aria-hidden="true">•</span>
              <span>
                <strong>{formatDotNumber(posts.length)}</strong> bài viết
              </span>
            </div>

            {profile.headline && (
              <p className="fb-profile-headline">{profile.headline}</p>
            )}

            <div className="fb-profile-meta-strip">
              {username && <span className="fb-handle-chip">@{username}</span>}
              {profile.location && (
                <span className="fb-meta-item">
                  <MapPin size={14} weight="fill" /> {profile.location}
                </span>
              )}
              <UserVerifiedBadge
                verificationStatus={verificationStatus}
                isVerified={isVerified}
              />
            </div>
          </div>

          <div className="fb-profile-actions-col">
            <div className="fb-action-row">
              <button
                type="button"
                className="btn btn-primary fb-action-btn"
                onClick={() => setActiveTab("edit")}
              >
                <PencilSimple size={17} weight="bold" />
                <span>Chỉnh sửa hồ sơ</span>
              </button>
              <Link className="btn btn-outline fb-action-btn" href="/workspace">
                <Buildings size={17} />
                <span>Doanh nghiệp</span>
              </Link>
              <div className="fb-more-wrap" ref={moreRef}>
                <button
                  type="button"
                  className="fb-icon-more-btn"
                  aria-label="Thêm tùy chọn hồ sơ"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <DotsThree size={22} weight="bold" />
                </button>
                <ActionMenu
                  open={moreOpen}
                  onClose={() => setMoreOpen(false)}
                  title="Tùy chọn hồ sơ"
                  subtitle={username ? `@${username}` : profile?.fullName || undefined}
                  desktopClassName="fb-popover-menu"
                  items={[
                    ...(username
                      ? [
                          {
                            key: "public-view",
                            label: "Xem trang công khai",
                            hint: "Xem hồ sơ như cách người khác thấy",
                            icon: <Eye size={18} />,
                            href: `/u/${encodeURIComponent(username)}`,
                          },
                        ]
                      : []),
                    {
                      key: "copy-link",
                      label: "Sao chép liên kết hồ sơ",
                      hint: "Chia sẻ nhanh trang cá nhân của bạn",
                      icon: <Copy size={18} />,
                      onClick: () => copyProfileLink(),
                    },
                    {
                      key: "settings",
                      label: "Cài đặt tài khoản",
                      hint: "Bảo mật, mật khẩu & quyền riêng tư",
                      icon: <Gear size={18} />,
                      href: "/settings",
                    },
                    {
                      key: "sign-out",
                      label: "Đăng xuất",
                      hint: "Thoát tài khoản trên thiết bị này",
                      icon: <SignOut size={18} />,
                      danger: true,
                      onClick: () => void logout(),
                    },
                  ]}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="fb-profile-tabs-bar">
          <nav className="fb-profile-tabs" role="tablist" aria-label="Nội dung hồ sơ">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "posts"}
              className={`fb-tab-btn ${activeTab === "posts" ? "is-active" : ""}`}
              onClick={() => setActiveTab("posts")}
            >
              Bài viết <span className="fb-tab-count">{posts.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "about"}
              className={`fb-tab-btn ${activeTab === "about" ? "is-active" : ""}`}
              onClick={() => setActiveTab("about")}
            >
              Giới thiệu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "edit"}
              className={`fb-tab-btn ${activeTab === "edit" ? "is-active" : ""}`}
              onClick={() => setActiveTab("edit")}
            >
              Chỉnh sửa hồ sơ
            </button>
            {!isCompanyOwner && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cv"}
                className={`fb-tab-btn ${activeTab === "cv" ? "is-active" : ""}`}
                onClick={() => setActiveTab("cv")}
              >
                Quản lý CV
              </button>
            )}
          </nav>
        </div>
      </article>

      {activeTab === "posts" && (
        <div className="fb-profile-body-grid">
          <aside className="fb-profile-sidebar">
            <section className="fb-section-card">
              <div className="fb-card-head">
                <h2>Giới thiệu</h2>
              </div>
              <p className="fb-bio-text preserve-lines">
                {profile.about || "Hãy thêm vài dòng để mọi người hiểu hơn về bạn."}
              </p>
              <ul className="fb-intro-list">
                {profile.headline && (
                  <li>
                    <Briefcase size={18} weight="fill" />
                    <span>{profile.headline}</span>
                  </li>
                )}
                {profile.location && (
                  <li>
                    <MapPin size={18} weight="fill" />
                    <span>
                      Sống tại <strong>{profile.location}</strong>
                    </span>
                  </li>
                )}
              </ul>
              {badges.length > 0 && (
                <div className="fb-sidebar-badges">
                  <h3>Huy hiệu kỹ năng</h3>
                  <div className="fb-chip-wrap">
                    {badges.map((b) => (
                      <span key={b.skillName} className="fb-badge-chip" title={b.courseTitle}>
                        <Medal size={14} weight="fill" /> {b.skillName}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                className="fb-card-full-btn"
                onClick={() => setActiveTab("edit")}
              >
                Chỉnh sửa chi tiết
              </button>
              <div className="fb-sidebar-links" style={{ marginTop: 10 }}>
                {!isCompanyOwner ? (
                  <Link href="/cv-builder">
                    <FileText size={15} /> Studio Tạo CV chuẩn ATS →
                  </Link>
                ) : (
                  <Link href="/workspace">
                    <Buildings size={15} /> Quản trị Doanh nghiệp →
                  </Link>
                )}
                <Link href="/career-growth">
                  <Sparkle size={15} /> Lộ trình &amp; Edu Studio →
                </Link>
              </div>
            </section>
          </aside>

          <section className="fb-profile-feed-col">
            <div className="fb-feed-header-card">
              <h2>
                Bài viết của bạn <span>({posts.length})</span>
              </h2>
              <Link href="/feed" className="btn btn-primary btn-sm">
                + Đăng bài mới
              </Link>
            </div>
            {socialError && (
              <p className="form-error" role="alert">
                {socialError}
              </p>
            )}
            {posts.length ? (
              posts.map((post) => (
                <article className="fb-post-card" key={post.id}>
                  <header className="fb-post-head">
                    <div className="fb-post-author">
                      <div className="fb-post-avatar">
                        {profile.avatarUrl ? (
                          <img src={profile.avatarUrl} alt="" />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </div>
                      <div className="fb-post-author-meta">
                        <div className="fb-post-author-name">
                          <strong>{profile.fullName}</strong>
                          <UserStarBadge
                            starTier={starTier}
                            verificationStatus={verificationStatus}
                            isVerified={isVerified}
                            size={13}
                          />
                        </div>
                        <div className="fb-post-sub">
                          {username && <span>@{username}</span>}
                          {username && <span>·</span>}
                          <time dateTime={post.createdAt}>
                            {new Date(post.createdAt).toLocaleDateString("vi-VN")}
                          </time>
                        </div>
                      </div>
                    </div>
                  </header>
                  <p className="fb-post-body preserve-lines">{post.content}</p>
                  <PostMedia urls={post.mediaUrls} author={profile.fullName} />
                  <footer className="fb-post-foot">
                    <div className="fb-post-counts">
                      <span>
                        <Heart size={15} weight="fill" /> {formatDotNumber(post.likeCount)} lượt thích
                      </span>
                      <span>
                        <ChatCircleText size={15} /> {formatDotNumber(post.commentCount)} bình luận
                      </span>
                    </div>
                    <Link href={`/feed#${post.id}`} className="fb-post-detail-link">
                      Xem trên bảng tin →
                    </Link>
                  </footer>
                </article>
              ))
            ) : !socialError ? (
              <div className="fb-empty-card">
                <Sparkle size={28} weight="duotone" />
                <h3>Bạn chưa có bài viết nào</h3>
                <p>Hãy chia sẻ bài viết đầu tiên để tăng độ hiện diện trên cộng đồng HMB Life.</p>
                <Link href="/feed" className="btn btn-primary btn-sm">
                  Viết bài đầu tiên
                </Link>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {activeTab === "about" && (
        <section className="fb-section-card" style={{ marginTop: 18 }}>
          <div className="fb-card-head">
            <h2>Thông tin giới thiệu của bạn</h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setActiveTab("edit")}
            >
              <PencilSimple size={15} /> Chỉnh sửa
            </button>
          </div>
          <p className="fb-bio-text preserve-lines">
            {profile.about || "Chưa có phần giới thiệu chi tiết."}
          </p>
          <div className="fb-about-rows" style={{ marginTop: 16 }}>
            <div className="fb-about-row">
              <span className="fb-about-icon">
                <Briefcase size={18} />
              </span>
              <div>
                <strong>{profile.headline || "Chưa cập nhật chức danh"}</strong>
                <small>Chức danh chuyên môn</small>
              </div>
            </div>
            <div className="fb-about-row">
              <span className="fb-about-icon">
                <MapPin size={18} />
              </span>
              <div>
                <strong>{profile.location || "Chưa cập nhật địa điểm"}</strong>
                <small>Địa điểm làm việc</small>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === "edit" && (
      <section id="chinh-sua" className="social-profile-edit">
        <div>
          <p className="eyebrow">CÁ NHÂN</p>
          <h2>Chỉnh sửa hồ sơ</h2>
          <p>Cập nhật thông tin hiển thị trên trang cá nhân của bạn.</p>
        </div>
        <form
          key={`${userId}-${username}`}
          className="account-form"
          onSubmit={save}
          aria-busy={busy}
        >
          <label>
            Họ và tên
            <input
              name="fullName"
              defaultValue={profile.fullName}
              required
              maxLength={120}
              autoComplete="name"
            />
          </label>
          <label>
            Tên người dùng
            <span className="auth-handle-field">
              <span className="auth-handle-at" aria-hidden="true">@</span>
              <input
                name="username"
                defaultValue={username}
                required
                minLength={3}
                maxLength={30}
                placeholder="nguyenvanan"
              />
            </span>
            <small>Đường dẫn hồ sơ: /u/{username || "tennguoidung"}</small>
          </label>
          <label>
            Chức danh chuyên môn
            <input
              name="headline"
              defaultValue={profile.headline || ""}
              maxLength={200}
            />
          </label>
          <label>
            Địa điểm
            <input
              name="location"
              defaultValue={profile.location || ""}
              maxLength={200}
            />
          </label>
          <label>
            Giới thiệu
            <textarea
              name="about"
              defaultValue={profile.about || ""}
              rows={5}
              maxLength={5000}
            />
          </label>
          <div className="profile-image-settings">
            <p>Ảnh đại diện và ảnh bìa</p>
            <small>
              Bấm biểu tượng máy ảnh ngay trên hồ sơ để tải ảnh JPG, PNG hoặc
              WebP. Ảnh được tự động tối ưu trước khi lưu.
            </small>
            {profile.avatarUrl && (
              <button
                type="button"
                className="text-button"
                disabled={!!uploading}
                onClick={() => void removeImage("avatarUrl")}
              >
                Gỡ ảnh đại diện
              </button>
            )}
            {profile.coverUrl && (
              <button
                type="button"
                className="text-button"
                disabled={!!uploading}
                onClick={() => void removeImage("coverUrl")}
              >
                Gỡ ảnh bìa
              </button>
            )}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {status && <p role="status">{status}</p>}
          <div className="social-profile-form-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu hồ sơ"}
            </button>
            <button
              className="btn btn-outline"
              type="button"
              disabled={busy}
              onClick={logout}
            >
              Đăng xuất
            </button>
          </div>
        </form>
      </section>
      )}
      {activeTab === "cv" && (
        <section id="ho-so-cv" className="social-profile-cv">
          <h2>CV của bạn</h2>
          <CvManager />
        </section>
      )}

      {userId && followModalTab !== null && (
        <FollowListModal
          open={true}
          userId={userId}
          ownerName={profile.fullName}
          initialTab={followModalTab}
          initialFollowerCount={followerCount ?? 0}
          initialFollowingCount={followingCount ?? 0}
          onClose={() => setFollowModalTab(null)}
          onCountsChange={({ followerCount: fc, followingCount: fgc }) => {
            setFollowerCount(fc);
            setFollowingCount(fgc);
          }}
        />
      )}
    </div>
  );
}
