"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type FormEvent } from "react";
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
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import { AdminAdsRoiPanel } from "./admin-ads-roi-panel";
import {
  AdminRbacModal,
  type RbacPermissionSpec,
  type RbacRolePreset,
  type RbacTargetUser,
} from "./admin-rbac-modal";
import { AdminStarCvPanel } from "./admin-star-cv-panel";
import {
  AdminUserEditModal,
  type EditableAdminUser,
} from "./admin-user-edit-modal";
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
  activeCampaigns: number;
  knowledgeChunks: number;
  totalDepositedVnd: number;
  totalAdRevenueVnd: number;
};

type SectionKey =
  | "overview"
  | "users"
  | "stars"
  | "moderation"
  | "companies"
  | "jobs"
  | "ads"
  | "data"
  | "brand"
  | "audit";

const NAV_GROUPS: {
  heading: string;
  items: {
    key: SectionKey;
    label: string;
    icon: typeof SquaresFour;
    requiredPerms?: string[];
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
        label: "Tích xanh & CV",
        icon: SealCheck,
        requiredPerms: ["USER_MANAGE", "OVERVIEW_VIEW"],
      },
      {
        key: "moderation",
        label: "Kiểm duyệt",
        icon: ShieldCheck,
        requiredPerms: ["MODERATION_REPORTS", "SAFETY_FILTER", "CONTENT_MANAGE"],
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
        requiredPerms: ["CONTENT_MANAGE", "EDU_MANAGE"],
      },
      {
        key: "jobs",
        label: "Việc làm",
        icon: Briefcase,
        requiredPerms: ["CONTENT_MANAGE"],
      },
      {
        key: "ads",
        label: "Quảng cáo",
        icon: Megaphone,
        requiredPerms: ["MONETIZATION"],
      },
    ],
  },
  {
    heading: "Hệ thống",
    items: [
      {
        key: "data",
        label: "Dữ liệu & AI",
        icon: Database,
        requiredPerms: ["AI_CONFIG", "EDU_MANAGE"],
      },
      {
        key: "brand",
        label: "Thương hiệu & Hệ thống",
        icon: Palette,
        requiredPerms: ["CONTENT_MANAGE", "MONETIZATION", "OVERVIEW_VIEW"],
      },
      {
        key: "audit",
        label: "Nhật ký",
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
  const [modTab, setModTab] = useState<
    "reports" | "safety" | "safetyEvents" | "posts" | "recoveries"
  >("reports");
  const [reportStatusFilter, setReportStatusFilter] = useState<"PENDING" | "RESOLVED" | "ALL">("PENDING");
  const [reportTypeFilter, setReportTypeFilter] = useState("ALL");
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [safetyConfig, setSafetyConfig] = useState<Record<string, any> | null>(null);
  const [safetyKeywordsText, setSafetyKeywordsText] = useState("");
  const [safetyNamesText, setSafetyNamesText] = useState("");
  const [safetyDomainsText, setSafetyDomainsText] = useState("");
  const [safetyWhitelistText, setSafetyWhitelistText] = useState("");
  const [safetyEvents, setSafetyEvents] = useState<Record<string, any>[]>([]);
  const [safetySummary, setSafetySummary] = useState<Record<string, number>>({
    totalEvents: 0,
    blockedCount: 0,
    flaggedCount: 0,
    aiTier2Count: 0,
    invalidNameCount: 0,
  });
  const [simScope, setSimScope] = useState("FULL_NAME");
  const [simText, setSimText] = useState("");
  const [simResult, setSimResult] = useState<Record<string, any> | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const [adsTab, setAdsTab] = useState<"campaigns" | "wallets">("campaigns");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [collapsed, setCollapsed] = useState(false);
  const [showDataForm, setShowDataForm] = useState(false);

  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<Record<string, any>[]>([]);
  const [posts, setPosts] = useState<Record<string, any>[]>([]);
  const [reports, setReports] = useState<Record<string, any>[]>([]);
  const [recoveries, setRecoveries] = useState<Record<string, any>[]>([]);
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
  const [pipeline, setPipeline] = useState<{
    runs: Record<string, any>[];
    chunks: Record<string, any>[];
  }>({ runs: [], chunks: [] });
  const [interviewReports, setInterviewReports] = useState<Record<string, any>[]>([]);
  const [aiTelemetry, setAiTelemetry] = useState<Record<string, any> | null>(null);
  const [aiCacheStats, setAiCacheStats] = useState<Record<string, any> | null>(null);
  const [aiConfig, setAiConfig] = useState<Record<string, any> | null>(null);
  const [aiProvider, setAiProvider] = useState("openai");
  const [aiOpenAiKeyInput, setAiOpenAiKeyInput] = useState("");
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [aiOpenAiFastModel, setAiOpenAiFastModel] = useState("gpt-5.6-luna");
  const [aiOpenAiBalancedModel, setAiOpenAiBalancedModel] = useState("gpt-5.6-luna");
  const [aiFastModel, setAiFastModel] = useState("gemini-3.5-flash-lite");
  const [aiBalancedModel, setAiBalancedModel] = useState("gemini-3.1-flash-lite");
  const [aiSttModel, setAiSttModel] = useState("gemini-3.1-flash-lite");
  const [aiTtsModel, setAiTtsModel] = useState("gemini-3.8-flash-lite-tts");
  const [aiTtsProvider, setAiTtsProvider] = useState("gemini");
  const [aiTestMsg, setAiTestMsg] = useState("");
  const [audits, setAudits] = useState<Record<string, any>[]>([]);

  // Granular Admin RBAC state
  const [rbacPermissions, setRbacPermissions] = useState<RbacPermissionSpec[]>([]);
  const [rbacPresets, setRbacPresets] = useState<RbacRolePreset[]>([]);
  const [myPermissions, setMyPermissions] = useState<string[]>([]);
  const [actorIsSuperAdmin, setActorIsSuperAdmin] = useState(false);
  const [actorUserId, setActorUserId] = useState("");
  const [rbacEditingUser, setRbacEditingUser] = useState<RbacTargetUser | null>(null);
  const [metaEditingUser, setMetaEditingUser] = useState<EditableAdminUser | null>(null);

  const [crawlCompany, setCrawlCompany] = useState("");
  const [crawlUrl, setCrawlUrl] = useState("");
  const [crawlContent, setCrawlContent] = useState("");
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
      } else if (active === "moderation") {
        const [p, r, rec, sCfg, sEv] = await Promise.all([
          accountRequest("admin/posts").catch(() => []),
          accountRequest("moderation/reports").catch(() => []),
          accountRequest("moderation/recovery-requests").catch(() => []),
          accountRequest("admin/safety-config").catch(() => null),
          accountRequest("admin/safety-events").catch(() => null),
        ]);
        setPosts(Array.isArray(p) ? p : []);
        setReports(Array.isArray(r) ? r : []);
        setRecoveries(Array.isArray(rec) ? rec : []);
        if (sCfg) {
          setSafetyConfig(sCfg);
          setSafetyKeywordsText((sCfg.customBlockedKeywords || []).join("\n"));
          setSafetyNamesText((sCfg.customBlockedNames || []).join("\n"));
          setSafetyDomainsText((sCfg.customBlockedDomains || []).join("\n"));
          setSafetyWhitelistText((sCfg.whitelistWords || []).join("\n"));
        }
        if (sEv) {
          setSafetyEvents(Array.isArray(sEv.events) ? sEv.events : []);
          if (sEv.summary) setSafetySummary(sEv.summary);
        }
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
      } else if (active === "data") {
        const [pipe, ir, tel, cfg, cacheRes] = await Promise.all([
          accountRequest("admin/pipeline").catch(() => ({ runs: [], chunks: [] })),
          accountRequest("admin/interview-reports").catch(() => []),
          accountRequest("admin/ai-telemetry").catch(() => null),
          accountRequest("admin/ai-config").catch(() => null),
          accountRequest("admin/ai-cache").catch(() => null),
        ]);
        setPipeline({ runs: pipe?.runs || [], chunks: pipe?.chunks || [] });
        setInterviewReports(Array.isArray(ir) ? ir : []);
        setAiTelemetry(tel);
        if (cacheRes) setAiCacheStats(cacheRes);
        if (cfg) {
          setAiConfig(cfg);
          setAiProvider(cfg.preferredProvider || cfg.provider || "openai");
          setAiOpenAiFastModel(cfg.openaiModelFast || "gpt-5.6-luna");
          setAiOpenAiBalancedModel(cfg.openaiModelBalanced || "gpt-5.6-luna");
          setAiFastModel(cfg.geminiModelFast || "gemini-3.5-flash-lite");
          setAiBalancedModel(cfg.geminiModelBalanced || "gemini-3.1-flash-lite");
          setAiSttModel(cfg.sttModel || "gemini-3.1-flash-lite");
          setAiTtsModel(cfg.ttsModel || "gemini-3.8-flash-lite-tts");
          setAiTtsProvider(cfg.ttsProvider || "gemini");
        }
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

  async function saveAiConfigSlot(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setAiTestMsg("");
    try {
      const saved = await accountRequest("admin/ai-config", "PUT", {
        provider: aiProvider,
        ...(aiOpenAiKeyInput.trim() ? { openaiApiKey: aiOpenAiKeyInput.trim() } : {}),
        ...(aiKeyInput.trim() ? { geminiApiKey: aiKeyInput.trim() } : {}),
        openaiModelFast: aiOpenAiFastModel,
        openaiModelBalanced: aiOpenAiBalancedModel,
        geminiModelFast: aiFastModel,
        geminiModelBalanced: aiBalancedModel,
        geminiModelStt: aiSttModel,
        geminiModelTts: aiTtsModel,
        ttsProvider: aiTtsProvider,
      });
      setAiConfig(saved);
      setAiOpenAiKeyInput("");
      setAiKeyInput("");
      setMessage("Đã lưu cấu hình AI (OpenAI GPT-5.6 Luna & Google Gemini).");
      await loadSection("data");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu cấu hình AI.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSafetySettings(event: FormEvent) {
    event.preventDefault();
    if (!safetyConfig) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const splitLines = (s: string) =>
        s
          .split(/[\n,;]+/)
          .map((x) => x.trim())
          .filter(Boolean);
      const saved = await accountRequest("admin/safety-config", "PUT", {
        ...safetyConfig,
        customBlockedKeywords: splitLines(safetyKeywordsText),
        customBlockedNames: splitLines(safetyNamesText),
        customBlockedDomains: splitLines(safetyDomainsText),
        whitelistWords: splitLines(safetyWhitelistText),
      });
      setSafetyConfig(saved);
      setMessage("Đã lưu cấu hình Bộ lọc thông minh.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được cấu hình bộ lọc.");
    } finally {
      setBusy(false);
    }
  }

  async function runSafetySimulation(scopeOverride?: string, textOverride?: string) {
    const scope = scopeOverride || simScope;
    const text = (textOverride ?? simText).trim();
    if (!text) return;
    setSimBusy(true);
    setError("");
    try {
      const res = await accountRequest("admin/safety-test", "POST", { scope, text });
      setSimResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không chạy được kiểm thử bộ lọc.");
    } finally {
      setSimBusy(false);
    }
  }

  async function testAiConfigSlot() {
    setBusy(true);
    setError("");
    setAiTestMsg("");
    try {
      const res = await accountRequest("admin/ai-config/test", "POST", {
        tier: "fast",
      });
      if (res?.ok) {
        setAiTestMsg(res.message || "Kết nối thành công.");
      } else {
        setError(res?.message || "Kiểm tra kết nối AI thất bại.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể kiểm tra kết nối AI.");
    } finally {
      setBusy(false);
    }
  }

  async function triggerCompanyCrawl(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await accountRequest("admin/pipeline/crawl-company", "POST", {
        companyName: crawlCompany,
        sourceUrl: crawlUrl,
        content: crawlContent,
        topic: "OVERVIEW",
      });
      setMessage(`Đã cập nhật dữ liệu cho ${res.company?.name || crawlCompany}.`);
      setCrawlCompany("");
      setCrawlUrl("");
      setCrawlContent("");
      setShowDataForm(false);
      await loadSection("data");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể thu thập dữ liệu.");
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
  const currentTitle =
    allItems.find((i) => i.key === section)?.label || "Tổng quan";
  const pendingModCount = overview
    ? overview.reports + overview.recoveries
    : 0;

  const canGrantRoles = myPermissions.includes("ROLE_GRANT");
  const canManageUsers = myPermissions.includes("USER_MANAGE");

  const visibleNavGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (item) =>
        !item.requiredPerms ||
        myPermissions.length === 0 ||
        item.requiredPerms.some((p) => myPermissions.includes(p)),
    ),
  })).filter((g) => g.items.length > 0);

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
    <div className={`adm-shell ${collapsed ? "is-collapsed" : ""}`}>
      {/* Clean SaaS Left Sidebar Rail */}
      <aside className="adm-sidebar" aria-label="Điều hướng quản trị">
        <div className="adm-sidebar-top">
          {!collapsed && <strong className="adm-sidebar-title">Quản trị</strong>}
          <button
            type="button"
            className="adm-icon-btn"
            aria-label={collapsed ? "Mở thanh điều hướng" : "Thu gọn thanh điều hướng"}
            title={collapsed ? "Mở rộng" : "Thu gọn"}
            onClick={() => setCollapsed((v) => !v)}
          >
            <SidebarSimple size={18} />
          </button>
        </div>

        <div className="adm-nav-groups">
          {visibleNavGroups.map((group) => (
            <div key={group.heading} className="adm-nav-group">
              {!collapsed && (
                <span className="adm-nav-heading">{group.heading}</span>
              )}
              {group.items.map(({ key, label, icon: Icon }) => {
                const active = section === key;
                const badge = key === "moderation" ? pendingModCount : 0;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`adm-nav-item ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setSection(key)}
                    title={collapsed ? label : undefined}
                  >
                    <Icon size={18} weight={active ? "fill" : "regular"} />
                    {!collapsed && <span>{label}</span>}
                    {badge > 0 && <em className="adm-badge-pill">{badge}</em>}
                  </button>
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

            {section === "data" && (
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
            <div className="adm-kpi-grid">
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
              <div className="adm-kpi-card">
                <span>Doanh thu quảng cáo</span>
                <strong>{formatVnd(overview.totalAdRevenueVnd)}</strong>
                <small>
                  {formatDotNumber(overview.activeCampaigns)} chiến dịch · Tổng nạp{" "}
                  {formatVnd(overview.totalDepositedVnd)}
                </small>
              </div>
            </div>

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
                ["ALL", `Tất cả (${users.length})`],
                [
                  "ADMIN_ACCESS",
                  `Có quyền quản trị (${users.filter((u) => Array.isArray(u.adminPermissions) && u.adminPermissions.length > 0).length})`,
                ],
                [
                  "VERIFIED",
                  `Đã xác minh (${users.filter((u) => u.isVerified).length})`,
                ],
                [
                  "SUSPENDED",
                  `Tạm khóa (${users.filter((u) => u.suspendedAt).length})`,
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
                          {canManageUsers || canGrantRoles ? (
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
                          {canGrantRoles ? (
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
                          {canManageUsers ? (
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
                          {canManageUsers && u.role !== "ADMIN" ? (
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
        {section === "moderation" && (
          <section className="adm-panel">
            <div className="adm-filter-bar">
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "reports" ? "active" : ""}`}
                onClick={() => setModTab("reports")}
              >
                Báo cáo vi phạm ({reports.filter((r) => r.status === "PENDING").length} chờ / {reports.length})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "safety" ? "active" : ""}`}
                onClick={() => setModTab("safety")}
              >
                Bộ lọc thông minh
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "safetyEvents" ? "active" : ""}`}
                onClick={() => setModTab("safetyEvents")}
              >
                Nhật ký lọc ({safetySummary.totalEvents})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "posts" ? "active" : ""}`}
                onClick={() => setModTab("posts")}
              >
                Bài đăng ({posts.length})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "recoveries" ? "active" : ""}`}
                onClick={() => setModTab("recoveries")}
              >
                Khôi phục ({recoveries.length})
              </button>
            </div>

            {modTab === "posts" && (
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Nội dung bài viết</th>
                      <th>Tác giả</th>
                      <th>Hiển thị</th>
                      <th>Báo cáo</th>
                      <th>Trạng thái</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posts
                      .filter((p) =>
                        matchText(p.content, p.authorName, p.authorHandle),
                      )
                      .map((p) => (
                        <tr key={p.id}>
                          <td className="adm-col-wide">
                            <p className="adm-clamp-2">
                              {String(p.content || "(Đính kèm hình ảnh)")}
                            </p>
                          </td>
                          <td>
                            <div className="adm-cell-primary">
                              <strong>{p.authorName || p.authorEmail}</strong>
                              {p.authorHandle && <span>@{p.authorHandle}</span>}
                            </div>
                          </td>
                          <td>
                            {VISIBILITY_LABELS[p.visibility] || p.visibility}
                            {Boolean(p.isSponsored) && (
                              <span className="adm-status adm-status-info" style={{ marginLeft: 6 }}>
                                Tài trợ
                              </span>
                            )}
                          </td>
                          <td>
                            {Number(p.pendingReportCount || 0) > 0 ? (
                              <span className="adm-status adm-status-err">
                                {p.pendingReportCount} chờ duyệt
                              </span>
                            ) : Number(p.totalReportCount || 0) > 0 ? (
                              <span className="adm-status adm-status-neutral">
                                {p.totalReportCount} đã xử lý
                              </span>
                            ) : (
                              <span className="adm-sub">0</span>
                            )}
                          </td>
                          <td>
                            {p.deletedAt ? (
                              <span className="adm-status adm-status-neutral">
                                Đã ẩn
                              </span>
                            ) : (
                              <span className="adm-status adm-status-ok">
                                Hiển thị
                              </span>
                            )}
                          </td>
                          <td className="adm-col-right">
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/posts/${p.id}`, "PATCH", {
                                  action: p.deletedAt ? "RESTORE" : "HIDE",
                                })
                              }
                            >
                              {p.deletedAt ? "Khôi phục" : "Ẩn bài"}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {modTab === "reports" && (
              <div className="adm-mod-wrap">
                <div className="adm-sub-filters">
                  <div className="adm-sub-filter-group">
                    {(
                      [
                        ["PENDING", "Chờ xử lý"],
                        ["RESOLVED", "Đã xử lý"],
                        ["ALL", "Tất cả"],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        className={`adm-mini-chip ${reportStatusFilter === code ? "is-active" : ""}`}
                        onClick={() => setReportStatusFilter(code)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Lọc theo loại nội dung"
                    className="adm-mini-select"
                    value={reportTypeFilter}
                    onChange={(e) => setReportTypeFilter(e.target.value)}
                  >
                    <option value="ALL">Mọi loại nội dung</option>
                    <option value="POST">Bài đăng</option>
                    <option value="COMMENT">Bình luận</option>
                    <option value="PROFILE">Hồ sơ người dùng</option>
                    <option value="JOB">Tin tuyển dụng</option>
                    <option value="COMPANY">Doanh nghiệp</option>
                  </select>
                </div>

                <div className="adm-report-cards">
                  {reports
                    .filter((r) => {
                      if (reportStatusFilter === "PENDING" && r.status !== "PENDING") return false;
                      if (reportStatusFilter === "RESOLVED" && r.status === "PENDING") return false;
                      if (reportTypeFilter !== "ALL" && r.targetType !== reportTypeFilter) return false;
                      return matchText(
                        r.reason,
                        r.details,
                        r.targetSummary?.excerpt,
                        r.targetSummary?.authorName,
                        r.reporter?.fullName,
                      );
                    })
                    .map((r) => {
                      const sev = SEVERITY_LABELS[r.severity] || SEVERITY_LABELS.MEDIUM;
                      const aiTriage =
                        typeof r.aiTriage === "string"
                          ? (() => {
                              try {
                                return JSON.parse(r.aiTriage);
                              } catch {
                                return null;
                              }
                            })()
                          : r.aiTriage;
                      return (
                        <article key={r.id} className="adm-report-card">
                          <div className="adm-report-head">
                            <div className="adm-report-badges">
                              <span className="adm-status adm-status-info">
                                {TARGET_TYPE_LABELS[r.targetType] || r.targetType}
                              </span>
                              <span className={`adm-status adm-status-${sev.tone}`}>
                                {sev.label}
                              </span>
                              <span className="adm-status adm-status-neutral">
                                {SOURCE_LABELS[r.source] || "Báo cáo cộng đồng"}
                              </span>
                              {Number(r.groupReportCount || 1) > 1 && (
                                <span className="adm-status adm-status-err">
                                  ×{r.groupReportCount} lượt báo cáo
                                </span>
                              )}
                              {Boolean(r.autoHidden) && (
                                <span className="adm-status adm-status-warn">
                                  Đang tạm ẩn tự động
                                </span>
                              )}
                            </div>
                            <span className="adm-sub">
                              {formatShortDate(r.createdAt)} ·{" "}
                              {r.status === "PENDING"
                                ? "Chờ xử lý"
                                : r.status === "DISMISSED"
                                  ? "Đã giữ nội dung"
                                  : "Đã xử lý vi phạm"}
                            </span>
                          </div>

                          <div className="adm-report-body">
                            <div className="adm-report-reason-line">
                              <strong>{r.categoryLabel || r.reason}</strong>
                              {r.reason && r.reason !== r.categoryLabel && (
                                <span> — {r.reason}</span>
                              )}
                            </div>
                            {r.details && (
                              <p className="adm-report-details">{r.details}</p>
                            )}

                            {r.targetSummary && (
                              <div className="adm-report-target-box">
                                <div className="adm-report-target-meta">
                                  <span>
                                    Tác giả:{" "}
                                    <strong>{r.targetSummary.authorName || "Thành viên"}</strong>
                                    {r.targetSummary.authorHandle
                                      ? ` (@${r.targetSummary.authorHandle})`
                                      : ""}
                                    {r.targetSummary.authorSuspended ? " · Đã khóa" : ""}
                                  </span>
                                  {r.targetSummary.href && (
                                    <Link href={r.targetSummary.href} target="_blank">
                                      Mở nội dung gốc ↗
                                    </Link>
                                  )}
                                </div>
                                <p className="adm-report-excerpt">
                                  “{r.targetSummary.excerpt}”
                                </p>
                              </div>
                            )}

                            {aiTriage?.explanation && (
                              <div className="adm-ai-triage-note">
                                <strong>Nhận định AI (điểm rủi ro {aiTriage.riskScore ?? "—"}/100):</strong>{" "}
                                {aiTriage.explanation}
                              </div>
                            )}

                            <div className="adm-sub" style={{ marginTop: 6 }}>
                              Người báo cáo:{" "}
                              <strong>{r.reporter?.fullName || "Hệ thống"}</strong>
                              {r.reporter?.username ? ` (@${r.reporter.username})` : ""}
                              {r.resolutionNote ? ` · Ghi chú xử lý: ${r.resolutionNote}` : ""}
                            </div>
                          </div>

                          {r.status === "PENDING" && (
                            <div className="adm-report-footer">
                              <input
                                type="text"
                                className="adm-note-input"
                                placeholder="Ghi chú lý do xử lý / nội dung cảnh cáo gửi tác giả (tùy chọn)…"
                                value={reportNotes[r.id] || ""}
                                onChange={(e) =>
                                  setReportNotes((old) => ({ ...old, [r.id]: e.target.value }))
                                }
                              />
                              <div className="adm-actions">
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-ghost"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "KEEP", note: reportNotes[r.id] || undefined },
                                      "Đã giữ nội dung và đóng các báo cáo liên quan.",
                                    )
                                  }
                                >
                                  {r.autoHidden ? "Giữ & Khôi phục" : "Giữ lại"}
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger-outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "HIDE_CONTENT", note: reportNotes[r.id] || undefined },
                                      "Đã gỡ nội dung vi phạm.",
                                    )
                                  }
                                >
                                  Gỡ nội dung
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-warn"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "WARN_AUTHOR", note: reportNotes[r.id] || undefined },
                                      "Đã gỡ nội dung và gửi cảnh cáo tác giả.",
                                    )
                                  }
                                >
                                  Gỡ & Cảnh cáo
                                </button>
                                {r.targetSummary?.authorId && !r.targetSummary?.authorSuspended && (
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-danger"
                                    disabled={busy}
                                    onClick={() =>
                                      void runAction(
                                        `moderation/reports/${r.id}`,
                                        "PATCH",
                                        { action: "SUSPEND_AUTHOR", note: reportNotes[r.id] || undefined },
                                        "Đã gỡ nội dung và tạm khóa tài khoản vi phạm.",
                                      )
                                    }
                                  >
                                    Gỡ & Khóa TK
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  {!reports.filter((r) => {
                    if (reportStatusFilter === "PENDING" && r.status !== "PENDING") return false;
                    if (reportStatusFilter === "RESOLVED" && r.status === "PENDING") return false;
                    if (reportTypeFilter !== "ALL" && r.targetType !== reportTypeFilter) return false;
                    return true;
                  }).length && (
                    <div className="adm-empty-cell" style={{ padding: 28, textAlign: "center" }}>
                      Không có báo cáo vi phạm nào phù hợp bộ lọc hiện tại.
                    </div>
                  )}
                </div>
              </div>
            )}

            {modTab === "safety" && safetyConfig && (
              <div className="adm-safety-grid">
                <form className="adm-compact-form" onSubmit={saveSafetySettings}>
                  <div className="adm-panel-head" style={{ padding: 0, marginBottom: 8 }}>
                    <div>
                      <h3 style={{ margin: 0 }}>Cấu hình Bộ lọc Thông minh (Tầng 1 tức thì + Tầng 2 AI vùng xám)</h3>
                      <p className="adm-sub" style={{ margin: "4px 0 0" }}>
                        Tầng 1 (0ms) chặn ngay tên không hợp lệ, tên nhạy cảm/phân biệt đối xử, giả mạo quản trị, tục tĩu lách luật & lừa đảo rõ ràng. Tầng 2 AI chỉ chạy cho Vùng Xám ({safetyConfig.grayZoneMin}–{safetyConfig.blockThreshold - 1} điểm) để không chặn oan.
                      </p>
                    </div>
                  </div>

                  <div className="adm-toggle-grid">
                    {(
                      [
                        ["enabled", "Bật toàn bộ Bộ lọc thông minh"],
                        ["enableNameFilter", "Chặn tên không hợp lệ, rác, giả mạo & tên nhạy cảm"],
                        ["enableProfanityFilter", "Chặn từ ngữ nhạy cảm, phân biệt đối xử & tục tĩu lách luật"],
                        ["enableScamFilter", "Phát hiện lừa đảo tuyển dụng, đặt cọc, cờ bạc"],
                        ["enableSpamFilter", "Chặn spam lặp bài & nhồi liên kết rác"],
                        ["enableAiTier2", "Bật AI Tầng 2 phân xử ngữ cảnh cho Vùng Xám"],
                        ["aiHoldOnHighRisk", "Tạm ẩn bài chờ duyệt khi AI chấm rủi ro rất cao (≥ 85)"],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="adm-check-card">
                        <input
                          type="checkbox"
                          checked={Boolean(safetyConfig[field])}
                          onChange={(e) =>
                            setSafetyConfig((prev) =>
                              prev ? { ...prev, [field]: e.target.checked } : prev,
                            )
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="adm-three-cols">
                    <label>
                      Ngưỡng bắt đầu Vùng Xám (Gọi AI Tầng 2)
                      <input
                        type="number"
                        min={15}
                        max={60}
                        value={safetyConfig.grayZoneMin}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev ? { ...prev, grayZoneMin: Number(e.target.value) || 25 } : prev,
                          )
                        }
                      />
                    </label>
                    <label>
                      Ngưỡng Vùng Đỏ (Chặn cứng Tầng 1)
                      <input
                        type="number"
                        min={45}
                        max={95}
                        value={safetyConfig.blockThreshold}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev ? { ...prev, blockThreshold: Number(e.target.value) || 70 } : prev,
                          )
                        }
                      />
                    </label>
                    <label>
                      Số người báo cáo để tự động ẩn bài tạm thời
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={safetyConfig.autoHideReportThreshold}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev
                              ? { ...prev, autoHideReportThreshold: Number(e.target.value) || 3 }
                              : prev,
                          )
                        }
                      />
                    </label>
                  </div>

                  <div className="adm-two-cols">
                    <label>
                      Từ khóa / Cụm từ cấm bổ sung (mỗi dòng 1 mục)
                      <textarea
                        rows={4}
                        value={safetyKeywordsText}
                        onChange={(e) => setSafetyKeywordsText(e.target.value)}
                        placeholder="Ví dụ: ban keo tron&#10;tuyen ctv nap the"
                      />
                    </label>
                    <label>
                      Tên / Handle cấm bổ sung (chống giả mạo & nhạy cảm)
                      <textarea
                        rows={4}
                        value={safetyNamesText}
                        onChange={(e) => setSafetyNamesText(e.target.value)}
                        placeholder="Ví dụ: ceo hmb&#10;tuyen dung chinh thuc"
                      />
                    </label>
                  </div>

                  <div className="adm-two-cols">
                    <label>
                      Tên miền chặn (cá độ, lừa đảo, liên kết độc hại)
                      <textarea
                        rows={3}
                        value={safetyDomainsText}
                        onChange={(e) => setSafetyDomainsText(e.target.value)}
                      />
                    </label>
                    <label>
                      Từ ngoại lệ an toàn (tránh bắt nhầm từ hợp lệ)
                      <textarea
                        rows={3}
                        value={safetyWhitelistText}
                        onChange={(e) => setSafetyWhitelistText(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="adm-actions">
                    <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                      {busy ? "Đang lưu…" : "Lưu cấu hình Bộ lọc thông minh"}
                    </button>
                  </div>
                </form>

                {/* LIVE FILTER SIMULATOR */}
                <div className="adm-sim-box">
                  <h3 style={{ margin: "0 0 6px" }}>Thử nghiệm Bộ lọc trực tiếp (Tầng 1 & Tầng 2)</h3>
                  <p className="adm-sub" style={{ margin: "0 0 12px" }}>
                    Nhập thử Họ tên, Tên người dùng, Bài viết hoặc Tin tuyển dụng để xem bộ lọc phân loại vào Vùng Xanh, Vùng Xám (gọi AI) hay Vùng Đỏ.
                  </p>
                  <div className="adm-sim-samples">
                    {SAFETY_SIM_SAMPLES.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="adm-mini-chip"
                        onClick={() => {
                          setSimScope(s.scope);
                          setSimText(s.text);
                          void runSafetySimulation(s.scope, s.text);
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="adm-sim-row">
                    <select
                      aria-label="Chọn phạm vi kiểm thử"
                      value={simScope}
                      onChange={(e) => setSimScope(e.target.value)}
                    >
                      {Object.entries(SAFETY_SCOPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={simText}
                      onChange={(e) => setSimText(e.target.value)}
                      placeholder="Nhập nội dung cần kiểm thử..."
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={simBusy || !simText.trim()}
                      onClick={() => void runSafetySimulation()}
                    >
                      {simBusy ? "Đang kiểm tra…" : "Kiểm thử ngay"}
                    </button>
                  </div>

                  {simResult && (
                    <div
                      className={`adm-sim-result is-${String(simResult.action || "ALLOW").toLowerCase()}`}
                      role="status"
                    >
                      <div className="adm-report-badges" style={{ marginBottom: 6 }}>
                        <span
                          className={`adm-status ${
                            simResult.action === "BLOCK"
                              ? "adm-status-err"
                              : simResult.action === "HOLD" || simResult.action === "FLAG"
                                ? "adm-status-warn"
                                : "adm-status-ok"
                          }`}
                        >
                          {simResult.action === "BLOCK"
                            ? "BỊ CHẶN"
                            : simResult.action === "HOLD"
                              ? "TẠM ẨN CHỜ DUYỆT"
                              : simResult.action === "FLAG"
                                ? "GẮN CỜ CHO ADMIN"
                                : "HỢP LỆ — CHO QUA"}
                        </span>
                        <span className="adm-status adm-status-info">
                          Vùng {simResult.zone === "RED" ? "Đỏ" : simResult.zone === "GRAY" ? "Xám" : "Xanh"} · Điểm rủi ro: {simResult.riskScore}/100
                        </span>
                        <span className="adm-status adm-status-neutral">
                          {simResult.calledAi
                            ? `Xử lý bởi Tầng 2 AI (${simResult.aiModel || "AI"})`
                            : "Dừng tại Tầng 1 (0ms · không gọi AI)"}
                        </span>
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: 13.5 }}>
                        <strong>Kết luận:</strong> {simResult.reason}
                      </p>
                      {Array.isArray(simResult.matchedRules) && simResult.matchedRules.length > 0 && (
                        <small className="adm-sub" style={{ display: "block", marginTop: 4 }}>
                          Tín hiệu ghi nhận: {simResult.matchedRules.join(", ")}
                        </small>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {modTab === "safetyEvents" && (
              <div>
                <div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
                  <div className="adm-kpi-card">
                    <span>Sự kiện lọc (30 ngày)</span>
                    <strong>{safetySummary.totalEvents}</strong>
                    <small>Tự động bảo vệ nền tảng</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Đã chặn tức thì</span>
                    <strong>{safetySummary.blockedCount}</strong>
                    <small>Chặn ngay ở cửa vào</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Đã gắn cờ / tạm ẩn</span>
                    <strong>{safetySummary.flaggedCount}</strong>
                    <small>Chuyển quản trị viên rà soát</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Chặn tên & handle lỗi</span>
                    <strong>{safetySummary.invalidNameCount}</strong>
                    <small>Tên nhạy cảm, rác, giả mạo</small>
                  </div>
                </div>
                <div className="adm-table-scroll">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Thời gian</th>
                        <th>Phạm vi</th>
                        <th>Tầng & Hành động</th>
                        <th>Điểm rủi ro</th>
                        <th>Trích đoạn & Lý do</th>
                      </tr>
                    </thead>
                    <tbody>
                      {safetyEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td>{formatShortDate(ev.createdAt)}</td>
                          <td>{SAFETY_SCOPE_LABELS[ev.scope] || ev.scope}</td>
                          <td>
                            <span
                              className={`adm-status ${
                                ev.action === "BLOCK"
                                  ? "adm-status-err"
                                  : "adm-status-warn"
                              }`}
                            >
                              {ev.action === "BLOCK"
                                ? "Đã chặn"
                                : ev.action === "HOLD"
                                  ? "Tạm ẩn"
                                  : "Gắn cờ"}
                            </span>
                            <div className="adm-sub">
                              {ev.tier === "TIER2" ? "Tầng 2 AI" : "Tầng 1 tức thì"}
                            </div>
                          </td>
                          <td>
                            <strong>{ev.riskScore}/100</strong>
                          </td>
                          <td className="adm-col-wide">
                            <div className="adm-cell-primary">
                              <strong>{ev.reason}</strong>
                              <span className="adm-clamp-2">“{ev.excerpt}”</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!safetyEvents.length && (
                        <tr>
                          <td colSpan={5} className="adm-empty-cell">
                            Chưa ghi nhận lượt chặn hoặc gắn cờ tự động nào.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {modTab === "recoveries" && (
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Tài khoản yêu cầu</th>
                      <th>Ngày gửi</th>
                      <th>Trạng thái</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recoveries.map((rec) => (
                      <tr key={rec.id}>
                        <td>
                          <strong>{rec.email || rec.phone}</strong>
                        </td>
                        <td>{formatShortDate(rec.createdAt)}</td>
                        <td>
                          <span
                            className={`adm-status ${
                              rec.status === "PENDING"
                                ? "adm-status-warn"
                                : "adm-status-ok"
                            }`}
                          >
                            {rec.status === "PENDING" ? "Chờ hỗ trợ" : "Đã hỗ trợ"}
                          </span>
                        </td>
                        <td className="adm-col-right">
                          {rec.status === "PENDING" && (
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  `moderation/recovery-requests/${rec.id}`,
                                  "PATCH",
                                )
                              }
                            >
                              Xác nhận đã hỗ trợ
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!recoveries.length && (
                      <tr>
                        <td colSpan={4} className="adm-empty-cell">
                          Không có yêu cầu khôi phục mật khẩu nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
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
                  ["ALL", `Tất cả (${companies.length})`],
                  [
                    "PENDING_APPROVAL",
                    `Chờ duyệt đăng ký (${companies.filter((c) => c.approvalStatus === "PENDING_APPROVAL").length})`,
                  ],
                  [
                    "VERIFIED",
                    `Đã xác thực (${companies.filter((c) => c.isVerified).length})`,
                  ],
                  [
                    "UNVERIFIED",
                    `Chưa xác thực (${companies.filter((c) => !c.isVerified).length})`,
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
                              {c.ownerEmail ? `Chủ sở hữu: ${c.ownerEmail}` : c.website || "Chưa có website"}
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
                                onClick={() =>
                                  void runAction(
                                    `admin/companies/${c.id}`,
                                    "PATCH",
                                    { action: "REJECT_ORG" },
                                    `Đã từ chối hồ sơ đăng ký "${c.name}".`,
                                  )
                                }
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
                ["ALL", `Tất cả (${jobs.length})`],
                [
                  "ACTIVE",
                  `Đang tuyển (${jobs.filter((j) => j.status === "ACTIVE").length})`,
                ],
                [
                  "CLOSED",
                  `Đã đóng (${jobs.filter((j) => j.status === "CLOSED").length})`,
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
                        {j.status === "ACTIVE" ? (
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
                        {j.status !== "DRAFT" && (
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
            monetization={monetization}
            onReload={async () => {
              await loadSection("ads");
            }}
            onFeedback={(msg) => setMessage(msg)}
            onError={(err) => setError(err)}
          />
        )}

        {/* 7. DỮ LIỆU CÔNG TY */}
        {section === "data" && (
          <div className="adm-stack">
            {aiTelemetry && (
              <div className="adm-kpi-grid">
                <div className="adm-kpi-card">
                  <span>Lượt hỏi đáp công ty</span>
                  <strong>{formatDotNumber(aiTelemetry.totalCalls ?? 0)}</strong>
                  <small>Độ trễ TB: {formatDotNumber(aiTelemetry.avgLatencyMs ?? 0)} ms</small>
                </div>
                <div className="adm-kpi-card">
                  <span>Trích dẫn hợp lệ</span>
                  <strong>{aiTelemetry.citationValidityPct ?? 100}%</strong>
                  <small>Từ chối an toàn: {aiTelemetry.abstainRatePct ?? 0}%</small>
                </div>
                <div className="adm-kpi-card">
                  <span>Phản hồi hữu ích</span>
                  <strong>
                    {aiTelemetry.helpfulPct != null ? `${aiTelemetry.helpfulPct}%` : "Chưa có"}
                  </strong>
                  <small>Tỷ lệ dùng bộ nhớ đệm: {aiTelemetry.cacheHitPct ?? 0}%</small>
                </div>
                <div className="adm-kpi-card">
                  <span>Chia sẻ phỏng vấn chờ duyệt</span>
                  <strong>
                    {formatDotNumber(interviewReports.filter((r) => r.moderationStatus === "PENDING").length)}
                  </strong>
                  <small>Tổng {formatDotNumber(interviewReports.length)} bài đóng góp</small>
                </div>
              </div>
            )}

            {aiConfig && (
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <div>
                    <h2>Cấu hình AI — OpenAI (GPT-5.6 Luna) & Google Gemini</h2>
                    <p className="adm-sub" style={{ margin: "4px 0 0" }}>
                      Trạng thái văn bản & kiểm duyệt:{" "}
                      <strong>
                        {aiConfig.provider === "openai"
                          ? `OpenAI (${aiConfig.activeFastModel})`
                          : aiConfig.provider === "gemini"
                            ? `Google Gemini (${aiConfig.activeFastModel} / ${aiConfig.activeBalancedModel})`
                            : "Chế độ cục bộ"}
                      </strong>
                      {aiConfig.maskedOpenAiKey ? ` · Khóa OpenAI: ${aiConfig.maskedOpenAiKey}` : ""}
                      {aiConfig.maskedGeminiKey ? ` · Khóa Gemini: ${aiConfig.maskedGeminiKey}` : ""}
                    </p>
                  </div>
                  <span
                    className={`adm-status ${aiConfig.provider === "openai" || aiConfig.provider === "gemini" ? "adm-status-ok" : "adm-status-warn"}`}
                  >
                    {aiConfig.provider === "openai"
                      ? `Đang dùng ${aiConfig.activeFastModel}`
                      : aiConfig.provider === "gemini"
                        ? "Đã kết nối Gemini"
                        : "Chưa gắn khóa"}
                  </span>
                </div>
                <form className="adm-compact-form" onSubmit={saveAiConfigSlot}>
                  <div className="adm-two-cols">
                    <label>
                      Nhà cung cấp AI văn bản, chấm phỏng vấn & lọc Tầng 2
                      <select
                        value={aiProvider}
                        onChange={(e) => setAiProvider(e.target.value)}
                      >
                        <option value="openai">OpenAI (GPT-5.6 Luna)</option>
                        <option value="gemini">Google Gemini</option>
                        <option value="local-fallback">Tạm tắt AI đám mây (0 chi phí)</option>
                      </select>
                    </label>
                    <label>
                      {aiProvider === "openai"
                        ? "OpenAI API Key (để trống nếu giữ khóa hiện tại)"
                        : "Google Gemini API Key (để trống nếu giữ khóa hiện tại)"}
                      {aiProvider === "openai" ? (
                        <input
                          type="password"
                          autoComplete="off"
                          value={aiOpenAiKeyInput}
                          onChange={(e) => setAiOpenAiKeyInput(e.target.value)}
                          placeholder={
                            aiConfig.maskedOpenAiKey
                              ? `Đang dùng ${aiConfig.maskedOpenAiKey} — dán khóa mới để thay`
                              : "Dán OpenAI API Key..."
                          }
                        />
                      ) : (
                        <input
                          type="password"
                          autoComplete="off"
                          value={aiKeyInput}
                          onChange={(e) => setAiKeyInput(e.target.value)}
                          placeholder={
                            aiConfig.maskedGeminiKey
                              ? `Đang dùng ${aiConfig.maskedGeminiKey} — dán khóa mới để thay`
                              : "Dán Gemini API Key..."
                          }
                        />
                      )}
                    </label>
                  </div>
                  {aiProvider === "openai" ? (
                    <div className="adm-two-cols">
                      <label>
                        Model GPT nhanh (Hỏi đáp, Bài học & Lọc Tầng 2)
                        <select
                          value={aiOpenAiFastModel}
                          onChange={(e) => setAiOpenAiFastModel(e.target.value)}
                        >
                          {(aiConfig.openaiModels || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Model GPT chấm phỏng vấn (Rubric & Cá nhân hóa)
                        <select
                          value={aiOpenAiBalancedModel}
                          onChange={(e) => setAiOpenAiBalancedModel(e.target.value)}
                        >
                          {(aiConfig.openaiModels || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  ) : (
                    <div className="adm-two-cols">
                      <label>
                        Model Gemini nhanh (Hỏi đáp, Bài học & Lọc Tầng 2)
                        <select
                          value={aiFastModel}
                          onChange={(e) => setAiFastModel(e.target.value)}
                        >
                          {(aiConfig.geminiModels || aiConfig.models || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Model Gemini chấm phỏng vấn (Rubric & Cá nhân hóa)
                        <select
                          value={aiBalancedModel}
                          onChange={(e) => setAiBalancedModel(e.target.value)}
                        >
                          {(aiConfig.geminiModels || aiConfig.models || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <div className="adm-two-cols">
                    <label>
                      Model nhận diện giọng nói (Khi dùng chế độ Ghi âm AI Gemini)
                      <select
                        value={aiSttModel}
                        onChange={(e) => setAiSttModel(e.target.value)}
                      >
                        {(aiConfig.sttModels || []).map((m: Record<string, any>) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Model đọc câu hỏi tiếng Việt (Giọng AI Gemini kèm bộ nhớ đệm)
                      <select
                        value={aiTtsModel}
                        onChange={(e) => setAiTtsModel(e.target.value)}
                      >
                        {(aiConfig.ttsModels || []).map((m: Record<string, any>) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="adm-two-cols">
                    <label>
                      Chế độ giọng đọc câu hỏi máy chủ
                      <select
                        value={aiTtsProvider}
                        onChange={(e) => setAiTtsProvider(e.target.value)}
                      >
                        {(aiConfig.ttsProviders || []).map((p: Record<string, any>) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 6 }}>
                      <small className="adm-sub">
                        Văn bản chạy trên {aiProvider === "openai" ? "GPT-5.6 Luna" : "Google Gemini"}; giọng nói mặc định dùng trình duyệt và tự chuyển mượt sang Ghi âm AI Gemini nếu trình duyệt bị gián đoạn.
                      </small>
                    </div>
                  </div>
                  {aiTestMsg && (
                    <p role="status" className="adm-sub" style={{ color: "#047857", fontWeight: 600 }}>
                      {aiTestMsg}
                    </p>
                  )}
                  <div className="adm-actions">
                    <button
                      type="submit"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                    >
                      {busy ? "Đang lưu…" : "Lưu cấu hình AI"}
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={() => void testAiConfigSlot()}
                    >
                      Kiểm tra kết nối
                    </button>
                  </div>
                </form>
              </section>
            )}

            {aiCacheStats && (
              <section className="adm-panel" style={{ padding: 18 }}>
                <div className="adm-panel-head">
                  <div>
                    <h2>Bộ nhớ đệm AI đa tầng (Caching) & Chỉ mục Slide Embeddings</h2>
                    <p className="adm-muted-sub">
                      Tự động lưu cache L1 RAM + L2 MariaDB + L3 Semantic Cosine & Singleflight để giảm tối đa lượt gọi API AI trùng lặp.
                    </p>
                  </div>
                  <div className="adm-actions">
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await accountRequest("admin/ai-cache/purge", "POST", {
                            mode: "EXPIRED",
                          });
                          if (res?.stats) setAiCacheStats(res.stats);
                          setMessage(`Đã dọn ${res?.deletedRows || 0} bản ghi cache hết hạn.`);
                        } catch (e) {
                          setError(e instanceof Error ? e.message : "Không thể dọn cache.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Dọn cache hết hạn
                    </button>
                  </div>
                </div>
                <div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
                  <div className="adm-kpi-card">
                    <span>Tỷ lệ trúng Cache</span>
                    <strong style={{ color: "#059669" }}>{aiCacheStats.hitRatePct || 0}%</strong>
                    <small>
                      {formatDotNumber(aiCacheStats.totalHits || 0)} lượt tái dùng ·{" "}
                      {formatDotNumber(aiCacheStats.activeEntries || 0)} mục đang lưu
                    </small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Token tiết kiệm được</span>
                    <strong>
                      {formatDotNumber(
                        Number(aiCacheStats.tokensInSaved || 0) +
                          Number(aiCacheStats.tokensOutSaved || 0),
                      )}
                    </strong>
                    <small>
                      Ước tính tiết kiệm ~{formatDotNumber(aiCacheStats.estimatedSavedVnd || 0)} ₫
                    </small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Slide Embeddings đã lưu</span>
                    <strong>{formatDotNumber(aiCacheStats.totalSlideEmbeddings || 0)}</strong>
                    <small>Trên {formatDotNumber(aiCacheStats.indexedCourses || 0)} bộ bài giảng</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Trang Slide gốc giữ hình</span>
                    <strong>{formatDotNumber(aiCacheStats.totalVisualPages || 0)}</strong>
                    <small>Từ {formatDotNumber(aiCacheStats.totalVisualAssets || 0)} tệp PDF/PPTX/Ảnh</small>
                  </div>
                </div>
                {Array.isArray(aiCacheStats.byTask) && aiCacheStats.byTask.length > 0 && (
                  <div className="adm-table-scroll">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Nhóm tác vụ AI</th>
                          <th className="adm-col-right">Số mục cache</th>
                          <th className="adm-col-right">Lượt trúng (0 API)</th>
                          <th className="adm-col-right">Token tiết kiệm</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aiCacheStats.byTask.map((row: Record<string, any>) => (
                          <tr key={row.taskType}>
                            <td>
                              <strong className="mono">{row.taskType}</strong>
                            </td>
                            <td className="adm-col-right mono">{formatDotNumber(row.entries)}</td>
                            <td className="adm-col-right mono">{formatDotNumber(row.hits)}</td>
                            <td className="adm-col-right mono">
                              {formatDotNumber(row.tokensSaved || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {showDataForm && (
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h2>Cập nhật thông tin công ty</h2>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    onClick={() => setShowDataForm(false)}
                    aria-label="Đóng biểu mẫu"
                  >
                    <X size={16} />
                  </button>
                </div>
                <form className="adm-compact-form" onSubmit={triggerCompanyCrawl}>
                  <div className="adm-two-cols">
                    <label>
                      Tên công ty
                      <input
                        required
                        value={crawlCompany}
                        onChange={(e) => setCrawlCompany(e.target.value)}
                        placeholder="Ví dụ: VNG Corporation"
                      />
                    </label>
                    <label>
                      Đường dẫn nguồn (tùy chọn)
                      <input
                        value={crawlUrl}
                        onChange={(e) => setCrawlUrl(e.target.value)}
                        placeholder="https://congty.vn/careers"
                      />
                    </label>
                  </div>
                  <label>
                    Nội dung giới thiệu / môi trường / đãi ngộ (tùy chọn)
                    <textarea
                      rows={3}
                      value={crawlContent}
                      onChange={(e) => setCrawlContent(e.target.value)}
                      placeholder="Nhập thông tin xác thực về công nghệ, quy trình phỏng vấn hoặc chế độ đãi ngộ..."
                    />
                  </label>
                  <div className="adm-actions">
                    <button
                      type="submit"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                    >
                      {busy ? "Đang lưu…" : "Lưu & đồng bộ"}
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      onClick={() => setShowDataForm(false)}
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="adm-panel">
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Doanh nghiệp</th>
                      <th>Chủ đề</th>
                      <th>Tiêu đề</th>
                      <th>Nội dung tóm tắt</th>
                      <th>Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pipeline.chunks
                      .filter((c) =>
                        matchText(c.companyName, c.title, c.content),
                      )
                      .map((c) => (
                        <tr key={c.id}>
                          <td>
                            <strong>{c.companyName}</strong>
                          </td>
                          <td>
                            <span className="adm-status adm-status-info">
                              {TOPIC_LABELS[c.topic] || c.topic}
                            </span>
                          </td>
                          <td>{c.title}</td>
                          <td className="adm-col-wide">
                            <p className="adm-clamp-2">{c.content}</p>
                          </td>
                          <td>{formatShortDate(c.crawledAt)}</td>
                        </tr>
                      ))}
                    {!pipeline.chunks.length && (
                      <tr>
                        <td colSpan={5} className="adm-empty-cell">
                          Chưa có dữ liệu công ty nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="adm-panel">
              <div className="adm-panel-head">
                <h2>Chia sẻ quy trình phỏng vấn từ ứng viên</h2>
              </div>
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Công ty & Vị trí</th>
                      <th>Quy trình</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {interviewReports.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.companyName}</strong>
                          <div className="adm-sub">
                            {r.roleTitle} · {r.level} · {r.roundsCount} vòng
                          </div>
                        </td>
                        <td className="adm-col-wide">
                          <p className="adm-clamp-2">{r.processSummary}</p>
                        </td>
                        <td>
                          <span
                            className={`adm-status ${
                              r.moderationStatus === "APPROVED"
                                ? "adm-status-ok"
                                : r.moderationStatus === "REJECTED"
                                  ? "adm-status-bad"
                                  : "adm-status-warn"
                            }`}
                          >
                            {r.moderationStatus === "APPROVED"
                              ? "Đã duyệt"
                              : r.moderationStatus === "REJECTED"
                                ? "Từ chối"
                                : "Chờ duyệt"}
                          </span>
                        </td>
                        <td>
                          {r.moderationStatus === "PENDING" ? (
                            <div className="adm-actions">
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    `admin/interview-reports/${r.id}`,
                                    "PATCH",
                                    { status: "APPROVED" },
                                    "Đã duyệt và đưa vào kho hỏi đáp công ty.",
                                  )
                                }
                              >
                                Duyệt
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-ghost"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    `admin/interview-reports/${r.id}`,
                                    "PATCH",
                                    { status: "REJECTED" },
                                    "Đã từ chối chia sẻ này.",
                                  )
                                }
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : (
                            <span className="adm-sub">
                              {formatShortDate(r.moderatedAt || r.createdAt)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!interviewReports.length && (
                      <tr>
                        <td colSpan={4} className="adm-empty-cell">
                          Chưa có chia sẻ quy trình phỏng vấn nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* 8. NHẬT KÝ */}
        {section === "brand" && (
          <AdminSystemBrandPanel onNotify={(msg) => setMessage(msg)} />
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
    </div>
  );
}
