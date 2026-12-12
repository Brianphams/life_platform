export type InterviewIndustryCode =
  | "SALES_RETAIL"
  | "FINANCE_BANKING"
  | "MARKETING_MEDIA"
  | "HR_OPERATIONS"
  | "HEALTHCARE_PHARMA"
  | "EDUCATION_TRAINING"
  | "LEGAL_LOGISTICS"
  | "TECH_PRODUCT";

export type InterviewLevelCode =
  | "FRESHER"
  | "JUNIOR"
  | "MID"
  | "SENIOR"
  | "MANAGER";

export type InterviewQuestionType =
  | "DOMAIN"
  | "BEHAVIORAL"
  | "CASE"
  | "ROLEPLAY"
  | "CULTURE";

export const INTERVIEW_INDUSTRIES: {
  code: InterviewIndustryCode;
  label: string;
  shortLabel: string;
  roleGroups: string;
}[] = [
  {
    code: "SALES_RETAIL",
    label: "Kinh doanh & Bán lẻ",
    shortLabel: "Kinh doanh",
    roleGroups: "Sales B2B, Account Executive, Giám sát khu vực, Phát triển kinh doanh",
  },
  {
    code: "FINANCE_BANKING",
    label: "Tài chính, Kế toán & Ngân hàng",
    shortLabel: "Tài chính & Kế toán",
    roleGroups: "Kế toán tổng hợp, Kiểm toán, Quan hệ khách hàng (RM), Phân tích tài chính",
  },
  {
    code: "MARKETING_MEDIA",
    label: "Marketing & Truyền thông",
    shortLabel: "Marketing",
    roleGroups: "Performance Marketing, Brand Marketing, Content, Trade Marketing",
  },
  {
    code: "HR_OPERATIONS",
    label: "Nhân sự & Vận hành",
    shortLabel: "Nhân sự",
    roleGroups: "Tuyển dụng (TA), C&B, HRBP, Đào tạo & Phát triển (L&D)",
  },
  {
    code: "HEALTHCARE_PHARMA",
    label: "Y tế & Dược phẩm",
    shortLabel: "Y tế & Dược",
    roleGroups: "Dược sĩ lâm sàng, Trình dược viên, Điều dưỡng, Quản lý chất lượng GPP",
  },
  {
    code: "EDUCATION_TRAINING",
    label: "Giáo dục & Đào tạo",
    shortLabel: "Giáo dục",
    roleGroups: "Giáo viên IELTS/Ngoại ngữ, Giảng viên, Quản lý học thuật, Tư vấn giáo dục",
  },
  {
    code: "LEGAL_LOGISTICS",
    label: "Pháp chế & Xuất nhập khẩu",
    shortLabel: "Pháp chế & XNK",
    roleGroups: "Pháp chế doanh nghiệp, Hợp đồng thương mại, Chứng từ XNK, Logistics",
  },
  {
    code: "TECH_PRODUCT",
    label: "Công nghệ thông tin & Sản phẩm",
    shortLabel: "Công nghệ & Sản phẩm",
    roleGroups: "Backend, Frontend, Data/AI, Business Analyst, Product Manager",
  },
];

export const INTERVIEW_LEVELS: {
  code: InterviewLevelCode;
  label: string;
  shortLabel: string;
  yearsHint: string;
  focus: string;
}[] = [
  {
    code: "FRESHER",
    label: "Thực tập / Mới ra trường",
    shortLabel: "Fresher",
    yearsHint: "0–1 năm",
    focus: "Nền tảng chuyên môn, tư duy học nhanh, trung thực và tinh thần chủ động.",
  },
  {
    code: "JUNIOR",
    label: "Nhân viên (Junior)",
    shortLabel: "Junior",
    yearsHint: "1–2 năm",
    focus: "Thực thi độc lập quy trình chuẩn, làm chủ công cụ ngành và tiếp thu phản hồi.",
  },
  {
    code: "MID",
    label: "Chuyên viên (Mid-Level)",
    shortLabel: "Mid-Level",
    yearsHint: "2–5 năm",
    focus: "Sở hữu trọn vẹn mục tiêu/KPI, chứng minh bằng số liệu thực tế và phối hợp liên phòng ban.",
  },
  {
    code: "SENIOR",
    label: "Chuyên gia (Senior)",
    shortLabel: "Senior",
    yearsHint: "5+ năm",
    focus: "Giải quyết bài toán mơ hồ, phân tích đánh đổi (trade-off), chuẩn hóa quy trình và dìu dắt đồng đội.",
  },
  {
    code: "MANAGER",
    label: "Quản lý / Trưởng bộ phận",
    shortLabel: "Quản lý",
    yearsHint: "Quản trị đội ngũ",
    focus: "Quản trị con người, ngân sách/P&L, xử lý xung đột tổ chức và hoạch định chiến lược.",
  },
];

export const QUESTION_TYPES: {
  code: InterviewQuestionType;
  label: string;
}[] = [
  { code: "DOMAIN", label: "Chuyên môn" },
  { code: "BEHAVIORAL", label: "Hành vi (STAR)" },
  { code: "CASE", label: "Giải tình huống" },
  { code: "ROLEPLAY", label: "Đóng vai thực tế" },
  { code: "CULTURE", label: "Phù hợp văn hóa" },
];
