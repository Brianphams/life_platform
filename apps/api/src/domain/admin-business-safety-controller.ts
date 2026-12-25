import {
  BadRequestException,
  Body,
  Controller,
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
  evaluateContentSafety,
  getSafetyFilterConfig,
  saveSafetyFilterConfig,
  type SafetyScope,
} from "./content-safety.js";
import {
  recordAdminAudit,
  requireAdminActor,
  validAdminId,
} from "./admin-shared.js";

@Controller("api/v1/admin")
export class AdminBusinessSafetyController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("posts") async posts(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, ["CONTENT_MANAGE", "MODERATION_REPORTS"]);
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
    const admin = await requireAdminActor(this.db, request, true, ["CONTENT_MANAGE", "MODERATION_REPORTS"]);
    validAdminId(id);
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
      await recordAdminAudit(db, admin.id, input.action, "POST", id);
      return { ok: true };
    });
  }

  @Get("monetization") async monetization(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "MONETIZATION");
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
    const admin = await requireAdminActor(this.db, request, true, "MONETIZATION");
    validAdminId(id);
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
        await recordAdminAudit(db, admin.id, "AD_MANUAL_HOT_UPDATE", "CAMPAIGN", id);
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
      await recordAdminAudit(db, admin.id, `AD_${action}`, "CAMPAIGN", id);
      return { ok: true };
    });
  }

  @Get("safety-config") async getSafetyConfig(@Req() request: Request) {
    await requireAdminActor(this.db, request, false, "SAFETY_FILTER");
    return getSafetyFilterConfig(this.db);
  }

  @Put("safety-config") async updateSafetyConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const admin = await requireAdminActor(this.db, request, true, "SAFETY_FILTER");
    const saved = await saveSafetyFilterConfig(this.db, input || {}, admin.id);
    await recordAdminAudit(this.db, admin.id, "SAFETY_CONFIG_UPDATE", "SYSTEM", admin.id);
    return saved;
  }

  @Post("safety-test") async testSafetyConfig(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    await requireAdminActor(this.db, request, true, "SAFETY_FILTER");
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
    await requireAdminActor(this.db, request, false, "SAFETY_FILTER");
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
}
