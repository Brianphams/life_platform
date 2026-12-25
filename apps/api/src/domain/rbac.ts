import { ForbiddenException } from "@nestjs/common";
import type { Row } from "./database.js";

export type AdminPermissionCode =
  | "OVERVIEW_VIEW"
  | "USER_MANAGE"
  | "ROLE_GRANT"
  | "SYSTEM_SETTINGS"
  | "MODERATION_REPORTS"
  | "SAFETY_FILTER"
  | "CONTENT_MANAGE"
  | "ORG_MANAGE"
  | "JOB_MANAGE"
  | "TAXONOMY_MANAGE"
  | "AI_CONTENT_MANAGE"
  | "AI_CONFIG"
  | "EDU_MANAGE"
  | "MONETIZATION"
  | "AUDIT_VIEW";

export type AdminPermissionSpec = {
  code: AdminPermissionCode;
  label: string;
  description: string;
  group:
    | "CORE"
    | "TRUST_CONTENT"
    | "RECRUITMENT"
    | "AI_TAXONOMY"
    | "BUSINESS";
  groupLabel: string;
  rootOnly?: boolean;
};

export const ADMIN_PERMISSIONS: readonly AdminPermissionSpec[] = [
  {
    code: "OVERVIEW_VIEW",
    label: "Xem Tổng quan & Biểu đồ chỉ số",
    description:
      "Truy cập bảng điều khiển tổng hợp KPI, biểu đồ tăng trưởng người dùng, phễu tuyển dụng và chỉ số an toàn.",
    group: "CORE",
    groupLabel: "Điều hành & Phân tích",
  },
  {
    code: "USER_MANAGE",
    label: "Quản lý tài khoản & Xác minh",
    description:
      "Xem danh sách thành viên, cấp/gỡ tích xanh, hỗ trợ khôi phục và tạm khóa tài khoản thường (không tác động Admin Nguồn).",
    group: "CORE",
    groupLabel: "Điều hành & Phân tích",
  },
  {
    code: "ROLE_GRANT",
    label: "Phân quyền quản trị (Admin Nguồn)",
    description:
      "Cấp hoặc thu hồi vai trò điều hành từng mảng cho thành viên khác.",
    group: "CORE",
    groupLabel: "Điều hành & Phân tích",
    rootOnly: true,
  },
  {
    code: "SYSTEM_SETTINGS",
    label: "Cấu hình hệ thống & Kill-Switch",
    description:
      "Thiết lập thương hiệu, chính sách toàn sàn, bật/tắt công ty tạo đề AI và công tắc ngắt mạch khẩn cấp.",
    group: "CORE",
    groupLabel: "Điều hành & Phân tích",
    rootOnly: true,
  },
  {
    code: "AUDIT_VIEW",
    label: "Xem nhật ký quản trị (Audit Log)",
    description:
      "Theo dõi toàn bộ lịch sử thao tác quản trị, phân quyền và xử lý sự cố (chỉ đọc).",
    group: "CORE",
    groupLabel: "Điều hành & Phân tích",
  },
  {
    code: "MODERATION_REPORTS",
    label: "Xử lý báo cáo & Sự cố tin giả",
    description:
      "Xác minh báo cáo vi phạm, xử lý khiếu nại nạn nhân, phạt tài khoản báo cáo sai sự thật và khôi phục mật khẩu.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & An toàn",
  },
  {
    code: "SAFETY_FILTER",
    label: "Bộ lọc thông minh & Blacklist",
    description:
      "Cấu hình từ khóa cấm, vùng kiểm tra AI, blacklist chống lừa đảo và xem nhật ký chặn.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & An toàn",
  },
  {
    code: "CONTENT_MANAGE",
    label: "Quản trị bài viết cộng đồng",
    description: "Ẩn/khôi phục bài viết, bình luận và nội dung cộng đồng.",
    group: "TRUST_CONTENT",
    groupLabel: "Kiểm duyệt & An toàn",
  },
  {
    code: "ORG_MANAGE",
    label: "Quản trị Tổ chức & Doanh nghiệp",
    description:
      "Xem chi tiết pháp lý doanh nghiệp, duyệt/từ chối đăng ký, cấp xác thực và đóng băng tài khoản tổ chức vi phạm.",
    group: "RECRUITMENT",
    groupLabel: "Tuyển dụng & Doanh nghiệp",
  },
  {
    code: "JOB_MANAGE",
    label: "Quản trị Việc làm & Sự cố tin tuyển dụng",
    description:
      "Xem chi tiết tin tuyển dụng, đóng/mở tin, xác nhận tin giả lừa đảo và thu hồi quyền tải CV vi phạm.",
    group: "RECRUITMENT",
    groupLabel: "Tuyển dụng & Doanh nghiệp",
  },
  {
    code: "TAXONOMY_MANAGE",
    label: "Quản trị Lĩnh vực 2 tầng",
    description:
      "Thêm, sửa, bật/tắt Ngành lớn và các Đầu mục chuyên môn nhỏ (VD: IT -> DEV, BA, QA...).",
    group: "AI_TAXONOMY",
    groupLabel: "Lĩnh vực, Học thuật & AI",
  },
  {
    code: "AI_CONTENT_MANAGE",
    label: "Ngân hàng Câu hỏi & Bài kiểm tra Luyện AI",
    description:
      "Tạo, sửa bài kiểm tra Luyện AI, quản lý ngân hàng câu hỏi và duyệt bộ đề do doanh nghiệp gửi.",
    group: "AI_TAXONOMY",
    groupLabel: "Lĩnh vực, Học thuật & AI",
  },
  {
    code: "EDU_MANAGE",
    label: "Kho tri thức doanh nghiệp & Phỏng vấn",
    description:
      "Quản trị dữ liệu RAG doanh nghiệp, duyệt chia sẻ phỏng vấn và học liệu Edu.",
    group: "AI_TAXONOMY",
    groupLabel: "Lĩnh vực, Học thuật & AI",
  },
  {
    code: "AI_CONFIG",
    label: "Cấu hình API Key LLM & Ngân sách AI",
    description:
      "Thiết lập OpenAI / Gemini API Key, giới hạn lượt gọi LLM/ngày và ngắt mạch ngân sách.",
    group: "AI_TAXONOMY",
    groupLabel: "Lĩnh vực, Học thuật & AI",
    rootOnly: true,
  },
  {
    code: "MONETIZATION",
    label: "Thương mại, Quảng cáo & Ví",
    description:
      "Duyệt chiến dịch quảng cáo, theo dõi doanh thu, ví doanh nghiệp và giao dịch.",
    group: "BUSINESS",
    groupLabel: "Thương mại & Quảng cáo",
  },
] as const;

export const ALL_ADMIN_PERMISSION_CODES: readonly AdminPermissionCode[] =
  ADMIN_PERMISSIONS.map((p) => p.code);

export const ROOT_ONLY_PERMISSIONS: ReadonlySet<AdminPermissionCode> = new Set([
  "ROLE_GRANT",
  "SYSTEM_SETTINGS",
  "AI_CONFIG",
]);

const VALID_PERM_SET = new Set<string>(ALL_ADMIN_PERMISSION_CODES);

export type AdminRolePreset = {
  id: string;
  label: string;
  description: string;
  baseRole: "ADMIN" | "CANDIDATE" | "RECRUITER" | "USER";
  roleLabel: string;
  permissions: AdminPermissionCode[];
  rootOnly?: boolean;
};

export const ADMIN_ROLE_PRESETS: readonly AdminRolePreset[] = [
  {
    id: "SUPER_ADMIN",
    label: "Quản trị Điều hành Toàn phần",
    description:
      "Toàn bộ quyền vận hành (trừ độc quyền bảo vệ của Admin Nguồn).",
    baseRole: "ADMIN",
    roleLabel: "Quản trị viên cấp cao",
    permissions: ALL_ADMIN_PERMISSION_CODES.filter((p) => p !== "ROLE_GRANT"),
    rootOnly: true,
  },
  {
    id: "RECRUITMENT_OPS",
    label: "Admin Tuyển dụng & Doanh nghiệp",
    description:
      "Xem chi tiết & duyệt Doanh nghiệp, quản trị Việc làm, xác minh tài khoản và xem biểu đồ vận hành.",
    baseRole: "USER",
    roleLabel: "Admin Tuyển dụng & DN",
    permissions: [
      "OVERVIEW_VIEW",
      "USER_MANAGE",
      "ORG_MANAGE",
      "JOB_MANAGE",
    ],
  },
  {
    id: "COMMUNITY_MODERATOR",
    label: "Admin Kiểm duyệt & An toàn",
    description:
      "Xử lý báo cáo vi phạm, khiếu nại tin giả, bộ lọc thông minh và quản trị nội dung cộng đồng.",
    baseRole: "USER",
    roleLabel: "Admin Kiểm duyệt",
    permissions: [
      "OVERVIEW_VIEW",
      "MODERATION_REPORTS",
      "SAFETY_FILTER",
      "CONTENT_MANAGE",
    ],
  },
  {
    id: "AI_ACADEMIC_ADMIN",
    label: "Admin Học thuật, Lĩnh vực & Luyện AI",
    description:
      "Quản trị Lĩnh vực 2 tầng, tạo/duyệt Bài kiểm tra & Câu hỏi Luyện AI, dữ liệu phỏng vấn và Edu.",
    baseRole: "USER",
    roleLabel: "Admin Luyện AI & Học thuật",
    permissions: [
      "OVERVIEW_VIEW",
      "TAXONOMY_MANAGE",
      "AI_CONTENT_MANAGE",
      "EDU_MANAGE",
    ],
  },
  {
    id: "BUSINESS_ADS_ADMIN",
    label: "Admin Thương mại & Quảng cáo",
    description:
      "Duyệt chiến dịch quảng cáo, theo dõi doanh thu và ví doanh nghiệp.",
    baseRole: "USER",
    roleLabel: "Admin Thương mại",
    permissions: ["OVERVIEW_VIEW", "MONETIZATION"],
  },
  {
    id: "AUDIT_VIEWER",
    label: "Admin Phân tích & Kiểm toán (Chỉ xem)",
    description:
      "Xem tổng quan biểu đồ tăng trưởng, chỉ số hệ thống và nhật ký thao tác quản trị.",
    baseRole: "USER",
    roleLabel: "Phân tích & Kiểm toán",
    permissions: ["OVERVIEW_VIEW", "AUDIT_VIEW"],
  },
  {
    id: "MEMBER",
    label: "Thành viên thường (Gỡ quyền)",
    description:
      "Thu hồi toàn bộ quyền truy cập cổng Quản trị, trở về thành viên bình thường.",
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
  // Backward-compatibility: legacy grants containing CONTENT_MANAGE or EDU_MANAGE
  // keep access to their split counterparts unless explicitly configured via v4 presets.
  return [...seen];
}

function rootAdminUsernameSet(): Set<string> {
  const raw = String(process.env.ROOT_ADMIN_USERNAMES || "lifehmb2710");
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Determines whether a user is an untouchable Root Admin ("Admin Nguồn").
 * Root Admins hold ALL permissions unconditionally and cannot be suspended or demoted by sub-admins.
 */
export function isRootAdmin(user: Row | null | undefined): boolean {
  if (!user) return false;
  const flag = user.isRootAdmin ?? user.is_root_admin;
  if (flag === true || flag === 1 || flag === "1") return true;
  const username = String(user.username || "").trim().toLowerCase();
  if (
    username &&
    String(user.role || "").toUpperCase() === "ADMIN" &&
    rootAdminUsernameSet().has(username)
  ) {
    return true;
  }
  // Legacy bootstrap compatibility: existing ADMIN accounts with NULL admin_permissions
  // before migration 017 runs are treated as Root Admin.
  const rawPerms =
    user.adminPermissions !== undefined
      ? user.adminPermissions
      : user.admin_permissions;
  if (
    String(user.role || "").toUpperCase() === "ADMIN" &&
    (rawPerms === null || rawPerms === undefined)
  ) {
    return true;
  }
  return false;
}

/**
 * Resolves effective admin permissions for a user row.
 */
export function resolveUserPermissions(
  user: Row | null | undefined,
): AdminPermissionCode[] {
  if (!user) return [];
  if (isRootAdmin(user)) {
    return [...ALL_ADMIN_PERMISSION_CODES];
  }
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
  if (
    normalized.length === 0 &&
    String(user.role || "").toUpperCase() === "ADMIN"
  ) {
    return ["OVERVIEW_VIEW"];
  }
  return normalized;
}

export function isSuperAdmin(user: Row | null | undefined): boolean {
  if (!user) return false;
  if (isRootAdmin(user)) return true;
  const perms = resolveUserPermissions(user);
  return (
    String(user.role || "").toUpperCase() === "ADMIN" &&
    perms.includes("ROLE_GRANT") &&
    perms.length >= ALL_ADMIN_PERMISSION_CODES.length - 1
  );
}

export function hasAdminPermission(
  user: Row | null | undefined,
  perm: AdminPermissionCode,
): boolean {
  if (!user) return false;
  if (isRootAdmin(user)) return true;
  return resolveUserPermissions(user).includes(perm);
}

export function hasAnyAdminPermission(
  user: Row | null | undefined,
  perms?: AdminPermissionCode[],
): boolean {
  if (!user) return false;
  if (isRootAdmin(user)) return true;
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
  if (isRootAdmin(user)) return effective;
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

export function requireRootAdmin(user: Row | null | undefined): void {
  if (!isRootAdmin(user)) {
    throw new ForbiddenException(
      "Chức năng này chỉ dành riêng cho Admin Nguồn (Root Admin).",
    );
  }
}

/**
 * Guards every user suspension, verification or role mutation against privilege escalation
 * and protects Root Admins from being altered or locked out by sub-admins.
 */
export function assertCanModifyAdminTarget(
  actorUser: Row,
  targetUser: Row,
  options?: {
    changingRoleOrPerms?: boolean;
    requestedPerms?: AdminPermissionCode[];
    requestedRole?: string;
  },
): void {
  const actorIsRoot = isRootAdmin(actorUser);
  const targetIsRoot = isRootAdmin(targetUser);

  if (targetIsRoot && String(actorUser.id) !== String(targetUser.id)) {
    throw new ForbiddenException(
      "Không thể khóa, chỉnh sửa hoặc thay đổi quyền của tài khoản Admin Nguồn.",
    );
  }

  const targetHasAnyAdmin =
    String(targetUser.role || "").toUpperCase() === "ADMIN" ||
    resolveUserPermissions(targetUser).length > 0;
  if (
    targetHasAnyAdmin &&
    !actorIsRoot &&
    String(actorUser.id) !== String(targetUser.id)
  ) {
    throw new ForbiddenException(
      "Chỉ Admin Nguồn mới được phép chỉnh sửa hoặc khóa tài khoản quản trị khác.",
    );
  }

  if (options?.changingRoleOrPerms) {
    if (!actorIsRoot) {
      throw new ForbiddenException(
        "Chỉ Admin Nguồn mới có quyền phân bổ hoặc thay đổi phân quyền quản trị.",
      );
    }
    if (
      options.requestedRole &&
      options.requestedRole.toUpperCase() === "ADMIN" &&
      !actorIsRoot
    ) {
      throw new ForbiddenException("Chỉ Admin Nguồn mới có thể gán vai trò ADMIN.");
    }
    if (options.requestedPerms?.some((p) => ROOT_ONLY_PERMISSIONS.has(p)) && !actorIsRoot) {
      throw new ForbiddenException(
        "Không thể cấp nhóm quyền đặc biệt của Admin Nguồn.",
      );
    }
  }
}

export function describeUserRoleBadge(user: Row): string {
  if (isRootAdmin(user)) return "Admin Nguồn";
  const perms = resolveUserPermissions(user);
  const customLabel = String(user.roleLabel || user.role_label || "").trim();
  if (customLabel) return customLabel;
  if (isSuperAdmin(user)) return "Quản trị viên cấp cao";
  if (perms.length > 0) return `Admin Điều hành (${perms.length} quyền)`;
  if (user.role === "RECRUITER") return "Nhà tuyển dụng";
  if (user.role === "CANDIDATE") return "Ứng viên";
  return "Thành viên";
}
