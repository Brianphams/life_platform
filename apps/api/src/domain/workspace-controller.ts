import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { normalizeHandle } from "@talentflow/contracts";
import { Database, type Row } from "./database.js";
import {
  actor,
  companyAccess,
  companyRole,
  found,
  type Request,
} from "./access.js";
import {
  ALL_ORG_PERMISSION_CODES,
  normalizeOrgPermissions,
  ORG_PERMISSIONS,
  ORG_ROLE_PRESETS,
  requireOrgPermission,
  resolveOrgPermissions,
} from "./org-rbac.js";
import { hasAdminPermission } from "./rbac.js";
import { resolveEffectiveVerificationStatus } from "./user-tiers.js";
import { evaluateContentSafety, logSafetyEvent } from "./content-safety.js";
import { equal } from "./identity.js";
import { TtlCache } from "./ai-guardrails.js";
import { Recruitment } from "./recruitment.js";
import { extractCvTextNative } from "./cv-controller.js";
import { formatDotInt } from "./monetization.js";

const adClickDedupe = new TtlCache<number>(24 * 60 * 60 * 1000, 10_000);
const adUserHourlyClicks = new TtlCache<number>(60 * 60 * 1000, 5_000);

const hashToken = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");

function computeCampaignMetrics(c: Row) {
  const impressions = Number(c.impressions || 0);
  const clicks = Number(c.clicks || 0);
  const spentTotalVnd = Number(c.spentTotalVnd ?? c.spent_total_vnd ?? 0);
  const conversionsCount = Number(c.conversionsCount ?? c.conversions_count ?? 0);
  const conversionValueVnd = Number(
    c.conversionValueVnd ?? c.conversion_value_vnd ?? 1_500_000,
  );
  const targetReachUsers =
    c.targetReachUsers != null || c.target_reach_users != null
      ? Number(c.targetReachUsers ?? c.target_reach_users)
      : null;
  const ctrPct =
    impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
  const avgCpcVnd = clicks > 0 ? Math.round(spentTotalVnd / clicks) : 0;
  const cpaVnd =
    conversionsCount > 0 ? Math.round(spentTotalVnd / conversionsCount) : 0;
  const estimatedRevenueVnd = conversionsCount * conversionValueVnd;
  const roiPct =
    spentTotalVnd > 0
      ? Math.round(((estimatedRevenueVnd - spentTotalVnd) / spentTotalVnd) * 1000) /
        10
      : 0;
  const reachPct =
    targetReachUsers && targetReachUsers > 0
      ? Math.min(100, Math.round((impressions / targetReachUsers) * 100))
      : null;
  return {
    impressions,
    clicks,
    spentTotalVnd,
    conversionsCount,
    conversionValueVnd,
    targetReachUsers,
    ctrPct,
    avgCpcVnd,
    cpaVnd,
    estimatedRevenueVnd,
    roiPct,
    reachPct,
  };
}

@Controller("api/v1/workspace")
export class WorkspaceController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("org-rbac/catalog")
  async orgRbacCatalog(@Req() request: Request) {
    await actor(this.db, request);
    return {
      permissions: ORG_PERMISSIONS,
      presets: Object.entries(ORG_ROLE_PRESETS).map(([role, spec]) => ({
        role,
        ...spec,
      })),
    };
  }

  @Get("my-invitations") async myInvitations(@Req() request: Request) {
    const user = await actor(this.db, request);
    const emailVerified = resolveEffectiveVerificationStatus(user) !== "UNVERIFIED";
    if (emailVerified) {
      return this.db.all(
        `SELECT i.id, i.company_id AS companyId, c.name AS companyName, c.industry,
                i.role, i.department, i.expires_at AS expiresAt, i.created_at AS createdAt,
                p.full_name AS inviterName
         FROM company_invitations i
         JOIN companies c ON c.id = i.company_id
         LEFT JOIN user_profiles p ON p.user_id = i.inviter_id
         WHERE i.status = 'PENDING' AND i.expires_at > UTC_TIMESTAMP(3)
           AND (i.invitee_user_id = ? OR (i.invitee_user_id IS NULL AND LOWER(i.invitee_email) = LOWER(?)))
         ORDER BY i.created_at DESC`,
        [user.id, user.email],
      );
    }
    return this.db.all(
      `SELECT i.id, i.company_id AS companyId, c.name AS companyName, c.industry,
              i.role, i.department, i.expires_at AS expiresAt, i.created_at AS createdAt,
              p.full_name AS inviterName
       FROM company_invitations i
       JOIN companies c ON c.id = i.company_id
       LEFT JOIN user_profiles p ON p.user_id = i.inviter_id
       WHERE i.status = 'PENDING' AND i.expires_at > UTC_TIMESTAMP(3)
         AND i.invitee_user_id = ?
       ORDER BY i.created_at DESC`,
      [user.id],
    );
  }

  @Post("invitations/:id/respond") async respondInvitation(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const action = String(input.action || "ACCEPT").toUpperCase();
    if (!["ACCEPT", "DECLINE"].includes(action)) {
      throw new BadRequestException("Phản hồi lời mời không hợp lệ.");
    }
    const emailVerified = resolveEffectiveVerificationStatus(user) !== "UNVERIFIED";
    const suppliedToken =
      typeof input.token === "string" && input.token.trim().length >= 16
        ? input.token.trim()
        : "";
    return this.db.transaction(async (db) => {
      const invite = await found(db, "company_invitations", { id }, true);
      if (
        invite.status !== "PENDING" ||
        Date.parse(invite.expiresAt) <= Date.now()
      ) {
        throw new ConflictException("Lời mời không còn hiệu lực.");
      }
      const directUserMatch = Boolean(invite.inviteeUserId && invite.inviteeUserId === user.id);
      const emailOnlyMatch =
        !invite.inviteeUserId &&
        typeof invite.inviteeEmail === "string" &&
        invite.inviteeEmail.toLowerCase() === String(user.email || "").toLowerCase();
      const validInviteToken = Boolean(
        suppliedToken &&
          typeof invite.tokenHash === "string" &&
          invite.tokenHash.length === 64 &&
          equal(hashToken(suppliedToken), invite.tokenHash),
      );
      if (!directUserMatch) {
        if (!emailOnlyMatch) {
          throw new ForbiddenException("Lời mời này không dành cho tài khoản của bạn.");
        }
        if (!emailVerified && !validInviteToken) {
          throw new ForbiddenException(
            "Vui lòng xác minh địa chỉ email của tài khoản trước khi chấp nhận lời mời qua email.",
          );
        }
      }
      if (action === "DECLINE") {
        return db.write(
          "company_invitations",
          { status: "DECLINED" },
          { id },
        );
      }
      const existing = await db.record("company_members", {
        companyId: invite.companyId,
        userId: user.id,
      });
      if (!existing) {
        await db.write("company_members", {
          companyId: invite.companyId,
          userId: user.id,
          role: invite.role,
          department: invite.department || null,
        });
      }
      await db.write(
        "company_invitations",
        { status: "ACCEPTED", inviteeUserId: user.id },
        { id },
      );
      return { ok: true, companyId: invite.companyId, role: invite.role };
    });
  }

  @Get("companies/:companyId/overview") async companyWorkspaceOverview(
    @Req() request: Request,
    @Param("companyId") companyId: string,
  ) {
    const user = await actor(this.db, request);
    const membership = await companyAccess(this.db, user, companyId);
    const company = await found(this.db, "companies", { id: companyId });

    const [
      members,
      invitations,
      hrRows,
      overdueRow,
      appStatsRow,
      wallet,
      campaigns,
      adDailyRows,
      onboardings,
      companyCourses,
    ] = await Promise.all([
      this.db
        .all(
          `SELECT cm.user_id AS userId, cm.role, cm.department, cm.permissions, cm.joined_at AS joinedAt,
                  u.email, u.username, u.is_verified AS isVerified, u.star_tier AS starTier,
                  p.full_name AS fullName, p.headline, p.avatar_url AS avatarUrl
           FROM company_members cm
           JOIN users u ON u.id = cm.user_id
           LEFT JOIN user_profiles p ON p.user_id = u.id
           WHERE cm.company_id = ?
           ORDER BY FIELD(cm.role, 'OWNER', 'ADMIN', 'HR_MANAGER', 'RECRUITER', 'INTERVIEWER', 'TRAINER'), p.full_name`,
          [companyId],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT i.id, i.invitee_email AS inviteeEmail, i.invitee_user_id AS inviteeUserId,
                  i.role, i.department, i.status, i.expires_at AS expiresAt, i.created_at AS createdAt,
                  iu.username AS inviteeUsername, ip.full_name AS inviteeFullName,
                  invp.full_name AS inviterName
           FROM company_invitations i
           LEFT JOIN users iu ON iu.id = i.invitee_user_id
           LEFT JOIN user_profiles ip ON ip.user_id = i.invitee_user_id
           LEFT JOIN user_profiles invp ON invp.user_id = i.inviter_id
           WHERE i.company_id = ?
           ORDER BY FIELD(i.status, 'PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED'), i.created_at DESC
           LIMIT 60`,
          [companyId],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT cm.user_id AS hrId, cm.role, cm.department, u.username, p.full_name AS fullName,
                  COUNT(a.id) AS totalAssigned,
                  SUM(CASE WHEN a.first_contacted_at IS NOT NULL OR a.status IN ('HR_REVIEW','INTERVIEW','OFFER','HIRED','REJECTED') THEN 1 ELSE 0 END) AS contactedCount,
                  SUM(CASE WHEN a.status = 'INTERVIEW' OR a.interview_scheduled_at IS NOT NULL THEN 1 ELSE 0 END) AS interviewCount,
                  SUM(CASE WHEN a.status = 'OFFER' THEN 1 ELSE 0 END) AS offerCount,
                  SUM(CASE WHEN a.status = 'HIRED' THEN 1 ELSE 0 END) AS hiredCount,
                  SUM(CASE WHEN a.status IN ('APPLIED','AI_SCREENING') AND a.sla_due_at IS NOT NULL AND a.sla_due_at < UTC_TIMESTAMP(3) THEN 1 ELSE 0 END) AS overdueSlaCount,
                  AVG(CASE WHEN a.first_contacted_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, a.applied_at, a.first_contacted_at) ELSE NULL END) AS avgResponseHours
           FROM company_members cm
           JOIN users u ON u.id = cm.user_id
           LEFT JOIN user_profiles p ON p.user_id = u.id
           LEFT JOIN jobs j ON j.company_id = cm.company_id
           LEFT JOIN applications a ON a.job_id = j.id AND a.assigned_hr_id = cm.user_id
           WHERE cm.company_id = ? AND cm.role IN ('OWNER', 'ADMIN', 'HR_MANAGER', 'RECRUITER')
           GROUP BY cm.user_id, cm.role, cm.department, u.username, p.full_name`,
          [companyId],
        )
        .catch(() => []),
      this.db
        .one(
          `SELECT COUNT(*) AS overdueTotal
           FROM applications a JOIN jobs j ON j.id = a.job_id
           WHERE j.company_id = ? AND a.status IN ('APPLIED','AI_SCREENING')
             AND a.sla_due_at IS NOT NULL AND a.sla_due_at < UTC_TIMESTAMP(3)`,
          [companyId],
        )
        .catch(() => ({ overdueTotal: 0 })),
      this.db
        .one(
          `SELECT COUNT(*) AS totalApps,
                  SUM(CASE WHEN a.cv_file_id IS NOT NULL THEN 1 ELSE 0 END) AS withCvCount,
                  SUM(CASE WHEN a.status IN ('APPLIED','AI_SCREENING') THEN 1 ELSE 0 END) AS pendingReviewCount,
                  SUM(CASE WHEN a.status = 'INTERVIEW' THEN 1 ELSE 0 END) AS interviewCount
           FROM applications a JOIN jobs j ON j.id = a.job_id
           WHERE j.company_id = ? AND a.status <> 'WITHDRAWN'`,
          [companyId],
        )
        .catch(() => ({ totalApps: 0, withCvCount: 0, pendingReviewCount: 0, interviewCount: 0 })),
      this.db.record("company_wallets", { companyId }).catch(() => null),
      this.db
        .records(
          "ad_campaigns",
          "company_id=?",
          [companyId],
          "ORDER BY created_at DESC LIMIT 30",
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT DATE_FORMAT(s.stat_date, '%Y-%m-%d') AS statDate,
                  SUM(s.impressions) AS impressions,
                  SUM(s.clicks) AS clicks,
                  SUM(s.spend_vnd) AS spendVnd,
                  SUM(s.conversions) AS conversions
           FROM ad_campaign_daily_stats s
           JOIN ad_campaigns c ON c.id = s.campaign_id
           WHERE c.company_id = ? AND s.stat_date >= DATE_SUB(UTC_DATE(), INTERVAL 13 DAY)
           GROUP BY DATE_FORMAT(s.stat_date, '%Y-%m-%d')
           ORDER BY statDate ASC`,
          [companyId],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT o.id, o.user_id AS userId, o.job_title AS jobTitle, o.status, o.progress, o.start_date AS startDate,
                  o.checklist, o.milestones_30_60_90 AS milestones306090,
                  u.username, p.full_name AS fullName
           FROM employee_onboardings o
           JOIN users u ON u.id = o.user_id
           LEFT JOIN user_profiles p ON p.user_id = u.id
           WHERE o.company_id = ?
           ORDER BY o.created_at DESC LIMIT 50`,
          [companyId],
        )
        .catch(() => []),
      this.db
        .records(
          "learning_courses",
          "company_id=?",
          [companyId],
          "ORDER BY created_at DESC LIMIT 30",
        )
        .catch(() => []),
    ]);

    const parseJson = (v: unknown) => {
      if (typeof v === "string") {
        try {
          return JSON.parse(v);
        } catch {
          return [];
        }
      }
      return v || [];
    };

    const myPermissions = membership
      ? resolveOrgPermissions(membership)
      : [...ALL_ORG_PERMISSION_CODES];

    const enrichedMembers = members.map((m) => ({
      ...m,
      permissions: resolveOrgPermissions(m),
    }));

    const enrichedCampaigns = campaigns.map((c) => ({
      ...c,
      ...computeCampaignMetrics(c),
    }));

    const totalImpressions = enrichedCampaigns.reduce((s, c) => s + c.impressions, 0);
    const totalClicks = enrichedCampaigns.reduce((s, c) => s + c.clicks, 0);
    const totalSpent = enrichedCampaigns.reduce((s, c) => s + c.spentTotalVnd, 0);
    const totalConversions = enrichedCampaigns.reduce((s, c) => s + c.conversionsCount, 0);
    const totalEstRev = enrichedCampaigns.reduce((s, c) => s + c.estimatedRevenueVnd, 0);

    return {
      company,
      myRole: membership?.role || "ADMIN",
      myUserId: user.id,
      myPermissions,
      members: enrichedMembers,
      invitations,
      hrPerformance: hrRows.map((row) => ({
        hrId: row.hrId,
        role: row.role,
        department: row.department,
        username: row.username,
        fullName: row.fullName || row.username || "HR",
        totalAssigned: Number(row.totalAssigned || 0),
        contactedCount: Number(row.contactedCount || 0),
        interviewCount: Number(row.interviewCount || 0),
        offerCount: Number(row.offerCount || 0),
        hiredCount: Number(row.hiredCount || 0),
        overdueSlaCount: Number(row.overdueSlaCount || 0),
        avgResponseHours:
          row.avgResponseHours != null
            ? Math.round(Number(row.avgResponseHours) * 10) / 10
            : null,
      })),
      overdueSlaTotal: Number(overdueRow?.overdueTotal || 0),
      applicationStats: {
        total: Number(appStatsRow?.totalApps || 0),
        withCv: Number(appStatsRow?.withCvCount || 0),
        pendingReview: Number(appStatsRow?.pendingReviewCount || 0),
        interview: Number(appStatsRow?.interviewCount || 0),
      },
      wallet: wallet || {
        companyId,
        balanceVnd: 0,
        totalDepositedVnd: 0,
        totalSpentVnd: 0,
        planTier: "STARTER",
        cvCredits: 10,
      },
      campaigns: enrichedCampaigns,
      adAnalytics: {
        totalImpressions,
        totalClicks,
        totalSpentVnd: totalSpent,
        totalConversions,
        totalEstimatedRevenueVnd: totalEstRev,
        avgCtrPct:
          totalImpressions > 0
            ? Math.round((totalClicks / totalImpressions) * 10000) / 100
            : 0,
        avgCpcVnd: totalClicks > 0 ? Math.round(totalSpent / totalClicks) : 0,
        avgCpaVnd:
          totalConversions > 0 ? Math.round(totalSpent / totalConversions) : 0,
        overallRoiPct:
          totalSpent > 0
            ? Math.round(((totalEstRev - totalSpent) / totalSpent) * 1000) / 10
            : 0,
        dailyTrend: adDailyRows.map((d) => ({
          date: String(d.statDate),
          label: `${String(d.statDate).slice(8, 10)}/${String(d.statDate).slice(5, 7)}`,
          impressions: Number(d.impressions || 0),
          clicks: Number(d.clicks || 0),
          spendVnd: Number(d.spendVnd || 0),
          conversions: Number(d.conversions || 0),
        })),
      },
      onboardings: onboardings.map((o) => ({
        ...o,
        checklist: parseJson(o.checklist),
        milestones306090: parseJson(o.milestones306090),
      })),
      companyCourses,
    };
  }

  @Post("companies/:companyId/invitations") async inviteMember(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const actorMembership = await requireOrgPermission(
      this.db,
      user,
      companyId,
      "ORG_TEAM_INVITE",
    );
    const company = await found(this.db, "companies", { id: companyId });
    const targetRole = String(input.role || "RECRUITER").toUpperCase();
    if (
      !["ADMIN", "HR_MANAGER", "RECRUITER", "INTERVIEWER", "TRAINER"].includes(
        targetRole,
      )
    ) {
      throw new BadRequestException("Vai trò được mời không hợp lệ.");
    }
    if (actorMembership) {
      const actorRole = String(actorMembership.role || "").toUpperCase();
      const actorPerms: string[] = Array.isArray(actorMembership.resolvedPermissions)
        ? actorMembership.resolvedPermissions
        : resolveOrgPermissions(actorMembership);
      const targetPresetPerms = ORG_ROLE_PRESETS[targetRole]?.permissions || [];
      if (targetRole === "ADMIN" && !["OWNER", "ADMIN"].includes(actorRole)) {
        throw new ForbiddenException(
          "Chỉ Chủ sở hữu hoặc Quản trị viên tổ chức mới có quyền mời vai trò Quản trị viên.",
        );
      }
      if (
        actorRole !== "OWNER" &&
        targetPresetPerms.some((perm) => !actorPerms.includes(perm))
      ) {
        throw new ForbiddenException(
          "Bạn không thể mời thành viên với vai trò có quyền cao hơn quyền của chính mình.",
        );
      }
    }
    const rawTarget = String(input.identifier || input.email || "").trim();
    if (!rawTarget) {
      throw new BadRequestException(
        "Hãy nhập Email hoặc ID (@tagname) của thành viên cần mời.",
      );
    }

    let inviteeUser: Row | null = null;
    let inviteeEmail: string | null = null;
    if (rawTarget.includes("@") && !rawTarget.startsWith("@")) {
      inviteeEmail = rawTarget.toLowerCase();
      inviteeUser = await this.db.one(
        "SELECT id, email FROM users WHERE email=? AND deleted_at IS NULL LIMIT 1",
        [inviteeEmail],
      );
    } else {
      const handle = normalizeHandle(rawTarget);
      inviteeUser = await this.db.one(
        "SELECT id, email FROM users WHERE username=? AND deleted_at IS NULL LIMIT 1",
        [handle],
      );
      if (!inviteeUser) {
        throw new BadRequestException(`Không tìm thấy thành viên @${handle}.`);
      }
      inviteeEmail = String(inviteeUser.email);
    }

    if (inviteeUser) {
      const alreadyMember = await this.db.record("company_members", {
        companyId,
        userId: inviteeUser.id,
      });
      if (alreadyMember) {
        throw new ConflictException(
          "Thành viên này đã thuộc không gian làm việc của công ty.",
        );
      }
    }

    const rawToken = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const department =
      typeof input.department === "string" && input.department.trim()
        ? input.department.trim().slice(0, 120)
        : null;

    return this.db.transaction(async (db) => {
      const invitation = await db.write("company_invitations", {
        companyId,
        inviterId: user.id,
        inviteeEmail,
        inviteeUserId: inviteeUser?.id || null,
        role: targetRole,
        department,
        tokenHash: hashToken(rawToken),
        status: "PENDING",
        expiresAt,
      });
      if (inviteeUser) {
        await db.write("notifications", {
          userId: inviteeUser.id,
          type: "COMPANY_INVITE",
          title: `Lời mời tham gia ${company.name}`,
          body: `Bạn được mời giữ vai trò ${targetRole} tại ${company.name}.`,
          data: { invitationId: invitation.id, url: "/workspace" },
        });
      }
      return invitation;
    });
  }

  @Delete("companies/:companyId/invitations/:invitationId")
  async revokeInvitation(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("invitationId") invitationId: string,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, companyId, [
      "ORG_TEAM_INVITE",
      "ORG_TEAM_MANAGE",
    ]);
    const invite = await found(this.db, "company_invitations", {
      id: invitationId,
      companyId,
    });
    if (invite.status !== "PENDING") {
      throw new BadRequestException("Lời mời này không còn ở trạng thái đang chờ.");
    }
    await this.db.write(
      "company_invitations",
      { status: "REVOKED" },
      { id: invitationId },
    );
    return { ok: true, id: invitationId, status: "REVOKED" };
  }

  @Patch("companies/:companyId/members/:memberId") async updateMemberRole(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("memberId") memberId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const actorMembership = await requireOrgPermission(
      this.db,
      user,
      companyId,
      "ORG_TEAM_MANAGE",
    );
    const target = await found(this.db, "company_members", {
      companyId,
      userId: memberId,
    });
    if (target.role === "OWNER") {
      throw new BadRequestException("Không thể thay đổi quyền Chủ sở hữu tổ chức.");
    }
    const nextRole = String(input.role || target.role).toUpperCase();
    if (
      !["ADMIN", "HR_MANAGER", "RECRUITER", "INTERVIEWER", "TRAINER"].includes(
        nextRole,
      )
    ) {
      throw new BadRequestException("Vai trò không hợp lệ.");
    }
    const nextPermissions =
      input.permissions !== undefined
        ? normalizeOrgPermissions(input.permissions)
        : target.permissions;

    if (actorMembership) {
      const actorRole = String(actorMembership.role || "").toUpperCase();
      const actorPerms: string[] = Array.isArray(actorMembership.resolvedPermissions)
        ? actorMembership.resolvedPermissions
        : resolveOrgPermissions(actorMembership);
      if (actorRole !== "OWNER") {
        if (memberId === user.id) {
          throw new ForbiddenException("Bạn không thể tự thay đổi vai trò/quyền của chính mình.");
        }
        if (target.role === "ADMIN" || nextRole === "ADMIN") {
          throw new ForbiddenException(
            "Chỉ Chủ sở hữu tổ chức mới có thể cấp hoặc chỉnh sửa vai trò Quản trị viên.",
          );
        }
        const effectiveNextPerms = Array.isArray(nextPermissions)
          ? nextPermissions
          : ORG_ROLE_PRESETS[nextRole]?.permissions || [];
        const effectiveTargetPerms = resolveOrgPermissions(target);
        if (
          effectiveTargetPerms.some((p) => !actorPerms.includes(p)) ||
          effectiveNextPerms.some((p) => !actorPerms.includes(p))
        ) {
          throw new ForbiddenException(
            "Bạn chỉ có thể quản lý các quyền nằm trong phạm vi quyền mình đang sở hữu.",
          );
        }
      }
    }

    const updated = await this.db.write(
      "company_members",
      {
        role: nextRole,
        department:
          input.department !== undefined
            ? input.department
              ? String(input.department).slice(0, 120)
              : null
            : target.department,
        permissions: nextPermissions ?? null,
      },
      { companyId, userId: memberId },
    );
    return {
      ...updated,
      permissions: resolveOrgPermissions(updated),
    };
  }

  @Delete("companies/:companyId/members/:memberId") async removeMember(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("memberId") memberId: string,
  ) {
    const user = await actor(this.db, request, true);
    const actorMembership = await requireOrgPermission(
      this.db,
      user,
      companyId,
      "ORG_TEAM_MANAGE",
    );
    if (memberId === user.id) {
      throw new BadRequestException("Bạn không thể tự gỡ chính mình khỏi tổ chức.");
    }
    const target = await found(this.db, "company_members", {
      companyId,
      userId: memberId,
    });
    if (target.role === "OWNER") {
      throw new BadRequestException("Không thể xóa Chủ sở hữu công ty.");
    }
    if (
      actorMembership &&
      String(actorMembership.role || "").toUpperCase() !== "OWNER" &&
      target.role === "ADMIN"
    ) {
      throw new ForbiddenException("Chỉ Chủ sở hữu tổ chức mới có thể gỡ Quản trị viên.");
    }
    await this.db.delete("company_members", { companyId, userId: memberId });
    return { ok: true };
  }

  @Get("companies/:companyId/applications")
  async listCompanyApplications(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Query("jobId") jobId = "",
    @Query("status") status = "",
    @Query("onlyCv") onlyCv = "",
  ) {
    const user = await actor(this.db, request);
    await requireOrgPermission(this.db, user, companyId, [
      "ORG_APPLICANTS_MANAGE",
      "ORG_INTERVIEW_SCORE",
    ]);

    const conds = ["j.company_id = ?"];
    const args: unknown[] = [companyId];
    const cleanJobId = jobId.trim();
    if (cleanJobId && /^[a-z0-9-]{36}$/i.test(cleanJobId)) {
      conds.push("a.job_id = ?");
      args.push(cleanJobId);
    }
    const cleanStatus = status.trim().toUpperCase();
    if (
      cleanStatus &&
      cleanStatus !== "ALL" &&
      [
        "APPLIED",
        "AI_SCREENING",
        "HR_REVIEW",
        "INTERVIEW",
        "OFFER",
        "HIRED",
        "REJECTED",
        "WITHDRAWN",
      ].includes(cleanStatus)
    ) {
      conds.push("a.status = ?");
      args.push(cleanStatus);
    }
    if (onlyCv === "1" || onlyCv === "true") {
      conds.push("a.cv_file_id IS NOT NULL");
    }

    const appRows = await this.db.all(
      `SELECT a.id
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE ${conds.join(" AND ")}
       ORDER BY a.applied_at DESC, a.id DESC
       LIMIT 200`,
      args,
    );

    const recruitment = new Recruitment(this.db);
    const items = await recruitment.detailsMany(
      user,
      appRows.map((row) => String(row.id)),
    );

    return {
      total: items.length,
      withCvCount: items.filter((item) => Boolean(item.cvFile)).length,
      items,
    };
  }

  @Get("companies/:companyId/applications/:applicationId/cv-text")
  async getApplicantCvText(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("applicationId") applicationId: string,
  ) {
    const user = await actor(this.db, request);
    await requireOrgPermission(this.db, user, companyId, [
      "ORG_APPLICANTS_MANAGE",
      "ORG_INTERVIEW_SCORE",
    ]);
    const application = await found(this.db, "applications", { id: applicationId });
    const job = await found(this.db, "jobs", { id: application.jobId });
    if (String(job.companyId) !== companyId) {
      throw new ForbiddenException("Hồ sơ này không thuộc doanh nghiệp đang chọn.");
    }
    if (application.cvAccessRevoked && user.role !== "ADMIN") {
      throw new ForbiddenException("Quyền truy cập CV đã bị thu hồi vì lý do an toàn.");
    }
    if (!application.cvFileId) {
      return { hasFile: false, text: "" };
    }
    const cv = await this.db.record("cv_files", { id: application.cvFileId });
    if (!cv) return { hasFile: false, text: "" };

    let text = typeof cv.extractedText === "string" ? cv.extractedText.trim() : "";
    if (!text) {
      const key = String(cv.fileUrl || "").split("/").at(-1) || "";
      if (key && /^[a-f0-9-]{36}\.(pdf|docx)$/i.test(key)) {
        try {
          let bytes: Buffer | null = null;
          const stored = await this.db.one(
            "SELECT content FROM stored_file_contents WHERE storage_key=? LIMIT 1",
            [key],
          );
          if (stored?.content) {
            bytes = stored.content as Buffer;
          } else if (process.env.STORAGE_ROOT) {
            const { readFile } = await import("node:fs/promises");
            const { resolve } = await import("node:path");
            bytes = await readFile(resolve(process.env.STORAGE_ROOT, key));
          }
          if (bytes) {
            const isPdf = String(cv.fileName || "").toLowerCase().endsWith(".pdf");
            text = (await extractCvTextNative(bytes, isPdf)).trim();
            if (text) {
              await this.db
                .write("cv_files", { extractedText: text.slice(0, 200_000) }, { id: cv.id })
                .catch(() => {});
            }
          }
        } catch {
          // Graceful degrade if file cannot be extracted
        }
      }
    }
    return {
      hasFile: true,
      fileName: cv.fileName,
      fileUrl: cv.fileUrl,
      fileSize: cv.fileSize ?? null,
      text: text.slice(0, 40_000),
    };
  }

  @Patch("companies/:companyId/applications/:applicationId/assign")
  async assignCompanyHr(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Param("applicationId") applicationId: string,
    @Body() input: Row,
  ) {
    const application = await found(this.db, "applications", { id: applicationId });
    const job = await found(this.db, "jobs", { id: application.jobId });
    if (String(job.companyId) !== companyId) {
      throw new ForbiddenException("Hồ sơ này không thuộc doanh nghiệp đang chọn.");
    }
    return this.assignHr(request, applicationId, input);
  }

  @Patch("applications/:applicationId/assign") async assignHr(
    @Req() request: Request,
    @Param("applicationId") applicationId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const application = await found(this.db, "applications", {
      id: applicationId,
    });
    const job = await found(this.db, "jobs", { id: application.jobId });
    await companyRole(this.db, user, job.companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "RECRUITER",
    ]);
    const assignedHrId =
      input.assignedHrId === null || input.assignedHrId === ""
        ? null
        : String(input.assignedHrId || user.id);
    if (assignedHrId) {
      await found(this.db, "company_members", {
        companyId: job.companyId,
        userId: assignedHrId,
      });
    }
    return this.db.write(
      "applications",
      { assignedHrId },
      { id: applicationId },
    );
  }

  @Post("applications/:applicationId/scorecards") async submitScorecard(
    @Req() request: Request,
    @Param("applicationId") applicationId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const application = await found(this.db, "applications", {
      id: applicationId,
    });
    const job = await found(this.db, "jobs", { id: application.jobId });
    await companyRole(this.db, user, job.companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "RECRUITER",
      "INTERVIEWER",
    ]);
    const clampScore = (val: unknown) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(1, Math.min(5, Math.round(n))) : 4;
    };
    const recommendation = String(input.recommendation || "HIRE").toUpperCase();
    if (!["STRONG_HIRE", "HIRE", "LEAN_NO", "NO_HIRE"].includes(recommendation)) {
      throw new BadRequestException("Khuyến nghị tuyển dụng không hợp lệ.");
    }
    return this.db.write("interview_scorecards", {
      applicationId,
      interviewerId: user.id,
      roundName:
        typeof input.roundName === "string" && input.roundName.trim()
          ? input.roundName.trim().slice(0, 80)
          : "Phỏng vấn chuyên môn",
      technicalScore: clampScore(input.technicalScore),
      communicationScore: clampScore(input.communicationScore),
      cultureScore: clampScore(input.cultureScore),
      recommendation,
      notes:
        typeof input.notes === "string" ? input.notes.slice(0, 3000) : null,
    });
  }

  // --- Monetization: Wallet Top-up & Self-Serve Sponsored Ads ---

  @Post("companies/:companyId/wallet/topup") async topupWallet(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const isPlatformBillingAdmin = hasAdminPermission(user, "MONETIZATION");
    if (!isPlatformBillingAdmin) {
      await requireOrgPermission(this.db, user, companyId, "ORG_BILLING_MANAGE");
    }
    await found(this.db, "companies", { id: companyId });
    const amountVnd = Number(input.amountVnd || 0);
    if (!Number.isSafeInteger(amountVnd) || amountVnd < 50_000 || amountVnd > 200_000_000) {
      throw new BadRequestException(
        "Số tiền nạp cần từ 50.000 VNĐ đến 200.000.000 VNĐ.",
      );
    }

    // Security: only Platform Billing Admins may credit wallet balance directly.
    // Company users create a PENDING VietQR top-up order reconciled in /admin -> Billing.
    if (isPlatformBillingAdmin) {
      return this.db.transaction(async (db) => {
        const current = await db.record("company_wallets", { companyId }, true);
        const nextBalance = Number(current?.balanceVnd || 0) + amountVnd;
        const nextDeposited = Number(current?.totalDepositedVnd || 0) + amountVnd;
        const wallet = current
          ? await db.write(
              "company_wallets",
              { balanceVnd: nextBalance, totalDepositedVnd: nextDeposited },
              { companyId },
            )
          : await db.write("company_wallets", {
              companyId,
              balanceVnd: nextBalance,
              totalDepositedVnd: nextDeposited,
              totalSpentVnd: 0,
              planTier: "STARTER",
              cvCredits: 10,
            });
        const referenceCode = `ADM-TOPUP-${randomUUID().slice(0, 8).toUpperCase()}`;
        await db.write("wallet_transactions", {
          companyId,
          actorId: user.id,
          kind: "TOPUP",
          amountVnd,
          balanceAfterVnd: nextBalance,
          referenceCode,
          note:
            typeof input.note === "string"
              ? input.note.slice(0, 200)
              : "Quản trị viên cộng ngân sách Ví Doanh nghiệp",
        });
        await db
          .run(
            "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
            [randomUUID(), user.id, "WALLET_DIRECT_TOPUP", "COMPANY", companyId],
          )
          .catch(() => {});
        return {
          ...wallet,
          pendingApproval: false,
          referenceCode,
          message: `Đã cộng trực tiếp ${formatDotInt(amountVnd)} VNĐ vào Ví Doanh nghiệp.`,
        };
      });
    }

    const pendingRow = await this.db.one(
      "SELECT COUNT(*) AS total FROM billing_orders WHERE user_id=? AND status='PENDING'",
      [user.id],
    );
    if (Number(pendingRow?.total || 0) >= 5) {
      throw new BadRequestException(
        "Bạn đang có nhiều yêu cầu thanh toán chờ đối soát. Vui lòng hoàn tất hoặc chờ duyệt trước khi tạo yêu cầu mới.",
      );
    }

    const referenceCode = `TOPUP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const order = await this.db.write("billing_orders", {
      userId: user.id,
      companyId,
      audience: "B2B",
      planCode: "WALLET_TOPUP",
      billingCycle: "MONTHLY",
      amountVnd,
      paymentMethod: "VIETQR",
      referenceCode,
      status: "PENDING",
      note:
        typeof input.note === "string" && input.note.trim()
          ? input.note.trim().slice(0, 260)
          : `Nạp ${formatDotInt(amountVnd)} VNĐ vào Ví Doanh nghiệp qua VietQR`,
    });

    return {
      pendingApproval: true,
      order,
      referenceCode,
      amountVnd,
      message: `Đã tạo yêu cầu nạp ${formatDotInt(amountVnd)} VNĐ (Mã đối soát: ${referenceCode}). Sau khi chuyển khoản VietQR, Quản trị viên sẽ đối soát và cộng ngay vào Ví Doanh nghiệp.`,
    };
  }

  @Post("companies/:companyId/campaigns") async createAdCampaign(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, companyId, "ORG_ADS_MANAGE");
    const company = await found(this.db, "companies", { id: companyId });
    if (company.approvalStatus && company.approvalStatus !== "APPROVED") {
      throw new BadRequestException(
        "Hồ sơ tổ chức cần được Quản trị viên phê duyệt trước khi tạo chiến dịch quảng cáo.",
      );
    }
    const verTier = String(company.verificationTier || "INSTANT");
    if (
      user.role !== "ADMIN" &&
      !company.isVerified &&
      !["DOMAIN_VERIFIED", "BUSINESS_VERIFIED"].includes(verTier)
    ) {
      throw new BadRequestException(
        "Để bảo vệ ứng viên khỏi tin giả, doanh nghiệp cần xác thực Email công ty (10 giây) hoặc Mã số thuế trước khi chạy Quảng cáo tuyển dụng.",
      );
    }
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 180) {
      throw new BadRequestException("Tên chiến dịch quảng cáo không hợp lệ.");
    }
    const kind = String(input.kind || "BOOST_JOB").toUpperCase();
    if (!["BOOST_JOB", "SPONSORED_POST"].includes(kind)) {
      throw new BadRequestException("Loại chiến dịch không hợp lệ.");
    }
    const bidCpcVnd = Math.max(1000, Math.min(200_000, Number(input.bidCpcVnd || 5000)));
    const dailyBudgetVnd = Math.max(50_000, Number(input.dailyBudgetVnd || 200_000));
    const totalBudgetVnd = Math.max(dailyBudgetVnd, Number(input.totalBudgetVnd || 1_000_000));

    const wallet = await this.db.record("company_wallets", { companyId });
    const availableBalance = Math.max(
      0,
      Number(wallet?.balanceVnd || 0) - Number(wallet?.frozenVnd || 0),
    );
    if (!wallet || availableBalance < bidCpcVnd) {
      throw new BadRequestException(
        "Số dư khả dụng trong ví doanh nghiệp không đủ (không tính phần đang bị đóng băng). Vui lòng nạp ngân sách trước khi chạy chiến dịch.",
      );
    }

    let targetJobId: string | null = null;
    let targetPostId: string | null = null;
    if (kind === "BOOST_JOB") {
      const job = await found(this.db, "jobs", { id: input.targetJobId });
      if (job.companyId !== companyId) {
        throw new ForbiddenException("Tin tuyển dụng không thuộc công ty này.");
      }
      if (job.status !== "ACTIVE") {
        throw new BadRequestException("Chỉ có thể đẩy tin tuyển dụng đang ở trạng thái hoạt động.");
      }
      targetJobId = job.id;
    } else {
      if (input.targetPostId) {
        const post = await found(this.db, "posts", { id: input.targetPostId });
        if (post.deletedAt || post.visibility !== "PUBLIC") {
          throw new BadRequestException("Chỉ có thể tài trợ bài viết đang hiển thị công khai.");
        }
        const belongsToCompanyOrActor =
          post.companyId === companyId || post.authorId === user.id;
        if (!belongsToCompanyOrActor && user.role !== "ADMIN") {
          throw new ForbiddenException(
            "Bạn chỉ có thể tài trợ bài viết thuộc doanh nghiệp hoặc do chính bạn đăng.",
          );
        }
        targetPostId = post.id;
      } else if (typeof input.postContent === "string" && input.postContent.trim()) {
        const cleanPostContent = input.postContent.trim().slice(0, 5000);
        const safety = await evaluateContentSafety({
          scope: "POST",
          text: cleanPostContent,
          db: this.db,
          userId: user.id,
          isAdmin: user.role === "ADMIN",
        });
        if (!safety.allowed || safety.action === "HOLD") {
          await logSafetyEvent(this.db, {
            userId: user.id,
            scope: "POST",
            result: safety,
            rawText: cleanPostContent,
          });
          throw new BadRequestException(
            safety.reason || "Nội dung bài tài trợ không đạt tiêu chuẩn an toàn cộng đồng.",
          );
        }
        const createdPost = await this.db.write("posts", {
          authorId: user.id,
          companyId,
          content: cleanPostContent,
          visibility: "PUBLIC",
          isSponsored: true,
        });
        targetPostId = createdPost.id;
      } else {
        throw new BadRequestException(
          "Hãy chọn bài viết có sẵn hoặc nhập nội dung bài tài trợ.",
        );
      }
    }

    const targetSkills = Array.isArray(input.targetSkills)
      ? input.targetSkills.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 20)
      : [];
    const targetLocations = Array.isArray(input.targetLocations)
      ? input.targetLocations.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 10)
      : [];
    const targetReachUsers =
      input.targetReachUsers != null && Number(input.targetReachUsers) > 0
        ? Math.max(100, Math.min(5_000_000, Math.round(Number(input.targetReachUsers))))
        : null;
    const startAt =
      typeof input.startAt === "string" && input.startAt.trim() && !Number.isNaN(Date.parse(input.startAt))
        ? new Date(input.startAt).toISOString()
        : new Date().toISOString();
    const endAt =
      typeof input.endAt === "string" && input.endAt.trim() && !Number.isNaN(Date.parse(input.endAt))
        ? new Date(input.endAt).toISOString()
        : null;
    if (endAt && Date.parse(endAt) <= Date.parse(startAt)) {
      throw new BadRequestException("Thời gian kết thúc phải sau thời gian bắt đầu.");
    }
    const conversionValueVnd = Math.max(
      100_000,
      Math.min(100_000_000, Math.round(Number(input.conversionValueVnd || 1_500_000))),
    );

    const campaign = await this.db.write("ad_campaigns", {
      companyId,
      createdBy: user.id,
      name,
      kind,
      targetJobId,
      targetPostId,
      status: "ACTIVE",
      deliveryMode: "ALGO",
      manualHotScore: 0,
      pinnedPriority: false,
      targetReachUsers,
      startAt,
      endAt,
      bidCpcVnd,
      dailyBudgetVnd,
      totalBudgetVnd,
      spentTodayVnd: 0,
      spentTotalVnd: 0,
      targetSkills,
      targetLocations,
      impressions: 0,
      clicks: 0,
      conversionsCount: 0,
      conversionValueVnd,
    });
    if (targetPostId) {
      await this.db.write(
        "posts",
        { isSponsored: true, adCampaignId: campaign.id },
        { id: targetPostId },
      );
    }
    return campaign;
  }

  @Patch("campaigns/:campaignId/status") async toggleCampaign(
    @Req() request: Request,
    @Param("campaignId") campaignId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const campaign = await found(this.db, "ad_campaigns", { id: campaignId });
    await requireOrgPermission(this.db, user, campaign.companyId, "ORG_ADS_MANAGE");
    const nextStatus = String(input.status || "PAUSED").toUpperCase();
    if (!["ACTIVE", "PAUSED"].includes(nextStatus)) {
      throw new BadRequestException("Trạng thái chiến dịch không hợp lệ.");
    }
    if (
      nextStatus === "ACTIVE" &&
      !hasAdminPermission(user, "MONETIZATION") &&
      ["REJECTED", "EXHAUSTED"].includes(String(campaign.status || "").toUpperCase())
    ) {
      throw new ForbiddenException(
        campaign.status === "REJECTED"
          ? "Chiến dịch đã bị Quản trị viên từ chối, không thể tự kích hoạt lại."
          : "Chiến dịch đã hết ngân sách. Vui lòng tạo chiến dịch mới sau khi nạp ví.",
      );
    }
    return this.db.write("ad_campaigns", { status: nextStatus }, { id: campaignId });
  }

  @Post("campaigns/:campaignId/click") async recordAdClick(
    @Req() request: Request,
    @Param("campaignId") campaignId: string,
  ) {
    const viewer = await actor(this.db, request, true);
    const hourlyKey = `u:${viewer.id}`;
    const hourlyCount = adUserHourlyClicks.get(hourlyKey) || 0;
    if (hourlyCount >= 30) {
      return { charged: false, deduplicated: true };
    }
    const dedupeKey = `${campaignId}:${viewer.id}`;
    if (adClickDedupe.get(dedupeKey)) {
      return { charged: false, deduplicated: true };
    }
    return this.db.transaction(async (db) => {
      const campaign = await found(db, "ad_campaigns", { id: campaignId }, true);
      if (campaign.status !== "ACTIVE") return { charged: false };
      const now = Date.now();
      if (
        (campaign.startAt && Date.parse(campaign.startAt) > now) ||
        (campaign.endAt && Date.parse(campaign.endAt) < now)
      ) {
        return { charged: false };
      }
      if (
        Number(campaign.dailyBudgetVnd || 0) > 0 &&
        Number(campaign.spentTodayVnd || 0) >= Number(campaign.dailyBudgetVnd)
      ) {
        return { charged: false, reason: "DAILY_BUDGET_REACHED" };
      }
      const wallet = await db.record(
        "company_wallets",
        { companyId: campaign.companyId },
        true,
      );
      const charge = Math.min(
        Number(campaign.bidCpcVnd || 3000),
        Number(wallet?.balanceVnd || 0),
      );
      if (charge <= 0) {
        await db.write("ad_campaigns", { status: "EXHAUSTED" }, { id: campaignId });
        return { charged: false };
      }
      const nextBalance = Number(wallet!.balanceVnd) - charge;
      const nextSpentTotal = Number(campaign.spentTotalVnd || 0) + charge;
      const nextSpentToday = Number(campaign.spentTodayVnd || 0) + charge;
      const nextStatus =
        nextSpentTotal >= Number(campaign.totalBudgetVnd) || nextBalance < 1000
          ? "EXHAUSTED"
          : "ACTIVE";

      await db.write(
        "company_wallets",
        {
          balanceVnd: nextBalance,
          totalSpentVnd: Number(wallet!.totalSpentVnd || 0) + charge,
        },
        { companyId: campaign.companyId },
      );
      await db.write(
        "ad_campaigns",
        {
          clicks: Number(campaign.clicks || 0) + 1,
          spentTodayVnd: nextSpentToday,
          spentTotalVnd: nextSpentTotal,
          status: nextStatus,
        },
        { id: campaignId },
      );
      await db
        .run(
          `INSERT INTO ad_campaign_daily_stats (id, campaign_id, stat_date, clicks, spend_vnd)
           VALUES (UUID(), ?, UTC_DATE(), 1, ?)
           ON DUPLICATE KEY UPDATE clicks = clicks + 1, spend_vnd = spend_vnd + VALUES(spend_vnd)`,
          [campaignId, charge],
        )
        .catch(() => {});
      await db.write("wallet_transactions", {
        companyId: campaign.companyId,
        actorId: viewer.id,
        kind: "AD_CLICK",
        amountVnd: -charge,
        balanceAfterVnd: nextBalance,
        referenceCode: campaign.id.slice(0, 8),
        note: `Lượt nhấp chiến dịch: ${campaign.name}`,
      });
      adClickDedupe.set(dedupeKey, now);
      adUserHourlyClicks.set(hourlyKey, hourlyCount + 1);
      return { charged: true, chargeVnd: charge };
    });
  }

  // --- Post-Hire Onboarding & Internal Training LMS ---

  @Post("companies/:companyId/courses") async createInternalCourse(
    @Req() request: Request,
    @Param("companyId") companyId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyRole(this.db, user, companyId, [
      "OWNER",
      "ADMIN",
      "HR_MANAGER",
      "TRAINER",
    ]);
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const skillName =
      typeof input.skillName === "string" ? input.skillName.trim() : "Onboarding";
    if (!title || title.length > 220) {
      throw new BadRequestException("Tên khóa đào tạo nội bộ không hợp lệ.");
    }
    const modules = Array.isArray(input.modules) && input.modules.length
      ? input.modules
      : [
          {
            id: "m1",
            title: "1. Quy trình & Văn hóa làm việc",
            content: String(input.summary || "Tài liệu đào tạo nội bộ doanh nghiệp."),
          },
        ];
    const quiz = Array.isArray(input.quiz) ? input.quiz : [];
    return this.db.write("learning_courses", {
      companyId,
      title,
      slug: `internal-${randomUUID().slice(0, 12)}`,
      category: "ONBOARDING_LMS",
      skillName: skillName.slice(0, 120),
      durationMinutes: Math.max(10, Math.min(600, Number(input.durationMinutes || 30))),
      level: "INTERNAL",
      summary: typeof input.summary === "string" ? input.summary.slice(0, 2000) : null,
      modules,
      quiz,
      isPublic: false,
    });
  }

  @Patch("onboardings/:onboardingId") async updateOnboardingProgress(
    @Req() request: Request,
    @Param("onboardingId") onboardingId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const onboarding = await found(this.db, "employee_onboardings", {
      id: onboardingId,
    });
    if (onboarding.userId !== user.id) {
      await companyRole(this.db, user, onboarding.companyId, [
        "OWNER",
        "ADMIN",
        "HR_MANAGER",
        "TRAINER",
        "INTERVIEWER",
      ]);
    }
    const checklist = Array.isArray(input.checklist)
      ? input.checklist
      : onboarding.checklist;
    const milestones = Array.isArray(input.milestones306090)
      ? input.milestones306090
      : onboarding.milestones306090;

    const totalItems =
      (Array.isArray(checklist) ? checklist.length : 0) +
      (Array.isArray(milestones) ? milestones.length : 0);
    const doneItems =
      (Array.isArray(checklist)
        ? checklist.filter((i: Row) => i.done).length
        : 0) +
      (Array.isArray(milestones)
        ? milestones.filter((m: Row) => m.completed).length
        : 0);
    const progress = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;
    const nextStatus =
      progress === 100
        ? "GRADUATED"
        : progress >= 65
          ? "TRAINING_90"
          : progress >= 35
            ? "TRAINING_60"
            : progress > 0
              ? "TRAINING_30"
              : "PRE_BOARDING";

    return this.db.write(
      "employee_onboardings",
      {
        checklist,
        milestones306090: milestones,
        progress,
        status: nextStatus,
      },
      { id: onboardingId },
    );
  }
}
