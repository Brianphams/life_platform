"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  Article,
  ArrowRight,
  Briefcase,
  Buildings,
  ChatCircleText,
  Clock,
  Crown,
  GraduationCap,
  Heart,
  MagnifyingGlass,
  MapPin,
  SealCheck,
  Sparkle,
  SquaresFour,
  UserCheck,
  UserPlus,
  Users,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

type SearchCategory =
  | "all"
  | "people"
  | "posts"
  | "companies"
  | "jobs"
  | "groups"
  | "courses";

type SearchPerson = {
  id: string;
  username?: string | null;
  public_slug?: string | null;
  full_name: string;
  headline?: string | null;
  about?: string | null;
  location?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean | number;
  verification_status?: string;
  star_tier?: string;
  follower_count?: number;
  post_count?: number;
  is_following?: boolean;
  is_self?: boolean;
};

type SearchCompany = {
  id: string;
  name: string;
  slug?: string;
  industry?: string | null;
  org_type?: string | null;
  description?: string | null;
  logo_url?: string | null;
  address?: string | null;
  location?: string | null;
  is_verified?: boolean | number;
  open_jobs_count?: number;
  follower_count?: number;
};

type SearchJob = {
  id: string;
  title: string;
  location?: string | null;
  job_type?: string | null;
  level?: string | null;
  is_remote?: boolean;
  min_salary?: number | null;
  max_salary?: number | null;
  salary_currency?: string | null;
  required_skills?: string[];
  company_id: string;
  company_name: string;
  company_logo_url?: string | null;
  company_verified?: boolean;
  is_sponsored?: boolean;
  is_vip_ad?: boolean;
};

type SearchPost = {
  id: string;
  content: string;
  media_urls?: string[];
  like_count?: number;
  comment_count?: number;
  created_at: string;
  author_id?: string;
  username?: string | null;
  public_slug?: string | null;
  full_name?: string | null;
  headline?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean;
  verification_status?: string;
  star_tier?: string;
};

type SearchGroup = {
  id: string;
  title: string;
  member_count: number;
  last_message_at?: string | null;
  members?: {
    username?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  }[];
};

type SearchCourse = {
  id: string;
  title: string;
  category?: string | null;
  skill_name?: string | null;
  duration_minutes?: number;
  level?: string | null;
  summary?: string | null;
};

type SearchCounts = Record<SearchCategory, number>;

type SearchResult = {
  jobs: SearchJob[];
  companies: SearchCompany[];
  people: SearchPerson[];
  posts: SearchPost[];
  groups?: SearchGroup[];
  courses?: SearchCourse[];
  counts?: SearchCounts;
};

const CATEGORIES: {
  id: SearchCategory;
  label: string;
  icon: typeof SquaresFour;
}[] = [
  { id: "all", label: "Tất cả", icon: SquaresFour },
  { id: "people", label: "Mọi người", icon: Users },
  { id: "posts", label: "Bài viết", icon: Article },
  { id: "companies", label: "Công ty", icon: Buildings },
  { id: "jobs", label: "Việc làm", icon: Briefcase },
  { id: "groups", label: "Nhóm", icon: UsersThree },
  { id: "courses", label: "Khóa học", icon: GraduationCap },
];

const QUICK_SUGGESTIONS = [
  "React",
  "Product",
  "Fintech",
  "VinaCloud",
  "AI",
  "Frontend",
  "Kinh doanh",
];

function getInitials(name?: string | null) {
  return (
    String(name || "ND")
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "ND"
  );
}

function formatSalary(job: SearchJob) {
  if (job.min_salary == null && job.max_salary == null) return "Lương thỏa thuận";
  const fmt = (n: number) => formatDotNumber(n);
  const curr = job.salary_currency || "VND";
  if (job.min_salary != null && job.max_salary != null) {
    return `${fmt(job.min_salary)} – ${fmt(job.max_salary)} ${curr}`;
  }
  if (job.min_salary != null) return `Từ ${fmt(job.min_salary)} ${curr}`;
  return `Đến ${fmt(job.max_salary as number)} ${curr}`;
}

function highlightMatch(text: string, term: string) {
  const clean = term.trim();
  if (!clean) return text;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="fb-search-hl">{text.slice(idx, idx + clean.length)}</mark>
      {text.slice(idx + clean.length)}
    </>
  );
}

export function SearchPage() {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<SearchCategory>("all");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [followMap, setFollowMap] = useState<Record<string, boolean>>({});
  const [followBusyId, setFollowBusyId] = useState<string>("");

  const runSearch = useCallback(
    async (term: string, cat: SearchCategory) => {
      const clean = term.trim();
      setSubmittedQuery(clean);
      if (!clean) {
        setResults(null);
        setError("");
        return;
      }
      setBusy(true);
      setError("");
      try {
        const limit = cat === "all" ? 6 : 24;
        const data = (await accountRequest(
          `search?q=${encodeURIComponent(clean)}&type=${encodeURIComponent(cat)}&limit=${limit}`,
        )) as SearchResult;
        setResults(data);
        const nextFollow: Record<string, boolean> = {};
        for (const p of data.people || []) {
          nextFollow[p.id] = Boolean(p.is_following);
        }
        setFollowMap((prev) => ({ ...prev, ...nextFollow }));
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Không thể tìm kiếm lúc này.",
        );
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get("q") || "";
    const rawType = (params.get("type") || "all").toLowerCase();
    const initialCat: SearchCategory = CATEGORIES.some((c) => c.id === rawType)
      ? (rawType as SearchCategory)
      : "all";
    setQuery(initialQ);
    setActiveCategory(initialCat);
    if (initialQ.trim()) {
      void runSearch(initialQ, initialCat);
    }
  }, [runSearch]);

  function syncUrl(q: string, cat: SearchCategory) {
    const url = new URL(window.location.href);
    if (q.trim()) url.searchParams.set("q", q.trim());
    else url.searchParams.delete("q");
    if (cat !== "all") url.searchParams.set("type", cat);
    else url.searchParams.delete("type");
    window.history.replaceState({}, "", url.pathname + url.search);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    syncUrl(query, activeCategory);
    void runSearch(query, activeCategory);
  }

  function handleSelectCategory(cat: SearchCategory) {
    setActiveCategory(cat);
    const activeTerm = submittedQuery || query;
    syncUrl(activeTerm, cat);
    if (activeTerm.trim()) {
      void runSearch(activeTerm, cat);
    }
  }

  function handleQuickChip(chip: string) {
    setQuery(chip);
    setActiveCategory("all");
    syncUrl(chip, "all");
    void runSearch(chip, "all");
  }

  async function toggleFollowPerson(person: SearchPerson) {
    const isCurrentlyFollowing = Boolean(followMap[person.id]);
    setFollowBusyId(person.id);
    try {
      const res = await accountRequest(
        `social/users/${person.id}/follow`,
        isCurrentlyFollowing ? "DELETE" : "POST",
      );
      setFollowMap((prev) => ({ ...prev, [person.id]: Boolean(res.following) }));
      setResults((prev) =>
        prev
          ? {
              ...prev,
              people: prev.people.map((p) =>
                p.id === person.id
                  ? {
                      ...p,
                      is_following: Boolean(res.following),
                      follower_count:
                        typeof res.followerCount === "number"
                          ? res.followerCount
                          : p.follower_count,
                    }
                  : p,
              ),
            }
          : prev,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Vui lòng đăng nhập để theo dõi thành viên.",
      );
    } finally {
      setFollowBusyId("");
    }
  }

  const counts: SearchCounts = useMemo(() => {
    if (results?.counts) return results.counts;
    const people = results?.people?.length || 0;
    const posts = results?.posts?.length || 0;
    const companies = results?.companies?.length || 0;
    const jobs = results?.jobs?.length || 0;
    const groups = results?.groups?.length || 0;
    const courses = results?.courses?.length || 0;
    return {
      all: people + posts + companies + jobs + groups + courses,
      people,
      posts,
      companies,
      jobs,
      groups,
      courses,
    };
  }, [results]);

  const people = results?.people || [];
  const companies = results?.companies || [];
  const jobs = results?.jobs || [];
  const posts = results?.posts || [];
  const groups = results?.groups || [];
  const courses = results?.courses || [];

  const renderPersonCard = (person: SearchPerson) => {
    const handle = person.username || person.public_slug || person.id;
    const isFollowing = Boolean(followMap[person.id]);
    return (
      <article className="fb-search-person-card" key={person.id}>
        <Link
          href={`/u/${encodeURIComponent(handle)}`}
          className="fb-search-avatar-link"
        >
          <div className="fb-search-avatar is-round">
            {person.avatar_url ? (
              <img src={person.avatar_url} alt={person.full_name} />
            ) : (
              <span>{getInitials(person.full_name)}</span>
            )}
          </div>
        </Link>

        <div className="fb-search-item-body">
          <div className="fb-search-title-row">
            <Link
              href={`/u/${encodeURIComponent(handle)}`}
              className="fb-search-name"
            >
              {person.full_name}
            </Link>
            <UserStarBadge
              starTier={person.star_tier}
              verificationStatus={person.verification_status}
              isVerified={Boolean(person.is_verified)}
              size={14}
            />
            {person.username && (
              <span className="fb-search-handle">@{person.username}</span>
            )}
          </div>

          <p className="fb-search-subline fb-search-subline-flex">
            <span>
              {person.headline || "Thành viên HMB Life"}
              {person.location ? ` · ${person.location}` : ""}
            </span>
            <UserVerifiedBadge
              verificationStatus={person.verification_status}
              isVerified={Boolean(person.is_verified)}
              compact
            />
          </p>

          <div className="fb-search-meta-pills">
            <span>
              <strong>{formatDotNumber(person.follower_count || 0)}</strong> người theo dõi
            </span>
            {(person.post_count || 0) > 0 && (
              <>
                <span>·</span>
                <span>{formatDotNumber(person.post_count)} bài viết</span>
              </>
            )}
          </div>
        </div>

        <div className="fb-search-item-actions">
          {!person.is_self ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${isFollowing ? "btn-outline" : "btn-primary"}`}
                disabled={followBusyId === person.id}
                onClick={() => void toggleFollowPerson(person)}
              >
                {isFollowing ? (
                  <>
                    <UserCheck size={15} weight="bold" />
                    <span>Đang theo dõi</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={15} weight="bold" />
                    <span>Theo dõi</span>
                  </>
                )}
              </button>
              <Link
                href={`/messages?to=${encodeURIComponent(person.id)}`}
                className="fb-search-icon-btn"
                title={`Nhắn tin cho ${person.full_name}`}
                aria-label={`Nhắn tin cho ${person.full_name}`}
              >
                <ChatCircleText size={17} />
              </Link>
            </>
          ) : (
            <Link href="/profile" className="btn btn-outline btn-sm">
              Hồ sơ của bạn
            </Link>
          )}
        </div>
      </article>
    );
  };

  const renderCompanyCard = (company: SearchCompany) => (
    <article className="fb-search-person-card" key={company.id}>
      <Link href={`/company/${company.id}`} className="fb-search-avatar-link">
        <div className="fb-search-avatar is-square">
          {company.logo_url ? (
            <img src={company.logo_url} alt={company.name} />
          ) : (
            <span>{getInitials(company.name)}</span>
          )}
        </div>
      </Link>

      <div className="fb-search-item-body">
        <div className="fb-search-title-row">
          <Link href={`/company/${company.id}`} className="fb-search-name">
            {company.name}
          </Link>
          {Boolean(company.is_verified) && (
            <span className="fb-verified-org-pill" title="Doanh nghiệp đã xác thực">
              <SealCheck size={15} weight="fill" />
            </span>
          )}
        </div>
        <p className="fb-search-subline">
          {[company.industry, company.address || company.location]
            .filter(Boolean)
            .join(" · ") || "Doanh nghiệp trên HMB Life"}
        </p>
        <div className="fb-search-meta-pills">
          <span className="fb-search-pill-ok">
            {formatDotNumber(company.open_jobs_count || 0)} vị trí đang tuyển
          </span>
          <span>·</span>
          <span>{formatDotNumber(company.follower_count || 0)} người theo dõi</span>
        </div>
      </div>

      <div className="fb-search-item-actions">
        <Link href={`/company/${company.id}`} className="btn btn-outline btn-sm">
          Xem trang
        </Link>
      </div>
    </article>
  );

  const renderJobCard = (job: SearchJob) => (
    <article
      className={`fb-search-job-card ${job.is_vip_ad ? "is-vip-ad" : job.is_sponsored ? "is-sponsored-ad" : ""}`}
      key={job.id}
    >
      {(job.is_vip_ad || job.is_sponsored) && (
        <div className="fb-search-ad-row">
          {job.is_vip_ad ? (
            <>
              <span className="vip-ad-badge is-compact">
                <Crown size={12} weight="fill" />
                <span>VIP · Đề xuất hàng đầu</span>
              </span>
              <span className="vip-ad-subtag">Ghim Top</span>
            </>
          ) : (
            <span className="sponsored-ad-badge is-compact">
              <Sparkle size={12} weight="fill" />
              <span>Được tài trợ</span>
            </span>
          )}
        </div>
      )}
      <div className="fb-search-job-head">
        <div className="fb-search-avatar is-square is-sm">
          {job.company_logo_url ? (
            <img src={job.company_logo_url} alt={job.company_name} />
          ) : (
            <span>{getInitials(job.company_name)}</span>
          )}
        </div>
        <div className="fb-search-item-body">
          <Link href={`/jobs/${job.id}`} className="fb-search-name">
            {job.title}
          </Link>
          <p className="fb-search-subline">
            <Link href={`/company/${job.company_id}`}>{job.company_name}</Link>
            {job.location ? (
              <>
                {" · "}
                <MapPin size={13} style={{ verticalAlign: "-2px" }} />{" "}
                {job.location}
              </>
            ) : null}
          </p>
        </div>
        <span className="fb-search-salary-pill">{formatSalary(job)}</span>
      </div>
      <div className="fb-search-job-foot">
        <div className="fb-search-tags">
          {job.level && <span>{job.level}</span>}
          <span>{job.is_remote ? "Remote / Hybrid" : "Tại văn phòng"}</span>
          {(job.required_skills || []).slice(0, 3).map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        <Link
          href={`/jobs/${job.id}`}
          className={`btn btn-primary btn-sm ${job.is_vip_ad ? "apply-btn-vip" : ""}`}
        >
          {job.is_vip_ad ? "Ứng tuyển ưu tiên" : "Ứng tuyển"}
        </Link>
      </div>
    </article>
  );

  const renderGroupCard = (group: SearchGroup) => (
    <article className="fb-search-person-card" key={group.id}>
      <div className="fb-search-avatar is-group">
        <UsersThree size={24} weight="fill" />
      </div>
      <div className="fb-search-item-body">
        <div className="fb-search-title-row">
          <Link
            href={`/messages?conversationId=${encodeURIComponent(group.id)}`}
            className="fb-search-name"
          >
            {group.title || "Nhóm trò chuyện"}
          </Link>
        </div>
        <p className="fb-search-subline">
          Nhóm cộng đồng · {formatDotNumber(group.member_count)} thành viên
        </p>
        {group.members && group.members.length > 0 && (
          <div className="fb-search-meta-pills">
            <span>
              Thành viên:{" "}
              {group.members
                .map((m) => m.full_name || m.username)
                .filter(Boolean)
                .slice(0, 3)
                .join(", ")}
            </span>
          </div>
        )}
      </div>
      <div className="fb-search-item-actions">
        <Link
          href={`/messages?conversationId=${encodeURIComponent(group.id)}`}
          className="btn btn-outline btn-sm"
        >
          Mở nhóm
        </Link>
      </div>
    </article>
  );

  const renderPostCard = (post: SearchPost) => {
    const authorHandle = post.username || post.public_slug || post.author_id || "";
    const preview =
      post.content.length > 260 ? `${post.content.slice(0, 260)}…` : post.content;
    return (
      <article className="fb-search-post-card" key={post.id}>
        <div className="fb-search-post-head">
          <div className="fb-search-avatar is-round is-sm">
            {post.avatar_url ? (
              <img src={post.avatar_url} alt={post.full_name || "Thành viên"} />
            ) : (
              <span>{getInitials(post.full_name)}</span>
            )}
          </div>
          <div className="fb-search-item-body">
            <div className="fb-search-title-row">
              {authorHandle ? (
                <Link
                  href={`/u/${encodeURIComponent(authorHandle)}`}
                  className="fb-search-name"
                >
                  {post.full_name || "Thành viên Life"}
                </Link>
              ) : (
                <strong className="fb-search-name">
                  {post.full_name || "Thành viên Life"}
                </strong>
              )}
              <UserStarBadge
                starTier={post.star_tier}
                verificationStatus={post.verification_status}
                isVerified={Boolean(post.is_verified)}
                size={13}
              />
            </div>
            <p className="fb-search-subline">
              {post.username ? `@${post.username} · ` : ""}
              {new Date(post.created_at).toLocaleDateString("vi-VN")}
            </p>
          </div>
        </div>

        <p className="fb-search-post-excerpt preserve-lines">
          {highlightMatch(preview, submittedQuery)}
        </p>

        {post.media_urls && post.media_urls.length > 0 && (
          <div className="fb-search-post-thumb">
            <img src={post.media_urls[0]} alt="" loading="lazy" />
          </div>
        )}

        <div className="fb-search-post-foot">
          <span>
            <Heart size={14} weight="fill" /> {formatDotNumber(post.like_count || 0)} thích ·{" "}
            <ChatCircleText size={14} /> {formatDotNumber(post.comment_count || 0)} bình luận
          </span>
          <Link href={`/feed#${post.id}`} className="fb-post-detail-link">
            Xem bài viết →
          </Link>
        </div>
      </article>
    );
  };

  const renderCourseCard = (course: SearchCourse) => (
    <article className="fb-search-person-card" key={course.id}>
      <div className="fb-search-avatar is-course">
        <GraduationCap size={24} weight="fill" />
      </div>
      <div className="fb-search-item-body">
        <div className="fb-search-title-row">
          <Link
            href={`/career-growth?tab=edu&courseId=${encodeURIComponent(course.id)}`}
            className="fb-search-name"
          >
            {course.title}
          </Link>
        </div>
        <p className="fb-search-subline">
          {[course.skill_name, course.category, course.level]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="fb-search-meta-pills">
          <span>
            <Clock size={13} style={{ verticalAlign: "-2px" }} />{" "}
            {course.duration_minutes || 15} phút
          </span>
          {course.summary && (
            <>
              <span>·</span>
              <span className="fb-clamp-1">{course.summary}</span>
            </>
          )}
        </div>
      </div>
      <div className="fb-search-item-actions">
        <Link
          href={`/career-growth?tab=edu&courseId=${encodeURIComponent(course.id)}`}
          className="btn btn-outline btn-sm"
        >
          Vào học
        </Link>
      </div>
    </article>
  );

  const hasAnyResults = counts.all > 0;

  return (
    <div className="fb-search-layout">
      {/* Left Sticky Category Sidebar (Facebook / Instagram Style) */}
      <aside className="fb-search-sidebar" aria-label="Bộ lọc danh mục tìm kiếm">
        <div className="fb-search-sidebar-head">
          <h1>Kết quả tìm kiếm</h1>
          {submittedQuery && (
            <p>
              Từ khóa: <strong>“{submittedQuery}”</strong>
            </p>
          )}
        </div>

        <nav className="fb-search-cat-list" role="tablist">
          {CATEGORIES.map(({ id, label, icon: Icon }) => {
            const count = results ? counts[id] : null;
            const active = activeCategory === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`fb-search-cat-btn ${active ? "is-active" : ""}`}
                onClick={() => handleSelectCategory(id)}
              >
                <span className="fb-search-cat-icon">
                  <Icon size={18} weight={active ? "fill" : "regular"} />
                </span>
                <span className="fb-search-cat-label">{label}</span>
                {count !== null && (
                  <span className="fb-search-cat-count">{formatDotNumber(count)}</span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Search Column */}
      <main className="fb-search-main">
        {/* Search Form Bar */}
        <form className="fb-search-bar" onSubmit={handleSubmit} role="search">
          <MagnifyingGlass size={20} className="fb-search-bar-icon" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={120}
            aria-label="Tìm kiếm trên HMB Life"
            placeholder="Tìm người dùng (@handle), công ty, việc làm, nhóm hoặc bài viết…"
          />
          {query && (
            <button
              type="button"
              className="fb-search-clear-btn"
              aria-label="Xóa từ khóa"
              onClick={() => {
                setQuery("");
                setSubmittedQuery("");
                setResults(null);
                syncUrl("", activeCategory);
              }}
            >
              <X size={16} />
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Đang tìm…" : "Tìm kiếm"}
          </button>
        </form>

        {/* Mobile Category Pill Strip */}
        <div className="fb-search-mobile-cats" role="tablist" aria-label="Danh mục tìm kiếm">
          {CATEGORIES.map(({ id, label }) => {
            const count = results ? counts[id] : null;
            const active = activeCategory === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`fb-search-mobile-pill ${active ? "is-active" : ""}`}
                onClick={() => handleSelectCategory(id)}
              >
                {label}
                {count !== null ? ` (${formatDotNumber(count)})` : ""}
              </button>
            );
          })}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {/* Initial Discovery State (No query yet) */}
        {!submittedQuery && !busy && (
          <section className="fb-search-welcome-card">
            <div className="fb-search-welcome-icon">
              <MagnifyingGlass size={28} weight="duotone" />
            </div>
            <h2>Khám phá toàn bộ hệ sinh thái HMB Life</h2>
            <p>
              Tìm nhanh đồng nghiệp theo tên hoặc <code>@handle</code>, công ty đang tuyển dụng,
              việc làm, nhóm trò chuyện, bài viết chia sẻ và khóa học kỹ năng.
            </p>
            <div className="fb-search-suggest-row">
              <span>Gợi ý phổ biến:</span>
              {QUICK_SUGGESTIONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="fb-search-suggest-chip"
                  onClick={() => handleQuickChip(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Loading Skeleton */}
        {busy && (
          <div className="fb-search-section-card">
            <div className="form-skeleton" role="status" aria-label="Đang tìm kiếm">
              <div />
              <div />
              <div />
            </div>
          </div>
        )}

        {/* Results Area */}
        {!busy && results && submittedQuery && (
          <>
            {/* Empty Overall */}
            {activeCategory === "all" && !hasAnyResults && (
              <section className="fb-search-welcome-card">
                <h2>Không tìm thấy kết quả cho “{submittedQuery}”</h2>
                <p>
                  Thử kiểm tra chính tả, rút gọn từ khóa hoặc chọn một chủ đề phổ biến bên dưới.
                </p>
                <div className="fb-search-suggest-row">
                  {QUICK_SUGGESTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="fb-search-suggest-chip"
                      onClick={() => handleQuickChip(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ALL TAB — Smart Grouped Cards (ONLY renders non-empty categories!) */}
            {activeCategory === "all" && hasAnyResults && (
              <div className="fb-search-sections-stack">
                {people.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <Users size={19} weight="fill" /> Mọi người{" "}
                        <span>({counts.people})</span>
                      </h2>
                      {counts.people > people.length || counts.people > 0 ? (
                        <button
                          type="button"
                          className="fb-search-see-all"
                          onClick={() => handleSelectCategory("people")}
                        >
                          Xem tất cả <ArrowRight size={14} />
                        </button>
                      ) : null}
                    </header>
                    <div className="fb-search-cards-list">
                      {people.slice(0, 4).map(renderPersonCard)}
                    </div>
                  </section>
                )}

                {companies.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <Buildings size={19} weight="fill" /> Công ty{" "}
                        <span>({counts.companies})</span>
                      </h2>
                      <button
                        type="button"
                        className="fb-search-see-all"
                        onClick={() => handleSelectCategory("companies")}
                      >
                        Xem tất cả <ArrowRight size={14} />
                      </button>
                    </header>
                    <div className="fb-search-cards-list">
                      {companies.slice(0, 4).map(renderCompanyCard)}
                    </div>
                  </section>
                )}

                {jobs.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <Briefcase size={19} weight="fill" /> Việc làm{" "}
                        <span>({formatDotNumber(counts.jobs)})</span>
                      </h2>
                      <button
                        type="button"
                        className="fb-search-see-all"
                        onClick={() => handleSelectCategory("jobs")}
                      >
                        Xem tất cả <ArrowRight size={14} />
                      </button>
                    </header>
                    <div className="fb-search-cards-list">
                      {jobs.slice(0, 4).map(renderJobCard)}
                    </div>
                  </section>
                )}

                {groups.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <UsersThree size={19} weight="fill" /> Nhóm{" "}
                        <span>({counts.groups})</span>
                      </h2>
                      <button
                        type="button"
                        className="fb-search-see-all"
                        onClick={() => handleSelectCategory("groups")}
                      >
                        Xem tất cả <ArrowRight size={14} />
                      </button>
                    </header>
                    <div className="fb-search-cards-list">
                      {groups.slice(0, 4).map(renderGroupCard)}
                    </div>
                  </section>
                )}

                {posts.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <Article size={19} weight="fill" /> Bài viết{" "}
                        <span>({counts.posts})</span>
                      </h2>
                      <button
                        type="button"
                        className="fb-search-see-all"
                        onClick={() => handleSelectCategory("posts")}
                      >
                        Xem tất cả <ArrowRight size={14} />
                      </button>
                    </header>
                    <div className="fb-search-cards-list">
                      {posts.slice(0, 4).map(renderPostCard)}
                    </div>
                  </section>
                )}

                {courses.length > 0 && (
                  <section className="fb-search-section-card">
                    <header className="fb-search-section-head">
                      <h2>
                        <GraduationCap size={19} weight="fill" /> Khóa học &amp; Kỹ năng{" "}
                        <span>({counts.courses})</span>
                      </h2>
                      <button
                        type="button"
                        className="fb-search-see-all"
                        onClick={() => handleSelectCategory("courses")}
                      >
                        Xem tất cả <ArrowRight size={14} />
                      </button>
                    </header>
                    <div className="fb-search-cards-list">
                      {courses.slice(0, 4).map(renderCourseCard)}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* SINGLE CATEGORY VIEW */}
            {activeCategory === "people" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <Users size={19} weight="fill" /> Mọi người{" "}
                    <span>({counts.people})</span>
                  </h2>
                </header>
                {people.length ? (
                  <div className="fb-search-cards-list">
                    {people.map(renderPersonCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy thành viên phù hợp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}

            {activeCategory === "companies" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <Buildings size={19} weight="fill" /> Công ty{" "}
                    <span>({counts.companies})</span>
                  </h2>
                </header>
                {companies.length ? (
                  <div className="fb-search-cards-list">
                    {companies.map(renderCompanyCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy doanh nghiệp phù hợp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}

            {activeCategory === "jobs" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <Briefcase size={19} weight="fill" /> Việc làm{" "}
                    <span>({formatDotNumber(counts.jobs)})</span>
                  </h2>
                </header>
                {jobs.length ? (
                  <div className="fb-search-cards-list">
                    {jobs.map(renderJobCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy vị trí tuyển dụng phù hợp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}

            {activeCategory === "groups" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <UsersThree size={19} weight="fill" /> Nhóm{" "}
                    <span>({counts.groups})</span>
                  </h2>
                </header>
                {groups.length ? (
                  <div className="fb-search-cards-list">
                    {groups.map(renderGroupCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy nhóm trò chuyện nào khớp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}

            {activeCategory === "posts" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <Article size={19} weight="fill" /> Bài viết{" "}
                    <span>({counts.posts})</span>
                  </h2>
                </header>
                {posts.length ? (
                  <div className="fb-search-cards-list">
                    {posts.map(renderPostCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy bài viết công khai nào khớp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}

            {activeCategory === "courses" && (
              <section className="fb-search-section-card">
                <header className="fb-search-section-head">
                  <h2>
                    <GraduationCap size={19} weight="fill" /> Khóa học &amp; Kỹ năng{" "}
                    <span>({counts.courses})</span>
                  </h2>
                </header>
                {courses.length ? (
                  <div className="fb-search-cards-list">
                    {courses.map(renderCourseCard)}
                  </div>
                ) : (
                  <p className="fb-search-empty-cat">
                    Không tìm thấy khóa học nào khớp với “{submittedQuery}”.
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
