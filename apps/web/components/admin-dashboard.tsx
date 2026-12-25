"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  SquaresFour,
  Users,
  ShieldCheck,
  Buildings,
  Briefcase,
  Megaphone,
  Database,
  ClockCounterClockwise,
  MagnifyingGlass,
  SidebarSimple,
  CheckCircle,
  Plus,
  X,
  Key,
  PencilSimple,
  SealCheck,
  Palette,
  Sparkle,
  List,
  CaretDown,
  CaretRight,
  Bug,
} from "@phosphor-icons/react";
import type { AdsRoiSubTab } from "./admin-ads-roi-panel";
import type { AiTaxonomySubTab } from "./admin-ai-taxonomy-panel";
import type { ModerationSubTab } from "./admin-moderation-panel";
import type { DataAiSubTab } from "./admin-data-ai-panel";
import type { BrandSystemSubTab } from "./admin-system-brand-panel";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import {
  AdminDetailDrawer,
  type DetailDrawerTarget,
} from "./admin-detail-drawer";
import {
  AdminRbacModal,
  type RbacPermissionSpec,
  type RbacRolePreset,
  type RbacTargetUser,
} from "./admin-rbac-modal";

const AdminAdsRoiPanel = dynamic(
  () => import("./admin-ads-roi-panel").then((m) => m.AdminAdsRoiPanel),
  { ssr: false },
);
const AdminAnalyticsPanel = dynamic(
  () => import("./admin-analytics-panel").then((m) => m.AdminAnalyticsPanel),
  { ssr: false },
);
const AdminAiTaxonomyPanel = dynamic(
  () => import("./admin-ai-taxonomy-panel").then((m) => m.AdminAiTaxonomyPanel),
  { ssr: false },
);
const AdminStarCvPanel = dynamic(
  () => import("./admin-star-cv-panel").then((m) => m.AdminStarCvPanel),
  { ssr: false },
);
const AdminModerationPanel = dynamic(
  () => import("./admin-moderation-panel").then((m) => m.AdminModerationPanel),
  { ssr: false },
);
const AdminDataAiPanel = dynamic(
  () => import("./admin-data-ai-panel").then((m) => m.AdminDataAiPanel),
  { ssr: false },
);
const AdminDebugBoardPanel = dynamic(
  () => import("./admin-debug-board-panel").then((m) => m.AdminDebugBoardPanel),
  { ssr: false },
);
import {
  AdminUserEditModal,
  type EditableAdminUser,
} from "./admin-user-edit-modal";
import {
  AdminUserAiCreditsModal,
  type AiCreditsTargetUser,
} from "./admin-user-ai-credits-modal";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

const AdminSystemBrandPanel = dynamic(
  () =>
    import("./admin-system-brand-panel").then(
      (mod) => mod.AdminSystemBrandPanel,
    ),
  { ssr: false },
);

type Overview = {
  users: number;
  suspended: number;
  posts: number;
  jobs: number;
  companies: number;
  applications: number;
  reports: number;
  recoveries: number;
  activeCampaigns: number | null;
  knowledgeChunks: number;
  pendingClaims?: number;
  aiPracticeTests?: number;
  canViewRevenue?: boolean;
  totalDepositedVnd: number | null;
  totalAdRevenueVnd: number | null;
  totalVisits?: number;
  todayVisits?: number;
  todayUniqueVisitors?: number;
  visits30d?: number;
  openErrors?: number;
};

type SectionKey =
  | "overview"
  | "users"
  | "stars"
  | "moderation"
  | "aiOps"
  | "companies"
  | "jobs"
  | "ads"
  | "data"
  | "brand"
  | "debug"
  | "audit";

type NavChildItem = {
  key: string;
  label: string;
  requiredPerms?: string[];
};

const NAV_GROUPS: {
  heading: string;
  items: {
    key: SectionKey;
    label: string;
    icon: typeof SquaresFour;
    requiredPerms?: string[];
    children?: NavChildItem[];
  }[];
}[] = [
  {
    heading: "Điều hành",
    items: [
      { key: "overview", label: "Tổng quan", icon: SquaresFour },
      {
        key: "users",
        label: "Người dùng & Phân quyền",
        icon: Users,
        requiredPerms: ["USER_MANAGE", "ROLE_GRANT"],
      },
      {
        key: "stars",
        label: "Tích xanh & Luyện thi",
        icon: SealCheck,
        requiredPerms: ["USER_MANAGE", "OVERVIEW_VIEW"],
      },
      {
        key: "moderation",
        label: "Kiểm duyệt & An toàn",
        icon: ShieldCheck,
        requiredPerms: ["MODERATION_REPORTS", "SAFETY_FILTER", "CONTENT_MANAGE"],
        children: [
          { key: "reports", label: "Báo cáo vi phạm" },
          { key: "claims", label: "Khiếu nại sự cố" },
          { key: "safety", label: "Bộ lọc thông minh" },
          { key: "safetyEvents", label: "Nhật ký bộ lọc" },
          { key: "posts", label: "Bài viết cộng đồng" },
          { key: "recoveries", label: "Khôi phục tài khoản" },
        ],
      },
      {
        key: "aiOps",
        label: "Lĩnh vực & Luyện AI",
        icon: Sparkle,
        requiredPerms: ["TAXONOMY_MANAGE", "AI_CONTENT_MANAGE", "EDU_MANAGE", "SYSTEM_SETTINGS"],
        children: [
          { key: "taxonomy", label: "Ngành nghề 2 tầng", requiredPerms: ["TAXONOMY_MANAGE", "EDU_MANAGE"] },
          { key: "tests", label: "Bài kiểm tra & Azota", requiredPerms: ["AI_CONTENT_MANAGE", "EDU_MANAGE"] },
          { key: "questions", label: "Ngân hàng câu hỏi", requiredPerms: ["AI_CONTENT_MANAGE", "EDU_MANAGE"] },
          { key: "history", label: "Lịch sử làm bài", requiredPerms: ["AI_CONTENT_MANAGE", "EDU_MANAGE"] },
          { key: "governance", label: "Chính sách & Kill-Switch" },
        ],
      },
    ],
  },
  {
    heading: "Tuyển dụng & Kinh doanh",
    items: [
      {
        key: "companies",
        label: "Tổ chức & Công ty",
        icon: Buildings,
        requiredPerms: ["ORG_MANAGE", "CONTENT_MANAGE", "EDU_MANAGE"],
      },
      {
        key: "jobs",
        label: "Việc làm",
        icon: Briefcase,
        requiredPerms: ["JOB_MANAGE", "CONTENT_MANAGE", "MODERATION_REPORTS"],
      },
      {
        key: "ads",
        label: "Quảng cáo & Doanh thu",
        icon: Megaphone,
        requiredPerms: ["MONETIZATION"],
        children: [
          { key: "campaigns", label: "Chiến dịch & ROI" },
          { key: "wallets", label: "Ví doanh nghiệp" },
          { key: "plans", label: "Gói dịch vụ & VietQR" },
        ],
      },
    ],
  },
  {
    heading: "Hệ thống",
    items: [
      {
        key: "data",
        label: "Kho Khóa & AI",
        icon: Database,
        requiredPerms: ["AI_CONFIG", "EDU_MANAGE"],
        children: [
          { key: "vault", label: "Kho Khóa Bảo Mật" },
          { key: "models", label: "Model AI & Giọng đọc" },
          { key: "mascot", label: "Nhân vật Miu Công Sở" },
          { key: "cache", label: "Bộ nhớ đệm AI & Slide" },
          { key: "langfuse", label: "Giám sát Langfuse" },
          { key: "knowledge", label: "Tri thức DN & Phỏng vấn" },
        ],
      },
      {
        key: "brand",
        label: "Thương hiệu & Hệ thống",
        icon: Palette,
        requiredPerms: ["SYSTEM_SETTINGS", "CONTENT_MANAGE", "MONETIZATION"],
        children: [
          { key: "identity", label: "Nhận diện thương hiệu" },
          { key: "vietqr", label: "Tài khoản VietQR" },
          { key: "assets", label: "Thư viện Logo & Ảnh" },
        ],
      },
      {
        key: "debug",
        label: "Debug & Báo lỗi",
        icon: Bug,
        requiredPerms: ["AUDIT_VIEW", "SYSTEM_SETTINGS"],
      },
      {
        key: "audit",
        label: "Nhật ký hệ thống",
        icon: ClockCounterClockwise,
        requiredPerms: ["AUDIT_VIEW"],
      },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Quản trị viên",
  USER: "Thành viên",
  CANDIDATE: "Ứng viên",
  RECRUITER: "Nhà tuyển dụng",
};

const VISIBILITY_LABELS: Record<string, string> = {
  PUBLIC: "Công khai",
  CONNECTIONS: "Kết nối",
  CONNECTIONS_EXCEPT: "Kết nối (loại trừ)",
  SPECIFIC_USERS: "Chỉ định",
  CUSTOM_LIST: "Nhóm riêng",
  COMPANY_INTERNAL: "Nội bộ DN",
  PRIVATE: "Riêng tư",
};

const CAMPAIGN_KIND_LABELS: Record<string, string> = {
  BOOST_JOB: "Đẩy tin tuyển dụng",
  SPONSORED_POST: "Bài tài trợ",
};

const CAMPAIGN_STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: "Đang chạy", tone: "ok" },
  PAUSED: { label: "Tạm dừng", tone: "neutral" },
  PENDING_REVIEW: { label: "Chờ duyệt", tone: "warn" },
  EXHAUSTED: { label: "Hết ngân sách", tone: "neutral" },
  REJECTED: { label: "Từ chối", tone: "err" },
};

const PLAN_LABELS: Record<string, string> = {
  STARTER: "Cơ bản",
  GROWTH: "Tăng trưởng",
  ENTERPRISE: "Doanh nghiệp",
};

const TOPIC_LABELS: Record<string, string> = {
  OVERVIEW: "Tổng quan",
  PRODUCTS: "Sản phẩm & Dịch vụ",
  HIRING: "Tuyển dụng",
  COMPENSATION: "Lương & Phúc lợi",
  INTERVIEW_PROCESS: "Quy trình phỏng vấn",
  CULTURE: "Môi trường",
  ONBOARDING: "Đào tạo nội bộ",
  TECH_STACK: "Kỹ năng & Công nghệ",
  SALARY_BENEFITS: "Đãi ngộ",
  CULTURE_TECH: "Môi trường",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  SUSPEND: "Tạm khóa tài khoản",
  RESTORE: "Mở khóa / Khôi phục",
  VERIFY: "Cấp xác minh",
  UNVERIFY: "Gỡ xác minh",
  USER_AI_CREDITS_ADJUST: "Cộng / điều chỉnh lượt hỏi AI",
  USER_AI_CREDITS_SET: "Đặt lại số dư lượt hỏi AI",
  HIDE: "Ẩn bài đăng",
  CLOSE: "Đóng tin tuyển dụng",
  REOPEN: "Mở lại tin tuyển dụng",
  REPORT_DELETE: "Gỡ nội dung vi phạm",
  REPORT_HIDE: "Gỡ nội dung vi phạm",
  REPORT_WARN: "Gỡ & Cảnh cáo tác giả",
  REPORT_SUSPEND: "Gỡ & Khóa tài khoản",
  REPORT_KEEP: "Giữ nội dung báo cáo",
  RECOVERY_RESOLVE: "Xử lý khôi phục mật khẩu",
  AD_APPROVE: "Duyệt chiến dịch quảng cáo",
  AD_PAUSE: "Tạm dừng quảng cáo",
  AD_REJECT: "Từ chối quảng cáo",
  INTERVIEW_REPORT_APPROVED: "Duyệt chia sẻ phỏng vấn",
  INTERVIEW_REPORT_REJECTED: "Từ chối chia sẻ phỏng vấn",
  AI_CONFIG_UPDATE: "Cập nhật cấu hình AI",
  SAFETY_CONFIG_UPDATE: "Cập nhật Bộ lọc thông minh",
  ROLE_PERMISSIONS_UPDATE: "Cập nhật phân quyền quản trị",
  DEBUG_BOARD_OPEN: "Mở lại bản ghi lỗi Debug Board",
  DEBUG_BOARD_INVESTIGATING: "Chuyển lỗi sang Đang xử lý",
  DEBUG_BOARD_RESOLVED: "Đánh dấu Đã sửa lỗi hệ thống",
  DEBUG_BOARD_IGNORED: "Bỏ qua bản ghi lỗi hệ thống",
  DEBUG_BOARD_BULK_RESOLVE: "Đánh dấu Đã sửa hàng loạt Debug Board",
  DEBUG_BOARD_PRUNE: "Dọn bản ghi lỗi đã sửa cũ",
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  POST: "Bài đăng",
  COMMENT: "Bình luận",
  PROFILE: "Hồ sơ",
  JOB: "Việc làm",
  COMPANY: "Doanh nghiệp",
  MESSAGE: "Tin nhắn",
};

const SEVERITY_LABELS: Record<string, { label: string; tone: string }> = {
  CRITICAL: { label: "Khẩn cấp", tone: "err" },
  HIGH: { label: "Ưu tiên cao", tone: "warn" },
  MEDIUM: { label: "Trung bình", tone: "info" },
  LOW: { label: "Thấp", tone: "neutral" },
};

const SOURCE_LABELS: Record<string, string> = {
  USER: "Báo cáo cộng đồng",
  AUTO_FILTER: "Bộ lọc Tầng 1",
  AI_FLAG: "AI phân xử Tầng 2",
};

const SAFETY_SCOPE_LABELS: Record<string, string> = {
  FULL_NAME: "Họ tên",
  HANDLE: "Tên người dùng (@)",
  POST: "Bài viết",
  COMMENT: "Bình luận",
  JOB: "Tin tuyển dụng",
  COMPANY: "Doanh nghiệp",
  PROFILE: "Giới thiệu hồ sơ",
  MESSAGE: "Tin nhắn",
};

const SAFETY_SIM_SAMPLES: Array<{ label: string; scope: string; text: string }> = [
  { label: "Tên nhạy cảm (Đỏ)", scope: "FULL_NAME", text: "N1gga Official" },
  { label: "Tên rác / giả mạo (Đỏ)", scope: "FULL_NAME", text: "Admin HMB 123" },
  { label: "Tên Việt hợp lệ (Xanh)", scope: "FULL_NAME", text: "Nguyễn Thị Ánh Tuyết" },
  {
    label: "Vùng Xám: Bài cảnh báo lừa đảo",
    scope: "POST",
    text: "Cảnh báo các bạn sinh viên: gần đây nhiều nhóm giả mạo tuyển dụng bắt đóng phí đặt cọc rồi kéo qua Telegram chốt đơn, tuyệt đối đừng chuyển tiền nhé!",
  },
  {
    label: "Vùng Xám: Nhiệm vụ Telegram",
    scope: "POST",
    text: "Cần 20 bạn rảnh 2 tiếng buổi tối thao tác đơn hàng trên sàn, hoa hồng về ví trong ngày, nhắn Telegram mở tài khoản nhận nhiệm vụ.",
  },
  {
    label: "Vùng Đỏ: Tục tĩu lách luật",
    scope: "COMMENT",
    text: "Thằng HR này đúng là đồ đ.m làm ăn v*l thật sự",
  },
];

const formatShortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("vi-VN") : "—";

export function AdminDashboard() {
  const [section, setSection] = useState<SectionKey>("overview");
  const [subSection, setSubSection] = useState<Record<string, string>>({
    moderation: "reports",
    aiOps: "taxonomy",
    ads: "campaigns",
    data: "vault",
    brand: "identity",
  });
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [detailDrawer, setDetailDrawer] = useState<DetailDrawerTarget | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showDataForm, setShowDataForm] = useState(false);

  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<Record<string, any>[]>([]);
  const [companies, setCompanies] = useState<Record<string, any>[]>([]);
  const [orgPolicy, setOrgPolicy] = useState<{
    requireAdminApproval: boolean;
    autoApproveFullVerified: boolean;
  }>({ requireAdminApproval: true, autoApproveFullVerified: false });
  const [jobs, setJobs] = useState<Record<string, any>[]>([]);
  const [monetization, setMonetization] = useState<{
    campaigns: Record<string, any>[];
    transactions: Record<string, any>[];
    wallets: Record<string, any>[];
    dailyStats?: Array<{
      date: string;
      label: string;
      impressions: number;
      clicks: number;
      spendVnd: number;
      conversions: number;
    }>;
    roiSummary?: {
      totalImpressions: number;
      totalClicks: number;
      totalSpentVnd: number;
      totalConversions: number;
      totalEstimatedRevenueVnd: number;
      avgCtrPct: number;
      avgCpcVnd: number;
      avgCpaVnd: number;
      overallRoiPct: number;
    };
  }>({ campaigns: [], transactions: [], wallets: [] });
  const [audits, setAudits] = useState<Record<string, any>[]>([]);

  // Granular Admin RBAC state
  const [rbacPermissions, setRbacPermissions] = useState<RbacPermissionSpec[]>([]);
  const [rbacPresets, setRbacPresets] = useState<RbacRolePreset[]>([]);
  const [myPermissions, setMyPermissions] = useState<string[]>([]);
  const [actorIsSuperAdmin, setActorIsSuperAdmin] = useState(false);
  const [actorIsRootAdmin, setActorIsRootAdmin] = useState(false);
  const [actorUserId, setActorUserId] = useState("");
  const [rbacEditingUser, setRbacEditingUser] = useState<RbacTargetUser | null>(null);
  const [metaEditingUser, setMetaEditingUser] = useState<EditableAdminUser | null>(null);
  const [aiCreditsUser, setAiCreditsUser] = useState<AiCreditsTargetUser | null>(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSection = useCallback(async (active: SectionKey) => {
    setBusy(true);
    setError("");
    try {
      const [totals, rbacCat] = await Promise.all([
        accountRequest("admin/overview"),
        accountRequest("admin/rbac/catalog").catch(() => null),
      ]);
      setOverview(totals);
      if (rbacCat) {
        setRbacPermissions(Array.isArray(rbacCat.permissions) ? rbacCat.permissions : []);
        setRbacPresets(Array.isArray(rbacCat.presets) ? rbacCat.presets : []);
        setMyPermissions(Array.isArray(rbacCat.myPermissions) ? rbacCat.myPermissions : []);
        setActorIsSuperAdmin(Boolean(rbacCat.isSuperAdmin));
        setActorIsRootAdmin(Boolean(rbacCat.isRootAdmin));
        setActorUserId(String(rbacCat.myUserId || ""));
      }

      if (active === "overview") {
        const [u, j, a] = await Promise.all([
          accountRequest("admin/users").catch(() => []),
          accountRequest("admin/jobs").catch(() => []),
          accountRequest("admin/audit").catch(() => []),
        ]);
        setUsers(Array.isArray(u) ? u : []);
        setJobs(Array.isArray(j) ? j : []);
        setAudits(Array.isArray(a) ? a : []);
      } else if (active === "users") {
        const u = await accountRequest("admin/users");
        setUsers(Array.isArray(u) ? u : []);
      } else if (active === "companies") {
        const [c, pol] = await Promise.all([
          accountRequest("admin/companies"),
          accountRequest("admin/companies/policy").catch(() => null),
        ]);
        setCompanies(Array.isArray(c) ? c : []);
        if (pol) setOrgPolicy(pol);
      } else if (active === "jobs") {
        const j = await accountRequest("admin/jobs");
        setJobs(Array.isArray(j) ? j : []);
      } else if (active === "ads") {
        const m = await accountRequest("admin/monetization");
        setMonetization({
          campaigns: m?.campaigns || [],
          transactions: m?.transactions || [],
          wallets: m?.wallets || [],
          dailyStats: m?.dailyStats || [],
          roiSummary: m?.roiSummary,
        });
      } else if (active === "audit") {
        const a = await accountRequest("admin/audit");
        setAudits(Array.isArray(a) ? a : []);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không tải được dữ liệu quản trị.",
      );
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    setStatusFilter("ALL");
    setSearch("");
    void loadSection(section);
  }, [loadSection, section]);

  async function runAction(
    path: string,
    method: string,
    body?: unknown,
    okMsg = "Đã cập nhật thành công.",
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await accountRequest(path, method, body);
      setMessage(okMsg);
      await loadSection(section);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể thực hiện thao tác.",
      );
    } finally {
      setBusy(false);
    }
  }

  const qLower = search.trim().toLowerCase();
  const matchText = (...parts: unknown[]) =>
    !qLower ||
    parts
      .map((p) => String(p || "").toLowerCase())
      .some((s) => s.includes(qLower));

  const allItems = NAV_GROUPS.flatMap((g) => g.items);
  const currentParentItem = allItems.find((i) => i.key === section);
  const currentChildItem = currentParentItem?.children?.find(
    (c) => c.key === subSection[section],
  );
  const currentTitle = currentChildItem
    ? `${currentParentItem?.label} · ${currentChildItem.label}`
    : currentParentItem?.label || "Tổng quan";
  const pendingModCount = overview
    ? overview.reports + overview.recoveries
    : 0;

  const canGrantRoles = myPermissions.includes("ROLE_GRANT");
  const canManageUsers = myPermissions.includes("USER_MANAGE");
  const canAdjustAiCredits =
    canManageUsers ||
    myPermissions.includes("AI_CONFIG") ||
    myPermissions.includes("MONETIZATION");

  const visibleNavGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items
      .filter(
        (item) =>
          !item.requiredPerms ||
          myPermissions.length === 0 ||
          item.requiredPerms.some((p) => myPermissions.includes(p)),
      )
      .map((item) => ({
        ...item,
        children: item.children?.filter(
          (ch) =>
            !ch.requiredPerms ||
            actorIsRootAdmin ||
            myPermissions.length === 0 ||
            ch.requiredPerms.some((p) => myPermissions.includes(p)),
        ),
      })),
  })).filter((g) => g.items.length > 0);

  function selectParentNav(
    key: SectionKey,
    children?: NavChildItem[],
  ) {
    if (children && children.length > 0) {
      const firstValidChild = children.find((c) => c.key === subSection[key]) || children[0];
      if (section === key && !collapsed) {
        setExpandedParents((prev) => ({ ...prev, [key]: !prev[key] }));
        return;
      }
      setSection(key);
      if (firstValidChild) {
        setSubSection((prev) => ({ ...prev, [key]: firstValidChild.key }));
      }
      setExpandedParents((prev) => ({ ...prev, [key]: true }));
      if (collapsed) {
        setCollapsed(false);
      }
      return;
    }
    setSection(key);
    setMobileNavOpen(false);
  }

  function selectChildNav(parentKey: SectionKey, childKey: string) {
    setSection(parentKey);
    setSubSection((prev) => ({ ...prev, [parentKey]: childKey }));
    setExpandedParents((prev) => ({ ...prev, [parentKey]: true }));
    setMobileNavOpen(false);
  }

  // Filtered lists
  const filteredUsers = users.filter((u) => {
    if (!matchText(u.fullName, u.email, u.username, u.roleLabel)) return false;
    if (statusFilter === "ADMIN_ACCESS") {
      return Array.isArray(u.adminPermissions) && u.adminPermissions.length > 0;
    }
    if (statusFilter === "VERIFIED") return Boolean(u.isVerified);
    if (statusFilter === "SUSPENDED") return Boolean(u.suspendedAt);
    return true;
  });

  const filteredCompanies = companies.filter((c) => {
    if (!matchText(c.name, c.industry, c.website, c.taxCode, c.ownerEmail)) return false;
    if (statusFilter === "PENDING_APPROVAL") return c.approvalStatus === "PENDING_APPROVAL";
    if (statusFilter === "VERIFIED") return Boolean(c.isVerified);
    if (statusFilter === "UNVERIFIED") return !c.isVerified;
    return true;
  });

  const filteredJobs = jobs.filter((j) => {
    if (!matchText(j.title, j.companyName, j.location)) return false;
    if (statusFilter !== "ALL") return j.status === statusFilter;
    return true;
  });

  const filteredCampaigns = monetization.campaigns.filter((c) => {
    if (!matchText(c.name, c.companyName)) return false;
    if (statusFilter !== "ALL") return c.status === statusFilter;
    return true;
  });

  return (
    <div className={`adm-shell ${collapsed ? "is-collapsed" : ""} ${mobileNavOpen ? "is-mobile-nav-open" : ""}`}>
      {/* Mobile Sticky Topbar (Desktop-Parity Slide-Over Navigation Trigger) */}
      <div className="adm-mobile-topbar">
        <button
          type="button"
          className="adm-mobile-menu-btn"
          aria-label="Mở danh mục quản trị"
          aria-expanded={mobileNavOpen}
          onClick={() => setMobileNavOpen(true)}
        >
          <List size={20} weight="bold" />
          {pendingModCount > 0 && <span className="adm-mobile-dot" aria-hidden="true" />}
        </button>
        <div className="adm-mobile-title-wrap">
          <strong>{currentTitle}</strong>
          {actorIsRootAdmin && <span className="adm-mobile-role-chip">Admin Nguồn</span>}
        </div>
        {pendingModCount > 0 && (
          <button
            type="button"
            className="adm-badge-pill"
            style={{ border: "none", cursor: "pointer" }}
            onClick={() => {
              setSection("moderation");
              setMobileNavOpen(false);
            }}
            title="Cần kiểm duyệt"
          >
            {pendingModCount}
          </button>
        )}
      </div>

      {mobileNavOpen && (
        <div
          className="adm-mobile-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Clean SaaS Left Sidebar Rail (Slide-over Drawer on Mobile <= 1024px) */}
      <aside
        className={`adm-sidebar ${mobileNavOpen ? "is-mobile-open" : ""}`}
        aria-label="Điều hướng quản trị"
      >
        <div className="adm-sidebar-top">
          {!collapsed && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong className="adm-sidebar-title">Quản trị</strong>
              {actorIsRootAdmin && (
                <span
                  className="adm-status adm-status-ok"
                  style={{ fontSize: 10, padding: "2px 6px" }}
                >
                  Admin Nguồn
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            className="adm-icon-btn adm-desktop-collapse-btn"
            aria-label={collapsed ? "Mở thanh điều hướng" : "Thu gọn thanh điều hướng"}
            title={collapsed ? "Mở rộng" : "Thu gọn"}
            onClick={() => setCollapsed((v) => !v)}
          >
            <SidebarSimple size={18} />
          </button>
          <button
            type="button"
            className="adm-icon-btn adm-mobile-close-btn"
            aria-label="Đóng danh mục quản trị"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        <div className="adm-nav-groups">
          {visibleNavGroups.map((group) => (
            <div key={group.heading} className="adm-nav-group">
              {!collapsed && (
                <span className="adm-nav-heading">{group.heading}</span>
              )}
              {group.items.map(({ key, label, icon: Icon, children }) => {
                const active = section === key;
                const badge =
                  key === "moderation"
                    ? pendingModCount
                    : key === "debug"
                      ? Number(overview?.openErrors || 0)
                      : 0;
                const hasChildren = Boolean(children && children.length > 0);
                const isExpanded = hasChildren && !collapsed && Boolean(expandedParents[key]);
                return (
                  <div key={key} className="adm-tree-branch">
                    <button
                      type="button"
                      className={`adm-nav-item adm-tree-parent ${active ? "active" : ""}`}
                      aria-current={active && !hasChildren ? "page" : undefined}
                      aria-expanded={hasChildren ? isExpanded : undefined}
                      onClick={() => selectParentNav(key, children)}
                      title={collapsed ? label : undefined}
                    >
                      <Icon size={18} weight={active ? "fill" : "regular"} />
                      {!collapsed && <span className="adm-tree-label">{label}</span>}
                      {badge > 0 && <em className="adm-badge-pill">{badge}</em>}
                      {hasChildren && !collapsed && (
                        <span className="adm-tree-caret" aria-hidden="true">
                          {isExpanded ? <CaretDown size={13} weight="bold" /> : <CaretRight size={13} weight="bold" />}
                        </span>
                      )}
                    </button>
                    {hasChildren && isExpanded && (
                      <div className="adm-tree-children" role="group" aria-label={label}>
                        {children!.map((child) => {
                          const childActive = active && subSection[key] === child.key;
                          return (
                            <button
                              key={child.key}
                              type="button"
                              className={`adm-tree-child ${childActive ? "active" : ""}`}
                              aria-current={childActive ? "page" : undefined}
                              onClick={() => selectChildNav(key, child.key)}
                            >
                              <span className="adm-tree-dot" aria-hidden="true" />
                              <span>{child.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="adm-main" aria-busy={busy}>
        {/* Single-Row Page Toolbar */}
        <header className="adm-header-bar">
          <div className="adm-header-title">
            <h1>{currentTitle}</h1>
          </div>

          <div className="adm-header-controls">
            {section !== "overview" && (
              <div className="adm-search-box">
                <MagnifyingGlass size={16} />
                <input
                  aria-label="Tìm kiếm"
                  placeholder="Tìm kiếm…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Xóa tìm kiếm"
                    onClick={() => setSearch("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}

            {section === "data" && subSection.data === "knowledge" && (
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                onClick={() => setShowDataForm((v) => !v)}
              >
                <Plus size={15} /> Thêm nguồn dữ liệu
              </button>
            )}
          </div>
        </header>

        {message && (
          <div role="status" className="adm-banner adm-banner-ok">
            <CheckCircle size={17} weight="fill" />
            <span>{message}</span>
            <button type="button" onClick={() => setMessage("")} aria-label="Đóng">
              <X size={14} />
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="adm-banner adm-banner-err">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label="Đóng">
              <X size={14} />
            </button>
          </div>
        )}

        {/* 1. TỔNG QUAN (KPI Cards ONLY appear here!) */}
        {section === "overview" && overview && (
          <>
            <div className="adm-kpi-grid adm-kpi-grid-5">
              <div className="adm-kpi-card">
                <span>Lượt truy cập web</span>
                <strong>{formatDotNumber(overview.totalVisits || 0)}</strong>
                <small>
                  Hôm nay: {formatDotNumber(overview.todayVisits || 0)} lượt (
                  {formatDotNumber(overview.todayUniqueVisitors || 0)} khách) · 30 ngày:{" "}
                  {formatDotNumber(overview.visits30d || 0)}
                </small>
              </div>
              <div className="adm-kpi-card">
                <span>Người dùng</span>
                <strong>{formatDotNumber(overview.users)}</strong>
                <small>
                  {overview.suspended > 0
                    ? `${formatDotNumber(overview.suspended)} đang tạm khóa`
                    : "Tất cả đang hoạt động"}
                </small>
              </div>
              <div className="adm-kpi-card">
                <span>Việc làm đang mở</span>
                <strong>{formatDotNumber(overview.jobs)}</strong>
                <small>
                  {formatDotNumber(overview.companies)} công ty · {formatDotNumber(overview.applications)} hồ sơ nộp
                </small>
              </div>
              <div className="adm-kpi-card">
                <span>Cần kiểm duyệt</span>
                <strong>{formatDotNumber(pendingModCount)}</strong>
                <small>
                  {formatDotNumber(overview.reports)} báo cáo · {formatDotNumber(overview.recoveries)} khôi phục
                </small>
              </div>
              {overview.canViewRevenue !== false && overview.totalAdRevenueVnd !== null ? (
                <div className="adm-kpi-card">
                  <span>Doanh thu quảng cáo</span>
                  <strong>{formatVnd(overview.totalAdRevenueVnd)}</strong>
                  <small>
                    {formatDotNumber(overview.activeCampaigns || 0)} chiến dịch · Tổng nạp{" "}
                    {formatVnd(overview.totalDepositedVnd || 0)}
                  </small>
                </div>
              ) : (
                <div className="adm-kpi-card">
                  <span>Bài kiểm tra AI & An toàn</span>
                  <strong>{formatDotNumber(overview.aiPracticeTests || 0)}</strong>
                  <small>
                    {formatDotNumber(overview.pendingClaims || 0)} khiếu nại sự cố đang mở
                  </small>
                </div>
              )}
            </div>

            <AdminAnalyticsPanel />

            <div className="adm-two-cols">
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h2>Người dùng mới</h2>
                  <button
                    type="button"
                    className="adm-link-btn"
                    onClick={() => setSection("users")}
                  >
                    Xem tất cả →
                  </button>
                </div>
                <div className="adm-table-scroll">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Thành viên</th>
                        <th>Vai trò</th>
                        <th>Ngày tạo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.slice(0, 5).map((u) => (
                        <tr key={u.id}>
                          <td>
                            <div className="adm-cell-primary">
                              <strong>{u.fullName || u.email}</strong>
                              <span>
                                {u.username ? `@${u.username}` : u.email}
                              </span>
                            </div>
                          </td>
                          <td>{ROLE_LABELS[u.role] || u.role}</td>
                          <td>{formatShortDate(u.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h2>Hoạt động quản trị gần đây</h2>
                  <button
                    type="button"
                    className="adm-link-btn"
                    onClick={() => setSection("audit")}
                  >
                    Xem nhật ký →
                  </button>
                </div>
                {!audits.length ? (
                  <p className="adm-empty">Chưa có thao tác nào gần đây.</p>
                ) : (
                  <div className="adm-table-scroll">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Thao tác</th>
                          <th>Người thực hiện</th>
                          <th>Thời gian</th>
                        </tr>
                      </thead>
                      <tbody>
                        {audits.slice(0, 5).map((a) => (
                          <tr key={String(a.id || `${a.targetId}-${a.createdAt}`)}>
                            <td>
                              <strong>
                                {AUDIT_ACTION_LABELS[a.action] || a.action}
                              </strong>
                            </td>
                            <td>
                              {a.actorHandle ? `@${a.actorHandle}` : a.actorEmail}
                            </td>
                            <td>{formatShortDate(a.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {/* 2. NGƯỜI DÙNG */}
        {section === "users" && (
          <section className="adm-panel">
            <div className="adm-filter-bar">
              {[
                ["ALL", `Tất cả (${formatDotNumber(users.length)})`],
                [
                  "ADMIN_ACCESS",
                  `Có quyền quản trị (${formatDotNumber(users.filter((u) => Array.isArray(u.adminPermissions) && u.adminPermissions.length > 0).length)})`,
                ],
                [
                  "VERIFIED",
                  `Đã xác minh (${formatDotNumber(users.filter((u) => u.isVerified).length)})`,
                ],
                [
                  "SUSPENDED",
                  `Tạm khóa (${formatDotNumber(users.filter((u) => u.suspendedAt).length)})`,
                ],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`adm-pill-tab ${statusFilter === val ? "active" : ""}`}
                  onClick={() => setStatusFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Email</th>
                    <th>Vai trò & Phân quyền</th>
                    <th>Trạng thái</th>
                    <th className="adm-col-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const permCount = Array.isArray(u.adminPermissions)
                      ? u.adminPermissions.length
                      : 0;
                    return (
                    <tr key={u.id}>
                      <td>
                        <div className="adm-cell-primary">
                          <strong style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                            {u.fullName || "Chưa đặt tên"}
                            <UserStarBadge
                              starTier={u.starTier}
                              verificationStatus={u.verificationStatus}
                              isVerified={Boolean(u.isVerified)}
                              size={16}
                            />
                          </strong>
                          <span>
                            {u.username ? `@${u.username}` : ""}
                            {u.headline ? ` · ${u.headline}` : ""}
                            {" · "}
                            <span className="mono">{formatDotNumber(u.cvCount ?? 0)} CV</span>
                            {Number(u.aiBonusTotal || 0) > 0 && (
                              <>
                                {" · "}
                                <span
                                  className="mono"
                                  style={{
                                    color: "var(--accent)",
                                    fontWeight: 700,
                                  }}
                                >
                                  ✨ +{formatDotNumber(u.aiBonusTotal)} lượt AI
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="adm-cell-primary">
                          <span>{u.email}</span>
                          <span style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            {u.verificationStatus === "FULL_VERIFIED" || u.isVerified ? (
                              <UserVerifiedBadge
                                verificationStatus={u.verificationStatus}
                                isVerified={Boolean(u.isVerified)}
                                compact
                              />
                            ) : u.verificationStatus === "EMAIL_VERIFIED" ? (
                              <UserVerifiedBadge
                                verificationStatus={u.verificationStatus}
                                showEmailBadge
                                compact
                              />
                            ) : (
                              "Chưa xác minh"
                            )}
                            {u.canCreateCompany ? " · Được mở DN" : ""}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="adm-role-cell">
                          <span className="adm-role-primary">
                            {u.roleLabel || ROLE_LABELS[u.role] || u.role}
                          </span>
                          {u.isSuperAdmin ? (
                            <span className="adm-status adm-status-ok">Toàn quyền</span>
                          ) : permCount > 0 ? (
                            <span className="adm-status adm-status-warn">
                              {permCount} quyền quản trị
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        {u.suspendedAt ? (
                          <span className="adm-status adm-status-err">
                            Tạm khóa
                          </span>
                        ) : (
                          <span className="adm-status adm-status-ok">
                            Hoạt động
                          </span>
                        )}
                      </td>
                      <td className="adm-col-right">
                        <div className="adm-actions adm-actions-users">
                          {canAdjustAiCredits ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              title="Cộng thêm hoặc điều chỉnh lượt hỏi AI cho thành viên này"
                              onClick={() =>
                                setAiCreditsUser({
                                  id: u.id,
                                  email: u.email,
                                  username: u.username,
                                  fullName: u.fullName,
                                  planCode: u.planCode,
                                  aiBonusTotal: Number(u.aiBonusTotal || 0),
                                })
                              }
                            >
                              <Sparkle size={14} weight="fill" style={{ color: "var(--accent)" }} /> + Lượt AI
                            </button>
                          ) : (
                            <span className="adm-action-slot-empty" aria-hidden="true" />
                          )}
                          {(canManageUsers || canGrantRoles) && (!u.isRootAdmin || actorIsRootAdmin) ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                setMetaEditingUser({
                                  id: u.id,
                                  email: u.email,
                                  username: u.username,
                                  fullName: u.fullName,
                                  headline: u.headline,
                                  role: u.role,
                                  roleLabel: u.roleLabel,
                                  verificationStatus: u.verificationStatus,
                                  isVerified: Boolean(u.isVerified),
                                  starTier: u.starTier,
                                  starTierMode: u.starTierMode,
                                  canCreateCompany: Boolean(u.canCreateCompany),
                                  cvCount: u.cvCount,
                                  interviewCount: u.interviewCount,
                                })
                              }
                            >
                              <PencilSimple size={14} /> Sửa
                            </button>
                          ) : (
                            <span className="adm-action-slot-empty" aria-hidden="true" />
                          )}
                          {canGrantRoles && actorIsRootAdmin && !u.isRootAdmin ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                setRbacEditingUser({
                                  id: u.id,
                                  email: u.email,
                                  username: u.username,
                                  fullName: u.fullName,
                                  role: u.role,
                                  roleLabel: u.roleLabel,
                                  adminPermissions: Array.isArray(u.adminPermissions)
                                    ? u.adminPermissions
                                    : [],
                                  isSuperAdmin: Boolean(u.isSuperAdmin),
                                })
                              }
                            >
                              <Key size={14} /> Phân quyền
                            </button>
                          ) : (
                            <span className="adm-action-slot-empty" aria-hidden="true" />
                          )}
                          {canManageUsers && (!u.isRootAdmin || actorIsRootAdmin) ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/users/${u.id}`, "PATCH", {
                                  action: u.isVerified ? "UNVERIFY" : "VERIFY",
                                })
                              }
                            >
                              {u.isVerified ? "Bỏ xác minh" : "Xác minh"}
                            </button>
                          ) : (
                            <span className="adm-action-slot-empty" aria-hidden="true" />
                          )}
                          {canManageUsers && !u.isRootAdmin && u.role !== "ADMIN" ? (
                            <button
                              type="button"
                              className={`adm-btn ${u.suspendedAt ? "adm-btn-primary" : "adm-btn-danger-outline"}`}
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/users/${u.id}`, "PATCH", {
                                  action: u.suspendedAt ? "RESTORE" : "SUSPEND",
                                })
                              }
                            >
                              {u.suspendedAt ? "Mở khóa" : "Khóa"}
                            </button>
                          ) : (
                            <span className="adm-action-slot-empty" aria-hidden="true" />
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {!filteredUsers.length && (
                    <tr>
                      <td colSpan={5} className="adm-empty-cell">
                        Không tìm thấy người dùng phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 2B. HẠNG SAO & THỐNG KÊ CV */}
        {section === "stars" && (
          <AdminStarCvPanel
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
          />
        )}

        {/* 3. KIỂM DUYỆT & BỘ LỌC THÔNG MINH */}
        {/* 3. KIỂM DUYỆT & BỘ LỌC THÔNG MINH (Lazy-loaded) */}
        {section === "moderation" && (
          <AdminModerationPanel
            activeSubTab={(subSection.moderation as ModerationSubTab) || "reports"}
            search={search}
            actorIsRootAdmin={actorIsRootAdmin}
            setDetailDrawer={setDetailDrawer}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
            onOverviewRefresh={async () => {
              const totals = await accountRequest("admin/overview").catch(() => null);
              if (totals) setOverview(totals);
            }}
          />
        )}

        {/* 3B. LĨNH VỰC 2 TẦNG & LUYỆN AI */}
        {section === "aiOps" && (
          <AdminAiTaxonomyPanel
            activeSubTab={(subSection.aiOps as AiTaxonomySubTab) || "taxonomy"}
            myPermissions={myPermissions}
            isRootAdmin={actorIsRootAdmin}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
          />
        )}

        {/* 4. TỔ CHỨC & CÔNG TY */}
        {section === "companies" && (
          <div className="adm-stack">
            <section className="adm-panel" style={{ padding: "14px 18px" }}>
              <div className="adm-panel-head" style={{ marginBottom: 0 }}>
                <div>
                  <h2 style={{ fontSize: 15 }}>Chính sách Phân quyền Đăng ký Tổ chức / Doanh nghiệp mới</h2>
                  <p className="adm-muted-sub">
                    Kiểm soát tài khoản thường khi mở công ty mới; người dùng được cấp quyền riêng trong bảng Sửa sẽ luôn được duyệt tức thì.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                  <label className="adm-check-inline">
                    <input
                      type="checkbox"
                      checked={orgPolicy.requireAdminApproval}
                      onChange={(e) => {
                        const next = { ...orgPolicy, requireAdminApproval: e.target.checked };
                        setOrgPolicy(next);
                        void runAction("admin/companies/policy", "PUT", next, "Đã cập nhật chính sách duyệt tổ chức.");
                      }}
                    />
                    <span>Bắt buộc Admin duyệt công ty mới</span>
                  </label>
                  <label className="adm-check-inline">
                    <input
                      type="checkbox"
                      checked={orgPolicy.autoApproveFullVerified}
                      onChange={(e) => {
                        const next = { ...orgPolicy, autoApproveFullVerified: e.target.checked };
                        setOrgPolicy(next);
                        void runAction("admin/companies/policy", "PUT", next, "Đã cập nhật chính sách tự duyệt.");
                      }}
                    />
                    <span>Tự duyệt tài khoản Xác minh đầy đủ</span>
                  </label>
                </div>
              </div>
            </section>

            <section className="adm-panel">
              <div className="adm-filter-bar">
                {[
                  ["ALL", `Tất cả (${formatDotNumber(companies.length)})`],
                  [
                    "PENDING_APPROVAL",
                    `Chờ duyệt đăng ký (${formatDotNumber(companies.filter((c) => c.approvalStatus === "PENDING_APPROVAL").length)})`,
                  ],
                  [
                    "VERIFIED",
                    `Đã xác thực (${formatDotNumber(companies.filter((c) => c.isVerified).length)})`,
                  ],
                  [
                    "UNVERIFIED",
                    `Chưa xác thực (${formatDotNumber(companies.filter((c) => !c.isVerified).length)})`,
                  ],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`adm-pill-tab ${statusFilter === val ? "active" : ""}`}
                    onClick={() => setStatusFilter(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Tổ chức / Doanh nghiệp</th>
                      <th>Loại hình & Lĩnh vực</th>
                      <th>Nhân sự / Tin</th>
                      <th>Duyệt ĐK & Xác thực</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCompanies.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="adm-cell-primary">
                            <Link href={`/company/${c.id}`}>
                              <strong>{c.name}</strong>
                            </Link>
                            <span>
                              {c.ownerName
                                ? `Chủ SH: ${c.ownerName}`
                                : c.ownerEmail
                                  ? `Chủ sở hữu: ${c.ownerEmail}`
                                  : c.website || "Chưa có website"}
                              {c.directorName ? ` · GĐ: ${c.directorName}` : ""}
                              {c.sizeRange ? ` · ${c.sizeRange}` : ""}
                              {c.taxCode ? ` · MST: ${c.taxCode}` : ""}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="adm-cell-primary">
                            <strong>{c.industry || "Chưa cập nhật"}</strong>
                            <span>{c.orgType || "ENTERPRISE"} · Gói {c.planTier || "STARTER"}</span>
                          </div>
                        </td>
                        <td className="mono">
                          {formatDotNumber(c.memberCount || 0)} NS · {formatDotNumber(c.jobCount || 0)} tin
                        </td>
                        <td>
                          <div className="adm-role-cell">
                            {c.approvalStatus === "PENDING_APPROVAL" ? (
                              <span className="adm-status adm-status-warn">Chờ duyệt đăng ký</span>
                            ) : c.approvalStatus === "REJECTED" ? (
                              <span className="adm-status adm-status-err">Đã từ chối</span>
                            ) : (
                              <span className="adm-status adm-status-ok">Đã duyệt hoạt động</span>
                            )}
                            {c.isVerified ? (
                              <span className="adm-status adm-status-info">Đã xác thực</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="adm-col-right">
                          <div className="adm-actions adm-actions-companies">
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              onClick={() =>
                                setDetailDrawer({ kind: "company", id: c.id })
                              }
                            >
                              Xem chi tiết
                            </button>
                            {c.approvalStatus !== "APPROVED" ? (
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    `admin/companies/${c.id}`,
                                    "PATCH",
                                    { action: "APPROVE_ORG" },
                                    `Đã phê duyệt tổ chức "${c.name}".`,
                                  )
                                }
                              >
                                Phê duyệt
                              </button>
                            ) : (
                              <span className="adm-action-slot-empty" aria-hidden="true" />
                            )}
                            {c.approvalStatus === "PENDING_APPROVAL" ? (
                              <button
                                type="button"
                                className="adm-btn adm-btn-danger-outline"
                                disabled={busy}
                                onClick={() => {
                                  const reason = window.prompt(
                                    `Nhập lý do từ chối hồ sơ tổ chức "${c.name}" (sẽ gửi thông báo tới chủ công ty):`,
                                    "Thông tin pháp lý / hồ sơ doanh nghiệp chưa đầy đủ.",
                                  );
                                  if (reason === null) return;
                                  void runAction(
                                    `admin/companies/${c.id}`,
                                    "PATCH",
                                    { action: "REJECT_ORG", reason: reason.trim() },
                                    `Đã từ chối hồ sơ đăng ký "${c.name}".`,
                                  );
                                }}
                              >
                                Từ chối
                              </button>
                            ) : (
                              <span className="adm-action-slot-empty" aria-hidden="true" />
                            )}
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/companies/${c.id}`, "PATCH", {
                                  action: c.isVerified ? "UNVERIFY" : "VERIFY",
                                })
                              }
                            >
                              {c.isVerified ? "Gỡ xác thực" : "Xác thực"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!filteredCompanies.length && (
                      <tr>
                        <td colSpan={5} className="adm-empty-cell">
                          Chưa có tổ chức / doanh nghiệp phù hợp.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* 5. VIỆC LÀM */}
        {section === "jobs" && (
          <section className="adm-panel">
            <div className="adm-filter-bar">
              {[
                ["ALL", `Tất cả (${formatDotNumber(jobs.length)})`],
                [
                  "ACTIVE",
                  `Đang tuyển (${formatDotNumber(jobs.filter((j) => j.status === "ACTIVE").length)})`,
                ],
                [
                  "CLOSED",
                  `Đã đóng (${formatDotNumber(jobs.filter((j) => j.status === "CLOSED").length)})`,
                ],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`adm-pill-tab ${statusFilter === val ? "active" : ""}`}
                  onClick={() => setStatusFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Vị trí tuyển dụng</th>
                    <th>Doanh nghiệp</th>
                    <th>Địa điểm</th>
                    <th>Ngày đăng</th>
                    <th>Trạng thái</th>
                    <th className="adm-col-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredJobs.map((j) => (
                    <tr key={j.id}>
                      <td>
                        <Link href={`/jobs/${j.id}`}>
                          <strong>{j.title}</strong>
                        </Link>
                      </td>
                      <td>{j.companyName}</td>
                      <td>{j.location || "Toàn quốc"}</td>
                      <td>{formatShortDate(j.publishedAt)}</td>
                      <td>
                        {j.scamConfirmed ? (
                          <span className="adm-status adm-status-err">
                            TIN GIẢ ĐÃ GỠ
                          </span>
                        ) : j.status === "ACTIVE" ? (
                          <span className="adm-status adm-status-ok">
                            Đang tuyển
                          </span>
                        ) : j.status === "DRAFT" ? (
                          <span className="adm-status adm-status-warn">
                            Bản nháp
                          </span>
                        ) : (
                          <span className="adm-status adm-status-neutral">
                            Đã đóng
                          </span>
                        )}
                      </td>
                      <td className="adm-col-right">
                        <div className="adm-actions">
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            onClick={() =>
                              setDetailDrawer({ kind: "job", id: j.id })
                            }
                          >
                            Xem chi tiết
                          </button>
                          {j.status !== "DRAFT" && !j.scamConfirmed && (
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/jobs/${j.id}`, "PATCH", {
                                  action: j.status === "ACTIVE" ? "CLOSE" : "REOPEN",
                                })
                              }
                            >
                              {j.status === "ACTIVE" ? "Đóng tin" : "Mở lại"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!filteredJobs.length && (
                    <tr>
                      <td colSpan={6} className="adm-empty-cell">
                        Không có tin tuyển dụng phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 6. QUẢNG CÁO & GÓI TRẢ PHÍ */}
        {section === "ads" && (
          <AdminAdsRoiPanel
            activeSubTab={(subSection.ads as AdsRoiSubTab) || "campaigns"}
            monetization={monetization}
            onReload={async () => {
              await loadSection("ads");
            }}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
          />
        )}

        {/* 7. KHO KHÓA, CẤU HÌNH AI & TRI THỨC DN (Lazy-loaded) */}
        {section === "data" && (
          <AdminDataAiPanel
            activeSubTab={(subSection.data as DataAiSubTab) || "vault"}
            search={search}
            showDataForm={showDataForm}
            setShowDataForm={setShowDataForm}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
          />
        )}

        {/* 8. THƯƠNG HIỆU & HỆ THỐNG */}
        {section === "brand" && (
          <AdminSystemBrandPanel
            activeSubTab={(subSection.brand as BrandSystemSubTab) || "identity"}
            onNotify={(msg) => setMessage(msg)}
          />
        )}

        {/* 8B. DEBUG BOARD & BÁO LỖI HỆ THỐNG */}
        {section === "debug" && (
          <AdminDebugBoardPanel
            search={search}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
            onOverviewRefresh={async () => {
              const totals = await accountRequest("admin/overview").catch(() => null);
              if (totals) setOverview(totals);
            }}
          />
        )}

        {section === "audit" && (
          <section className="adm-panel">
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Quản trị viên</th>
                    <th>Hành động</th>
                    <th>Phân loại</th>
                  </tr>
                </thead>
                <tbody>
                  {audits
                    .filter((a) =>
                      matchText(
                        a.action,
                        a.targetType,
                        a.actorEmail,
                        a.actorHandle,
                      ),
                    )
                    .map((a) => (
                      <tr key={String(a.id || `${a.targetId}-${a.createdAt}`)}>
                        <td>
                          {new Date(a.createdAt).toLocaleString("vi-VN")}
                        </td>
                        <td>
                          <div className="adm-cell-primary">
                            <strong>{a.actorEmail}</strong>
                            {a.actorHandle && <span>@{a.actorHandle}</span>}
                          </div>
                        </td>
                        <td>
                          <strong>
                            {AUDIT_ACTION_LABELS[a.action] || a.action}
                          </strong>
                        </td>
                        <td>
                          <span className="adm-status adm-status-neutral">
                            {a.targetType}
                          </span>
                        </td>
                      </tr>
                    ))}
                  {!audits.length && (
                    <tr>
                      <td colSpan={4} className="adm-empty-cell">
                        Chưa có bản ghi nhật ký nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {rbacEditingUser && (
        <AdminRbacModal
          user={rbacEditingUser}
          permissions={rbacPermissions}
          presets={rbacPresets}
          myPermissions={myPermissions}
          actorIsSuperAdmin={actorIsSuperAdmin}
          actorUserId={actorUserId}
          onClose={() => setRbacEditingUser(null)}
          onSaved={async (msg) => {
            setRbacEditingUser(null);
            setMessage(msg);
            await loadSection("users");
          }}
        />
      )}

      {metaEditingUser && (
        <AdminUserEditModal
          user={metaEditingUser}
          onClose={() => setMetaEditingUser(null)}
          onSaved={async (msg) => {
            setMetaEditingUser(null);
            setMessage(msg);
            await loadSection("users");
          }}
        />
      )}

      {aiCreditsUser && (
        <AdminUserAiCreditsModal
          user={aiCreditsUser}
          onClose={() => setAiCreditsUser(null)}
          onUpdated={async (msg) => {
            setMessage(msg);
            await loadSection("users");
          }}
        />
      )}

      <AdminDetailDrawer
        target={detailDrawer}
        onClose={() => setDetailDrawer(null)}
        onChanged={async (msg) => {
          setMessage(msg);
          await loadSection(section);
        }}
      />
    </div>
  );
}

