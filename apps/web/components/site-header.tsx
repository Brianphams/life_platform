"use client";
import Link from "next/link";
import { createPortal } from "react-dom";
import { LifeMark } from "./life-mark";
import { AppearanceMenu } from "./appearance-menu";
import { SignOutButton } from "./sign-out-button";
import { UserStarBadge } from "./user-star-badge";
import { formatDotNumber } from "../lib/format";
import {
  palettes,
  savedAppearance,
  storeAppearance,
  type Appearance,
} from "../lib/appearance";
import {
  currentEffectivePerfTier,
  PERF_OPTIONS,
  PERF_TIER_LABELS,
  savedPerfPreference,
  storePerfPreference,
  type PerfPreference,
  type PerfTier,
} from "../lib/perf-tier";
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
  Heart,
  FileText,
  Gear,
  GraduationCap,
  Buildings,
  Compass,
  ShieldStar,
  ArrowUpRight,
  ArrowLeft,
  Sparkle,
  Crown,
  Palette,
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

const mobileBottomLinks = [
  { href: "/feed", label: "Bảng tin", icon: House },
  { href: "/network", label: "Mạng lưới", icon: Users },
  { href: "/jobs", label: "Việc làm", icon: Briefcase },
  { href: "/ai-coach", label: "Luyện AI", icon: Sparkle },
  { href: "/profile", label: "Hồ sơ", icon: UserCircle },
];

const QUICK_SEARCH_TOPICS = [
  "React",
  "AI & ML",
  "DevOps",
  "Backend",
  "Product",
  "Marketing",
];

const APPEARANCE_MODES = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Thiết bị" },
] as const;

const PALETTE_NAMES: Record<string, string> = {
  ocean: "Biển",
  forest: "Rừng",
  violet: "Tím",
  sunset: "Nắng",
  rose: "Hồng",
};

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
  { href: "/career-growth", label: "Phỏng vấn & Kỹ năng", icon: GraduationCap },
  { href: "/workspace", label: "Doanh nghiệp", icon: Buildings },
  { href: "/applications", label: "Hồ sơ ứng tuyển", icon: Briefcase, candidateOnly: true },
  { href: "/saved-jobs", label: "Việc làm quan tâm", icon: Heart, candidateOnly: true },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [hasAdminAccess, setHasAdminAccess] = useState(false);
  const [isCompanyOwner, setIsCompanyOwner] = useState(false);
  const [username, setUsername] = useState<string>("");
  const [inviteCount, setInviteCount] = useState(0);
  const [searchText, setSearchText] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [preview, setPreview] = useState<HeaderPreview | null>(null);
  const [appearance, setAppearance] = useState<Appearance>({
    palette: "forest",
    mode: "system",
  });
  const [perfPref, setPerfPref] = useState<PerfPreference>("auto");
  const [effectiveTier, setEffectiveTier] = useState<PerfTier>("balanced");

  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOpen(false);
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    setSearchFocused(false);
  }, [pathname]);

  useEffect(() => {
    const syncAppearance = () => {
      setAppearance(savedAppearance());
      setPerfPref(savedPerfPreference());
      setEffectiveTier(currentEffectivePerfTier());
    };
    syncAppearance();
    window.addEventListener("life:appearance", syncAppearance);
    window.addEventListener("life:perf-tier", syncAppearance);
    return () => {
      window.removeEventListener("life:appearance", syncAppearance);
      window.removeEventListener("life:perf-tier", syncAppearance);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen && !mobileSearchOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen, mobileSearchOpen]);

  useEffect(() => {
    if (mobileSearchOpen) {
      const id = window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/v1/search?q=${encodeURIComponent(q)}&limit=4`, {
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
    setMobileSearchOpen(false);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  }

  function updateMobileAppearance(next: Appearance) {
    setAppearance(next);
    try {
      storeAppearance(next);
    } catch {
      // ignore storage quota errors
    }
  }

  function updateMobilePerf(next: PerfPreference) {
    setPerfPref(next);
    setEffectiveTier(storePerfPreference(next));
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
  const visibleExploreItems = exploreMenu;

  return (
    <>
      <header className="tf-header">
        <div className="tf-header-inner">
          <Link href="/" className="tf-brand" aria-label="Life - Trang chủ">
            <LifeMark />
          </Link>

          {/* Desktop / Tablet inline search */}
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
              <div
                className="tf-search-dropdown"
                role="listbox"
                aria-label="Gợi ý tìm kiếm nhanh"
              >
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
                            <strong
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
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
                    Xem tất cả kết quả cho{" "}
                    <strong>“{searchText.trim()}”</strong>
                    {typeof preview.counts?.all === "number"
                      ? ` (${formatDotNumber(preview.counts.all)})`
                      : ""}
                  </span>
                </Link>
              </div>
            )}
          </div>

          {/* Desktop / Tablet 7-item top nav */}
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

          {/* Desktop / Tablet Utilities */}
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
                  <em
                    className="tf-header-dot"
                    aria-label={`${inviteCount} lời mời mới`}
                  />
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
                  {visibleExploreItems.map(({ href, label, icon: Icon }) => (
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

          {/* Mobile App Bar Quick Actions (Facebook / Instagram style: Search, DM, Alerts, Menu) */}
          <div className="tf-mobile-top-actions">
            <button
              type="button"
              className="tf-mobile-icon-btn"
              aria-label="Tìm kiếm"
              onClick={() => setMobileSearchOpen(true)}
            >
              <MagnifyingGlass size={20} weight="bold" aria-hidden="true" />
            </button>
            <Link
              href="/messages"
              className={`tf-mobile-icon-btn ${active("/messages") ? "is-active" : ""}`}
              aria-label="Tin nhắn"
              aria-current={active("/messages") ? "page" : undefined}
            >
              <ChatCircle
                size={20}
                weight={active("/messages") ? "fill" : "bold"}
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/notifications"
              className={`tf-mobile-icon-btn ${active("/notifications") ? "is-active" : ""}`}
              aria-label="Thông báo"
              aria-current={active("/notifications") ? "page" : undefined}
            >
              <Bell
                size={20}
                weight={active("/notifications") ? "fill" : "bold"}
                aria-hidden="true"
              />
            </Link>
            <button
              type="button"
              className={`tf-mobile-icon-btn ${isExploreRoute || mobileMenuOpen ? "is-active" : ""}`}
              aria-label="Mở menu khám phá"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? (
                <X size={20} weight="bold" aria-hidden="true" />
              ) : (
                <List size={20} weight="bold" aria-hidden="true" />
              )}
              {inviteCount > 0 && (
                <em
                  className="tf-mobile-dot"
                  aria-label={`${inviteCount} lời mời mới`}
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile 5-Tab Bottom Bar — sibling outside <header> so it is never trapped by any containing block */}
      <nav className="tf-mobile-bottom-nav" aria-label="Điều hướng di động">
        {mobileBottomLinks.map(({ href, label, icon: Icon }) => {
          const isCurrent = active(href);
          return (
            <Link
              key={href}
              href={href}
              className={`tf-mbn-item ${isCurrent ? "is-active" : ""}`}
              aria-current={isCurrent ? "page" : undefined}
            >
              <span className="tf-mbn-icon">
                <Icon
                  size={22}
                  weight={isCurrent ? "fill" : "regular"}
                  aria-hidden="true"
                />
              </span>
              <span className="tf-mbn-label">{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Mobile Full-Width Search Overlay (Instagram / Facebook style) */}
      {mobileSearchOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="msearch-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Tìm kiếm HMB Life"
          >
            <div className="msearch-bar">
              <button
                type="button"
                className="msearch-back-btn"
                aria-label="Đóng tìm kiếm"
                onClick={() => setMobileSearchOpen(false)}
              >
                <ArrowLeft size={20} weight="bold" />
              </button>
              <form
                action="/search"
                className="msearch-form"
                role="search"
                onSubmit={submitHeaderSearch}
              >
                <MagnifyingGlass size={18} aria-hidden="true" />
                <input
                  ref={mobileSearchInputRef}
                  name="q"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  autoComplete="off"
                  enterKeyHint="search"
                  placeholder="Tìm người, công ty, việc làm…"
                />
                {searchText && (
                  <button
                    type="button"
                    className="msearch-clear-btn"
                    aria-label="Xóa từ khóa"
                    onClick={() => {
                      setSearchText("");
                      mobileSearchInputRef.current?.focus();
                    }}
                  >
                    <X size={15} weight="bold" />
                  </button>
                )}
              </form>
            </div>

            <div className="msearch-body">
              {searchText.trim().length < 2 ? (
                <div className="msearch-discover">
                  <p className="msearch-section-label">Chủ đề phổ biến</p>
                  <div className="msearch-chips">
                    {QUICK_SEARCH_TOPICS.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        className="msearch-chip"
                        onClick={() => {
                          setSearchText(topic);
                          setMobileSearchOpen(false);
                          router.push(`/search?q=${encodeURIComponent(topic)}`);
                        }}
                      >
                        <MagnifyingGlass size={14} />
                        <span>{topic}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : preview ? (
                <div className="msearch-results">
                  {preview.people?.length > 0 && (
                    <div className="tf-sd-group">
                      <div className="tf-sd-label">Mọi người</div>
                      {preview.people.slice(0, 4).map((p) => {
                        const slug = p.username || p.public_slug || p.id;
                        return (
                          <Link
                            key={p.id}
                            href={`/u/${encodeURIComponent(slug)}`}
                            className="tf-sd-row"
                            onClick={() => setMobileSearchOpen(false)}
                          >
                            <span className="tf-sd-avatar is-round">
                              {p.avatar_url ? (
                                <img src={p.avatar_url} alt="" />
                              ) : (
                                (p.full_name || "ND").slice(0, 2).toUpperCase()
                              )}
                            </span>
                            <span className="tf-sd-meta">
                              <strong
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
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
                      {preview.companies.slice(0, 3).map((c) => (
                        <Link
                          key={c.id}
                          href={`/company/${c.id}`}
                          className="tf-sd-row"
                          onClick={() => setMobileSearchOpen(false)}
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
                      {preview.jobs.slice(0, 3).map((j) => (
                        <Link
                          key={j.id}
                          href={`/jobs/${j.id}`}
                          className="tf-sd-row"
                          onClick={() => setMobileSearchOpen(false)}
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
                    onClick={() => setMobileSearchOpen(false)}
                  >
                    <MagnifyingGlass size={16} />
                    <span>
                      Xem tất cả kết quả cho{" "}
                      <strong>“{searchText.trim()}”</strong>
                      {typeof preview.counts?.all === "number"
                        ? ` (${formatDotNumber(preview.counts.all)})`
                        : ""}
                    </span>
                  </Link>
                </div>
              ) : (
                <div className="msearch-hint">
                  Nhấn Enter để tìm “{searchText.trim()}” trên HMB Life…
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Mobile Facebook-style Menu & Appearance Bottom Sheet */}
      {mobileMenuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="mas-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Menu khám phá HMB Life"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <div className="mmenu-sheet">
              <div className="mas-handle-wrap" aria-hidden="true">
                <span className="mas-handle" />
              </div>
              <div className="mmenu-head">
                <div>
                  <h3>Khám phá HMB Life</h3>
                  <p>Truy cập nhanh công cụ &amp; tùy chỉnh hiển thị</p>
                </div>
                <button
                  type="button"
                  className="mas-close-btn"
                  aria-label="Đóng menu"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <X size={18} weight="bold" />
                </button>
              </div>

              <div className="mmenu-scroll">
                {username ? (
                  <Link
                    href="/profile"
                    className="mmenu-profile-card"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="mmenu-profile-avatar">
                      {username.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="mmenu-profile-copy">
                      <strong>Trang cá nhân của bạn</strong>
                      <small>@{username}</small>
                    </span>
                    <ArrowUpRight size={18} aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    href="/auth/sign-in"
                    className="mmenu-profile-card"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="mmenu-profile-avatar">
                      <UserCircle size={22} />
                    </span>
                    <span className="mmenu-profile-copy">
                      <strong>Đăng nhập HMB Life</strong>
                      <small>Kết nối nghề nghiệp &amp; ứng tuyển nhanh</small>
                    </span>
                    <ArrowUpRight size={18} aria-hidden="true" />
                  </Link>
                )}

                {/* 2-Column Facebook-style Shortcut Grid */}
                <div className="mmenu-grid">
                  {visibleExploreItems.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className={`mmenu-tile ${active(href) ? "is-active" : ""}`}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="mmenu-tile-icon">
                        <Icon size={20} weight="duotone" aria-hidden="true" />
                      </span>
                      <span className="mmenu-tile-label">{label}</span>
                      {href === "/workspace" && inviteCount > 0 && (
                        <b className="tf-menu-badge">{inviteCount}</b>
                      )}
                    </Link>
                  ))}
                  {(role === "ADMIN" || hasAdminAccess) && (
                    <Link
                      href="/admin"
                      className={`mmenu-tile ${active("/admin") ? "is-active" : ""}`}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="mmenu-tile-icon">
                        <ShieldStar size={20} weight="duotone" aria-hidden="true" />
                      </span>
                      <span className="mmenu-tile-label">Quản trị hệ thống</span>
                    </Link>
                  )}
                </div>

                {/* Inline Appearance & Hardware Performance Panel */}
                <div className="mmenu-appearance-card">
                  <div className="mmenu-appearance-title">
                    <Palette size={17} weight="duotone" />
                    <strong>Giao diện &amp; Hiệu ứng máy</strong>
                    <span className="perf-tier-pill">
                      {PERF_TIER_LABELS[effectiveTier]}
                    </span>
                  </div>

                  <div
                    className="appearance-group"
                    role="group"
                    aria-label="Chế độ hiển thị"
                  >
                    {APPEARANCE_MODES.map((m) => (
                      <button
                        type="button"
                        key={m.value}
                        aria-pressed={appearance.mode === m.value}
                        onClick={() =>
                          updateMobileAppearance({ ...appearance, mode: m.value })
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div
                    className="appearance-swatches mmenu-swatches"
                    role="group"
                    aria-label="Gam màu"
                  >
                    {palettes.map((palette) => (
                      <button
                        type="button"
                        data-palette={palette}
                        key={palette}
                        aria-pressed={appearance.palette === palette}
                        onClick={() =>
                          updateMobileAppearance({ ...appearance, palette })
                        }
                      >
                        <span />
                        {PALETTE_NAMES[palette]}
                      </button>
                    ))}
                  </div>

                  <div
                    className="perf-tier-grid"
                    role="group"
                    aria-label="Mức hiệu ứng theo phần cứng"
                  >
                    {PERF_OPTIONS.map((opt) => (
                      <button
                        type="button"
                        key={opt.value}
                        className="perf-tier-btn"
                        aria-pressed={perfPref === opt.value}
                        onClick={() => updateMobilePerf(opt.value)}
                      >
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mmenu-footer">
                {role ? (
                  <SignOutButton className="mmenu-signout-btn" />
                ) : (
                  <Link
                    href="/auth/sign-in"
                    className="btn btn-primary"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Đăng nhập
                  </Link>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
