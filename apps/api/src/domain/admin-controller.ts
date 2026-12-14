import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, type Request } from "./access.js";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PRESETS,
  ALL_ADMIN_PERMISSION_CODES,
  hasAnyAdminPermission,
  isSuperAdmin,
  normalizeAdminPermissions,
  requireAdminPermission,
  resolveUserPermissions,
  type AdminPermissionCode,
} from "./rbac.js";
import {
  evaluateContentSafety,
  getSafetyFilterConfig,
  saveSafetyFilterConfig,
  type SafetyScope,
} from "./content-safety.js";
import {
  getOrgRegistrationPolicy,
  saveOrgRegistrationPolicy,
} from "./org-rbac.js";
import {
  getAdminCvAndStarAnalytics,
  getUserActivityCountsMap,
  resolveEffectiveStarTier,
  resolveEffectiveVerificationStatus,
  saveStarTierConfig,
  syncAllAutoStarTiers,
  syncUserStarTier,
} from "./user-tiers.js";
import { getAiCacheStats, purgeAiCache } from "./ai-cache.js";

const validId = (id: string) => {
  if (!/^[a-f0-9-]{36}$/i.test(id))
    throw new BadRequestException("Mã không hợp lệ.");
  return id;
};

@Controller("api/v1/admin")
export class AdminController {
  constructor(@Inject(Database) private readonly db: Database) {}
  private async admin(
    request: Request,
    mutation = false,
    required?: AdminPermissionCode | AdminPermissionCode[],
  ) {
    const user = await actor(this.db, request, mutation);
    if (required) {
      requireAdminPermission(user, required);
    } else if (!hasAnyAdminPermission(user)) {
      requireAdminPermission(user, "OVERVIEW_VIEW");
    }
    return user;
  }
  private async audit(
    db: Database,
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
  ) {
    await db.run(
      "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
      [randomUUID(), actorId, action, targetType, targetId],
    );
  }

  @Get("overview") async overview(@Req() request: Request) {
    await this.admin(request);
    const count = async (table: string, where = "1") =>
      Number(
        (await this.db.one(`SELECT COUNT(*) AS total FROM ${table} WHERE ${where}`))
          ?.total || 0,
      );
    const [
      users,
      suspended,
      posts,
      jobs,
      companies,
      applications,
      reports,
      recoveries,
      activeCampaigns,
      knowledgeChunks,
      walletStats,
    ] = await Promise.all([
      count("users", "deleted_at IS NULL"),
      count("users", "suspended_at IS NOT NULL"),
      count("posts", "deleted_at IS NULL"),
      count("jobs", "status='ACTIVE'"),
      count("companies"),
      count("applications"),
      count("moderation_reports", "status='PENDING'"),
      count("password_recovery_requests", "status='PENDING'"),
      count("ad_campaigns", "status='ACTIVE'"),
      count("company_knowledge_chunks"),
      this.db.one(
        "SELECT COALESCE(SUM(total_deposited_vnd),0) AS totalDepositedVnd, COALESCE(SUM(total_spent_vnd),0) AS totalAdRevenueVnd FROM company_wallets",
      ),
    ]);
    return {
      users,
      suspended,
      posts,
      jobs,
      companies,
      applications,
      reports,
      recoveries,
      activeCampaigns,
      knowledgeChunks,
      totalDepositedVnd: Number(walletStats?.totalDepositedVnd || 0),
      totalAdRevenueVnd: Number(walletStats?.totalAdRevenueVnd || 0),
    };
  }

  @Get("rbac/catalog") async rbacCatalog(@Req() request: Request) {
    const user = await this.admin(request);
    return {
      permissions: ADMIN_PERMISSIONS,
      presets: ADMIN_ROLE_PRESETS,
      myPermissions: resolveUserPermissions(user),
      isSuperAdmin: isSuperAdmin(user),
      myUserId: user.id,
    };
  }

  @Get("users") async users(
    @Req() request: Request,
    @Query("q") q = "",
  ) {
    await this.admin(request, false, ["USER_MANAGE", "ROLE_GRANT"]);
    const term = q.trim();
    const baseSelect = `
      SELECT u.id, u.email, u.username, u.role,
             u.admin_permissions AS adminPermissions, u.role_label AS roleLabel,
             u.is_verified AS isVerified, u.verification_status AS verificationStatus,
             u.star_tier AS starTier, u.star_tier_mode AS starTierMode,
             u.can_create_company AS canCreateCompany,
             u.suspended_at AS suspendedAt, u.created_at AS createdAt,
             p.full_name AS fullName, p.headline,
             us.plan_code AS planCode
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id=u.id
      LEFT JOIN user_subscriptions us ON us.user_id=u.id AND us.status='ACTIVE' AND (us.expires_at IS NULL OR us.expires_at > UTC_TIMESTAMP(3))`;
    const rows = term
      ? await this.db.all(
          `${baseSelect}
           WHERE u.deleted_at IS NULL AND (u.email LIKE ? OR u.username LIKE ? OR p.full_name LIKE ? OR p.headline LIKE ? OR u.role_label LIKE ?)
           ORDER BY u.created_at DESC LIMIT 120`,
          (() => {
            const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
            return [like, like, like, like, like];
          })(),
        )
      : await this.db.all(
          `${baseSelect} WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT 120`,
        );

    const ids = rows.map((r) => String(r.id));
    const countsMap = await getUserActivityCountsMap(this.db, ids);

    return rows.map((row) => {
      const c = countsMap.get(String(row.id)) || {
        totalCvCount: 0,
        distinctJobCvCount: 0,
        interviewCount: 0,
        offerOrHiredCount: 0,
      };
      const verificationStatus = resolveEffectiveVerificationStatus(row);
      return {
        ...row,
        isVerified: verificationStatus === "FULL_VERIFIED",
        verificationStatus,
        starTier: resolveEffectiveStarTier(row),
        starTierMode: String(row.starTierMode || "AUTO").toUpperCase(),
        canCreateCompany: Boolean(row.canCreateCompany) || row.role === "ADMIN",
        planCode: row.planCode || "FREE",
        cvCount: c.distinctJobCvCount,
        totalCvCount: c.totalCvCount,
        interviewCount: c.interviewCount,
        adminPermissions: resolveUserPermissions(row),
        isSuperAdmin: isSuperAdmin(row),
      };
    });
  }

  @Patch("users/:id/profile-meta")
  async updateUserProfileMeta(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, ["USER_MANAGE", "ROLE_GRANT"]);
    validId(id);

    const existing = await this.db.one(
      "SELECT id, role, is_verified AS isVerified, verification_status AS verificationStatus, star_tier AS starTier, star_tier_mode AS starTierMode, role_label AS roleLabel, can_create_company AS canCreateCompany FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    if (!existing) throw new BadRequestException("Không tìm thấy tài khoản.");

    let nextVerStatus = resolveEffectiveVerificationStatus(existing);
    if (input.verificationStatus !== undefined) {
      const raw = String(input.verificationStatus).toUpperCase();
      if (!["UNVERIFIED", "EMAIL_VERIFIED", "FULL_VERIFIED"].includes(raw)) {
        throw new BadRequestException("Trạng thái xác minh không hợp lệ.");
      }
      nextVerStatus = raw as typeof nextVerStatus;
    }

    let nextStarMode = String(existing.starTierMode || "AUTO").toUpperCase();
    if (input.starTierMode !== undefined) {
      const raw = String(input.starTierMode).toUpperCase();
      if (!["AUTO", "MANUAL"].includes(raw)) {
        throw new BadRequestException("Chế độ tính hạng sao không hợp lệ.");
      }
      nextStarMode = raw;
    }

    let nextStarTier = resolveEffectiveStarTier(existing);
    if (input.starTier !== undefined) {
      const raw = String(input.starTier).toUpperCase();
      if (!["NONE", "GOLD", "BLUE", "GREEN"].includes(raw)) {
        throw new BadRequestException("Hạng ngôi sao không hợp lệ.");
      }
      nextStarTier = raw as typeof nextStarTier;
    }
    if (nextVerStatus !== "FULL_VERIFIED" && nextStarMode === "AUTO") {
      nextStarTier = "NONE";
    } else if (nextVerStatus === "FULL_VERIFIED" && nextStarTier === "NONE" && nextStarMode === "AUTO") {
      nextStarTier = "GOLD";
    }

    const nextRoleLabel =
      input.roleLabel !== undefined
        ? String(input.roleLabel || "").replace(/\s+/g, " ").trim().slice(0, 80) || null
        : existing.roleLabel || null;
    const nextCanCreateCompany =
      input.canCreateCompany !== undefined
        ? Boolean(input.canCreateCompany)
        : Boolean(existing.canCreateCompany);

    await this.db.transaction(async (db) => {
      await db.run(
        `UPDATE users
         SET is_verified=?, verification_status=?, star_tier=?, star_tier_mode=?, role_label=?, can_create_company=?
         WHERE id=?`,
        [
          nextVerStatus === "FULL_VERIFIED" ? 1 : 0,
          nextVerStatus,
          nextStarTier,
          nextStarMode,
          nextRoleLabel,
          nextCanCreateCompany ? 1 : 0,
          id,
        ],
      );

      if (input.headline !== undefined) {
        const cleanHeadline = String(input.headline || "").replace(/\s+/g, " ").trim().slice(0, 180);
        const prof = await db.one("SELECT user_id FROM user_profiles WHERE user_id=? LIMIT 1", [id]);
        if (prof) {
          await db.run("UPDATE user_profiles SET headline=? WHERE user_id=?", [
            cleanHeadline || null,
            id,
          ]);
        }
      }

      await this.audit(db, admin.id, "USER_META_VERIFICATION_UPDATE", "USER", id);
    });

    // If set to AUTO + FULL_VERIFIED, immediately compute exact activity tier
    let finalTier = nextStarTier;
    if (nextStarMode === "AUTO") {
      const synced = await syncUserStarTier(this.db, id, false);
      if (synced) finalTier = synced;
    }

    return {
      ok: true,
      id,
      verificationStatus: nextVerStatus,
      isVerified: nextVerStatus === "FULL_VERIFIED",
      starTier: finalTier,
      starTierMode: nextStarMode,
      roleLabel: nextRoleLabel,
      canCreateCompany: nextCanCreateCompany,
    };
  }

  @Get("star-tiers/analytics")
  async starTierAnalytics(
    @Req() request: Request,
    @Query("days") days = "14",
  ) {
    await this.admin(request, false, ["USER_MANAGE", "OVERVIEW_VIEW"]);
    return getAdminCvAndStarAnalytics(this.db, Number(days) || 14);
  }

  @Put("star-tiers/config")
  async updateStarTierConfig(@Req() request: Request, @Body() input: Row) {
    const admin = await this.admin(request, true, "USER_MANAGE");
    const nextConfig = await saveStarTierConfig(this.db, input, admin.id);
    const syncRes =
      input.syncNow !== false
        ? await syncAllAutoStarTiers(this.db)
        : { updatedCount: 0, totalChecked: 0 };
    await this.audit(this.db, admin.id, "STAR_TIER_CONFIG_UPDATE", "SYSTEM", "star-tiers");
    return { ok: true, config: nextConfig, ...syncRes };
  }

  @Post("star-tiers/sync")
  async syncStarTiers(@Req() request: Request) {
    const admin = await this.admin(request, true, "USER_MANAGE");
    const res = await syncAllAutoStarTiers(this.db);
    await this.audit(this.db, admin.id, "STAR_TIER_SYNC_ALL", "SYSTEM", "star-tiers");
    return { ok: true, ...res };
  }

  @Put("users/:id/permissions") async setUserPermissions(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "ROLE_GRANT");
    validId(id);

    const rawRole = String(input.role || "").trim().toUpperCase();
    const allowedRoles = ["USER", "CANDIDATE", "RECRUITER", "ADMIN"];
    if (!allowedRoles.includes(rawRole)) {
      throw new BadRequestException("Vai trò cơ bản không hợp lệ.");
    }

    const rawLabel =
      typeof input.roleLabel === "string"
        ? input.roleLabel.replace(/\s+/g, " ").trim().slice(0, 80)
        : "";
    const normalizedPerms = normalizeAdminPermissions(input.permissions);

    // Non-SuperAdmin with ROLE_GRANT cannot grant permissions they don't hold themselves
    const actorPerms = resolveUserPermissions(admin);
    if (!isSuperAdmin(admin)) {
      const forbiddenGrant = normalizedPerms.find((p) => !actorPerms.includes(p));
      if (forbiddenGrant || rawRole === "ADMIN") {
        throw new BadRequestException(
          "Bạn chỉ có thể phân bổ những quyền mà tài khoản của bạn đang sở hữu.",
        );
      }
    }

    // If promoting to full ADMIN with all permissions or explicit permissions, ensure at least OVERVIEW_VIEW
    const finalPerms =
      rawRole === "ADMIN" && normalizedPerms.length === 0
        ? [...ALL_ADMIN_PERMISSION_CODES]
        : normalizedPerms;

    if (id === admin.id && !finalPerms.includes("ROLE_GRANT")) {
      throw new BadRequestException(
        "Bạn không thể tự thu hồi quyền Phân quyền quản trị của chính mình.",
      );
    }

    return this.db.transaction(async (db) => {
      const target = await db.one(
        "SELECT id, role, admin_permissions AS adminPermissions FROM users WHERE id=? AND deleted_at IS NULL FOR UPDATE",
        [id],
      );
      if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");

      const targetWasSuper = isSuperAdmin(target);
      const targetPerms = resolveUserPermissions(target);

      // Non-SuperAdmin with ROLE_GRANT cannot demote/modify Super Admins or any admin holding permissions they do not possess
      if (!isSuperAdmin(admin)) {
        if (targetWasSuper || String(target.role || "").toUpperCase() === "ADMIN") {
          throw new ForbiddenException(
            "Chỉ Quản trị viên toàn quyền (Super Admin) mới có thể thay đổi quyền của Quản trị viên cấp cao.",
          );
        }
        if (targetPerms.some((p) => !actorPerms.includes(p))) {
          throw new ForbiddenException(
            "Bạn không thể chỉnh sửa tài khoản đang giữ những quyền cao hơn quyền của chính mình.",
          );
        }
      }

      const nextWillBeSuper =
        rawRole === "ADMIN" &&
        finalPerms.includes("ROLE_GRANT") &&
        finalPerms.length >= ALL_ADMIN_PERMISSION_CODES.length;

      if (targetWasSuper && !nextWillBeSuper) {
        const allAdmins = await db.all(
          "SELECT id, role, admin_permissions AS adminPermissions FROM users WHERE role='ADMIN' AND deleted_at IS NULL AND suspended_at IS NULL",
        );
        const remainingSupers = allAdmins.filter(
          (row) => row.id !== id && isSuperAdmin(row),
        );
        if (remainingSupers.length === 0) {
          throw new BadRequestException(
            "Hệ thống phải giữ tối thiểu 1 Quản trị viên toàn quyền (Super Admin).",
          );
        }
      }

      const storedPermsJson =
        finalPerms.length > 0 ? JSON.stringify(finalPerms) : JSON.stringify([]);
      await db.run(
        "UPDATE users SET role=?, admin_permissions=?, role_label=? WHERE id=?",
        [rawRole, storedPermsJson, rawLabel || null, id],
      );

      await this.audit(db, admin.id, "ROLE_PERMISSIONS_UPDATE", "USER", id);
      return {
        ok: true,
        id,
        role: rawRole,
        roleLabel: rawLabel || null,
        adminPermissions: finalPerms,
        isSuperAdmin: nextWillBeSuper,
      };
    });
  }

  @Patch("users/:id") async setUser(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "USER_MANAGE");
    validId(id);
    if (!["SUSPEND", "RESTORE", "VERIFY", "UNVERIFY"].includes(input.action))
      throw new BadRequestException("Hành động không hợp lệ.");
    if (id === admin.id && input.action === "SUSPEND")
      throw new BadRequestException("Không thể khóa tài khoản của chính bạn.");
    return this.db.transaction(async (db) => {
      const target = await db.one(
        "SELECT id, role, admin_permissions AS adminPermissions FROM users WHERE id=? AND deleted_at IS NULL FOR UPDATE",
        [id],
      );
      if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");
      if (input.action === "SUSPEND") {
        if (
          target.role === "ADMIN" ||
          isSuperAdmin(target) ||
          (!isSuperAdmin(admin) && hasAnyAdminPermission(target))
        ) {
          throw new ForbiddenException("Không thể khóa tài khoản quản trị khác.");
        }
      }
      if (["SUSPEND", "RESTORE"].includes(input.action)) {
        await db.run("UPDATE users SET suspended_at=? WHERE id=?", [
          input.action === "SUSPEND" ? new Date() : null,
          id,
        ]);
        if (input.action === "SUSPEND")
          await db.run(
            "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL",
            [id],
          );
      } else {
        const nextVerified = input.action === "VERIFY";
        await db.run(
          "UPDATE users SET is_verified=?, verification_status=?, star_tier=CASE WHEN ? = 1 AND star_tier='NONE' THEN 'GOLD' WHEN ? = 0 THEN 'NONE' ELSE star_tier END WHERE id=?",
          [
            nextVerified ? 1 : 0,
            nextVerified ? "FULL_VERIFIED" : "UNVERIFIED",
            nextVerified ? 1 : 0,
            nextVerified ? 1 : 0,
            id,
          ],
        );
      }
      await this.audit(db, admin.id, input.action, "USER", id);
      return { ok: true };
    });
  }

  @Get("posts") async posts(@Req() request: Request) {
    await this.admin(request, false, ["CONTENT_MANAGE", "MODERATION_REPORTS"]);
    return this.db.all(
      `SELECT p.id, p.content, p.visibility, p.is_sponsored AS isSponsored, p.like_count AS likeCount, p.comment_count AS commentCount, p.created_at AS createdAt, p.deleted_at AS deletedAt,
              u.email AS authorEmail, u.username AS authorHandle, up.full_name AS authorName,
              (SELECT COUNT(*) FROM moderation_reports mr WHERE mr.target_type='POST' AND mr.target_id=p.id AND mr.status='PENDING') AS pendingReportCount,
              (SELECT COUNT(*) FROM moderation_reports mr2 WHERE mr2.target_type='POST' AND mr2.target_id=p.id) AS totalReportCount
       FROM posts p
       JOIN users u ON u.id=p.author_id
       LEFT JOIN user_profiles up ON up.user_id=u.id
       ORDER BY p.created_at DESC LIMIT 120`,
    );
  }

  @Patch("posts/:id") async setPost(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, ["CONTENT_MANAGE", "MODERATION_REPORTS"]);
    validId(id);
    if (!["HIDE", "RESTORE"].includes(input.action))
      throw new BadRequestException("Hành động không hợp lệ.");
    return this.db.transaction(async (db) => {
      const target = await db.one("SELECT id FROM posts WHERE id=? FOR UPDATE", [
        id,
      ]);
      if (!target) throw new BadRequestException("Không tìm thấy bài đăng.");
      await db.run("UPDATE posts SET deleted_at=? WHERE id=?", [
        input.action === "HIDE" ? new Date() : null,
        id,
      ]);
      await this.audit(db, admin.id, input.action, "POST", id);
      return { ok: true };
    });
  }

  @Get("jobs") async jobs(@Req() request: Request) {
    await this.admin(request, false, "CONTENT_MANAGE");
    return this.db.all(
      "SELECT j.id,j.title,j.status,j.location,j.published_at AS publishedAt,c.name AS companyName FROM jobs j JOIN companies c ON c.id=j.company_id ORDER BY j.published_at DESC LIMIT 120",
    );
  }

  @Patch("jobs/:id") async setJob(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "CONTENT_MANAGE");
    validId(id);
    if (!["CLOSE", "REOPEN"].includes(input.action))
      throw new BadRequestException("Hành động không hợp lệ.");
    return this.db.transaction(async (db) => {
      const target = await db.one("SELECT id FROM jobs WHERE id=? FOR UPDATE", [
        id,
      ]);
      if (!target) throw new BadRequestException("Không tìm thấy việc làm.");
      await db.run("UPDATE jobs SET status=? WHERE id=?", [
        input.action === "CLOSE" ? "CLOSED" : "ACTIVE",
        id,
      ]);
      await this.audit(db, admin.id, input.action, "JOB", id);
      return { ok: true };
    });
  }

  @Get("companies") async companies(@Req() request: Request) {
    await this.admin(request, false, ["CONTENT_MANAGE", "EDU_MANAGE"]);
    return this.db.all(
      `SELECT c.id, c.name, c.industry, c.org_type AS orgType, c.website,
              c.is_verified AS isVerified, c.approval_status AS approvalStatus,
              c.tax_code AS taxCode, c.business_email AS businessEmail,
              c.rejection_reason AS rejectionReason,
              cw.plan_tier AS planTier,
              (SELECT u.email FROM company_members om JOIN users u ON u.id=om.user_id WHERE om.company_id=c.id AND om.role='OWNER' LIMIT 1) AS ownerEmail,
              COUNT(DISTINCT j.id) AS jobCount,
              COUNT(DISTINCT cm.user_id) AS memberCount,
              COUNT(DISTINCT kc.id) AS knowledgeCount
       FROM companies c
       LEFT JOIN company_wallets cw ON cw.company_id=c.id
       LEFT JOIN jobs j ON j.company_id=c.id
       LEFT JOIN company_members cm ON cm.company_id=c.id
       LEFT JOIN company_knowledge_chunks kc ON kc.company_id=c.id
       GROUP BY c.id, c.name, c.industry, c.org_type, c.website, c.is_verified, c.approval_status, c.tax_code, c.business_email, c.rejection_reason, cw.plan_tier
       ORDER BY FIELD(c.approval_status,'PENDING_APPROVAL','APPROVED','REJECTED'), c.is_verified DESC, c.name ASC LIMIT 120`,
    );
  }

  @Get("companies/policy")
  async getOrgPolicy(@Req() request: Request) {
    await this.admin(request, false, ["CONTENT_MANAGE", "ROLE_GRANT"]);
    return getOrgRegistrationPolicy(this.db);
  }

  @Put("companies/policy")
  async setOrgPolicy(@Req() request: Request, @Body() input: Row) {
    const admin = await this.admin(request, true, ["CONTENT_MANAGE", "ROLE_GRANT"]);
    const next = await saveOrgRegistrationPolicy(this.db, input, admin.id);
    await this.audit(this.db, admin.id, "ORG_POLICY_UPDATE", "SYSTEM", "org-policy");
    return next;
  }

  @Patch("companies/:id") async setCompany(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "CONTENT_MANAGE");
    validId(id);
    const action = String(input.action || "").toUpperCase();
    if (!["VERIFY", "UNVERIFY", "APPROVE_ORG", "REJECT_ORG"].includes(action)) {
      throw new BadRequestException("Hành động không hợp lệ.");
    }
    return this.db.transaction(async (db) => {
      const comp = await db.one("SELECT id, name FROM companies WHERE id=? LIMIT 1", [id]);
      if (!comp) throw new BadRequestException("Không tìm thấy tổ chức.");

      if (action === "VERIFY" || action === "UNVERIFY") {
        await db.run("UPDATE companies SET is_verified=? WHERE id=?", [
          action === "VERIFY" ? 1 : 0,
          id,
        ]);
      } else if (action === "APPROVE_ORG") {
        await db.run(
          "UPDATE companies SET approval_status='APPROVED', rejection_reason=NULL, approved_by=?, approved_at=UTC_TIMESTAMP(3) WHERE id=?",
          [admin.id, id],
        );
        const owner = await db.one(
          "SELECT user_id AS userId FROM company_members WHERE company_id=? AND role='OWNER' LIMIT 1",
          [id],
        );
        if (owner?.userId) {
          await db
            .write("notifications", {
              userId: owner.userId,
              type: "ORG_APPROVED",
              title: `Tổ chức "${comp.name}" đã được phê duyệt`,
              body: "Hồ sơ đăng ký tổ chức của bạn đã được duyệt. Bạn đã có thể đăng tin tuyển dụng, mời đội ngũ và chạy quảng cáo.",
              data: { companyId: id, url: "/workspace" },
            })
            .catch(() => {});
        }
      } else if (action === "REJECT_ORG") {
        const reason =
          typeof input.reason === "string" && input.reason.trim()
            ? input.reason.trim().slice(0, 380)
            : "Thông tin đăng ký tổ chức chưa đầy đủ hoặc cần bổ sung xác thực.";
        await db.run(
          "UPDATE companies SET approval_status='REJECTED', rejection_reason=?, approved_by=?, approved_at=UTC_TIMESTAMP(3) WHERE id=?",
          [reason, admin.id, id],
        );
        const owner = await db.one(
          "SELECT user_id AS userId FROM company_members WHERE company_id=? AND role='OWNER' LIMIT 1",
          [id],
        );
        if (owner?.userId) {
          await db
            .write("notifications", {
              userId: owner.userId,
              type: "ORG_REJECTED",
              title: `Yêu cầu đăng ký tổ chức "${comp.name}" chưa được duyệt`,
              body: `Lý do: ${reason}`,
              data: { companyId: id, url: "/workspace" },
            })
            .catch(() => {});
        }
      }
      await this.audit(db, admin.id, action, "COMPANY", id);
      return { ok: true };
    });
  }

  @Get("monetization") async monetization(@Req() request: Request) {
    await this.admin(request, false, "MONETIZATION");
    const [rawCampaigns, transactions, wallets, dailyRows] = await Promise.all([
      this.db.all(
        `SELECT ac.id, ac.name, ac.kind, ac.status, ac.delivery_mode AS deliveryMode,
                ac.manual_hot_score AS manualHotScore, ac.pinned_priority AS pinnedPriority,
                ac.target_reach_users AS targetReachUsers, ac.start_at AS startAt, ac.end_at AS endAt,
                ac.bid_cpc_vnd AS bidCpcVnd, ac.daily_budget_vnd AS dailyBudgetVnd,
                ac.total_budget_vnd AS totalBudgetVnd, ac.spent_total_vnd AS spentTotalVnd,
                ac.impressions, ac.clicks, ac.conversions_count AS conversionsCount,
                ac.conversion_value_vnd AS conversionValueVnd, ac.created_at AS createdAt,
                c.name AS companyName
         FROM ad_campaigns ac JOIN companies c ON c.id=ac.company_id
         ORDER BY ac.pinned_priority DESC, ac.manual_hot_score DESC, ac.created_at DESC LIMIT 100`,
      ),
      this.db.all(
        `SELECT wt.id, wt.kind, wt.amount_vnd AS amountVnd, wt.balance_after_vnd AS balanceAfterVnd,
                wt.reference_code AS referenceCode, wt.note, wt.created_at AS createdAt,
                c.name AS companyName, u.email AS actorEmail
         FROM wallet_transactions wt
         JOIN companies c ON c.id=wt.company_id
         LEFT JOIN users u ON u.id=wt.actor_id
         ORDER BY wt.created_at DESC LIMIT 100`,
      ),
      this.db.all(
        `SELECT cw.company_id AS companyId, c.name AS companyName, cw.balance_vnd AS balanceVnd,
                cw.total_deposited_vnd AS totalDepositedVnd, cw.total_spent_vnd AS totalSpentVnd,
                cw.plan_tier AS planTier, cw.cv_credits AS cvCredits
         FROM company_wallets cw JOIN companies c ON c.id=cw.company_id
         ORDER BY cw.total_spent_vnd DESC, cw.balance_vnd DESC LIMIT 100`,
      ),
      this.db
        .all(
          `SELECT DATE_FORMAT(stat_date, '%Y-%m-%d') AS statDate,
                  SUM(impressions) AS impressions,
                  SUM(clicks) AS clicks,
                  SUM(spend_vnd) AS spendVnd,
                  SUM(conversions) AS conversions
           FROM ad_campaign_daily_stats
           WHERE stat_date >= DATE_SUB(UTC_DATE(), INTERVAL 13 DAY)
           GROUP BY DATE_FORMAT(stat_date, '%Y-%m-%d')
           ORDER BY statDate ASC`,
        )
        .catch(() => []),
    ]);

    const campaigns = rawCampaigns.map((c) => {
      const impressions = Number(c.impressions || 0);
      const clicks = Number(c.clicks || 0);
      const spentTotalVnd = Number(c.spentTotalVnd || 0);
      const conversionsCount = Number(c.conversionsCount || 0);
      const conversionValueVnd = Number(c.conversionValueVnd || 1_500_000);
      const targetReachUsers =
        c.targetReachUsers != null ? Number(c.targetReachUsers) : null;
      const estimatedRevenueVnd = conversionsCount * conversionValueVnd;
      const ctrPct =
        impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
      const avgCpcVnd = clicks > 0 ? Math.round(spentTotalVnd / clicks) : 0;
      const cpaVnd =
        conversionsCount > 0 ? Math.round(spentTotalVnd / conversionsCount) : 0;
      const roiPct =
        spentTotalVnd > 0
          ? Math.round(((estimatedRevenueVnd - spentTotalVnd) / spentTotalVnd) * 1000) / 10
          : 0;
      const reachPct =
        targetReachUsers && targetReachUsers > 0
          ? Math.min(100, Math.round((impressions / targetReachUsers) * 100))
          : null;
      return {
        ...c,
        pinnedPriority: Boolean(c.pinnedPriority),
        manualHotScore: Number(c.manualHotScore || 0),
        deliveryMode: c.deliveryMode === "MANUAL_HOT" ? "MANUAL_HOT" : "ALGO",
        impressions,
        clicks,
        spentTotalVnd,
        conversionsCount,
        conversionValueVnd,
        targetReachUsers,
        estimatedRevenueVnd,
        ctrPct,
        avgCpcVnd,
        cpaVnd,
        roiPct,
        reachPct,
      };
    });

    const totalImpressions = campaigns.reduce((s, c) => s + c.impressions, 0);
    const totalClicks = campaigns.reduce((s, c) => s + c.clicks, 0);
    const totalSpentVnd = campaigns.reduce((s, c) => s + c.spentTotalVnd, 0);
    const totalConversions = campaigns.reduce((s, c) => s + c.conversionsCount, 0);
    const totalEstRev = campaigns.reduce((s, c) => s + c.estimatedRevenueVnd, 0);

    // Fill 14-day timeline cleanly
    const byDate = new Map<string, Row>();
    for (const d of dailyRows) byDate.set(String(d.statDate), d);
    const dailyStats = [];
    for (let i = 13; i >= 0; i--) {
      const iso = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      const hit = byDate.get(iso);
      dailyStats.push({
        date: iso,
        label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
        impressions: Number(hit?.impressions || 0),
        clicks: Number(hit?.clicks || 0),
        spendVnd: Number(hit?.spendVnd || 0),
        conversions: Number(hit?.conversions || 0),
      });
    }

    return {
      campaigns,
      transactions,
      wallets,
      dailyStats,
      roiSummary: {
        totalImpressions,
        totalClicks,
        totalSpentVnd,
        totalConversions,
        totalEstimatedRevenueVnd: totalEstRev,
        avgCtrPct:
          totalImpressions > 0
            ? Math.round((totalClicks / totalImpressions) * 10000) / 100
            : 0,
        avgCpcVnd: totalClicks > 0 ? Math.round(totalSpentVnd / totalClicks) : 0,
        avgCpaVnd:
          totalConversions > 0 ? Math.round(totalSpentVnd / totalConversions) : 0,
        overallRoiPct:
          totalSpentVnd > 0
            ? Math.round(((totalEstRev - totalSpentVnd) / totalSpentVnd) * 1000) / 10
            : 0,
      },
    };
  }

  @Patch("campaigns/:id") async moderateCampaign(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "MONETIZATION");
    validId(id);
    const action = String(input.action || "").toUpperCase();
    if (!["APPROVE", "PAUSE", "REJECT", "UPDATE_DELIVERY"].includes(action)) {
      throw new BadRequestException("Hành động duyệt quảng cáo không hợp lệ.");
    }

    if (action === "UPDATE_DELIVERY") {
      const deliveryMode =
        String(input.deliveryMode || "ALGO").toUpperCase() === "MANUAL_HOT"
          ? "MANUAL_HOT"
          : "ALGO";
      const manualHotScore = Math.max(
        0,
        Math.min(100, Math.round(Number(input.manualHotScore || 0))),
      );
      const pinnedPriority = Boolean(input.pinnedPriority);
      const targetReachUsers =
        input.targetReachUsers != null && Number(input.targetReachUsers) > 0
          ? Math.max(100, Math.min(5_000_000, Math.round(Number(input.targetReachUsers))))
          : null;
      const startAt =
        typeof input.startAt === "string" && input.startAt.trim() && !Number.isNaN(Date.parse(input.startAt))
          ? new Date(input.startAt).toISOString()
          : null;
      const endAt =
        typeof input.endAt === "string" && input.endAt.trim() && !Number.isNaN(Date.parse(input.endAt))
          ? new Date(input.endAt).toISOString()
          : null;
      const conversionValueVnd = Math.max(
        100_000,
        Math.min(100_000_000, Math.round(Number(input.conversionValueVnd || 1_500_000))),
      );

      return this.db.transaction(async (db) => {
        await db.run(
          `UPDATE ad_campaigns
           SET delivery_mode=?, manual_hot_score=?, pinned_priority=?, target_reach_users=?, start_at=?, end_at=?, conversion_value_vnd=?
           WHERE id=?`,
          [
            deliveryMode,
            manualHotScore,
            pinnedPriority ? 1 : 0,
            targetReachUsers,
            startAt,
            endAt,
            conversionValueVnd,
            id,
          ],
        );
        await this.audit(db, admin.id, "AD_MANUAL_HOT_UPDATE", "CAMPAIGN", id);
        return {
          ok: true,
          deliveryMode,
          manualHotScore,
          pinnedPriority,
          targetReachUsers,
          startAt,
          endAt,
          conversionValueVnd,
        };
      });
    }

    const statusMap: Record<string, string> = {
      APPROVE: "ACTIVE",
      PAUSE: "PAUSED",
      REJECT: "REJECTED",
    };
    return this.db.transaction(async (db) => {
      await db.run("UPDATE ad_campaigns SET status=? WHERE id=?", [
        statusMap[action],
        id,
      ]);
      await this.audit(db, admin.id, `AD_${action}`, "CAMPAIGN", id);
      return { ok: true };
    });
  }

  @Get("pipeline") async pipeline(@Req() request: Request) {
    await this.admin(request, false, "EDU_MANAGE");
    const [runs, chunks] = await Promise.all([
      this.db.all(
        `SELECT r.id, r.source_url AS sourceUrl, r.status, r.chunks_indexed AS chunksIndexed,
                r.matched_confidence AS matchedConfidence, r.created_at AS createdAt,
                c.name AS companyName
         FROM company_crawl_runs r LEFT JOIN companies c ON c.id=r.company_id
         ORDER BY r.created_at DESC LIMIT 60`,
      ),
      this.db.all(
        `SELECT kc.id, kc.topic, kc.title, kc.content, kc.source_url AS sourceUrl, kc.crawled_at AS crawledAt,
                c.name AS companyName
         FROM company_knowledge_chunks kc JOIN companies c ON c.id=kc.company_id
         ORDER BY kc.crawled_at DESC LIMIT 80`,
      ),
    ]);
    return { runs, chunks };
  }

  @Get("safety-config") async getSafetyConfig(@Req() request: Request) {
    await this.admin(request, false, "SAFETY_FILTER");
    return getSafetyFilterConfig(this.db);
  }

  @Put("safety-config") async updateSafetyConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await this.admin(request, true, "SAFETY_FILTER");
    const saved = await saveSafetyFilterConfig(this.db, input || {}, admin.id);
    await this.audit(this.db, admin.id, "SAFETY_CONFIG_UPDATE", "SYSTEM", admin.id);
    return saved;
  }

  @Post("safety-test") async testSafetyConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    await this.admin(request, true, "SAFETY_FILTER");
    const rawScope = String(input?.scope || "POST").toUpperCase();
    const allowedScopes: SafetyScope[] = [
      "FULL_NAME",
      "HANDLE",
      "POST",
      "COMMENT",
      "JOB",
      "COMPANY",
      "PROFILE",
      "MESSAGE",
    ];
    const scope: SafetyScope = allowedScopes.includes(rawScope as SafetyScope)
      ? (rawScope as SafetyScope)
      : "POST";
    const text = typeof input?.text === "string" ? input.text : "";
    if (!text.trim()) {
      throw new BadRequestException("Vui lòng nhập nội dung cần kiểm thử bộ lọc.");
    }
    const result = await evaluateContentSafety({
      scope,
      text,
      db: this.db,
      skipDuplicateCheck: true,
      forceSkipAi: input?.skipAi === true,
    });
    return { scope, ...result };
  }

  @Get("safety-events") async safetyEvents(
    @Req() request: Request,
    @Query("limit") rawLimit = "80",
  ) {
    await this.admin(request, false, "SAFETY_FILTER");
    const limit = Math.max(10, Math.min(200, Number(rawLimit) || 80));
    const [events, stats] = await Promise.all([
      this.db.all(
        `SELECT e.id, e.user_id AS userId, e.scope, e.action, e.tier, e.risk_score AS riskScore,
                e.categories, e.matched_rules AS matchedRules, e.reason, e.excerpt, e.target_id AS targetId,
                e.created_at AS createdAt, u.username AS userHandle, p.full_name AS userName
         FROM content_safety_events e
         LEFT JOIN users u ON u.id=e.user_id
         LEFT JOIN user_profiles p ON p.user_id=u.id
         ORDER BY e.created_at DESC LIMIT ${limit}`,
      ),
      this.db.one(
        `SELECT
           COUNT(*) AS totalEvents,
           SUM(CASE WHEN action='BLOCK' THEN 1 ELSE 0 END) AS blockedCount,
           SUM(CASE WHEN action IN ('FLAG','HOLD') THEN 1 ELSE 0 END) AS flaggedCount,
           SUM(CASE WHEN tier='TIER2' THEN 1 ELSE 0 END) AS aiTier2Count,
           SUM(CASE WHEN scope IN ('FULL_NAME','HANDLE') AND action='BLOCK' THEN 1 ELSE 0 END) AS invalidNameCount
         FROM content_safety_events
         WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY`,
      ),
    ]);
    return {
      events: events.map((e) => ({
        ...e,
        categories: typeof e.categories === "string" ? JSON.parse(e.categories) : e.categories || [],
        matchedRules: typeof e.matchedRules === "string" ? JSON.parse(e.matchedRules) : e.matchedRules || [],
      })),
      summary: {
        totalEvents: Number(stats?.totalEvents || 0),
        blockedCount: Number(stats?.blockedCount || 0),
        flaggedCount: Number(stats?.flaggedCount || 0),
        aiTier2Count: Number(stats?.aiTier2Count || 0),
        invalidNameCount: Number(stats?.invalidNameCount || 0),
      },
    };
  }

  @Get("ai-cache") async aiCacheStats(@Req() request: Request) {
    await this.admin(request, false, "AI_CONFIG");
    return getAiCacheStats(this.db);
  }

  @Post("ai-cache/purge") async purgeAiCacheEndpoint(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const adminUser = await this.admin(request, true, "AI_CONFIG");
    const mode = String(input.mode || "EXPIRED").toUpperCase() === "ALL" ? "ALL" : "EXPIRED";
    const result = await purgeAiCache(this.db, mode);
    await this.audit(this.db, adminUser.id, `AI_CACHE_PURGE_${mode}`, "AI_CACHE", mode);
    const stats = await getAiCacheStats(this.db);
    return { ...result, stats };
  }

  @Get("audit") async auditLog(@Req() request: Request) {
    await this.admin(request, false, "AUDIT_VIEW");
    return this.db.all(
      "SELECT a.id,a.action,a.target_type AS targetType,a.target_id AS targetId,a.created_at AS createdAt,u.email AS actorEmail,u.username AS actorHandle FROM admin_audit_log a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 150",
    );
  }
}
