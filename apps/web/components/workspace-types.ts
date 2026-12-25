export type InternalDocItem = {
  id: string;
  topic: string;
  title: string;
  content: string;
  sourceUrl?: string | null;
  crawledAt?: string;
};

export type HrKitQuestion = {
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

export type HrInterviewKit = {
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

export type CompanySummary = {
  id: string;
  name: string;
  ownerName?: string | null;
  directorName?: string | null;
  sizeRange?: string | null;
  industry?: string | null;
  orgType?: string | null;
  approvalStatus?: string | null;
  verificationTier?: string | null;
  verifiedDomain?: string | null;
  isVerified?: boolean;
  maxActiveJobs?: number | null;
  businessEmail?: string | null;
  contactPhone?: string | null;
  website?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  taxCode?: string | null;
  rejectionReason?: string | null;
  address?: string | null;
};

export type WorkspaceOverview = {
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
  applicationStats?: {
    total: number;
    withCv: number;
    pendingReview: number;
    interview: number;
  };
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

export const ROLE_LABELS: Record<string, string> = {
  OWNER: "Chủ doanh nghiệp (Owner)",
  ADMIN: "Quản trị viên DN",
  HR_MANAGER: "Trưởng phòng Nhân sự (HR Manager)",
  RECRUITER: "Chuyên viên Tuyển dụng (TA/HR)",
  INTERVIEWER: "Người phỏng vấn chuyên môn (Hiring Manager)",
  TRAINER: "Phụ trách Đào tạo (L&D Trainer)",
};

export const KIT_INDUSTRIES = [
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

export const KIT_LEVELS = [
  { code: "", label: "Tự nhận diện theo cấp bậc tin" },
  { code: "FRESHER", label: "Fresher / Thực tập sinh" },
  { code: "JUNIOR", label: "Junior (1–2 năm)" },
  { code: "MID", label: "Mid-Level (2–4 năm)" },
  { code: "SENIOR", label: "Senior / Lead (4–7 năm)" },
  { code: "MANAGER", label: "Quản lý / Trưởng phòng" },
];

export const KIT_TYPE_LABELS: Record<string, string> = {
  DOMAIN: "Chuyên môn",
  BEHAVIORAL: "Hành vi (STAR)",
  CASE: "Tình huống",
  ROLEPLAY: "Đóng vai",
  CULTURE: "Văn hóa",
};

export const INTERNAL_TOPIC_LABELS: Record<string, string> = {
  ONBOARDING: "Sổ tay hội nhập & Quy trình nội bộ",
  CULTURE: "Văn hóa & Nội quy làm việc",
  COMPENSATION: "Chế độ thử việc & Quyền lợi nội bộ",
  PRODUCTS: "Sản phẩm & Nghiệp vụ cốt lõi",
  OVERVIEW: "Cơ cấu tổ chức & Đầu mối phòng ban",
};
