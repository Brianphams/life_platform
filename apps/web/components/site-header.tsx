"use client";
import Link from "next/link";
import { LifeMark } from "./life-mark";
import { AppearanceMenu } from "./appearance-menu";
import { SignOutButton } from "./sign-out-button";
import { UserStarBadge } from "./user-star-badge";
import { formatDotNumber } from "../lib/format";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  House,
  Briefcase,
  Users,
  ChatCircle,
  Bell,
  MagnifyingGlass,
  List,
  X,
  UserCircle,
  BookmarkSimple,
  FileText,
  Gear,
  GraduationCap,
  Buildings,
  Compass,
  ShieldStar,
  ArrowUpRight,
  Sparkle,
  Crown,
} from "@phosphor-icons/react";

const links = [
  { href: "/feed", label: "Bảng tin", icon: House },
  { href: "/network", label: "Mạng lưới", icon: Users },
  { href: "/jobs", label: "Việc làm", icon: Briefcase },
  { href: "/ai-coach", label: "Luyện AI", icon: Sparkle },
  { href: "/messages", label: "Tin nhắn", icon: ChatCircle },
  { href: "/notifications", label: "Thông báo", icon: Bell },
  { href: "/profile", label: "Hồ sơ", icon: UserCircle },
];

const exploreMenu: {
  href: string;
  label: string;
  icon: typeof Sparkle;
  candidateOnly?: boolean;
}[] = [
  { href: "/ai-coach", label: "Luyện phỏng vấn AI", icon: Sparkle },
  { href: "/pricing", label: "Gói dịch vụ & AI", icon: Crown },
  { href: "/explore", label: "Khám phá", icon: Compass },
  { href: "/cv-builder", label: "Tạo CV", icon: FileText, candidateOnly: true },
  { href: "/career-growth", label: "Lộ trình nghề nghiệp", icon: GraduationCap },
  { href: "/workspace", label: "Doanh nghiệp", icon: Buildings },
  { href: "/applications", label: "Hồ sơ ứng tuyển", icon: Briefcase, candidateOnly: true },
  { href: "/saved-jobs", label: "Việc làm đã lưu", icon: BookmarkSimple, candidateOnly: true },
  { href: "/external-jobs", label: "Việc làm tổng hợp", icon: ArrowUpRight, candidateOnly: true },
  { href: "/settings", label: "Cài đặt", icon: Gear },
];

type HeaderPreview = {
  people: {
    id: string;
    username?: string | null;
    public_slug?: string | null;
    full_name: string;
    headline?: string | null;
    avatar_url?: string | null;
    is_verified?: boolean | number;
    verification_status?: string | null;
    star_tier?: string | null;
  }[];
  companies: {
    id: string;
    name: string;
    industry?: string | null;
    logo_url?: string | null;
  }[];
  jobs: {
    id: string;
    title: string;
    company_name: string;
  }[];
  counts?: { all: number };
};

type CachedHeaderMe = {
  fetchedAt: number;
  role: string;
  hasAdminAccess: boolean;
  isCompanyOwner: boolean;
  username: string;
  inviteCount: number;
};

let headerMeCache: CachedHeaderMe | null = null;
const HEADER_ME_TTL_MS = 60_000;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [hasAdminAccess, setHasAdminAccess] = useState(false);
  const [isCompanyOwner, setIsCompanyOwner] = useState(false);
  const [username, setUsername] = useState<string>("");
  const [inviteCount, setInviteCount] = useState(0);
  const [searchText, setSearchText] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [preview, setPreview] = useState<HeaderPreview | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setSearchFocused(false);
  }, [pathname]);

  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/v1/search?q=${encodeURIComponent(q)}&limit=3`, {
        cache: "no-store",
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setPreview(data as HeaderPreview);
        })
        .catch(() => {});
    }, 200);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchText]);

  useEffect(() => {
    if (!searchFocused) return;
    const close = (e: PointerEvent) => {
      if (!searchWrapRef.current?.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSearchFocused(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [searchFocused]);

  function submitHeaderSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = searchText.trim();
    setSearchFocused(false);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  }

  useEffect(() => {
    let active = true;
    const applyMe = (data: CachedHeaderMe) => {
      setRole(data.role);
      setHasAdminAccess(data.hasAdminAccess);
      setIsCompanyOwner(data.isCompanyOwner);
      setUsername(data.username);
      setInviteCount(data.inviteCount);
    };
    const fetchMe = (force = false) => {
      if (
        !force &&
        headerMeCache &&
        Date.now() - headerMeCache.fetchedAt < HEADER_ME_TTL_MS
      ) {
        applyMe(headerMeCache);
        return;
      }
      fetch("/api/v1/auth/me", { cache: "no-store" })
        .then(async (r) => {
          if (!active) return;
          if (!r.ok) {
            const guest: CachedHeaderMe = {
              fetchedAt: Date.now(),
              role: "",
              hasAdminAccess: false,
              isCompanyOwner: false,
              username: "",
              inviteCount: 0,
            };
            headerMeCache = guest;
            applyMe(guest);
            return;
          }
          const me = await r.json();
          if (!active) return;
          const next: CachedHeaderMe = {
            fetchedAt: Date.now(),
            role: me.role || "USER",
            hasAdminAccess: Boolean(me.hasAdminAccess || me.role === "ADMIN"),
            isCompanyOwner:
              Array.isArray(me.companies) &&
              me.companies.some(
                (c: { role?: string }) =>
                  String(c.role || "").toUpperCase() === "OWNER",
              ),
            username: me.username || "",
            inviteCount: Number(me.pendingInviteCount || 0),
          };
          headerMeCache = next;
          applyMe(next);
        })
        .catch(() => {});
    };
    const forceRefresh = () => fetchMe(true);
    fetchMe(false);
    window.addEventListener("hmb:auth-refresh", forceRefresh);
    return () => {
      active = false;
      window.removeEventListener("hmb:auth-refresh", forceRefresh);
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const active = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");
  const isExploreRoute =
    active("/explore") ||
    active("/pricing") ||
    active("/cv-builder") ||
    active("/career-growth") ||
    active("/workspace");

  return (
    <header className="tf-header">
      <div className="tf-header-inner">
        <Link href="/" className="tf-brand" aria-label="Life - Trang chủ">
          <LifeMark />
        </Link>
        <div className="tf-search-wrap" ref={searchWrapRef}>
          <form
            action="/search"
            className="tf-search"
            role="search"
            onSubmit={submitHeaderSearch}
          >
            <MagnifyingGlass size={19} aria-hidden="true" />
            <input
              name="q"
              value={searchText}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchText(e.target.value);
                setSearchFocused(true);
              }}
              autoComplete="off"
              aria-label="Tìm kiếm"
              placeholder="Tìm kiếm người, công ty, việc làm…"
            />
            <button type="submit" aria-label="Tìm kiếm">
              <ArrowUpRight size={18} />
            </button>
          </form>

          {searchFocused && searchText.trim().length >= 2 && preview && (
            <div className="tf-search-dropdown" role="listbox" aria-label="Gợi ý tìm kiếm nhanh">
              {preview.people?.length > 0 && (
                <div className="tf-sd-group">
                  <div className="tf-sd-label">Mọi người</div>
                  {preview.people.slice(0, 3).map((p) => {
                    const slug = p.username || p.public_slug || p.id;
                    return (
                      <Link
                        key={p.id}
                        href={`/u/${encodeURIComponent(slug)}`}
                        className="tf-sd-row"
                        onClick={() => setSearchFocused(false)}
                      >
                        <span className="tf-sd-avatar is-round">
                          {p.avatar_url ? (
                            <img src={p.avatar_url} alt="" />
                          ) : (
                            (p.full_name || "ND").slice(0, 2).toUpperCase()
                          )}
                        </span>
                        <span className="tf-sd-meta">
                          <strong style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            {p.full_name}
                            <UserStarBadge
                              starTier={p.star_tier}
                              verificationStatus={p.verification_status}
                              isVerified={Boolean(p.is_verified)}
                              size={13}
                            />
                          </strong>
                          <small>
                            {p.username ? `@${p.username}` : ""}
                            {p.headline ? ` · ${p.headline}` : ""}
                          </small>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}

              {preview.companies?.length > 0 && (
                <div className="tf-sd-group">
                  <div className="tf-sd-label">Công ty</div>
                  {preview.companies.slice(0, 2).map((c) => (
                    <Link
                      key={c.id}
                      href={`/company/${c.id}`}
                      className="tf-sd-row"
                      onClick={() => setSearchFocused(false)}
                    >
                      <span className="tf-sd-avatar is-square">
                        {c.logo_url ? (
                          <img src={c.logo_url} alt="" />
                        ) : (
                          c.name.slice(0, 2).toUpperCase()
                        )}
                      </span>
                      <span className="tf-sd-meta">
                        <strong>{c.name}</strong>
                        <small>{c.industry || "Doanh nghiệp HMB Life"}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {preview.jobs?.length > 0 && (
                <div className="tf-sd-group">
                  <div className="tf-sd-label">Việc làm</div>
                  {preview.jobs.slice(0, 2).map((j) => (
                    <Link
                      key={j.id}
                      href={`/jobs/${j.id}`}
                      className="tf-sd-row"
                      onClick={() => setSearchFocused(false)}
                    >
                      <span className="tf-sd-avatar is-icon">
                        <Briefcase size={16} />
                      </span>
                      <span className="tf-sd-meta">
                        <strong>{j.title}</strong>
                        <small>{j.company_name}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              <Link
                href={`/search?q=${encodeURIComponent(searchText.trim())}`}
                className="tf-sd-all"
                onClick={() => setSearchFocused(false)}
              >
                <MagnifyingGlass size={15} />
                <span>
                  Xem tất cả kết quả cho <strong>“{searchText.trim()}”</strong>
                  {typeof preview.counts?.all === "number"
                    ? ` (${formatDotNumber(preview.counts.all)})`
                    : ""}
                </span>
              </Link>
            </div>
          )}
        </div>
        <nav className="tf-nav" aria-label="Điều hướng chính">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="tf-header-item"
              aria-current={active(href) ? "page" : undefined}
            >
              <Icon
                size={23}
                weight={active(href) ? "fill" : "regular"}
                aria-hidden="true"
              />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="tf-header-utilities">
          <AppearanceMenu />
          <div className="tf-menu-anchor" ref={menu}>
            <button
              ref={trigger}
              type="button"
              className={`tf-menu-trigger tf-header-item ${isExploreRoute || open ? "is-active" : ""}`}
              aria-expanded={open}
              aria-controls="tf-more-menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? (
                <X size={23} aria-hidden="true" />
              ) : (
                <List size={23} aria-hidden="true" />
              )}
              <span>Khám phá</span>
              {inviteCount > 0 && (
                <em className="tf-header-dot" aria-label={`${inviteCount} lời mời mới`} />
              )}
            </button>
            {open && (
              <div className="tf-menu" id="tf-more-menu">
                {username && (
                  <Link href="/profile" className="tf-menu-identity">
                    <strong>Trang cá nhân</strong>
                    <span>@{username}</span>
                  </Link>
                )}
                {exploreMenu
                  .filter((item) => !(isCompanyOwner && item.candidateOnly))
                  .map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active(href) ? "page" : undefined}
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span>{label}</span>
                      {href === "/workspace" && inviteCount > 0 && (
                        <b className="tf-menu-badge">{inviteCount}</b>
                      )}
                    </Link>
                  ))}
                {(role === "ADMIN" || hasAdminAccess) && (
                  <Link
                    href="/admin"
                    aria-current={active("/admin") ? "page" : undefined}
                  >
                    <ShieldStar size={19} aria-hidden="true" />
                    <span>Quản trị</span>
                  </Link>
                )}
                <div className="tf-menu-divider" />
                {role ? (
                  <SignOutButton className="tf-menu-signout-btn" />
                ) : (
                  <Link href="/auth/sign-in">Đăng nhập</Link>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
