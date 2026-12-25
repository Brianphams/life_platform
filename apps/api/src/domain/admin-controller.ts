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
import type { Request } from "./access.js";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PRESETS,
  ALL_ADMIN_PERMISSION_CODES,
  assertCanModifyAdminTarget,
  hasAdminPermission,
  hasAnyAdminPermission,
  isRootAdmin,
  isSuperAdmin,
  normalizeAdminPermissions,
  resolveUserPermissions,
} from "./rbac.js";
import { globalLlmBudget } from "./ai-guardrails.js";
import {
  getAdminCvAndStarAnalytics,
  getUserActivityCountsMap,
  resolveEffectiveStarTier,
  resolveEffectiveVerificationStatus,
  saveStarTierConfig,
  syncAllAutoStarTiers,
  syncUserStarTier,
} from "./user-tiers.js";
import {
  recordAdminAudit,
  requireAdminActor,
  validAdminId,
} from "./admin-shared.js";
import {
  AI_BONUS_SCOPE_LABELS,
  adjustUserAiBonusCredits,
  ensureAiBonusTables,
  getUserUsageSummary,
  getUsersAiBonusTotalsMap,
} from "./monetization.js";

@Controller("api/v1/admin")
export class AdminController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("overview") async overview(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request);
    const canViewRevenue = hasAdminPermission(admin, "MONETIZATION");
    const count = async (table: string, where = "1") =>
      Number(
        (await this.db.one(`SELECT COUNT(*) AS total FROM ${table} WHERE ${where}`).catch(() => null))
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
      pendingClaims,
      aiPracticeTests,
      walletStats,
      visitStats,
      openErrors,
    ] = await Promise.all([
      count("users", "deleted_at IS NULL"),
      count("users", "suspended_at IS NOT NULL"),
      count("posts", "deleted_at IS NULL"),
      count("jobs", "status='ACTIVE' AND COALESCE(scam_confirmed,0)=0"),
      count("companies"),
      count("applications"),
      count("moderation_reports", "status='PENDING'"),
      count("password_recovery_requests", "status='PENDING'"),
      count("ad_campaigns", "status='ACTIVE'"),
      count("company_knowledge_chunks"),
      count("job_incident_claims", "status IN ('OPEN','UNDER_REVIEW')"),
      count("ai_practice_tests", "is_active=1"),
      canViewRevenue
        ? this.db.one(
            "SELECT COALESCE(SUM(total_deposited_vnd),0) AS totalDepositedVnd, COALESCE(SUM(total_spent_vnd),0) AS totalAdRevenueVnd FROM company_wallets",
          )
        : Promise.resolve(null),
      this.db
        .one(
          `SELECT
             COALESCE(SUM(page_views), 0) AS totalVisits,
             COALESCE(SUM(CASE WHEN visit_date = UTC_DATE() THEN page_views ELSE 0 END), 0) AS todayVisits,
             COALESCE(SUM(CASE WHEN visit_date = UTC_DATE() THEN unique_visitors ELSE 0 END), 0) AS todayUniqueVisitors,
             COALESCE(SUM(CASE WHEN visit_date >= DATE_SUB(UTC_DATE(), INTERVAL 29 DAY) THEN page_views ELSE 0 END), 0) AS visits30d
           FROM site_visit_daily`,
        )
        .catch(() => null),
      count("platform_error_logs", "status IN ('OPEN','INVESTIGATING')"),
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
      activeCampaigns: canViewRevenue ? activeCampaigns : null,
      knowledgeChunks,
      pendingClaims,
      aiPracticeTests,
      canViewRevenue,
      totalDepositedVnd: canViewRevenue ? Number(walletStats?.totalDepositedVnd || 0) : null,
      totalAdRevenueVnd: canViewRevenue ? Number(walletStats?.totalAdRevenueVnd || 0) : null,
      totalVisits: Number(visitStats?.totalVisits || 0),
      todayVisits: Number(visitStats?.todayVisits || 0),
      todayUniqueVisitors: Number(visitStats?.todayUniqueVisitors || 0),
      visits30d: Number(visitStats?.visits30d || 0),
      openErrors,
    };
  }

  @Get("rbac/catalog") async rbacCatalog(@Req() request: Request) {
    const user = await requireAdminActor(this.db, request);
    return {
      permissions: ADMIN_PERMISSIONS,
      presets: ADMIN_ROLE_PRESETS,
      myPermissions: resolveUserPermissions(user),
      isSuperAdmin: isSuperAdmin(user),
      isRootAdmin: isRootAdmin(user),
      myUserId: user.id,
    };
  }

  @Get("analytics") async analytics(
    @Req() request: Request,
    @Query("range") rawRange = "30d",
  ) {
    const admin = await requireAdminActor(this.db, request, false, "OVERVIEW_VIEW");
    const canViewRevenue = hasAdminPermission(admin, "MONETIZATION");
    const days = rawRange === "90d" ? 90 : rawRange === "7d" ? 7 : 30;
    const range = days === 90 ? "90d" : days === 7 ? "7d" : "30d";

    const [
      usersByDay,
      dauByDay,
      jobsByDay,
      appsByDay,
      aiSessionsByDay,
      safetyByDay,
      funnelRows,
      slaRow,
      domainRows,
      tierRows,
      scamSummary,
      aiEvalSummary,
      revenueByDay,
      govRow,
      visitsByDay,
    ] = await Promise.all([
      this.db
        .all(
          `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS total
           FROM users
           WHERE deleted_at IS NULL AND created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           GROUP BY d`,
          [days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT d, COUNT(DISTINCT uid) AS total FROM (
             SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, user_id AS uid FROM auth_sessions WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
             UNION ALL
             SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, author_id AS uid FROM posts WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
             UNION ALL
             SELECT DATE_FORMAT(applied_at, '%Y-%m-%d') AS d, candidate_id AS uid FROM applications WHERE applied_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
             UNION ALL
             SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, user_id AS uid FROM interview_sessions WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           ) t GROUP BY d`,
          [days - 1, days - 1, days - 1, days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT DATE_FORMAT(published_at, '%Y-%m-%d') AS d, COUNT(*) AS total
           FROM jobs
           WHERE published_at IS NOT NULL AND published_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           GROUP BY d`,
          [days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT DATE_FORMAT(applied_at, '%Y-%m-%d') AS d,
                  COUNT(*) AS total,
                  SUM(CASE WHEN cv_file_id IS NOT NULL THEN 1 ELSE 0 END) AS withCv,
                  SUM(CASE WHEN cv_file_id IS NULL THEN 1 ELSE 0 END) AS infoOnly
           FROM applications
           WHERE applied_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           GROUP BY d`,
          [days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d,
                  COUNT(*) AS total,
                  SUM(CASE WHEN session_mode='TEST_MODE' THEN 1 ELSE 0 END) AS testMode
           FROM interview_sessions
           WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           GROUP BY d`,
          [days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d,
                  SUM(CASE WHEN action='BLOCK' THEN 1 ELSE 0 END) AS blocked,
                  SUM(CASE WHEN action IN ('FLAG','HOLD') THEN 1 ELSE 0 END) AS flagged
           FROM content_safety_events
           WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
           GROUP BY d`,
          [days - 1],
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT status, COUNT(*) AS total FROM applications GROUP BY status`,
        )
        .catch(() => []),
      this.db
        .one(
          `SELECT
             COUNT(*) AS totalApps,
             SUM(CASE WHEN first_contacted_at IS NOT NULL OR status <> 'APPLIED' THEN 1 ELSE 0 END) AS respondedApps,
             AVG(CASE WHEN first_contacted_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, applied_at, first_contacted_at) ELSE NULL END) AS avgResponseHours,
             SUM(CASE WHEN status='APPLIED' AND applied_at < UTC_TIMESTAMP(3) - INTERVAL 48 HOUR THEN 1 ELSE 0 END) AS overdueSla48h
           FROM applications`,
        )
        .catch(() => null),
      this.db
        .all(
          `SELECT cd.id, cd.code, cd.name, cd.short_label AS shortLabel,
                  COUNT(DISTINCT j.id) AS jobCount,
                  COUNT(DISTINCT a.id) AS appCount,
                  COUNT(DISTINCT q.id) AS questionCount
           FROM career_domains cd
           LEFT JOIN jobs j ON j.domain_id = cd.id AND j.status='ACTIVE' AND COALESCE(j.scam_confirmed,0)=0
           LEFT JOIN applications a ON a.job_id = j.id
           LEFT JOIN interview_questions q ON q.domain_id = cd.id AND q.is_active=1
           WHERE cd.is_active = 1
           GROUP BY cd.id, cd.code, cd.name, cd.short_label
           ORDER BY jobCount DESC, questionCount DESC, cd.sort_order ASC
           LIMIT 10`,
        )
        .catch(() => []),
      this.db
        .all(
          `SELECT COALESCE(verification_tier, 'INSTANT') AS tier, COUNT(*) AS total
           FROM companies
           GROUP BY COALESCE(verification_tier, 'INSTANT')`,
        )
        .catch(() => []),
      this.db
        .one(
          `SELECT
             (SELECT COUNT(*) FROM jobs WHERE scam_confirmed=1) AS scamConfirmedJobs,
             (SELECT COUNT(*) FROM job_incident_claims WHERE status IN ('OPEN','UNDER_REVIEW')) AS openClaims,
             (SELECT COUNT(*) FROM moderation_reports WHERE status='PENDING') AS pendingReports,
             (SELECT COUNT(*) FROM users WHERE false_report_strikes >= 3) AS mutedBadReporters`,
        )
        .catch(() => null),
      this.db
        .one(
          `SELECT COUNT(*) AS totalCalls,
                  SUM(CASE WHEN guardrail_flags IS NOT NULL AND guardrail_flags <> '[]' THEN 1 ELSE 0 END) AS guardrailTriggered,
                  SUM(CASE WHEN cache_hit=1 THEN 1 ELSE 0 END) AS cacheHits
           FROM ai_eval_logs
           WHERE created_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)`,
          [days - 1],
        )
        .catch(() => null),
      canViewRevenue
        ? this.db
            .all(
              `SELECT DATE_FORMAT(stat_date, '%Y-%m-%d') AS d,
                      SUM(spend_vnd) AS spendVnd,
                      SUM(impressions) AS impressions,
                      SUM(clicks) AS clicks
               FROM ad_campaign_daily_stats
               WHERE stat_date >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
               GROUP BY d`,
              [days - 1],
            )
            .catch(() => [])
        : Promise.resolve([]),
      this.db
        .one("SELECT setting_value AS val FROM platform_settings WHERE setting_key='ai_governance_policy' LIMIT 1")
        .catch(() => null),
      this.db
        .all(
          `SELECT DATE_FORMAT(visit_date, '%Y-%m-%d') AS d,
                  COALESCE(page_views, 0) AS pageViews,
                  COALESCE(unique_visitors, 0) AS uniqueVisitors
           FROM site_visit_daily
           WHERE visit_date >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)`,
          [days - 1],
        )
        .catch(() => []),
    ]);

    const toMap = (rows: Row[]) => new Map(rows.map((r) => [String(r.d), r]));
    const uMap = toMap(usersByDay);
    const dauMap = toMap(dauByDay);
    const jMap = toMap(jobsByDay);
    const aMap = toMap(appsByDay);
    const aiMap = toMap(aiSessionsByDay);
    const sMap = toMap(safetyByDay);
    const rMap = toMap(revenueByDay);
    const vMap = toMap(visitsByDay);

    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const iso = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      series.push({
        date: iso,
        label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
        newUsers: Number(uMap.get(iso)?.total || 0),
        activeUsers: Number(dauMap.get(iso)?.total || 0),
        pageViews: Number(vMap.get(iso)?.pageViews || 0),
        uniqueVisitors: Number(vMap.get(iso)?.uniqueVisitors || 0),
        newJobs: Number(jMap.get(iso)?.total || 0),
        applications: Number(aMap.get(iso)?.total || 0),
        appsWithCv: Number(aMap.get(iso)?.withCv || 0),
        appsInfoOnly: Number(aMap.get(iso)?.infoOnly || 0),
        aiSessions: Number(aiMap.get(iso)?.total || 0),
        aiTestSessions: Number(aiMap.get(iso)?.testMode || 0),
        safetyBlocked: Number(sMap.get(iso)?.blocked || 0),
        safetyFlagged: Number(sMap.get(iso)?.flagged || 0),
        ...(canViewRevenue
          ? {
              adSpendVnd: Number(rMap.get(iso)?.spendVnd || 0),
              adClicks: Number(rMap.get(iso)?.clicks || 0),
            }
          : {}),
      });
    }

    const funnelMap = new Map(funnelRows.map((r) => [String(r.status), Number(r.total || 0)]));
    const totalApps = Number(slaRow?.totalApps || 0);
    const respondedApps = Number(slaRow?.respondedApps || 0);

    let govPolicy: Row = {};
    try {
      govPolicy =
        typeof govRow?.val === "string" ? JSON.parse(govRow.val) : govRow?.val || {};
    } catch {
      govPolicy = {};
    }

    return {
      range,
      days,
      canViewRevenue,
      series,
      totals: {
        newUsers: series.reduce((s, x) => s + x.newUsers, 0),
        peakDau: series.reduce((m, x) => Math.max(m, x.activeUsers), 0),
        pageViews: series.reduce((s, x) => s + x.pageViews, 0),
        uniqueVisitors: series.reduce((s, x) => s + x.uniqueVisitors, 0),
        newJobs: series.reduce((s, x) => s + x.newJobs, 0),
        applications: series.reduce((s, x) => s + x.applications, 0),
        appsWithCv: series.reduce((s, x) => s + x.appsWithCv, 0),
        appsInfoOnly: series.reduce((s, x) => s + x.appsInfoOnly, 0),
        aiSessions: series.reduce((s, x) => s + x.aiSessions, 0),
        safetyBlocked: series.reduce((s, x) => s + x.safetyBlocked, 0),
        ...(canViewRevenue
          ? {
              adSpendVnd: series.reduce((s, x) => s + Number((x as Row).adSpendVnd || 0), 0),
            }
          : {}),
      },
      funnel: {
        APPLIED: funnelMap.get("APPLIED") || 0,
        HR_REVIEW: funnelMap.get("HR_REVIEW") || 0,
        INTERVIEW: funnelMap.get("INTERVIEW") || 0,
        OFFER: funnelMap.get("OFFER") || 0,
        HIRED: funnelMap.get("HIRED") || 0,
        REJECTED: funnelMap.get("REJECTED") || 0,
        responseRatePct:
          totalApps > 0 ? Math.round((respondedApps / totalApps) * 100) : 0,
        avgResponseHours:
          slaRow?.avgResponseHours != null
            ? Math.round(Number(slaRow.avgResponseHours) * 10) / 10
            : null,
        overdueSla48h: Number(slaRow?.overdueSla48h || 0),
      },
      topDomains: domainRows.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        shortLabel: d.shortLabel || d.name,
        jobCount: Number(d.jobCount || 0),
        appCount: Number(d.appCount || 0),
        questionCount: Number(d.questionCount || 0),
      })),
      companyTiers: tierRows.map((t) => ({
        tier: String(t.tier),
        total: Number(t.total || 0),
      })),
      safety: {
        scamConfirmedJobs: Number(scamSummary?.scamConfirmedJobs || 0),
        openClaims: Number(scamSummary?.openClaims || 0),
        pendingReports: Number(scamSummary?.pendingReports || 0),
        mutedBadReporters: Number(scamSummary?.mutedBadReporters || 0),
        aiCallsInRange: Number(aiEvalSummary?.totalCalls || 0),
        aiGuardrailTriggered: Number(aiEvalSummary?.guardrailTriggered || 0),
        aiCacheHits: Number(aiEvalSummary?.cacheHits || 0),
        llmBudget: {
          ...globalLlmBudget.snapshot(),
          maxHourly: Number(govPolicy.maxHourlyLlmCalls || 180),
          maxDaily: Number(govPolicy.maxDailyLlmCalls || 1500),
          emergencyFallback: Boolean(govPolicy.aiEmergencyFallback),
        },
      },
    };
  }

  @Get("analytics/export-csv") async exportAnalyticsCsv(
    @Req() request: Request,
    @Query("range") rawRange = "30d",
  ) {
    const data = await this.analytics(request, rawRange);
    const headers = [
      "Ngay",
      "LuotTruyCap",
      "KhachTruyCap",
      "NguoiDungMoi",
      "DAU",
      "TinTuyenDungMoi",
      "TongHoSo",
      "HoSoCoCV",
      "HoSoThongTin",
      "PhienLuyenAI",
      "BaiTestAI",
      "AnToanDaChan",
      ...(data.canViewRevenue ? ["ChiTieuQuangCaoVND", "ClickQuangCao"] : []),
    ];
    const lines = [headers.join(",")];
    for (const row of data.series) {
      const r = row as Row;
      const cols = [
        r.date,
        r.pageViews || 0,
        r.uniqueVisitors || 0,
        r.newUsers,
        r.activeUsers,
        r.newJobs,
        r.applications,
        r.appsWithCv,
        r.appsInfoOnly,
        r.aiSessions,
        r.aiTestSessions,
        r.safetyBlocked,
        ...(data.canViewRevenue ? [r.adSpendVnd || 0, r.adClicks || 0] : []),
      ];
      lines.push(cols.join(","));
    }
    return {
      filename: `hmb-life-analytics-${data.range}.csv`,
      csv: `\uFEFF${lines.join("\n")}`,
    };
  }

  @Get("users") async users(
    @Req() request: Request,
    @Query("q") q = "",
  ) {
    await requireAdminActor(this.db, request, false, ["USER_MANAGE", "ROLE_GRANT"]);
    const term = q.trim();
    const baseSelect = `
      SELECT u.id, u.email, u.username, u.role,
             u.is_root_admin AS isRootAdmin,
             u.false_report_strikes AS falseReportStrikes,
             u.report_muted_until AS reportMutedUntil,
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
    const [countsMap, bonusMap] = await Promise.all([
      getUserActivityCountsMap(this.db, ids),
      getUsersAiBonusTotalsMap(this.db, ids),
    ]);

    return rows.map((row) => {
      const c = countsMap.get(String(row.id)) || {
        totalCvCount: 0,
        distinctJobCvCount: 0,
        interviewCount: 0,
        offerOrHiredCount: 0,
      };
      const aiBonus = bonusMap.get(String(row.id)) || {
        bonusAll: 0,
        totalBonusCredits: 0,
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
        aiBonusAll: aiBonus.bonusAll,
        aiBonusTotal: aiBonus.totalBonusCredits,
        cvCount: c.distinctJobCvCount,
        totalCvCount: c.totalCvCount,
        interviewCount: c.interviewCount,
        adminPermissions: resolveUserPermissions(row),
        isSuperAdmin: isSuperAdmin(row),
        isRootAdmin: isRootAdmin(row),
        falseReportStrikes: Number(row.falseReportStrikes || 0),
        reportMutedUntil: row.reportMutedUntil || null,
      };
    });
  }

  @Get("users/:id/ai-credits")
  async getUserAiCredits(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    await requireAdminActor(this.db, request, false, ["USER_MANAGE", "AI_CONFIG", "MONETIZATION"]);
    validAdminId(id);
    const target = await this.db.one(
      `SELECT u.id, u.email, u.username, u.role, p.full_name AS fullName
       FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id
       WHERE u.id=? AND u.deleted_at IS NULL LIMIT 1`,
      [id],
    );
    if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");
    await ensureAiBonusTables(this.db);
    const [summary, ledger] = await Promise.all([
      getUserUsageSummary(this.db, id),
      this.db
        .all(
          `SELECT l.id, l.feature, l.delta, l.balance_after AS balanceAfter,
                  l.reason, l.created_at AS createdAt,
                  au.username AS actorHandle, au.email AS actorEmail
           FROM user_ai_bonus_ledger l
           LEFT JOIN users au ON au.id = l.actor_id
           WHERE l.user_id=?
           ORDER BY l.created_at DESC
           LIMIT 20`,
          [id],
        )
        .catch(() => []),
    ]);
    return {
      user: target,
      scopeLabels: AI_BONUS_SCOPE_LABELS,
      summary,
      ledger: ledger.map((row) => ({
        ...row,
        featureLabel:
          AI_BONUS_SCOPE_LABELS[String(row.feature) as keyof typeof AI_BONUS_SCOPE_LABELS] ||
          String(row.feature),
      })),
    };
  }

  @Post("users/:id/ai-credits")
  async adjustUserAiCredits(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, [
      "USER_MANAGE",
      "AI_CONFIG",
      "MONETIZATION",
    ]);
    validAdminId(id);
    const target = await this.db.one(
      "SELECT id, email, username FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");

    const mode = String(input.mode || "ADD").toUpperCase() === "SET" ? "SET" : "ADD";
    const result = await adjustUserAiBonusCredits({
      db: this.db,
      userId: id,
      actorId: admin.id,
      feature: input.feature ?? "ALL",
      mode,
      amount: Number(input.amount ?? 0),
      reason: typeof input.reason === "string" ? input.reason : undefined,
      resetTodayUsage: Boolean(input.resetTodayUsage),
    });

    await recordAdminAudit(
      this.db,
      admin.id,
      mode === "SET" ? "USER_AI_CREDITS_SET" : "USER_AI_CREDITS_ADJUST",
      "USER",
      id,
    );

    const summary = await getUserUsageSummary(this.db, id);
    return {
      ok: true,
      adjustment: result,
      summary,
    };
  }

  @Patch("users/:id/profile-meta")
  async updateUserProfileMeta(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, ["USER_MANAGE", "ROLE_GRANT"]);
    validAdminId(id);

    const existing = await this.db.one(
      "SELECT id, username, role, is_root_admin AS isRootAdmin, admin_permissions AS adminPermissions, is_verified AS isVerified, verification_status AS verificationStatus, star_tier AS starTier, star_tier_mode AS starTierMode, role_label AS roleLabel, can_create_company AS canCreateCompany FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    if (!existing) throw new BadRequestException("Không tìm thấy tài khoản.");
    assertCanModifyAdminTarget(admin, existing);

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

      await recordAdminAudit(db, admin.id, "USER_META_VERIFICATION_UPDATE", "USER", id);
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
    await requireAdminActor(this.db, request, false, ["USER_MANAGE", "OVERVIEW_VIEW"]);
    return getAdminCvAndStarAnalytics(this.db, Number(days) || 14);
  }

  @Put("star-tiers/config")
  async updateStarTierConfig(@Req() request: Request, @Body() input: Row) {
    const admin = await requireAdminActor(this.db, request, true, "USER_MANAGE");
    const nextConfig = await saveStarTierConfig(this.db, input, admin.id);
    const syncRes =
      input.syncNow !== false
        ? await syncAllAutoStarTiers(this.db)
        : { updatedCount: 0, totalChecked: 0 };
    await recordAdminAudit(this.db, admin.id, "STAR_TIER_CONFIG_UPDATE", "SYSTEM", "star-tiers");
    return { ok: true, config: nextConfig, ...syncRes };
  }

  @Post("star-tiers/sync")
  async syncStarTiers(@Req() request: Request) {
    const admin = await requireAdminActor(this.db, request, true, "USER_MANAGE");
    const res = await syncAllAutoStarTiers(this.db);
    await recordAdminAudit(this.db, admin.id, "STAR_TIER_SYNC_ALL", "SYSTEM", "star-tiers");
    return { ok: true, ...res };
  }

  @Put("users/:id/permissions") async setUserPermissions(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, "ROLE_GRANT");
    validAdminId(id);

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
        "SELECT id, username, role, is_root_admin AS isRootAdmin, admin_permissions AS adminPermissions FROM users WHERE id=? AND deleted_at IS NULL FOR UPDATE",
        [id],
      );
      if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");
      assertCanModifyAdminTarget(admin, target, {
        changingRoleOrPerms: true,
        requestedPerms: finalPerms,
        requestedRole: rawRole,
      });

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

      await recordAdminAudit(db, admin.id, "ROLE_PERMISSIONS_UPDATE", "USER", id);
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
    const admin = await requireAdminActor(this.db, request, true, "USER_MANAGE");
    validAdminId(id);
    if (!["SUSPEND", "RESTORE", "VERIFY", "UNVERIFY"].includes(input.action))
      throw new BadRequestException("Hành động không hợp lệ.");
    if (id === admin.id && input.action === "SUSPEND")
      throw new BadRequestException("Không thể khóa tài khoản của chính bạn.");
    return this.db.transaction(async (db) => {
      const target = await db.one(
        "SELECT id, username, role, is_root_admin AS isRootAdmin, admin_permissions AS adminPermissions FROM users WHERE id=? AND deleted_at IS NULL FOR UPDATE",
        [id],
      );
      if (!target) throw new BadRequestException("Không tìm thấy tài khoản.");
      assertCanModifyAdminTarget(admin, target);
      if (input.action === "SUSPEND") {
        if (
          isRootAdmin(target) ||
          target.role === "ADMIN" ||
          isSuperAdmin(target) ||
          (!isRootAdmin(admin) && hasAnyAdminPermission(target))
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
      await recordAdminAudit(db, admin.id, input.action, "USER", id);
      return { ok: true };
    });
  }

  @Get("audit") async auditLog(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "AUDIT_VIEW");
    return this.db.all(
      "SELECT a.id,a.action,a.target_type AS targetType,a.target_id AS targetId,a.created_at AS createdAt,u.email AS actorEmail,u.username AS actorHandle FROM admin_audit_log a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 150",
    );
  }
}
