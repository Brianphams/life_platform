"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Buildings,
  UsersThree,
  ChartBar,
  Megaphone,
  GraduationCap,
  WarningCircle,
  CheckCircle,
  Plus,
  QrCode,
  ClipboardText,
  LockSimple,
  Trash,
  Copy,
  UploadSimple,
  Key,
  UserMinus,
  Fire,
  Crown,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import {
  OrgMemberRbacModal,
  type OrgMemberTarget,
  type OrgPermSpec,
  type OrgRolePresetSpec,
} from "./org-member-rbac-modal";
import { UserStarBadge } from "./user-star-badge";

type InternalDocItem = {
  id: string;
  topic: string;
  title: string;
  content: string;
  sourceUrl?: string | null;
  crawledAt?: string;
};

type HrKitQuestion = {
  id: string;
  questionType: string;
  questionText: string;
  intent: string;
  answerFramework: string;
  skillTag: string;
  rubric: { below: string; meets: string; exceeds: string };
  commonPitfalls: string[];
  suggestedWeight: number;
};

type HrInterviewKit = {
  companyId: string;
  companyName: string;
  jobId: string | null;
  jobTitle: string;
  industry: string;
  industryLabel: string;
  level: string;
  levelLabel: string;
  roundName: string;
  biasNotice: string | null;
  scoringScale: Array<{ score: number; label: string; meaning: string }>;
  questions: HrKitQuestion[];
};

const KIT_INDUSTRIES = [
  { code: "", label: "Tự nhận diện theo tin tuyển dụng" },
  { code: "SALES_RETAIL", label: "Kinh doanh & Bán lẻ" },
  { code: "FINANCE_BANKING", label: "Tài chính – Kế toán – Ngân hàng" },
  { code: "MARKETING_MEDIA", label: "Marketing & Truyền thông" },
  { code: "HR_OPERATIONS", label: "Nhân sự & Vận hành" },
  { code: "HEALTHCARE_PHARMA", label: "Y tế & Dược phẩm" },
  { code: "EDUCATION_TRAINING", label: "Giáo dục & Đào tạo" },
  { code: "LEGAL_LOGISTICS", label: "Pháp chế & Xuất nhập khẩu" },
  { code: "TECH_PRODUCT", label: "Công nghệ & Sản phẩm" },
];

const KIT_LEVELS = [
  { code: "", label: "Tự nhận diện theo cấp bậc tin" },
  { code: "FRESHER", label: "Fresher / Thực tập sinh" },
  { code: "JUNIOR", label: "Junior (1–2 năm)" },
  { code: "MID", label: "Mid-Level (2–4 năm)" },
  { code: "SENIOR", label: "Senior / Lead (4–7 năm)" },
  { code: "MANAGER", label: "Quản lý / Trưởng phòng" },
];

const KIT_TYPE_LABELS: Record<string, string> = {
  DOMAIN: "Chuyên môn",
  BEHAVIORAL: "Hành vi (STAR)",
  CASE: "Tình huống",
  ROLEPLAY: "Đóng vai",
  CULTURE: "Văn hóa",
};

const INTERNAL_TOPIC_LABELS: Record<string, string> = {
  ONBOARDING: "Sổ tay hội nhập & Quy trình nội bộ",
  CULTURE: "Văn hóa & Nội quy làm việc",
  COMPENSATION: "Chế độ thử việc & Quyền lợi nội bộ",
  PRODUCTS: "Sản phẩm & Nghiệp vụ cốt lõi",
  OVERVIEW: "Cơ cấu tổ chức & Đầu mối phòng ban",
};

type CompanySummary = {
  id: string;
  name: string;
  industry?: string | null;
  orgType?: string | null;
  approvalStatus?: string | null;
  rejectionReason?: string | null;
  address?: string | null;
};

type WorkspaceOverview = {
  company: CompanySummary;
  myRole: string;
  myUserId?: string;
  myPermissions?: string[];
  members: Record<string, any>[];
  invitations: Record<string, any>[];
  adAnalytics?: {
    totalImpressions: number;
    totalClicks: number;
    totalSpentVnd: number;
    totalConversions: number;
    totalEstimatedRevenueVnd: number;
    avgCtrPct: number;
    avgCpcVnd: number;
    avgCpaVnd: number;
    overallRoiPct: number;
    dailyTrend: Array<{
      date: string;
      label: string;
      impressions: number;
      clicks: number;
      spendVnd: number;
      conversions: number;
    }>;
  };
  hrPerformance: {
    hrId: string;
    role: string;
    department?: string | null;
    username?: string | null;
    fullName: string;
    totalAssigned: number;
    contactedCount: number;
    interviewCount: number;
    offerCount: number;
    hiredCount: number;
    overdueSlaCount: number;
    avgResponseHours: number | null;
  }[];
  overdueSlaTotal: number;
  wallet: {
    balanceVnd: number;
    totalDepositedVnd: number;
    totalSpentVnd: number;
    planTier: string;
    cvCredits: number;
  };
  campaigns: Record<string, any>[];
  onboardings: Record<string, any>[];
  companyCourses: Record<string, any>[];
};

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Chủ doanh nghiệp (Owner)",
  ADMIN: "Quản trị viên DN",
  HR_MANAGER: "Trưởng phòng Nhân sự (HR Manager)",
  RECRUITER: "Chuyên viên Tuyển dụng (TA/HR)",
  INTERVIEWER: "Người phỏng vấn chuyên môn (Hiring Manager)",
  TRAINER: "Phụ trách Đào tạo (L&D Trainer)",
};

export default function CompanyWorkspace() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [myInvites, setMyInvites] = useState<Record<string, any>[]>([]);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [jobs, setJobs] = useState<Record<string, any>[]>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [applicants, setApplicants] = useState<Record<string, any>[]>([]);
  const [tab, setTab] = useState<"hr" | "team" | "ads" | "lms">("hr");

  // Forms
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [newCompName, setNewCompName] = useState("");
  const [newCompIndustry, setNewCompIndustry] = useState("Công nghệ thông tin");
  const [newCompOrgType, setNewCompOrgType] = useState("ENTERPRISE");
  const [newCompTaxCode, setNewCompTaxCode] = useState("");
  const [newCompEmail, setNewCompEmail] = useState("");
  const [inviteId, setInviteId] = useState("");
  const [inviteRole, setInviteRole] = useState("RECRUITER");
  const [inviteDept, setInviteDept] = useState("Phòng Nhân sự (TA)");
  const [inviteFilter, setInviteFilter] = useState<"PENDING" | "HISTORY">("PENDING");
  const [orgPermsCatalog, setOrgPermsCatalog] = useState<OrgPermSpec[]>([]);
  const [orgPresetsCatalog, setOrgPresetsCatalog] = useState<OrgRolePresetSpec[]>([]);
  const [editingMember, setEditingMember] = useState<OrgMemberTarget | null>(null);

  const [scorecardAppId, setScorecardAppId] = useState("");
  const [techScore, setTechScore] = useState(4);
  const [commScore, setCommScore] = useState(4);
  const [cultScore, setCultScore] = useState(4);
  const [recDecision, setRecDecision] = useState("HIRE");
  const [scoreNote, setScoreNote] = useState("");

  const [topupAmount, setTopupAmount] = useState(500000);
  const [adName, setAdName] = useState("");
  const [adKind, setAdKind] = useState<"BOOST_JOB" | "SPONSORED_POST">("BOOST_JOB");
  const [adJobId, setAdJobId] = useState("");
  const [adPostContent, setAdPostContent] = useState("");
  const [adBidCpc, setAdBidCpc] = useState(5000);
  const [adDailyBudget, setAdDailyBudget] = useState(200000);
  const [adTargetReach, setAdTargetReach] = useState(3000);
  const [adStartDate, setAdStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [adEndDate, setAdEndDate] = useState(() =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );
  const [adSkills, setAdSkills] = useState("TypeScript, React, Golang");

  const [courseTitle, setCourseTitle] = useState("");
  const [courseSkill, setCourseSkill] = useState("Quy trình Kỹ thuật");
  const [courseSummary, setCourseSummary] = useState("");

  // Chặng P4: HR Structured Interview Kit & Internal Onboarding Docs
  const [showInterviewKit, setShowInterviewKit] = useState(false);
  const [kitIndustry, setKitIndustry] = useState("");
  const [kitLevel, setKitLevel] = useState("");
  const [kitCount, setKitCount] = useState(5);
  const [interviewKit, setInterviewKit] = useState<HrInterviewKit | null>(null);
  const [kitRatings, setKitRatings] = useState<Record<string, number>>({});
  const [kitCopied, setKitCopied] = useState(false);
  const [autoKitJobId, setAutoKitJobId] = useState("");

  const [internalDocs, setInternalDocs] = useState<InternalDocItem[]>([]);
  const [docTitle, setDocTitle] = useState("");
  const [docTopic, setDocTopic] = useState("ONBOARDING");
  const [docContent, setDocContent] = useState("");

  const [showNewOnboarding, setShowNewOnboarding] = useState(false);
  const [obIdentifier, setObIdentifier] = useState("");
  const [obJobTitle, setObJobTitle] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "hr" || t === "team" || t === "ads" || t === "lms") {
      setTab(t);
    }
    const jid = sp.get("jobId");
    if (jid) {
      setSelectedJobId(jid);
      if (sp.get("kit") === "1") {
        setShowInterviewKit(true);
        setAutoKitJobId(jid);
      }
    }
  }, []);

  const loadCompanies = useCallback(async () => {
    const [mine, invites] = await Promise.all([
      accountRequest("companies?mine=true"),
      accountRequest("workspace/my-invitations"),
    ]);
    const list = Array.isArray(mine) ? mine : [];
    setCompanies(list);
    setMyInvites(Array.isArray(invites) ? invites : []);
    if (list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }, [selectedId]);

  const loadWorkspace = useCallback(async (compId: string) => {
    if (!compId) return;
    const [ws, ownJobs, docsRes, rbacCat] = await Promise.all([
      accountRequest(`workspace/companies/${compId}/overview`),
      accountRequest("recruiter/jobs"),
      accountRequest(`workspace/companies/${compId}/internal-docs`).catch(() => ({
        items: [],
      })),
      accountRequest("workspace/org-rbac/catalog").catch(() => null),
    ]);
    setOverview(ws);
    if (rbacCat) {
      setOrgPermsCatalog(Array.isArray(rbacCat.permissions) ? rbacCat.permissions : []);
      setOrgPresetsCatalog(Array.isArray(rbacCat.presets) ? rbacCat.presets : []);
    }
    setInternalDocs(Array.isArray(docsRes?.items) ? docsRes.items : []);
    const compJobs = Array.isArray(ownJobs)
      ? ownJobs.filter((j) => j.companyId === compId)
      : [];
    setJobs(compJobs);
    if (compJobs[0]) {
      setSelectedJobId((prev) => prev || compJobs[0].id);
      setAdJobId((prev) => prev || compJobs[0].id);
    }
  }, []);

  useEffect(() => {
    void loadCompanies().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được danh sách công ty."),
    );
  }, [loadCompanies]);

  useEffect(() => {
    if (selectedId) {
      void loadWorkspace(selectedId).catch((e) =>
        setError(e instanceof Error ? e.message : "Không tải được dữ liệu công ty."),
      );
    }
  }, [selectedId, loadWorkspace]);

  useEffect(() => {
    if (!selectedJobId) {
      setApplicants([]);
      return;
    }
    accountRequest(`applications/job/${selectedJobId}`)
      .then((rows) => setApplicants(Array.isArray(rows) ? rows : []))
      .catch(() => setApplicants([]));
  }, [selectedJobId]);

  async function createCompany(e: FormEvent) {
    e.preventDefault();
    if (!newCompName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const created = await accountRequest("companies", "POST", {
        name: newCompName.trim(),
        industry: newCompIndustry.trim(),
        orgType: newCompOrgType,
        taxCode: newCompTaxCode.trim() || undefined,
        businessEmail: newCompEmail.trim() || undefined,
      });
      setNewCompName("");
      setNewCompTaxCode("");
      setNewCompEmail("");
      setShowNewCompany(false);
      setNotice(
        created.approvalStatus === "PENDING_APPROVAL"
          ? `Đã gửi hồ sơ đăng ký tổ chức "${created.name}". Quản trị viên sẽ phê duyệt trước khi mở đăng tin & quảng cáo.`
          : `Đã khởi tạo không gian tổ chức "${created.name}".`,
      );
      await loadCompanies();
      setSelectedId(created.id);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("hmb:auth-refresh"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo công ty.");
    } finally {
      setBusy(false);
    }
  }

  async function respondInvite(invId: string, action: "ACCEPT" | "DECLINE") {
    setBusy(true);
    try {
      const res = await accountRequest(
        `workspace/invitations/${invId}/respond`,
        "POST",
        { action },
      );
      setNotice(
        action === "ACCEPT"
          ? "Đã tham gia không gian làm việc của công ty!"
          : "Đã từ chối lời mời.",
      );
      await loadCompanies();
      if (res.companyId) setSelectedId(res.companyId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý lời mời.");
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !inviteId.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/invitations`,
        "POST",
        {
          identifier: inviteId.trim(),
          role: inviteRole,
          department: inviteDept.trim(),
        },
      );
      setInviteId("");
      setNotice("Đã gửi lời mời tham gia đội ngũ công ty.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể gửi lời mời.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvitation(invitationId: string) {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/invitations/${invitationId}`,
        "DELETE",
      );
      setNotice("Đã thu hồi lời mời tham gia doanh nghiệp.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể thu hồi lời mời.");
    } finally {
      setBusy(false);
    }
  }

  async function removeCompanyMember(memberId: string, displayName: string) {
    if (!selectedId) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Xác nhận gỡ "${displayName}" khỏi tổ chức này?`)
    ) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/members/${memberId}`,
        "DELETE",
      );
      setNotice(`Đã gỡ "${displayName}" khỏi không gian tổ chức.`);
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể gỡ thành viên.");
    } finally {
      setBusy(false);
    }
  }

  async function assignApplicantHr(appId: string, hrId: string) {
    setBusy(true);
    try {
      await accountRequest(`workspace/applications/${appId}/assign`, "PATCH", {
        assignedHrId: hrId,
      });
      if (selectedJobId) {
        const rows = await accountRequest(`applications/job/${selectedJobId}`);
        setApplicants(Array.isArray(rows) ? rows : []);
      }
      await loadWorkspace(selectedId);
      setNotice("Đã cập nhật HR phụ trách hồ sơ.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể phân công HR.");
    } finally {
      setBusy(false);
    }
  }

  async function submitScorecard(e: FormEvent) {
    e.preventDefault();
    if (!scorecardAppId) return;
    setBusy(true);
    try {
      await accountRequest(
        `workspace/applications/${scorecardAppId}/scorecards`,
        "POST",
        {
          roundName: "Phỏng vấn kỹ thuật & Văn hóa",
          technicalScore: techScore,
          communicationScore: commScore,
          cultureScore: cultScore,
          recommendation: recDecision,
          notes: scoreNote,
        },
      );
      setScorecardAppId("");
      setScoreNote("");
      if (selectedJobId) {
        const rows = await accountRequest(`applications/job/${selectedJobId}`);
        setApplicants(Array.isArray(rows) ? rows : []);
      }
      setNotice("Đã lưu phiếu chấm điểm phỏng vấn (Scorecard).");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được Scorecard.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTopup() {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountRequest(
        `workspace/companies/${selectedId}/wallet/topup`,
        "POST",
        {
          amountVnd: topupAmount,
          note: "Nạp ngân sách quảng cáo VietQR",
        },
      );
      setNotice(
        typeof res?.message === "string" && res.message
          ? res.message
          : `Đã gửi yêu cầu nạp ${formatVnd(topupAmount)} vào Ví Doanh nghiệp.`,
      );
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nạp ví.");
    } finally {
      setBusy(false);
    }
  }

  async function launchAdCampaign(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !adName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const days =
        adStartDate && adEndDate
          ? Math.max(
              1,
              Math.ceil((Date.parse(adEndDate) - Date.parse(adStartDate)) / 86_400_000) + 1,
            )
          : 7;
      await accountRequest(
        `workspace/companies/${selectedId}/campaigns`,
        "POST",
        {
          name: adName.trim(),
          kind: adKind,
          targetJobId: adKind === "BOOST_JOB" ? adJobId : undefined,
          postContent: adKind === "SPONSORED_POST" ? adPostContent : undefined,
          bidCpcVnd: adBidCpc,
          dailyBudgetVnd: adDailyBudget,
          totalBudgetVnd: adDailyBudget * days,
          targetReachUsers: adTargetReach > 0 ? adTargetReach : undefined,
          startAt: adStartDate ? new Date(`${adStartDate}T00:00:00Z`).toISOString() : undefined,
          endAt: adEndDate ? new Date(`${adEndDate}T23:59:59Z`).toISOString() : undefined,
          targetSkills: adSkills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        },
      );
      setAdName("");
      setAdPostContent("");
      setNotice("Đã tạo chiến dịch quảng cáo.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo chiến dịch.");
    } finally {
      setBusy(false);
    }
  }

  async function createInternalLmsCourse(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !courseTitle.trim()) return;
    setBusy(true);
    try {
      await accountRequest(`workspace/companies/${selectedId}/courses`, "POST", {
        title: courseTitle.trim(),
        skillName: courseSkill.trim(),
        summary: courseSummary.trim(),
        durationMinutes: 35,
      });
      setCourseTitle("");
      setCourseSummary("");
      setNotice("Đã xuất bản khóa đào tạo nội bộ cho nhân sự mới.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được khóa học.");
    } finally {
      setBusy(false);
    }
  }

  const handleGenerateInterviewKit = useCallback(
    async (overrideJobId?: string) => {
      if (!selectedId) return;
      const targetJobId = overrideJobId ?? selectedJobId;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const res = await accountRequest(
          `workspace/companies/${selectedId}/interview-kit`,
          "POST",
          {
            jobId: targetJobId || undefined,
            industry: kitIndustry || undefined,
            level: kitLevel || undefined,
            questionCount: kitCount,
          },
        );
        setInterviewKit(res);
        setShowInterviewKit(true);
        setKitRatings({});
        setKitCopied(false);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Chưa thể tạo bộ câu hỏi phỏng vấn chuẩn hóa.",
        );
      } finally {
        setBusy(false);
      }
    },
    [selectedId, selectedJobId, kitIndustry, kitLevel, kitCount],
  );

  useEffect(() => {
    if (selectedId && autoKitJobId && jobs.some((j) => j.id === autoKitJobId)) {
      void handleGenerateInterviewKit(autoKitJobId);
      setAutoKitJobId("");
    }
  }, [selectedId, autoKitJobId, jobs, handleGenerateInterviewKit]);

  function applyKitRatingsToScorecard(nextRatings: Record<string, number>) {
    setKitRatings(nextRatings);
    if (!interviewKit) return;
    const entries = interviewKit.questions
      .map((q) => ({ q, score: nextRatings[q.id] }))
      .filter((item) => typeof item.score === "number" && item.score >= 1);
    if (!entries.length) return;

    const avgOf = (list: number[]) =>
      list.length
        ? Math.max(1, Math.min(5, Math.round(list.reduce((a, b) => a + b, 0) / list.length)))
        : null;

    const domainScores = entries
      .filter((e) => ["DOMAIN", "CASE"].includes(e.q.questionType))
      .map((e) => e.score);
    const commScores = entries
      .filter((e) => ["BEHAVIORAL", "ROLEPLAY"].includes(e.q.questionType))
      .map((e) => e.score);
    const cultScores = entries
      .filter((e) => e.q.questionType === "CULTURE")
      .map((e) => e.score);
    const allScores = entries.map((e) => e.score);
    const overall = avgOf(allScores) || 4;

    setTechScore(avgOf(domainScores) ?? overall);
    setCommScore(avgOf(commScores) ?? overall);
    setCultScore(avgOf(cultScores) ?? overall);

    const avgExact = allScores.reduce((a, b) => a + b, 0) / allScores.length;
    setRecDecision(
      avgExact >= 4.4
        ? "STRONG_HIRE"
        : avgExact >= 3.4
          ? "HIRE"
          : avgExact >= 2.5
            ? "LEAN_NO"
            : "NO_HIRE",
    );

    const summaryLines = entries.map(
      (e, idx) =>
        `Câu ${idx + 1} [${e.q.skillTag}]: ${e.score}/5 — ${e.q.questionText.slice(0, 90)}`,
    );
    setScoreNote(
      `Đánh giá theo Bộ câu hỏi chuẩn (${interviewKit.industryLabel} · ${interviewKit.levelLabel}):\n${summaryLines.join("\n")}`,
    );
  }

  async function copyInterviewKitText() {
    if (!interviewKit || typeof navigator === "undefined" || !navigator.clipboard) return;
    const text = [
      `BỘ CÂU HỎI & THANG CHẤM PHỎNG VẤN — ${interviewKit.jobTitle} (${interviewKit.companyName})`,
      `Ngành: ${interviewKit.industryLabel} | Cấp bậc: ${interviewKit.levelLabel}`,
      "",
      ...interviewKit.questions.map(
        (q, i) =>
          `Câu ${i + 1} (${KIT_TYPE_LABELS[q.questionType] || q.questionType} · Trọng số ${q.suggestedWeight}%): ${q.questionText}\n` +
          `- Kiểm tra: ${q.intent}\n` +
          `- Chưa đạt: ${q.rubric.below}\n` +
          `- Đạt chuẩn: ${q.rubric.meets}\n` +
          `- Xuất sắc: ${q.rubric.exceeds}`,
      ),
    ].join("\n\n");
    await navigator.clipboard.writeText(text);
    setKitCopied(true);
    setTimeout(() => setKitCopied(false), 2500);
  }

  async function handleInternalDocFile(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setDocContent(text.slice(0, 30000));
    if (!docTitle.trim()) {
      setDocTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 140));
    }
  }

  async function uploadInternalHandbook(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !docTitle.trim() || !docContent.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await accountRequest(
        `workspace/companies/${selectedId}/internal-docs`,
        "POST",
        {
          title: docTitle.trim(),
          topic: docTopic,
          content: docContent.trim(),
        },
      );
      setDocTitle("");
      setDocContent("");
      setNotice(
        `Đã nạp thành công ${res.chunksIndexed} mục tài liệu nội bộ cho trợ lý hội nhập 30-60-90 ngày.`,
      );
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải tài liệu hội nhập nội bộ.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeInternalDoc(docId: string) {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/internal-docs/${docId}`,
        "DELETE",
      );
      setNotice("Đã gỡ mục tài liệu khỏi trợ lý hội nhập nội bộ.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể gỡ mục tài liệu.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function launchEmployeeOnboarding(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !obIdentifier.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/onboardings`,
        "POST",
        {
          identifier: obIdentifier.trim(),
          jobTitle: obJobTitle.trim() || "Nhân sự mới",
        },
      );
      setObIdentifier("");
      setObJobTitle("");
      setShowNewOnboarding(false);
      setNotice("Đã khởi tạo lộ trình hội nhập 30-60-90 ngày cho nhân sự mới.");
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể mở lộ trình hội nhập cho nhân sự này.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="portal-container">
      <nav className="portal-breadcrumb" aria-label="Đường dẫn">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Doanh nghiệp</span>
      </nav>

      {myInvites.length > 0 && (
        <div className="workspace-invite-banner">
          {myInvites.map((inv) => (
            <div key={inv.id} className="workspace-invite-row">
              <div>
                <strong>📩 Lời mời tham gia {inv.companyName}</strong>
                <p>
                  Vai trò: <b>{ROLE_LABELS[inv.role] || inv.role}</b>
                  {inv.department ? ` · ${inv.department}` : ""}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void respondInvite(inv.id, "ACCEPT")}
                >
                  Chấp nhận
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => void respondInvite(inv.id, "DECLINE")}
                >
                  Từ chối
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <header className="portal-header">
        <div className="portal-title-row">
          <div>
            <p className="eyebrow">DOANH NGHIỆP</p>
            <h1 className="portal-title">Quản trị tuyển dụng & nhân sự</h1>
            <p className="portal-desc">
              Quản lý thành viên, theo dõi tiến độ tuyển dụng, chiến dịch quảng
              cáo và lộ trình hội nhập.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {companies.length > 0 && (
              <select
                aria-label="Chọn doanh nghiệp"
                className="input-field"
                style={{ width: "auto", fontWeight: 600 }}
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    🏢 {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setShowNewCompany((v) => !v)}
            >
              <Plus size={16} /> Tạo trang Công ty mới
            </button>
            {selectedId && (
              <Link className="btn btn-primary" href="/recruiter/jobs/new">
                Đăng tin tuyển dụng
              </Link>
            )}
          </div>
        </div>
      </header>

      {notice && (
        <p role="status" className="admin-alert admin-alert-ok">
          <CheckCircle size={18} weight="fill" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {showNewCompany && (
        <form
          className="panel account-form"
          style={{ marginBottom: 20 }}
          onSubmit={createCompany}
        >
          <h2>Đăng ký & Khởi tạo Không gian Tổ chức / Doanh nghiệp Mới</h2>
          <div className="adm-rbac-meta-grid">
            <label>
              Tên doanh nghiệp / Tổ chức *
              <input
                required
                value={newCompName}
                onChange={(e) => setNewCompName(e.target.value)}
                placeholder="Ví dụ: Công ty Công nghệ HMB Việt Nam"
              />
            </label>
            <label>
              Loại hình tổ chức
              <select
                value={newCompOrgType}
                onChange={(e) => setNewCompOrgType(e.target.value)}
              >
                <option value="ENTERPRISE">Doanh nghiệp (Enterprise)</option>
                <option value="STARTUP">Startup / Công ty công nghệ</option>
                <option value="AGENCY">Đơn vị Tuyển dụng / Headhunt (Agency)</option>
                <option value="SCHOOL_ORG">Trường học / Tổ chức đào tạo</option>
              </select>
            </label>
            <label>
              Lĩnh vực hoạt động
              <input
                value={newCompIndustry}
                onChange={(e) => setNewCompIndustry(e.target.value)}
              />
            </label>
            <label>
              Mã số thuế / Giấy phép (khuyến nghị để duyệt nhanh)
              <input
                value={newCompTaxCode}
                onChange={(e) => setNewCompTaxCode(e.target.value)}
                placeholder="VD: 0316889922"
              />
            </label>
          </div>
          <label>
            Email tổ chức chính thức (tùy chọn)
            <input
              type="email"
              value={newCompEmail}
              onChange={(e) => setNewCompEmail(e.target.value)}
              placeholder="hr@congty.vn"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Đăng ký Tổ chức & giữ vai trò Chủ sở hữu (Owner)
          </button>
        </form>
      )}

      {!companies.length && !showNewCompany ? (
        <div className="tf-empty">
          <Buildings size={36} />
          <h3>Bạn chưa tham gia không gian doanh nghiệp nào</h3>
          <p>
            Bạn có thể khởi tạo trang công ty mới hoặc nhận lời mời từ phòng
            Nhân sự.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowNewCompany(true)}
          >
            Khởi tạo Công ty đầu tiên
          </button>
        </div>
      ) : (
        overview && (
          <>
            {overview.company?.approvalStatus &&
              overview.company.approvalStatus !== "APPROVED" && (
                <div className="sla-warning-banner" role="status" style={{ marginBottom: 14 }}>
                  <WarningCircle size={20} weight="fill" />{" "}
                  {overview.company.approvalStatus === "REJECTED" ? (
                    <span>
                      Hồ sơ đăng ký tổ chức chưa được duyệt.{" "}
                      {overview.company.rejectionReason || "Vui lòng liên hệ Quản trị viên."}
                    </span>
                  ) : (
                    <span>
                      <strong>Tổ chức đang chờ Quản trị viên phê duyệt đăng ký.</strong>{" "}
                      Bạn có thể thiết lập sẵn đội ngũ nội bộ; chức năng đăng tin tuyển dụng & chạy quảng cáo sẽ mở ngay sau khi được duyệt.
                    </span>
                  )}
                </div>
              )}
            {overview.overdueSlaTotal > 0 && (
              <div className="sla-warning-banner" role="alert">
                <WarningCircle size={20} weight="fill" /> Có{" "}
                <strong>{overview.overdueSlaTotal} hồ sơ ứng viên</strong> đã quá
                hạn cam kết phản hồi 48 giờ (SLA)! Trưởng phòng HR cần kiểm tra
                và điều phối ngay.
              </div>
            )}

            <div className="saved-tabs-row" style={{ marginBottom: 18 }}>
              <button
                type="button"
                className={`saved-tab-btn ${tab === "hr" ? "active" : ""}`}
                onClick={() => setTab("hr")}
              >
                <ChartBar size={17} /> Tiến độ HR & Hồ sơ Ứng viên
              </button>
              <button
                type="button"
                className={`saved-tab-btn ${tab === "team" ? "active" : ""}`}
                onClick={() => setTab("team")}
              >
                <UsersThree size={17} /> Role Công ty & Mời Nhân sự (
                {overview.members.length})
              </button>
              <button
                type="button"
                className={`saved-tab-btn ${tab === "ads" ? "active" : ""}`}
                onClick={() => setTab("ads")}
              >
                <Megaphone size={17} /> Quảng cáo & Ví ({formatVnd(overview.wallet.balanceVnd)})
              </button>
              <button
                type="button"
                className={`saved-tab-btn ${tab === "lms" ? "active" : ""}`}
                onClick={() => setTab("lms")}
              >
                <GraduationCap size={17} /> Onboarding & Đào tạo Sau nhận (
                {overview.onboardings.length})
              </button>
            </div>

            {tab === "hr" && (
              <div className="admin-stack">
                <section className="panel">
                  <h2>
                    Bảng Theo dõi Hiệu suất & Tiến độ Xử lý Hồ sơ của từng HR
                  </h2>
                  <p style={{ color: "var(--muted)", fontSize: 13 }}>
                    Theo dõi thời gian thực từng chuyên viên tuyển dụng đã tiếp
                    nhận bao nhiêu CV, đã liên hệ sơ vấn, xếp lịch phỏng vấn,
                    gửi Offer và hồ sơ tồn đọng quá hạn 48h.
                  </p>
                  <div className="hr-kpi-table-wrap">
                    <table className="hr-kpi-table">
                      <thead>
                        <tr>
                          <th>Nhân sự phụ trách</th>
                          <th>Vai trò</th>
                          <th>CV tiếp nhận</th>
                          <th>Đã liên hệ</th>
                          <th>Phỏng vấn</th>
                          <th>Offer</th>
                          <th>Đã tuyển</th>
                          <th>Phản hồi TB</th>
                          <th>Quá hạn SLA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.hrPerformance.map((hr) => (
                          <tr key={hr.hrId}>
                            <td>
                              <strong>{hr.fullName}</strong>
                              {hr.username && (
                                <span className="inline-handle">
                                  {" "}
                                  @{hr.username}
                                </span>
                              )}
                            </td>
                            <td>{hr.role}</td>
                            <td>
                              <strong>{hr.totalAssigned}</strong>
                            </td>
                            <td>{hr.contactedCount}</td>
                            <td>{hr.interviewCount}</td>
                            <td>{hr.offerCount}</td>
                            <td>{hr.hiredCount}</td>
                            <td>
                              {hr.avgResponseHours != null
                                ? `${hr.avgResponseHours} giờ`
                                : "—"}
                            </td>
                            <td>
                              {hr.overdueSlaCount > 0 ? (
                                <span className="sla-badge-overdue">
                                  ⚠ {hr.overdueSlaCount} hồ sơ
                                </span>
                              ) : (
                                <span className="sla-badge-ok">Đúng hạn</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="panel">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      marginBottom: 12,
                    }}
                  >
                    <h2>Điều phối CV & Chấm điểm Phỏng vấn (Scorecard)</h2>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        className="input-field"
                        style={{ width: "auto" }}
                        value={selectedJobId}
                        onChange={(e) => setSelectedJobId(e.target.value)}
                      >
                        <option value="">-- Chọn vị trí tuyển dụng --</option>
                        {jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} ({j.status})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary hr-kit-trigger"
                        disabled={busy}
                        onClick={() => void handleGenerateInterviewKit()}
                      >
                        <ClipboardText size={16} /> Tạo bộ câu hỏi & Phiếu chấm
                      </button>
                      <Link className="btn btn-outline" href="/recruiter/dashboard">
                        Kanban chi tiết →
                      </Link>
                    </div>
                  </div>

                  {showInterviewKit && interviewKit && (
                    <div className="hr-kit-panel">
                      <div className="hr-kit-head">
                        <div>
                          <span className="rag-chip">
                            <ClipboardText size={13} weight="fill" /> Bộ câu hỏi chuẩn hóa · {interviewKit.industryLabel}
                          </span>
                          <h3>
                            {interviewKit.jobTitle} — {interviewKit.levelLabel}
                          </h3>
                          <p>
                            Rút từ ngân hàng 120 câu hỏi đa ngành có sẵn thang đánh giá 3 mức giúp
                            hội đồng phỏng vấn chấm điểm công bằng, nhất quán theo cấp bậc.
                          </p>
                        </div>
                        <div className="hr-kit-actions">
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() => void copyInterviewKitText()}
                          >
                            <Copy size={14} /> {kitCopied ? "Đã sao chép!" : "Sao chép bộ câu hỏi"}
                          </button>
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() => setShowInterviewKit(false)}
                          >
                            Thu gọn
                          </button>
                        </div>
                      </div>

                      <div className="hr-kit-controls">
                        <select
                          aria-label="Chọn ngành nghề cho bộ câu hỏi"
                          className="ciq-select"
                          value={kitIndustry}
                          onChange={(e) => setKitIndustry(e.target.value)}
                        >
                          {KIT_INDUSTRIES.map((i) => (
                            <option key={i.code} value={i.code}>
                              {i.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Chọn cấp bậc cho bộ câu hỏi"
                          className="ciq-select"
                          value={kitLevel}
                          onChange={(e) => setKitLevel(e.target.value)}
                        >
                          {KIT_LEVELS.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Số lượng câu hỏi"
                          className="ciq-select"
                          value={kitCount}
                          onChange={(e) => setKitCount(Number(e.target.value))}
                        >
                          <option value={4}>4 câu hỏi</option>
                          <option value={5}>5 câu hỏi (Tiêu chuẩn)</option>
                          <option value={6}>6 câu hỏi</option>
                          <option value={8}>8 câu hỏi (Chuyên sâu)</option>
                        </select>
                        <button
                          type="button"
                          className="mock-primary-btn"
                          disabled={busy}
                          onClick={() => void handleGenerateInterviewKit()}
                        >
                          Cập nhật bộ câu hỏi
                        </button>
                      </div>

                      {interviewKit.biasNotice && (
                        <div className="mock-cv-gap-note" role="status">
                          <WarningCircle size={16} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>{interviewKit.biasNotice}</div>
                        </div>
                      )}

                      <div className="hr-kit-scale-bar">
                        {interviewKit.scoringScale.map((sc) => (
                          <div key={sc.score} className="hr-kit-scale-cell">
                            <strong>{sc.label}</strong>
                            <span>{sc.meaning}</span>
                          </div>
                        ))}
                      </div>

                      <div className="hr-kit-q-list">
                        {interviewKit.questions.map((q, idx) => (
                          <article key={q.id} className="hr-kit-q-card">
                            <div className="ciq-card-top">
                              <div className="ciq-badges">
                                <span className="ciq-badge is-level">
                                  Câu {idx + 1} · {q.suggestedWeight}%
                                </span>
                                <span className="ciq-badge is-type">
                                  {KIT_TYPE_LABELS[q.questionType] || q.questionType}
                                </span>
                                <span className="ciq-badge is-industry">{q.skillTag}</span>
                              </div>
                              {scorecardAppId && (
                                <div className="hr-kit-rate-pills" aria-label={`Chấm điểm câu ${idx + 1}`}>
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      type="button"
                                      className={`hr-kit-rate-btn ${kitRatings[q.id] === star ? "is-active" : ""}`}
                                      onClick={() =>
                                        applyKitRatingsToScorecard({
                                          ...kitRatings,
                                          [q.id]: star,
                                        })
                                      }
                                    >
                                      {star}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <h4 className="hr-kit-q-text">{q.questionText}</h4>
                            <p className="hr-kit-q-intent">
                              <strong>Mục tiêu kiểm tra:</strong> {q.intent}
                            </p>

                            <div className="ciq-rubric-grid">
                              <div className="ciq-rubric-cell is-below">
                                <strong>Chưa đạt (1–2 điểm)</strong>
                                <p>{q.rubric.below}</p>
                              </div>
                              <div className="ciq-rubric-cell is-meets">
                                <strong>Đạt chuẩn (3–4 điểm)</strong>
                                <p>{q.rubric.meets}</p>
                              </div>
                              <div className="ciq-rubric-cell is-exceeds">
                                <strong>Xuất sắc (5 điểm)</strong>
                                <p>{q.rubric.exceeds}</p>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  )}

                  {!applicants.length ? (
                    <p style={{ color: "var(--muted)" }}>
                      Chưa có hồ sơ ứng tuyển ở vị trí đang chọn.
                    </p>
                  ) : (
                    <div className="admin-table-list">
                      {applicants.map((app) => (
                        <article key={app.id} className="admin-item-row">
                          <div>
                            <strong>
                              {app.candidate?.profile?.fullName || "Ứng viên"}{" "}
                              {app.candidate?.username && (
                                <span className="inline-handle">
                                  @{app.candidate.username}
                                </span>
                              )}
                            </strong>
                            <p>
                              Trạng thái: <strong>{app.status}</strong> · Điểm
                              AI:{" "}
                              <strong>
                                {app.aiResult?.overallScore ?? "Đang chấm"}
                              </strong>{" "}
                              · Phiếu phỏng vấn: {app.scorecards?.length || 0}
                            </p>
                          </div>
                          <div className="admin-row-actions">
                            <select
                              aria-label="Giao cho HR phụ trách"
                              className="input-field"
                              style={{ width: "auto", fontSize: 12 }}
                              value={app.assignedHrId || ""}
                              onChange={(e) =>
                                void assignApplicantHr(app.id, e.target.value)
                              }
                            >
                              <option value="">-- Giao HR --</option>
                              {overview.hrPerformance.map((hr) => (
                                <option key={hr.hrId} value={hr.hrId}>
                                  HR: {hr.fullName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => setScorecardAppId(app.id)}
                            >
                              Chấm Scorecard
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}

                  {scorecardAppId && (
                    <form
                      className="account-form"
                      style={{
                        marginTop: 16,
                        padding: 16,
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                      }}
                      onSubmit={submitScorecard}
                    >
                      <h3>Phiếu Đánh giá Phỏng vấn có Cấu trúc (Scorecard 1–5)</h3>
                      <div className="scorecard-grid-three">
                        <label>
                          Năng lực Kỹ thuật (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={techScore}
                            onChange={(e) => setTechScore(Number(e.target.value))}
                          />
                        </label>
                        <label>
                          Giao tiếp & Giải quyết vấn đề (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={commScore}
                            onChange={(e) => setCommScore(Number(e.target.value))}
                          />
                        </label>
                        <label>
                          Phù hợp Văn hóa (1–5)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={cultScore}
                            onChange={(e) => setCultScore(Number(e.target.value))}
                          />
                        </label>
                      </div>
                      <label>
                        Đề xuất tuyển dụng
                        <select
                          value={recDecision}
                          onChange={(e) => setRecDecision(e.target.value)}
                        >
                          <option value="STRONG_HIRE">
                            🌟 Rất nên tuyển (Strong Hire)
                          </option>
                          <option value="HIRE">✅ Đồng ý tuyển (Hire)</option>
                          <option value="LEAN_NO">🤔 Cân nhắc thêm (Lean No)</option>
                          <option value="NO_HIRE">❌ Không phù hợp (No Hire)</option>
                        </select>
                      </label>
                      <label>
                        Nhận xét chi tiết của người phỏng vấn
                        <textarea
                          rows={3}
                          value={scoreNote}
                          onChange={(e) => setScoreNote(e.target.value)}
                          placeholder="Điểm mạnh cốt lõi, kiến thức thực tế và mức cấp bậc đề xuất..."
                        />
                      </label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Lưu phiếu chấm điểm
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setScorecardAppId("")}
                        >
                          Đóng
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            )}

            {tab === "team" && (
              <div className="adm-stack">
                <div className="admin-grid-two">
                  <section className="panel">
                    <h2>Mời thành viên vào Tổ chức</h2>
                    <form className="account-form" onSubmit={sendInvite}>
                      <label>
                        Email hoặc tên người dùng (@handle)
                        <input
                          required
                          value={inviteId}
                          onChange={(e) => setInviteId(e.target.value)}
                          placeholder="email@congty.vn hoặc @tennguoidung"
                        />
                      </label>
                      <label>
                        Vai trò trong tổ chức
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value)}
                        >
                          <option value="HR_MANAGER">
                            Trưởng phòng Nhân sự (HR Manager · 6 quyền)
                          </option>
                          <option value="RECRUITER">
                            Chuyên viên Tuyển dụng (TA/HR · 4 quyền)
                          </option>
                          <option value="INTERVIEWER">
                            Hội đồng Phỏng vấn (Hiring Manager · 2 quyền)
                          </option>
                          <option value="TRAINER">
                            Phụ trách Đào tạo & Hội nhập (L&D · 2 quyền)
                          </option>
                          <option value="ADMIN">
                            Quản trị viên Tổ chức (10 quyền)
                          </option>
                        </select>
                      </label>
                      <label>
                        Phòng ban / Bộ phận
                        <input
                          value={inviteDept}
                          onChange={(e) => setInviteDept(e.target.value)}
                          placeholder="VD: Khối Kỹ thuật / Phòng Tuyển dụng"
                        />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busy}>
                        Gửi lời mời tham gia
                      </button>
                    </form>
                  </section>

                  {/* Sent Invitations Management (Pending + History + Revoke) */}
                  <section className="panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                      <h2 style={{ margin: 0 }}>
                        Lời mời đã gửi ({overview.invitations.length})
                      </h2>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className={`adm-pill-tab ${inviteFilter === "PENDING" ? "active" : ""}`}
                          onClick={() => setInviteFilter("PENDING")}
                        >
                          Đang chờ ({overview.invitations.filter((i) => i.status === "PENDING").length})
                        </button>
                        <button
                          type="button"
                          className={`adm-pill-tab ${inviteFilter === "HISTORY" ? "active" : ""}`}
                          onClick={() => setInviteFilter("HISTORY")}
                        >
                          Lịch sử ({overview.invitations.filter((i) => i.status !== "PENDING").length})
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const shown = overview.invitations.filter((i) =>
                        inviteFilter === "PENDING"
                          ? i.status === "PENDING"
                          : i.status !== "PENDING",
                      );
                      if (!shown.length) {
                        return (
                          <p style={{ color: "var(--muted)", fontSize: 13.5 }}>
                            {inviteFilter === "PENDING"
                              ? "Hiện không có lời mời nào đang chờ xác nhận."
                              : "Chưa có lịch sử lời mời đã xử lý hoặc đã thu hồi."}
                          </p>
                        );
                      }
                      return (
                        <div className="admin-table-list">
                          {shown.map((inv) => (
                            <article key={inv.id} className="admin-item-row">
                              <div>
                                <strong>
                                  {inv.inviteeFullName || inv.inviteeEmail}{" "}
                                  {inv.inviteeUsername && (
                                    <span className="inline-handle">@{inv.inviteeUsername}</span>
                                  )}
                                </strong>
                                <p>
                                  {ROLE_LABELS[inv.role] || inv.role}
                                  {inv.department ? ` · ${inv.department}` : ""} ·{" "}
                                  <span
                                    className={`adm-status ${
                                      inv.status === "PENDING"
                                        ? "adm-status-warn"
                                        : inv.status === "ACCEPTED"
                                          ? "adm-status-ok"
                                          : "adm-status-neutral"
                                    }`}
                                  >
                                    {inv.status === "PENDING"
                                      ? "Đang chờ"
                                      : inv.status === "ACCEPTED"
                                        ? "Đã tham gia"
                                        : inv.status === "REVOKED"
                                          ? "Đã thu hồi"
                                          : "Từ chối"}
                                  </span>
                                </p>
                              </div>
                              {inv.status === "PENDING" && (
                                <div className="admin-row-actions">
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-danger-outline"
                                    disabled={busy}
                                    onClick={() => void revokeInvitation(inv.id)}
                                  >
                                    Thu hồi lời mời
                                  </button>
                                </div>
                              )}
                            </article>
                          ))}
                        </div>
                      );
                    })()}
                  </section>
                </div>

                {/* Current Organization Members with Granular 10-Permission Modal & Remove Action */}
                <section className="panel">
                  <h2>Đội ngũ Hiện tại & Phân quyền Tổ chức ({overview.members.length})</h2>
                  <div className="admin-table-list">
                    {overview.members.map((m) => {
                      const canManageTeam = (overview.myPermissions || []).includes("ORG_TEAM_MANAGE");
                      const isOwner = m.role === "OWNER";
                      const isSelf = m.userId === overview.myUserId;
                      return (
                        <article key={m.userId} className="admin-item-row">
                          <div>
                            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {m.fullName || m.email}
                              <UserStarBadge
                                starTier={m.starTier}
                                isVerified={Boolean(m.isVerified)}
                                size={13}
                              />
                              {m.username && (
                                <span className="inline-handle">@{m.username}</span>
                              )}
                            </strong>
                            <p>
                              {ROLE_LABELS[m.role] || m.role}
                              {m.department ? ` · ${m.department}` : ""}
                              {" · "}
                              <span className="mono">
                                {Array.isArray(m.permissions) ? m.permissions.length : 10}/10 quyền
                              </span>
                            </p>
                          </div>
                          {canManageTeam && !isOwner && (
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="adm-btn adm-btn-ghost"
                                disabled={busy}
                                onClick={() =>
                                  setEditingMember({
                                    userId: m.userId,
                                    email: m.email,
                                    username: m.username,
                                    fullName: m.fullName,
                                    role: m.role,
                                    department: m.department,
                                    permissions: Array.isArray(m.permissions) ? m.permissions : [],
                                  })
                                }
                              >
                                <Key size={14} /> Phân quyền
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger-outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void removeCompanyMember(
                                      m.userId,
                                      m.fullName || m.email,
                                    )
                                  }
                                >
                                  <UserMinus size={14} /> Gỡ khỏi DN
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {tab === "ads" && (
              <div className="admin-grid-two">
                <section className="panel">
                  <h2>
                    <QrCode size={20} /> Ví Quảng cáo Doanh nghiệp (Self-Serve
                    Ads)
                  </h2>
                  <p style={{ fontSize: 14 }}>
                    Số dư khả dụng:{" "}
                    <strong style={{ fontSize: 20, color: "var(--accent)" }}>
                      {formatVnd(overview.wallet.balanceVnd)}
                    </strong>
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
                    Gói hiện tại: <b>{overview.wallet.planTier}</b> · Đã chi tiêu
                    Ads: {formatVnd(overview.wallet.totalSpentVnd)}
                  </p>
                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    {[200000, 500000, 2000000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={`audience-chip ${topupAmount === amt ? "selected" : ""}`}
                        onClick={() => setTopupAmount(amt)}
                      >
                        +{formatVnd(amt)}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleTopup()}
                    >
                      Nạp nhanh qua VietQR
                    </button>
                  </div>

                  <hr style={{ margin: "18px 0", borderColor: "var(--line)" }} />

                  <h3>Tạo Chiến dịch Phân phối Tin tuyển dụng / Bài tài trợ</h3>
                  <form className="account-form" onSubmit={launchAdCampaign}>
                    <label>
                      Tên chiến dịch
                      <input
                        required
                        value={adName}
                        onChange={(e) => setAdName(e.target.value)}
                        placeholder="VD: Đẩy tuyển Senior Backend Q4"
                      />
                    </label>
                    <label>
                      Hình thức quảng cáo
                      <select
                        value={adKind}
                        onChange={(e) =>
                          setAdKind(
                            e.target.value as "BOOST_JOB" | "SPONSORED_POST",
                          )
                        }
                      >
                        <option value="BOOST_JOB">Đẩy tin tuyển dụng</option>
                        <option value="SPONSORED_POST">Bài viết tài trợ</option>
                      </select>
                    </label>
                    {adKind === "BOOST_JOB" ? (
                      <label>
                        Chọn tin tuyển dụng cần đẩy
                        <select
                          value={adJobId}
                          onChange={(e) => setAdJobId(e.target.value)}
                        >
                          <option value="">-- Chọn tin tuyển dụng --</option>
                          {jobs.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label>
                        Nội dung bài viết quảng bá trên Bảng tin
                        <textarea
                          rows={3}
                          required
                          value={adPostContent}
                          onChange={(e) => setAdPostContent(e.target.value)}
                          placeholder="Giới thiệu môi trường kỹ thuật, đãi ngộ và cơ hội gia nhập đội ngũ..."
                        />
                      </label>
                    )}
                    <div className="scorecard-grid-three">
                      <label>
                        Số người muốn tiếp cận
                        <input
                          type="number"
                          min={200}
                          step={200}
                          value={adTargetReach}
                          onChange={(e) => {
                            const r = Math.max(200, Number(e.target.value) || 200);
                            setAdTargetReach(r);
                            const estDays = Math.max(
                              1,
                              Math.ceil((Date.parse(adEndDate) - Date.parse(adStartDate)) / 86_400_000) + 1,
                            );
                            const sugDaily = Math.max(50000, Math.round((r * 0.035 * adBidCpc) / estDays / 10000) * 10000);
                            setAdDailyBudget(sugDaily);
                          }}
                        />
                      </label>
                      <label>
                        Ngày bắt đầu
                        <input
                          type="date"
                          value={adStartDate}
                          onChange={(e) => setAdStartDate(e.target.value)}
                        />
                      </label>
                      <label>
                        Ngày kết thúc
                        <input
                          type="date"
                          value={adEndDate}
                          onChange={(e) => setAdEndDate(e.target.value)}
                        />
                      </label>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "4px 0 8px" }}>
                      {[3, 7, 14, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          className="audience-chip"
                          onClick={() => {
                            const start = adStartDate || new Date().toISOString().slice(0, 10);
                            const end = new Date(Date.parse(start) + (d - 1) * 86_400_000)
                              .toISOString()
                              .slice(0, 10);
                            setAdEndDate(end);
                          }}
                        >
                          Chạy {d} ngày
                        </button>
                      ))}
                    </div>
                    <div className="adm-reach-estimator" style={{ marginBottom: 10 }}>
                      <strong>Đề xuất tiếp cận thông minh:</strong>
                      <p>
                        Mục tiêu <b>{formatDotNumber(adTargetReach)}</b> người → ước tính{" "}
                        <b>~{formatDotNumber(Math.round(adTargetReach * 0.035))}</b> lượt nhấp &{" "}
                        <b>~{formatDotNumber(Math.max(1, Math.round(adTargetReach * 0.006)))}</b> hồ sơ ứng tuyển.
                      </p>
                    </div>
                    <div className="scorecard-grid-three">
                      <label>
                        Giá thầu CPC tối đa (VNĐ)
                        <input
                          type="number"
                          min={1000}
                          step={500}
                          value={adBidCpc}
                          onChange={(e) => setAdBidCpc(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        Ngân sách ngày (VNĐ)
                        <input
                          type="number"
                          min={50000}
                          step={50000}
                          value={adDailyBudget}
                          onChange={(e) =>
                            setAdDailyBudget(Number(e.target.value))
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Nhắm mục tiêu theo kỹ năng ứng viên (cách nhau dấu phẩy)
                      <input
                        value={adSkills}
                        onChange={(e) => setAdSkills(e.target.value)}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Tạo chiến dịch
                    </button>
                  </form>
                </section>

                <section className="panel">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                    <h2 style={{ margin: 0 }}>Hiệu quả Chiến dịch & Chỉ số ROI ({overview.campaigns.length})</h2>
                    <Link className="btn btn-outline" href="/pricing">
                      Nâng cấp gói Tổ chức →
                    </Link>
                  </div>
                  {overview.adAnalytics && (
                    <div className="scorecard-grid-three" style={{ marginBottom: 14 }}>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>CTR trung bình</span>
                        <strong style={{ fontSize: 18 }}>{overview.adAnalytics.avgCtrPct}%</strong>
                        <small>
                          {formatDotNumber(overview.adAnalytics.totalClicks)} nhấp /{" "}
                          {formatDotNumber(overview.adAnalytics.totalImpressions)} xem
                        </small>
                      </div>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>Hồ sơ chuyển đổi</span>
                        <strong style={{ fontSize: 18 }}>{formatDotNumber(overview.adAnalytics.totalConversions)} CV</strong>
                        <small>CPA: {formatVnd(overview.adAnalytics.avgCpaVnd)}</small>
                      </div>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>ROI ước tính</span>
                        <strong style={{ fontSize: 18, color: overview.adAnalytics.overallRoiPct >= 0 ? "#059669" : "#dc2626" }}>
                          {overview.adAnalytics.overallRoiPct >= 0
                            ? `+${formatDotNumber(overview.adAnalytics.overallRoiPct, 1)}%`
                            : `${formatDotNumber(overview.adAnalytics.overallRoiPct, 1)}%`}
                        </strong>
                        <small>Đã chi: {formatVnd(overview.adAnalytics.totalSpentVnd)}</small>
                      </div>
                    </div>
                  )}
                  {!overview.campaigns.length ? (
                    <p style={{ color: "var(--muted)" }}>
                      Chưa có chiến dịch quảng cáo nào.
                    </p>
                  ) : (
                    <div className="admin-table-list">
                      {overview.campaigns.map((c) => {
                        const isVip =
                          c.deliveryMode === "MANUAL_HOT" || Boolean(c.pinnedPriority);
                        return (
                        <article
                          key={c.id}
                          className={`admin-item-row ${isVip ? "is-vip-ad" : ""}`}
                        >
                          <div style={{ width: "100%" }}>
                            <strong style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              {isVip && (
                                <span className="vip-ad-badge is-compact">
                                  <Crown size={12} weight="fill" />
                                  <span>VIP · Hot {c.manualHotScore}/100</span>
                                </span>
                              )}
                              <span>[{c.kind === "BOOST_JOB" ? "Đẩy tin" : "Tài trợ"}] {c.name} · {c.status}</span>
                            </strong>
                            <p>
                              CPC thầu: {formatVnd(c.bidCpcVnd)} · Hiển thị: <b>{formatDotNumber(c.impressions)}</b>
                              {c.targetReachUsers ? ` / ${formatDotNumber(c.targetReachUsers)}` : ""} · Nhấp: <b>{formatDotNumber(c.clicks)}</b> ({c.ctrPct ?? 0}%) ·
                              ROI: <b style={{ color: (c.roiPct ?? 0) >= 0 ? "#059669" : "#dc2626" }}>{(c.roiPct ?? 0) >= 0 ? `+${formatDotNumber(c.roiPct ?? 0, 1)}%` : `${formatDotNumber(c.roiPct ?? 0, 1)}%`}</b>
                            </p>
                          </div>
                        </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === "lms" && (
              <div className="admin-stack">
                <section className="panel ws-internal-panel">
                  <div className="ws-internal-head">
                    <div>
                      <span className="ob-lock-badge">
                        <LockSimple size={13} weight="fill" /> Chỉ dành riêng cho nhân sự mới & thành viên công ty — tách biệt hoàn toàn với trang công khai
                      </span>
                      <h2>Kho Tài liệu & Sổ tay Hội nhập Nội bộ</h2>
                      <p style={{ color: "var(--muted)", fontSize: 13.5, margin: "4px 0 0" }}>
                        Đăng tải sổ tay nhân viên, nội quy chấm công, chính sách thử việc hoặc quy trình nghiệp vụ.
                        Nhân sự mới thuộc lộ trình 30–60–90 ngày có thể tra cứu trực tiếp qua trợ lý hội nhập.
                      </p>
                    </div>
                    <span className="ob-doc-count">
                      {internalDocs.length} mục đang hoạt động
                    </span>
                  </div>

                  <div className="admin-grid-two" style={{ marginTop: 14 }}>
                    <form className="account-form" onSubmit={uploadInternalHandbook}>
                      <label>
                        Tên tài liệu / Sổ tay nội bộ *
                        <input
                          required
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="VD: Sổ tay Nhân sự mới 2026 — Thử việc, Chấm công & Thiết bị"
                          maxLength={160}
                        />
                      </label>
                      <label>
                        Nhóm nội dung nội bộ
                        <select value={docTopic} onChange={(e) => setDocTopic(e.target.value)}>
                          {Object.entries(INTERNAL_TOPIC_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Tải tệp văn bản (.txt, .md) hoặc dán trực tiếp nội dung bên dưới
                        <span className="ws-file-upload-row">
                          <UploadSimple size={15} />
                          <input
                            type="file"
                            accept=".txt,.md,text/plain,text/markdown"
                            onChange={(e) =>
                              void handleInternalDocFile(e.target.files?.[0] || null)
                            }
                          />
                        </span>
                      </label>
                      <label>
                        Nội dung tài liệu hội nhập (hỗ trợ tiêu đề # / ## theo mục) *
                        <textarea
                          required
                          rows={6}
                          value={docContent}
                          onChange={(e) => setDocContent(e.target.value)}
                          placeholder={
                            "# Chính sách thử việc & Chấm công\nThời gian thử việc 60 ngày hưởng 85%-90% lương...\n\n# Thiết bị & Tài khoản nội bộ\nNgày đầu tiên IT bàn giao laptop và cấp tài khoản..."
                          }
                          maxLength={30000}
                        />
                      </label>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={busy || docTitle.trim().length < 3 || docContent.trim().length < 30}
                      >
                        <LockSimple size={15} weight="fill" /> Lưu vào Kho Hội nhập Nội bộ
                      </button>
                    </form>

                    <div>
                      <h3 style={{ marginTop: 0, fontSize: 15 }}>
                        Danh mục tài liệu nội bộ hiện có ({internalDocs.length})
                      </h3>
                      {!internalDocs.length ? (
                        <div className="tf-empty" style={{ padding: 20 }}>
                          <p style={{ margin: 0 }}>
                            Chưa có tài liệu hội nhập nội bộ nào. Hãy thêm sổ tay nhân sự để kích hoạt
                            trợ lý giải đáp riêng cho nhân viên mới của {overview.company.name}.
                          </p>
                        </div>
                      ) : (
                        <div className="ws-internal-list">
                          {internalDocs.map((d) => (
                            <article key={d.id} className="ws-internal-item">
                              <div className="ws-internal-item-top">
                                <span className="ciq-badge is-level">
                                  {INTERNAL_TOPIC_LABELS[d.topic] || "Nội bộ"}
                                </span>
                                <button
                                  type="button"
                                  className="ws-doc-del-btn"
                                  disabled={busy}
                                  onClick={() => void removeInternalDoc(d.id)}
                                  title="Gỡ khỏi trợ lý nội bộ"
                                >
                                  <Trash size={14} /> Gỡ
                                </button>
                              </div>
                              <strong>{d.title}</strong>
                              <p>
                                {String(d.content || "")
                                  .replace(/^\[[^\]]+\]\s*/, "")
                                  .slice(0, 190)}
                                {String(d.content || "").length > 190 ? "…" : ""}
                              </p>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <div className="admin-grid-two">
                  <section className="panel">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 10,
                      }}
                    >
                      <h2 style={{ margin: 0 }}>Nhân sự Mới Đang Hội nhập 30-60-90 Ngày</h2>
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        onClick={() => setShowNewOnboarding((v) => !v)}
                      >
                        <Plus size={14} /> Mở lộ trình mới
                      </button>
                    </div>

                    {showNewOnboarding && (
                      <form
                        className="account-form"
                        style={{
                          marginBottom: 14,
                          padding: 12,
                          borderRadius: 10,
                          border: "1px solid var(--line)",
                          background: "var(--canvas)",
                        }}
                        onSubmit={launchEmployeeOnboarding}
                      >
                        <label>
                          Email hoặc @tên người dùng của nhân sự mới *
                          <input
                            required
                            value={obIdentifier}
                            onChange={(e) => setObIdentifier(e.target.value)}
                            placeholder="VD: nhanvien@congty.vn hoặc @username"
                          />
                        </label>
                        <label>
                          Vị trí đảm nhận *
                          <input
                            required
                            value={obJobTitle}
                            onChange={(e) => setObJobTitle(e.target.value)}
                            placeholder="VD: Chuyên viên Kinh doanh B2B"
                          />
                        </label>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Khởi tạo lộ trình 30-60-90 ngày
                        </button>
                      </form>
                    )}

                    {!overview.onboardings.length ? (
                      <p style={{ color: "var(--muted)" }}>
                        Khi ứng viên chấp nhận Offer (trạng thái chuyển sang
                        HIRED) hoặc HR mở lộ trình mới, hồ sơ hội nhập 30-60-90 ngày sẽ xuất hiện
                        tại đây.
                      </p>
                    ) : (
                      <div className="admin-table-list">
                        {overview.onboardings.map((o) => (
                          <article key={o.id} className="admin-item-row">
                            <div>
                              <strong>
                                {o.fullName}{" "}
                                {o.username && (
                                  <span className="inline-handle">
                                    @{o.username}
                                  </span>
                                )}
                              </strong>
                              <p>
                                Vị trí: {o.jobTitle} · Giai đoạn:{" "}
                                <strong>{o.status}</strong> · Hoàn thành:{" "}
                                <strong>{o.progress}%</strong>
                              </p>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="panel">
                    <h2>Soạn Khóa Đào tạo Nội bộ Sau Nhận việc (LMS)</h2>
                    <form className="account-form" onSubmit={createInternalLmsCourse}>
                      <label>
                        Tiêu đề khóa học nội bộ
                        <input
                          required
                          value={courseTitle}
                          onChange={(e) => setCourseTitle(e.target.value)}
                          placeholder="VD: Quy chuẩn Kiến trúc & Bảo mật Nội bộ"
                        />
                      </label>
                      <label>
                        Chủ đề / Kỹ năng
                        <input
                          value={courseSkill}
                          onChange={(e) => setCourseSkill(e.target.value)}
                        />
                      </label>
                      <label>
                        Nội dung tóm tắt & hướng dẫn
                        <textarea
                          rows={3}
                          value={courseSummary}
                          onChange={(e) => setCourseSummary(e.target.value)}
                          placeholder="Tài liệu dành riêng cho thành viên công ty và nhân sự mới trúng tuyển..."
                        />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busy}>
                        Xuất bản Khóa học Nội bộ
                      </button>
                    </form>
                  </section>
                </div>
              </div>
            )}
          </>
        )
      )}

      {editingMember && selectedId && (
        <OrgMemberRbacModal
          companyId={selectedId}
          member={editingMember}
          permissions={orgPermsCatalog}
          presets={orgPresetsCatalog}
          onClose={() => setEditingMember(null)}
          onSaved={async (msg) => {
            setEditingMember(null);
            setNotice(msg);
            await loadWorkspace(selectedId);
          }}
        />
      )}
    </div>
  );
}
