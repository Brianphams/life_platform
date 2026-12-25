"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Buildings,
  CalendarBlank,
  ChatCircleText,
  Check,
  Copy,
  DotsThree,
  Flag,
  Globe,
  GraduationCap,
  Heart,
  Image as ImageIcon,
  LinkSimple,
  MapPin,
  Medal,
  PencilSimple,
  ShareNetwork,
  Sparkle,
  UserCheck,
  UserPlus,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { FollowListModal } from "./follow-list-modal";
import { ActionMenu } from "./mobile-action-sheet";
import { PostMedia } from "./post-media";
import { ReportDialog } from "./report-dialog";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

export type PublicProfilePost = {
  id: string;
  content: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  mediaUrls?: string[];
};

export type PublicProfileData = {
  id: string;
  username?: string | null;
  isVerified?: boolean;
  verificationStatus?: string;
  starTier?: string;
  roleLabel?: string | null;
  createdAt?: string | null;
  isOwnProfile: boolean;
  isFollowing: boolean;
  followerCount: number;
  followingCount: number;
  postCount?: number;
  verifiedBadges?: { skillName: string; courseTitle: string }[];
  workExperiences?: {
    id: string;
    company: string;
    position: string;
    startDate?: string | null;
    endDate?: string | null;
    isCurrent?: boolean;
    description?: string | null;
  }[];
  educations?: {
    id: string;
    school: string;
    degree?: string | null;
    major?: string | null;
    gpa?: string | null;
    startYear?: number | null;
    endYear?: number | null;
  }[];
  skills?: {
    name: string;
    category?: string | null;
    level?: string | null;
    yearsExp?: number | null;
  }[];
  posts: PublicProfilePost[];
  profile: {
    publicSlug?: string;
    fullName: string;
    headline?: string;
    about?: string;
    location?: string;
    avatarUrl?: string;
    coverUrl?: string;
    socialLinks?: Record<string, string>;
  };
};

function formatMonthYear(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `Tháng ${d.getMonth() + 1} năm ${d.getFullYear()}`;
}

export function PublicProfileView({
  person,
  handle,
}: {
  person: PublicProfileData;
  handle: string;
}) {
  const [activeTab, setActiveTab] = useState<
    "posts" | "about" | "photos" | "skills"
  >("posts");
  const [aboutSection, setAboutSection] = useState<
    "overview" | "work" | "skills" | "links"
  >("overview");
  const [following, setFollowing] = useState(person.isFollowing);
  const [followerCount, setFollowerCount] = useState(person.followerCount);
  const [followingCount, setFollowingCount] = useState(person.followingCount);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState("");
  const [followModalTab, setFollowModalTab] = useState<
    "followers" | "following" | null
  >(null);

  const [moreOpen, setMoreOpen] = useState(false);
  const [copiedToast, setCopiedToast] = useState("");
  const [reportProfileOpen, setReportProfileOpen] = useState(false);
  const [openPostMenuId, setOpenPostMenuId] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<PublicProfilePost | null>(null);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen && !openPostMenuId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".mas-backdrop")) return;
      if (moreOpen && !moreMenuRef.current?.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (openPostMenuId) {
        if (!target?.closest("[data-post-menu]")) {
          setOpenPostMenuId(null);
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setOpenPostMenuId(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen, openPostMenuId]);

  const initials = useMemo(
    () =>
      person.profile.fullName
        .trim()
        .split(/\s+/)
        .slice(-2)
        .map((part) => part[0])
        .join("")
        .toUpperCase() || "ND",
    [person.profile.fullName],
  );

  const allPhotos = useMemo(() => {
    const list: { url: string; postId: string; excerpt: string; createdAt: string }[] = [];
    for (const post of person.posts) {
      for (const url of post.mediaUrls || []) {
        if (url) {
          list.push({
            url,
            postId: post.id,
            excerpt: post.content.slice(0, 90),
            createdAt: post.createdAt,
          });
        }
      }
    }
    return list;
  }, [person.posts]);

  const safeLinks = useMemo(
    () =>
      Object.entries(person.profile.socialLinks || {}).filter(([, url]) =>
        /^https:\/\//i.test(String(url || "")),
      ),
    [person.profile.socialLinks],
  );

  const workList = person.workExperiences || [];
  const eduList = person.educations || [];
  const skillList = person.skills || [];
  const badgeList = person.verifiedBadges || [];
  const joinedLabel = formatMonthYear(person.createdAt);

  async function toggleFollow() {
    setFollowBusy(true);
    setFollowError("");
    try {
      const result = await accountRequest(
        `social/users/${person.id}/follow`,
        following ? "DELETE" : "POST",
      );
      setFollowing(Boolean(result.following));
      setFollowerCount(Number(result.followerCount) || 0);
    } catch (cause) {
      setFollowError(
        cause instanceof Error
          ? cause.message
          : "Vui lòng đăng nhập để theo dõi thành viên này.",
      );
    } finally {
      setFollowBusy(false);
    }
  }

  function copyLink(suffix = "", label = "Đã sao chép liên kết hồ sơ") {
    const url = `${window.location.origin}/u/${encodeURIComponent(handle)}${suffix}`;
    void navigator.clipboard?.writeText(url);
    setCopiedToast(label);
    setMoreOpen(false);
    setOpenPostMenuId(null);
    window.setTimeout(() => setCopiedToast(""), 2400);
  }

  return (
    <div className="fb-profile-page">
      {copiedToast && (
        <div className="fb-profile-toast" role="status">
          <Check size={15} weight="bold" />
          <span>{copiedToast}</span>
        </div>
      )}

      {/* Top Cover + Overlapping Avatar Identity Header (Facebook / Instagram Layout) */}
      <article className="fb-profile-card">
        <div className="fb-profile-cover">
          {person.profile.coverUrl ? (
            <img src={person.profile.coverUrl} alt={`Ảnh bìa của ${person.profile.fullName}`} />
          ) : (
            <div className="fb-profile-cover-pattern" aria-hidden="true" />
          )}
        </div>

        <div className="fb-profile-header-inner">
          <div className="fb-profile-avatar-col">
            <div className="fb-profile-avatar">
              {person.profile.avatarUrl ? (
                <img
                  src={person.profile.avatarUrl}
                  alt={person.profile.fullName}
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
          </div>

          <div className="fb-profile-identity-col">
            <div className="fb-profile-name-row">
              <h1>{person.profile.fullName}</h1>
              <UserStarBadge
                starTier={person.starTier}
                verificationStatus={person.verificationStatus}
                isVerified={person.isVerified}
                size={21}
              />
            </div>

            {/* Inline stats right underneath name — clickable to inspect followers/following */}
            <div className="fb-profile-stats-row" aria-live="polite">
              <button
                type="button"
                className="fb-stat-trigger"
                onClick={() => setFollowModalTab("followers")}
              >
                <strong>{formatDotNumber(followerCount)}</strong> người theo dõi
              </button>
              <span className="fb-dot" aria-hidden="true">•</span>
              <button
                type="button"
                className="fb-stat-trigger"
                onClick={() => setFollowModalTab("following")}
              >
                <strong>{formatDotNumber(followingCount)}</strong> đang theo dõi
              </button>
              <span className="fb-dot" aria-hidden="true">•</span>
              <span>
                <strong>{formatDotNumber(person.posts.length)}</strong> bài viết
              </span>
            </div>

            {person.profile.headline && (
              <p className="fb-profile-headline">{person.profile.headline}</p>
            )}

            <div className="fb-profile-meta-strip">
              <span className="fb-handle-chip">@{handle}</span>
              {person.roleLabel && (
                <span className="fb-meta-item">
                  <Briefcase size={14} weight="fill" /> {person.roleLabel}
                </span>
              )}
              {person.profile.location && (
                <span className="fb-meta-item">
                  <MapPin size={14} weight="fill" /> {person.profile.location}
                </span>
              )}
              <UserVerifiedBadge
                verificationStatus={person.verificationStatus}
                isVerified={person.isVerified}
              />
            </div>
          </div>

          {/* Single-row horizontal action bar — Report cleanly tucked in ••• menu */}
          <div className="fb-profile-actions-col">
            {person.isOwnProfile ? (
              <div className="fb-action-row">
                <Link className="btn btn-primary fb-action-btn" href="/profile#chinh-sua">
                  <PencilSimple size={17} weight="bold" />
                  <span>Chỉnh sửa hồ sơ</span>
                </Link>
                <Link className="btn btn-outline fb-action-btn" href="/workspace">
                  <Buildings size={17} />
                  <span>Doanh nghiệp</span>
                </Link>
                <div className="fb-more-wrap" ref={moreMenuRef}>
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
                    subtitle={person.profile.fullName}
                    desktopClassName="fb-popover-menu"
                    items={[
                      {
                        key: "copy-profile",
                        label: "Sao chép liên kết hồ sơ",
                        hint: "Chia sẻ trang cá nhân của bạn",
                        icon: <Copy size={18} />,
                        onClick: () => copyLink(),
                      },
                      {
                        key: "privacy",
                        label: "Cài đặt quyền riêng tư",
                        hint: "Quản lý ai có thể xem thông tin của bạn",
                        icon: <ShareNetwork size={18} />,
                        href: "/settings",
                      },
                    ]}
                  />
                </div>
              </div>
            ) : (
              <div className="fb-action-stack">
                <div className="fb-action-row">
                  <button
                    type="button"
                    className={`btn fb-action-btn ${following ? "btn-outline is-following" : "btn-primary"}`}
                    disabled={followBusy}
                    aria-pressed={following}
                    onClick={() => void toggleFollow()}
                  >
                    {following ? (
                      <UserCheck size={17} weight="bold" />
                    ) : (
                      <UserPlus size={17} weight="bold" />
                    )}
                    <span>
                      {followBusy
                        ? "Đang cập nhật…"
                        : following
                          ? "Đang theo dõi"
                          : "Theo dõi"}
                    </span>
                  </button>

                  <Link
                    href={`/messages?to=${encodeURIComponent(person.id)}`}
                    className="btn btn-outline fb-action-btn"
                  >
                    <ChatCircleText size={17} weight="bold" />
                    <span>Nhắn tin</span>
                  </Link>

                  <div className="fb-more-wrap" ref={moreMenuRef}>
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
                      subtitle={person.profile.fullName}
                      desktopClassName="fb-popover-menu"
                      items={[
                        {
                          key: "copy-profile",
                          label: "Sao chép liên kết hồ sơ",
                          hint: "Lấy đường dẫn chia sẻ trang cá nhân này",
                          icon: <LinkSimple size={18} />,
                          onClick: () => copyLink(),
                        },
                        {
                          key: "report-profile",
                          label: "Báo cáo hồ sơ",
                          hint: "Báo cáo giả mạo, lừa đảo hoặc hành vi vi phạm",
                          icon: <Flag size={18} />,
                          danger: true,
                          onClick: () => setReportProfileOpen(true),
                        },
                      ]}
                    />
                  </div>
                </div>
                {followError && (
                  <small className="fb-inline-error" role="alert">
                    {followError}
                  </small>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Interactive Facebook / Instagram Navigation Tabs */}
        <div className="fb-profile-tabs-bar">
          <nav className="fb-profile-tabs" role="tablist" aria-label="Nội dung hồ sơ">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "posts"}
              className={`fb-tab-btn ${activeTab === "posts" ? "is-active" : ""}`}
              onClick={() => setActiveTab("posts")}
            >
              Bài viết
              <span className="fb-tab-count">{person.posts.length}</span>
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
              aria-selected={activeTab === "photos"}
              className={`fb-tab-btn ${activeTab === "photos" ? "is-active" : ""}`}
              onClick={() => setActiveTab("photos")}
            >
              Ảnh
              {allPhotos.length > 0 && (
                <span className="fb-tab-count">{allPhotos.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "skills"}
              className={`fb-tab-btn ${activeTab === "skills" ? "is-active" : ""}`}
              onClick={() => setActiveTab("skills")}
            >
              Kinh nghiệm &amp; Kỹ năng
            </button>
          </nav>
        </div>
      </article>

      {/* TAB 1: BÀI VIẾT (Facebook 2-Column Layout: Sticky Intro Left + Posts Stream Right) */}
      {activeTab === "posts" && (
        <div className="fb-profile-body-grid">
          <aside className="fb-profile-sidebar">
            <section className="fb-section-card">
              <div className="fb-card-head">
                <h2>Giới thiệu</h2>
              </div>
              <p className="fb-bio-text preserve-lines">
                {person.profile.about ||
                  "Thành viên này chưa thêm lời giới thiệu."}
              </p>

              <ul className="fb-intro-list">
                {person.profile.headline && (
                  <li>
                    <Briefcase size={18} weight="fill" />
                    <span>{person.profile.headline}</span>
                  </li>
                )}
                {workList[0] && (
                  <li>
                    <Buildings size={18} weight="fill" />
                    <span>
                      {workList[0].isCurrent ? "Đang làm việc tại " : "Từng làm việc tại "}
                      <strong>{workList[0].company}</strong>
                    </span>
                  </li>
                )}
                {eduList[0] && (
                  <li>
                    <GraduationCap size={18} weight="fill" />
                    <span>
                      Học tại <strong>{eduList[0].school}</strong>
                    </span>
                  </li>
                )}
                {person.profile.location && (
                  <li>
                    <MapPin size={18} weight="fill" />
                    <span>
                      Sống tại <strong>{person.profile.location}</strong>
                    </span>
                  </li>
                )}
                {joinedLabel && (
                  <li>
                    <CalendarBlank size={18} weight="fill" />
                    <span>Tham gia từ {joinedLabel}</span>
                  </li>
                )}
              </ul>

              {badgeList.length > 0 && (
                <div className="fb-sidebar-badges">
                  <h3>Huy hiệu kỹ năng đã xác thực</h3>
                  <div className="fb-chip-wrap">
                    {badgeList.map((b) => (
                      <span key={b.skillName} className="fb-badge-chip" title={b.courseTitle}>
                        <Medal size={14} weight="fill" /> {b.skillName}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {safeLinks.length > 0 && (
                <div className="fb-sidebar-links">
                  {safeLinks.map(([label, url]) => (
                    <a
                      key={label}
                      href={url}
                      rel="me noopener noreferrer"
                      target="_blank"
                    >
                      <Globe size={15} />
                      <span>{label}</span>
                    </a>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="fb-card-full-btn"
                onClick={() => setActiveTab("about")}
              >
                Xem chi tiết giới thiệu
              </button>
            </section>

            {allPhotos.length > 0 && (
              <section className="fb-section-card">
                <div className="fb-card-head">
                  <h2>Ảnh</h2>
                  <button
                    type="button"
                    className="fb-text-link-btn"
                    onClick={() => setActiveTab("photos")}
                  >
                    Xem tất cả
                  </button>
                </div>
                <div className="fb-photo-mini-grid">
                  {allPhotos.slice(0, 6).map((item, idx) => (
                    <button
                      key={`${item.postId}-${idx}`}
                      type="button"
                      className="fb-photo-mini-tile"
                      onClick={() => setActiveTab("photos")}
                    >
                      <img src={item.url} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>

          <section className="fb-profile-feed-col">
            <div className="fb-feed-header-card">
              <h2>
                Bài viết <span>({person.posts.length})</span>
              </h2>
              {person.isOwnProfile && (
                <Link href="/feed" className="btn btn-primary btn-sm">
                  + Đăng bài mới
                </Link>
              )}
            </div>

            {person.posts.length > 0 ? (
              person.posts.map((post) => (
                <article className="fb-post-card" key={post.id}>
                  <header className="fb-post-head">
                    <div className="fb-post-author">
                      <div className="fb-post-avatar">
                        {person.profile.avatarUrl ? (
                          <img src={person.profile.avatarUrl} alt="" />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </div>
                      <div className="fb-post-author-meta">
                        <div className="fb-post-author-name">
                          <strong>{person.profile.fullName}</strong>
                          <UserStarBadge
                            starTier={person.starTier}
                            verificationStatus={person.verificationStatus}
                            isVerified={person.isVerified}
                            size={13}
                          />
                        </div>
                        <div className="fb-post-sub">
                          <span>@{handle}</span>
                          <span>·</span>
                          <time dateTime={post.createdAt}>
                            {new Date(post.createdAt).toLocaleDateString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                            })}
                          </time>
                        </div>
                      </div>
                    </div>

                    <div className="fb-more-wrap" data-post-menu>
                      <button
                        type="button"
                        className="fb-post-more-btn"
                        aria-label="Tùy chọn bài viết"
                        onClick={() =>
                          setOpenPostMenuId((prev) =>
                            prev === post.id ? null : post.id,
                          )
                        }
                      >
                        <DotsThree size={20} weight="bold" />
                      </button>
                      <ActionMenu
                        open={openPostMenuId === post.id}
                        onClose={() => setOpenPostMenuId(null)}
                        title="Tùy chọn bài viết"
                        subtitle={person.profile.fullName}
                        desktopClassName="fb-popover-menu"
                        items={[
                          {
                            key: "open-feed",
                            label: "Xem trên bảng tin",
                            hint: "Mở bài viết kèm toàn bộ bình luận",
                            icon: <ShareNetwork size={18} />,
                            href: `/feed#${post.id}`,
                          },
                          {
                            key: "copy-post",
                            label: "Sao chép liên kết",
                            hint: "Sao chép đường dẫn để chia sẻ nhanh",
                            icon: <LinkSimple size={18} />,
                            onClick: () =>
                              copyLink(`#${post.id}`, "Đã sao chép liên kết bài viết"),
                          },
                          ...(!person.isOwnProfile
                            ? [
                                {
                                  key: "report-post",
                                  label: "Báo cáo bài viết",
                                  hint: "Báo cáo spam hoặc nội dung vi phạm tiêu chuẩn",
                                  icon: <Flag size={18} />,
                                  danger: true,
                                  onClick: () => setReportPost(post),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  </header>

                  <p className="fb-post-body preserve-lines">{post.content}</p>
                  <PostMedia
                    urls={post.mediaUrls}
                    author={person.profile.fullName}
                  />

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
                      Thảo luận trên bảng tin →
                    </Link>
                  </footer>
                </article>
              ))
            ) : (
              <div className="fb-empty-card">
                <Sparkle size={28} weight="duotone" />
                <h3>Chưa có bài viết công khai</h3>
                <p>
                  {person.isOwnProfile
                    ? "Chia sẻ trải nghiệm nghề nghiệp hoặc dự án của bạn để kết nối với cộng đồng HMB Life."
                    : `${person.profile.fullName} chưa chia sẻ bài viết công khai nào.`}
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: GIỚI THIỆU (Facebook Structured Split About Card) */}
      {activeTab === "about" && (
        <section className="fb-about-split-card">
          <nav className="fb-about-rail" aria-label="Mục giới thiệu">
            <h2>Giới thiệu</h2>
            {(
              [
                ["overview", "Tổng quan"],
                ["work", "Công việc & Học vấn"],
                ["skills", "Kỹ năng & Huy hiệu"],
                ["links", "Liên hệ & Liên kết"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={aboutSection === id ? "is-active" : ""}
                onClick={() => setAboutSection(id)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="fb-about-detail">
            {aboutSection === "overview" && (
              <div className="fb-about-group">
                <h3>Tổng quan hồ sơ</h3>
                <p className="fb-bio-text preserve-lines">
                  {person.profile.about ||
                    "Thành viên này chưa thêm tiểu sử chi tiết."}
                </p>
                <div className="fb-about-rows">
                  <div className="fb-about-row">
                    <span className="fb-about-icon">
                      <Briefcase size={18} />
                    </span>
                    <div>
                      <strong>{person.profile.headline || "Thành viên HMB Life"}</strong>
                      <small>Chức danh nghề nghiệp</small>
                    </div>
                  </div>
                  <div className="fb-about-row">
                    <span className="fb-about-icon">
                      <MapPin size={18} />
                    </span>
                    <div>
                      <strong>{person.profile.location || "Chưa cập nhật địa điểm"}</strong>
                      <small>Khu vực hoạt động</small>
                    </div>
                  </div>
                  {joinedLabel && (
                    <div className="fb-about-row">
                      <span className="fb-about-icon">
                        <CalendarBlank size={18} />
                      </span>
                      <div>
                        <strong>Tham gia từ {joinedLabel}</strong>
                        <small>Thành viên cộng đồng HMB Life</small>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {aboutSection === "work" && (
              <div className="fb-about-group">
                <h3>Kinh nghiệm làm việc</h3>
                {workList.length > 0 ? (
                  <div className="fb-about-rows">
                    {workList.map((w) => (
                      <div className="fb-about-row" key={w.id}>
                        <span className="fb-about-icon">
                          <Buildings size={18} />
                        </span>
                        <div>
                          <strong>
                            {w.position} · {w.company}
                          </strong>
                          <small>
                            {w.startDate ? w.startDate.slice(0, 7) : "Trước đây"} –{" "}
                            {w.isCurrent
                              ? "Hiện tại"
                              : w.endDate
                                ? w.endDate.slice(0, 7)
                                : "Đã kết thúc"}
                          </small>
                          {w.description && <p>{w.description}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="fb-muted-line">Chưa cập nhật kinh nghiệm làm việc.</p>
                )}

                <h3 style={{ marginTop: 24 }}>Học vấn</h3>
                {eduList.length > 0 ? (
                  <div className="fb-about-rows">
                    {eduList.map((ed) => (
                      <div className="fb-about-row" key={ed.id}>
                        <span className="fb-about-icon">
                          <GraduationCap size={18} />
                        </span>
                        <div>
                          <strong>{ed.school}</strong>
                          <small>
                            {[ed.degree, ed.major].filter(Boolean).join(" · ") || "Chuyên ngành"}
                            {ed.startYear ? ` (${ed.startYear}${ed.endYear ? `–${ed.endYear}` : ""})` : ""}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="fb-muted-line">Chưa cập nhật thông tin học vấn.</p>
                )}
              </div>
            )}

            {aboutSection === "skills" && (
              <div className="fb-about-group">
                <h3>Huy hiệu kỹ năng đã xác thực</h3>
                {badgeList.length > 0 ? (
                  <div className="fb-chip-wrap" style={{ marginBottom: 20 }}>
                    {badgeList.map((b) => (
                      <span key={b.skillName} className="fb-badge-chip">
                        <Medal size={15} weight="fill" /> {b.skillName} — {b.courseTitle}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="fb-muted-line">Chưa có huy hiệu khóa học nào.</p>
                )}

                <h3>Kỹ năng chuyên môn</h3>
                {skillList.length > 0 ? (
                  <div className="fb-chip-wrap">
                    {skillList.map((s) => (
                      <span key={s.name} className="fb-skill-pill">
                        {s.name}
                        {s.yearsExp ? ` · ${s.yearsExp} năm` : ""}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="fb-muted-line">Chưa cập nhật kỹ năng chuyên môn.</p>
                )}
              </div>
            )}

            {aboutSection === "links" && (
              <div className="fb-about-group">
                <h3>Liên hệ &amp; Liên kết công khai</h3>
                <div className="fb-about-rows">
                  <div className="fb-about-row">
                    <span className="fb-about-icon">
                      <LinkSimple size={18} />
                    </span>
                    <div>
                      <strong>/u/{handle}</strong>
                      <small>Đường dẫn hồ sơ công khai HMB Life</small>
                    </div>
                  </div>
                  {safeLinks.map(([label, url]) => (
                    <div className="fb-about-row" key={label}>
                      <span className="fb-about-icon">
                        <Globe size={18} />
                      </span>
                      <div>
                        <a href={url} target="_blank" rel="me noopener noreferrer">
                          <strong>{label}</strong>
                        </a>
                        <small>{url}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: ẢNH (Instagram-style 3-column Square Photo Grid) */}
      {activeTab === "photos" && (
        <section className="fb-section-card">
          <div className="fb-card-head">
            <h2>Ảnh đã chia sẻ ({allPhotos.length})</h2>
          </div>
          {allPhotos.length > 0 ? (
            <div className="fb-ig-photo-grid">
              {allPhotos.map((item, idx) => (
                <Link
                  key={`${item.postId}-${idx}`}
                  href={`/feed#${item.postId}`}
                  className="fb-ig-photo-tile"
                >
                  <img src={item.url} alt={item.excerpt || "Ảnh bài viết"} loading="lazy" />
                  <div className="fb-ig-photo-overlay">
                    <span>{item.excerpt || "Xem bài viết"}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="fb-empty-inline">
              <ImageIcon size={28} weight="duotone" />
              <p>Chưa có hình ảnh nào được chia sẻ trên hồ sơ này.</p>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: KINH NGHIỆM & KỸ NĂNG */}
      {activeTab === "skills" && (
        <div className="fb-skills-grid">
          <section className="fb-section-card">
            <div className="fb-card-head">
              <h2>Kinh nghiệm làm việc</h2>
            </div>
            {workList.length > 0 ? (
              <div className="fb-about-rows">
                {workList.map((w) => (
                  <div className="fb-about-row" key={w.id}>
                    <span className="fb-about-icon">
                      <Buildings size={18} />
                    </span>
                    <div>
                      <strong>{w.position}</strong>
                      <small>
                        {w.company} · {w.startDate ? w.startDate.slice(0, 7) : "Trước đây"} –{" "}
                        {w.isCurrent ? "Hiện tại" : w.endDate ? w.endDate.slice(0, 7) : ""}
                      </small>
                      {w.description && <p>{w.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="fb-muted-line">Chưa cập nhật kinh nghiệm làm việc.</p>
            )}
          </section>

          <section className="fb-section-card">
            <div className="fb-card-head">
              <h2>Kỹ năng &amp; Học vấn</h2>
            </div>
            {skillList.length > 0 && (
              <div className="fb-chip-wrap" style={{ marginBottom: 18 }}>
                {skillList.map((s) => (
                  <span key={s.name} className="fb-skill-pill">
                    {s.name}
                    {s.yearsExp ? ` · ${s.yearsExp} năm` : ""}
                  </span>
                ))}
              </div>
            )}
            {eduList.length > 0 ? (
              <div className="fb-about-rows">
                {eduList.map((ed) => (
                  <div className="fb-about-row" key={ed.id}>
                    <span className="fb-about-icon">
                      <GraduationCap size={18} />
                    </span>
                    <div>
                      <strong>{ed.school}</strong>
                      <small>
                        {[ed.degree, ed.major].filter(Boolean).join(" · ")}
                        {ed.startYear ? ` (${ed.startYear}–${ed.endYear || "Nay"})` : ""}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              !skillList.length && (
                <p className="fb-muted-line">Chưa có kỹ năng hoặc học vấn được chia sẻ.</p>
              )
            )}
          </section>
        </div>
      )}

      {/* Followers / Following Modal */}
      {followModalTab !== null && (
        <FollowListModal
          open={true}
          userId={person.id}
          ownerName={person.profile.fullName}
          initialTab={followModalTab}
          initialFollowerCount={followerCount}
          initialFollowingCount={followingCount}
          onClose={() => setFollowModalTab(null)}
          onCountsChange={({ followerCount: fc, followingCount: fgc }) => {
            setFollowerCount(fc);
            setFollowingCount(fgc);
          }}
        />
      )}

      {/* Profile Report Dialog (opened cleanly from ••• menu) */}
      {reportProfileOpen && (
        <ReportDialog
          key={`PROFILE:${person.id}`}
          open={true}
          targetType="PROFILE"
          targetId={person.id}
          targetPreview={`${person.profile.fullName} (@${handle})`}
          onClose={() => setReportProfileOpen(false)}
        />
      )}

      {/* Post Report Dialog (opened cleanly from post ••• menu) */}
      {reportPost && (
        <ReportDialog
          key={`POST:${reportPost.id}`}
          open={true}
          targetType="POST"
          targetId={reportPost.id}
          targetPreview={reportPost.content}
          onClose={() => setReportPost(null)}
        />
      )}
    </div>
  );
}
