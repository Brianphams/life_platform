import { ForbiddenException } from "@nestjs/common";
import type { Row } from "./database.js";

export type AdminPermissionCode =
  | "OVERVIEW_VIEW"
  | "USER_MANAGE"
  | "ROLE_GRANT"
  | "MODERATION_REPORTS"
  | "SAFETY_FILTER"
  | "CONTENT_MANAGE"
  | "AI_CONFIG"
  | "EDU_MANAGE"
  | "MONETIZATION"
  | "AUDIT_VIEW";

export type AdminPermissionSpec = {
  code: AdminPermissionCode;
  label: string;
  description: string;
  group: "CORE" | "TRUST_CONTENT" | "AI_BUSINESS";
  groupLabel: string;
};

export const ADMIN_PERMISSIONS: readonly AdminPermissionSpec[] = [
  {
    code: "OVERVIEW_VIEW",
    label: "Xem tổng quan hệ thống",
    description: "Truy cập bảng điều khiển tổng hợp KPI người dùng, tuyển dụng và kiểm duyệt.",
    group: "CORE",
    groupLabel: "Điều hành & Tài khoản",
  },
  {
    code: "USER_MANAGE",
    label: "Quản lý tài khoản",
    description: "Xem danh sách thành viên, cấp/gỡ xác minh và tạm khóa hoặc mở khóa tài khoản.",
    group: "CORE",
    groupLabel: "Điều hành & Tài khoản",
  },
  {
    code: "ROLE_GRANT",
    label: "Phân quyền quản trị",
    description: "Cấp hoặc thu hồi vai trò quản trị và phân nhóm quyền chi tiết cho thành viên khác.",
    group: "CORE",
    groupLabel: "Điều hành & Tài khoản",
  },
  {
    code: "AUDIT_VIEW",
    label: "Xem nhật ký quản trị",
    description: "Theo dõi lịch sử thao tác quản trị, phân quyền và xử lý vi phạm (Audit Log).",
    group: "CORE",
    groupLabel: "Điều hành & Tài khoản",
  },
  {
    code: "MODERATION_REPORTS",
    label: "Xử lý báo cáo vi phạm",
    description: "Duyệt hàng đợi báo cáo bài viết/bình luận, cảnh cáo và xử lý yêu cầu khôi phục.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & Nội dung",
  },
  {
    code: "SAFETY_FILTER",
    label: "Bộ lọc thông minh (Tầng 1 & 2)",
    description: "Cấu hình từ khóa cấm, vùng kiểm tra AI, thử nghiệm bộ lọc và xem nhật ký chặn.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & Nội dung",
  },
  {
    code: "CONTENT_MANAGE",
    label: "Quản trị nội dung & Việc làm",
    description: "Ẩn/khôi phục bài viết, đóng/mở tin tuyển dụng và xác minh hồ sơ công ty.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & Nội dung",
  },
  {
    code: "AI_CONFIG",
    label: "Cấu hình AI & Giám sát Telemetry",
    description: "Thiết lập nhà cung cấp OpenAI / Google Gemini, chọn mô hình và kiểm tra kết nối.",
    group: "AI_BUSINESS",
    groupLabel: "AI, Edu & Thương mại",
  },
  {
    code: "EDU_MANAGE",
    label: "Dữ liệu công ty & Duyệt phỏng vấn",
    description: "Quản trị kho tri thức công ty, duyệt chia sẻ quy trình phỏng vấn và học liệu Edu.",
    group: "AI_BUSINESS",
    groupLabel: "AI, Edu & Thương mại",
  },
  {
    code: "MONETIZATION",
    label: "Quảng cáo & Thương mại",
    description: "Duyệt/tạm dừng chiến dịch quảng cáo, theo dõi ví doanh nghiệp và giao dịch.",
    group: "AI_BUSINESS",
    groupLabel: "AI, Edu & Thương mại",
  },
] as const;

export const ALL_ADMIN_PERMISSION_CODES: readonly AdminPermissionCode[] =
  ADMIN_PERMISSIONS.map((p) => p.code);

const VALID_PERM_SET = new Set<string>(ALL_ADMIN_PERMISSION_CODES);

export type AdminRolePreset = {
  id: string;
  label: string;
  description: string;
  baseRole: "ADMIN" | "CANDIDATE" | "RECRUITER" | "USER";
  roleLabel: string;
  permissions: AdminPermissionCode[];
};

export const ADMIN_ROLE_PRESETS: readonly AdminRolePreset[] = [
  {
    id: "SUPER_ADMIN",
    label: "Toàn quyền hệ thống",
    description: "Toàn bộ 10 quyền quản trị, bao gồm cấp và thu hồi phân quyền.",
    baseRole: "ADMIN",
    roleLabel: "Quản trị viên cấp cao",
    permissions: [...ALL_ADMIN_PERMISSION_CODES],
  },
  {
    id: "COMMUNITY_MODERATOR",
    label: "Kiểm duyệt cộng đồng",
    description: "Xử lý báo cáo vi phạm, quản trị bài viết/việc làm và cấu hình Bộ lọc thông minh.",
    baseRole: "USER",
    roleLabel: "Kiểm duyệt viên cộng đồng",
    permissions: [
      "OVERVIEW_VIEW",
      "MODERATION_REPORTS",
      "SAFETY_FILTER",
      "CONTENT_MANAGE",
    ],
  },
  {
    id: "EDU_AI_ADMIN",
    label: "Quản trị Edu & AI",
    description: "Cấu hình mô hình AI, giám sát telemetry, quản trị dữ liệu công ty và duyệt phỏng vấn.",
    baseRole: "USER",
    roleLabel: "Quản trị Edu & AI",
    permissions: ["OVERVIEW_VIEW", "AI_CONFIG", "EDU_MANAGE"],
  },
  {
    id: "OPERATIONS_MANAGER",
    label: "Vận hành & Thương mại",
    description: "Quản lý tài khoản, xác minh doanh nghiệp, tin tuyển dụng và duyệt chiến dịch quảng cáo.",
    baseRole: "USER",
    roleLabel: "Quản lý Vận hành",
    permissions: [
      "OVERVIEW_VIEW",
      "USER_MANAGE",
      "CONTENT_MANAGE",
      "MONETIZATION",
    ],
  },
  {
    id: "AUDIT_VIEWER",
    label: "Kiểm toán chỉ xem",
    description: "Xem tổng quan chỉ số và nhật ký thao tác quản trị (không chỉnh sửa hệ thống).",
    baseRole: "USER",
    roleLabel: "Kiểm toán viên",
    permissions: ["OVERVIEW_VIEW", "AUDIT_VIEW"],
  },
  {
    id: "MEMBER",
    label: "Thành viên thường (Gỡ quyền)",
    description: "Thu hồi toàn bộ quyền truy cập cổng Quản trị, giữ vai trò thành viên bình thường.",
    baseRole: "USER",
    roleLabel: "",
    permissions: [],
  },
];

export function normalizeAdminPermissions(raw: unknown): AdminPermissionCode[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<AdminPermissionCode>();
  for (const item of list) {
    const code = String(item || "").trim().toUpperCase();
    if (VALID_PERM_SET.has(code)) {
      seen.add(code as AdminPermissionCode);
    }
  }
  return [...seen];
}

/**
 * Resolves effective admin permissions for a user row.
 * Backward-compatible: legacy ADMIN accounts with admin_permissions IS NULL hold all 10 permissions.
 */
export function resolveUserPermissions(user: Row | null | undefined): AdminPermissionCode[] {
  if (!user) return [];
  const rawPerms =
    user.adminPermissions !== undefined
      ? user.adminPermissions
      : user.admin_permissions;

  if (rawPerms === null || rawPerms === undefined) {
    if (String(user.role || "").toUpperCase() === "ADMIN") {
      return [...ALL_ADMIN_PERMISSION_CODES];
    }
    return [];
  }
  const normalized = normalizeAdminPermissions(rawPerms);
  if (normalized.length === 0 && String(user.role || "").toUpperCase() === "ADMIN") {
    // Safety net: an ADMIN role explicitly given permissions still keeps at least OVERVIEW_VIEW
    return ["OVERVIEW_VIEW"];
  }
  return normalized;
}

export function isSuperAdmin(user: Row | null | undefined): boolean {
  if (!user) return false;
  const perms = resolveUserPermissions(user);
  return (
    String(user.role || "").toUpperCase() === "ADMIN" &&
    perms.includes("ROLE_GRANT") &&
    perms.length >= ALL_ADMIN_PERMISSION_CODES.length
  );
}

export function hasAdminPermission(
  user: Row | null | undefined,
  perm: AdminPermissionCode,
): boolean {
  if (!user) return false;
  return resolveUserPermissions(user).includes(perm);
}

export function hasAnyAdminPermission(
  user: Row | null | undefined,
  perms?: AdminPermissionCode[],
): boolean {
  if (!user) return false;
  const effective = resolveUserPermissions(user);
  if (effective.length === 0) return false;
  if (!perms || perms.length === 0) return true;
  return perms.some((p) => effective.includes(p));
}

export function requireAdminPermission(
  user: Row | null | undefined,
  required: AdminPermissionCode | AdminPermissionCode[],
): AdminPermissionCode[] {
  const effective = resolveUserPermissions(user);
  const requiredList = Array.isArray(required) ? required : [required];
  const allowed = requiredList.some((p) => effective.includes(p));
  if (!allowed) {
    const firstSpec = ADMIN_PERMISSIONS.find((p) => p.code === requiredList[0]);
    throw new ForbiddenException(
      firstSpec
        ? `Bạn chưa được cấp quyền "${firstSpec.label}" để thực hiện thao tác này.`
        : "Bạn không có quyền truy cập chức năng quản trị này.",
    );
  }
  return effective;
}

export function describeUserRoleBadge(user: Row): string {
  const perms = resolveUserPermissions(user);
  const customLabel = String(user.roleLabel || user.role_label || "").trim();
  if (customLabel) return customLabel;
  if (isSuperAdmin(user)) return "Toàn quyền hệ thống";
  if (perms.length > 0) return `Quản trị phân quyền (${perms.length} quyền)`;
  if (user.role === "RECRUITER") return "Nhà tuyển dụng";
  if (user.role === "CANDIDATE") return "Ứng viên";
  return "Thành viên";
}
