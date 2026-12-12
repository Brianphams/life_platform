import { ForbiddenException } from "@nestjs/common";
import type { Database, Row } from "./database.js";
import { hasAdminPermission } from "./rbac.js";

export type OrgPermissionCode =
  | "ORG_PROFILE_EDIT"
  | "ORG_TEAM_INVITE"
  | "ORG_TEAM_MANAGE"
  | "ORG_JOBS_MANAGE"
  | "ORG_APPLICANTS_MANAGE"
  | "ORG_INTERVIEW_SCORE"
  | "ORG_ADS_MANAGE"
  | "ORG_BILLING_MANAGE"
  | "ORG_ONBOARDING_MANAGE"
  | "ORG_LMS_MANAGE";

export interface OrgPermissionSpec {
  code: OrgPermissionCode;
  label: string;
  description: string;
  group: "GOVERNANCE" | "RECRUITING" | "GROWTH" | "LEARNING";
}

export const ORG_PERMISSIONS: readonly OrgPermissionSpec[] = [
  {
    code: "ORG_PROFILE_EDIT",
    label: "Hồ sơ & Thương hiệu tổ chức",
    description: "Chỉnh sửa thông tin giới thiệu, ngành nghề, website và hình ảnh doanh nghiệp.",
    group: "GOVERNANCE",
  },
  {
    code: "ORG_TEAM_INVITE",
    label: "Mời & Thu hồi lời mời",
    description: "Gửi lời mời tham gia tổ chức, xem lịch sử lời mời và thu hồi lời mời đang chờ.",
    group: "GOVERNANCE",
  },
  {
    code: "ORG_TEAM_MANAGE",
    label: "Phân quyền & Gỡ nhân sự",
    description: "Chỉnh vai trò, phân quyền chi tiết và gỡ thành viên khỏi tổ chức.",
    group: "GOVERNANCE",
  },
  {
    code: "ORG_JOBS_MANAGE",
    label: "Đăng & Quản lý tin tuyển dụng",
    description: "Tạo mới, chỉnh sửa, đóng/mở tin tuyển dụng thuộc tổ chức.",
    group: "RECRUITING",
  },
  {
    code: "ORG_APPLICANTS_MANAGE",
    label: "Quản lý hồ sơ ứng viên & SLA",
    description: "Xem CV ứng tuyển, giao HR phụ trách, hẹn phỏng vấn và gửi Offer.",
    group: "RECRUITING",
  },
  {
    code: "ORG_INTERVIEW_SCORE",
    label: "Bộ câu hỏi & Chấm Scorecard",
    description: "Tạo bộ câu hỏi phỏng vấn HR Kit và chấm phiếu đánh giá ứng viên.",
    group: "RECRUITING",
  },
  {
    code: "ORG_ADS_MANAGE",
    label: "Quảng cáo & Biểu đồ ROI",
    description: "Tạo chiến dịch đẩy tin, bài tài trợ, đặt lịch và xem phân tích ROI.",
    group: "GROWTH",
  },
  {
    code: "ORG_BILLING_MANAGE",
    label: "Ví doanh nghiệp & Gói trả phí",
    description: "Nạp ngân sách VietQR, nâng cấp gói B2B và quản lý giao dịch tài chính.",
    group: "GROWTH",
  },
  {
    code: "ORG_ONBOARDING_MANAGE",
    label: "Tài liệu nội bộ & Hội nhập 30-60-90",
    description: "Đăng tải sổ tay nhân sự mới và theo dõi lộ trình thử việc.",
    group: "LEARNING",
  },
  {
    code: "ORG_LMS_MANAGE",
    label: "Đào tạo nội bộ (Company LMS)",
    description: "Tạo khóa học chuyên môn nội bộ và quản lý chứng chỉ nhân sự.",
    group: "LEARNING",
  },
] as const;

export const ALL_ORG_PERMISSION_CODES: readonly OrgPermissionCode[] =
  ORG_PERMISSIONS.map((p) => p.code);

const ORG_PERM_SET = new Set<string>(ALL_ORG_PERMISSION_CODES);

export const ORG_ROLE_PRESETS: Record<
  string,
  { label: string; description: string; permissions: OrgPermissionCode[] }
> = {
  OWNER: {
    label: "Chủ sở hữu Tổ chức (Owner)",
    description: "Toàn bộ 10 quyền quản trị tổ chức (không thể bị gỡ).",
    permissions: [...ALL_ORG_PERMISSION_CODES],
  },
  ADMIN: {
    label: "Quản trị viên Tổ chức",
    description: "Quản trị toàn bộ nhân sự, tuyển dụng, quảng cáo và đào tạo.",
    permissions: [...ALL_ORG_PERMISSION_CODES],
  },
  HR_MANAGER: {
    label: "Trưởng phòng Nhân sự (HR Manager)",
    description: "Tuyển dụng, duyệt CV, chấm Scorecard, mời nhân sự và hội nhập.",
    permissions: [
      "ORG_TEAM_INVITE",
      "ORG_JOBS_MANAGE",
      "ORG_APPLICANTS_MANAGE",
      "ORG_INTERVIEW_SCORE",
      "ORG_ADS_MANAGE",
      "ORG_ONBOARDING_MANAGE",
    ],
  },
  RECRUITER: {
    label: "Chuyên viên Tuyển dụng (TA/HR)",
    description: "Đăng tin tuyển dụng, tiếp nhận CV, chấm Scorecard và chạy Ads cơ bản.",
    permissions: [
      "ORG_JOBS_MANAGE",
      "ORG_APPLICANTS_MANAGE",
      "ORG_INTERVIEW_SCORE",
      "ORG_ADS_MANAGE",
    ],
  },
  INTERVIEWER: {
    label: "Hội đồng Phỏng vấn (Hiring Manager)",
    description: "Xem ứng viên vòng phụ trách, dùng HR Interview Kit và chấm Scorecard.",
    permissions: ["ORG_APPLICANTS_MANAGE", "ORG_INTERVIEW_SCORE"],
  },
  TRAINER: {
    label: "Phụ trách Đào tạo & Hội nhập (L&D)",
    description: "Quản trị tài liệu nội bộ, lộ trình 30-60-90 ngày và khóa học LMS.",
    permissions: ["ORG_ONBOARDING_MANAGE", "ORG_LMS_MANAGE"],
  },
};

export function normalizeOrgPermissions(input: unknown): OrgPermissionCode[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<OrgPermissionCode>();
  for (const item of input) {
    const code = String(item || "").trim().toUpperCase();
    if (ORG_PERM_SET.has(code)) seen.add(code as OrgPermissionCode);
  }
  return [...seen];
}

export function resolveOrgPermissions(member: Row | null | undefined): OrgPermissionCode[] {
  if (!member) return [];
  const role = String(member.role || "RECRUITER").toUpperCase();
  if (role === "OWNER") return [...ALL_ORG_PERMISSION_CODES];

  const raw = member.permissions;
  if (raw != null) {
    let parsed: unknown = raw;
    if (typeof raw === "string") {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    if (Array.isArray(parsed)) {
      return normalizeOrgPermissions(parsed);
    }
  }
  return [...(ORG_ROLE_PRESETS[role]?.permissions || ORG_ROLE_PRESETS.RECRUITER.permissions)];
}

export async function requireOrgPermission(
  db: Database,
  user: Row,
  companyId: string,
  required: OrgPermissionCode | OrgPermissionCode[],
): Promise<Row | null> {
  if (hasAdminPermission(user, "CONTENT_MANAGE")) return null;
  const member = await db.record("company_members", {
    companyId,
    userId: user.id,
  });
  if (!member) {
    throw new ForbiddenException("Bạn không thuộc không gian làm việc của tổ chức này.");
  }
  const perms = resolveOrgPermissions(member);
  const needed = Array.isArray(required) ? required : [required];
  if (!needed.some((p) => perms.includes(p))) {
    throw new ForbiddenException(
      "Vai trò trong tổ chức của bạn chưa được cấp quyền cho thao tác này.",
    );
  }
  return { ...member, resolvedPermissions: perms };
}

export interface OrgRegistrationPolicy {
  requireAdminApproval: boolean;
  autoApproveFullVerified: boolean;
}

export const DEFAULT_ORG_POLICY: OrgRegistrationPolicy = {
  requireAdminApproval: true,
  autoApproveFullVerified: false,
};

export async function getOrgRegistrationPolicy(
  db: Database,
): Promise<OrgRegistrationPolicy> {
  const row = await db
    .one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key='org_registration_policy' LIMIT 1",
    )
    .catch(() => null);
  if (!row?.val) return { ...DEFAULT_ORG_POLICY };
  try {
    const obj = typeof row.val === "string" ? JSON.parse(row.val) : row.val;
    return {
      requireAdminApproval: obj?.requireAdminApproval !== false,
      autoApproveFullVerified: Boolean(obj?.autoApproveFullVerified),
    };
  } catch {
    return { ...DEFAULT_ORG_POLICY };
  }
}

export async function saveOrgRegistrationPolicy(
  db: Database,
  input: Partial<OrgRegistrationPolicy>,
  adminId: string,
): Promise<OrgRegistrationPolicy> {
  const current = await getOrgRegistrationPolicy(db);
  const next: OrgRegistrationPolicy = {
    requireAdminApproval:
      input.requireAdminApproval !== undefined
        ? Boolean(input.requireAdminApproval)
        : current.requireAdminApproval,
    autoApproveFullVerified:
      input.autoApproveFullVerified !== undefined
        ? Boolean(input.autoApproveFullVerified)
        : current.autoApproveFullVerified,
  };
  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES ('org_registration_policy', ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [JSON.stringify(next), adminId],
  );
  return next;
}
