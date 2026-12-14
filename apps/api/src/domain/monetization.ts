import { randomUUID } from "node:crypto";
import { BadRequestException, HttpException, HttpStatus } from "@nestjs/common";
import type { Database, Row } from "./database.js";
import { hasAdminPermission } from "./rbac.js";

export type AiFeatureKey =
  | "mockEvalDaily"
  | "voiceSttDaily"
  | "voiceTtsDaily"
  | "eduAiDaily"
  | "cvEnhanceDaily"
  | "companyQaDaily"
  | "studyDeckMonthly";

const FEATURE_LABELS: Record<AiFeatureKey, string> = {
  mockEvalDaily: "Chấm điểm Phỏng vấn AI",
  voiceSttDaily: "Ghi âm chuyển chữ AI Gemini",
  voiceTtsDaily: "Đọc câu hỏi giọng Việt AI Gemini",
  eduAiDaily: "Gia sư AI & Bôi đen giải thích trong Edu",
  cvEnhanceDaily: "Nâng cấp nội dung CV AI",
  companyQaDaily: "Hỏi đáp Doanh nghiệp AI",
  studyDeckMonthly: "Tạo bộ Slide NotebookLM từ tài liệu",
};

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val == null) return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export interface SubscriptionPlanDto {
  code: string;
  audience: "B2C" | "B2B";
  name: string;
  tagline: string;
  priceMonthlyVnd: number;
  priceYearlyVnd: number;
  quotas: Record<string, number>;
  features: string[];
  sortOrder: number;
  isActive: boolean;
}

export async function listSubscriptionPlans(
  db: Database,
  audience?: "B2C" | "B2B",
): Promise<SubscriptionPlanDto[]> {
  const rows = audience
    ? await db.all(
        "SELECT * FROM subscription_plans WHERE audience=? ORDER BY sort_order ASC, price_monthly_vnd ASC",
        [audience],
      )
    : await db.all(
        "SELECT * FROM subscription_plans ORDER BY audience ASC, sort_order ASC, price_monthly_vnd ASC",
      );

  return rows.map((r) => ({
    code: String(r.code),
    audience: r.audience === "B2B" ? "B2B" : "B2C",
    name: String(r.name),
    tagline: String(r.tagline || ""),
    priceMonthlyVnd: Number(r.price_monthly_vnd || 0),
    priceYearlyVnd: Number(r.price_yearly_vnd || 0),
    quotas: parseJsonField<Record<string, number>>(r.quotas, {}),
    features: parseJsonField<string[]>(r.features, []),
    sortOrder: Number(r.sort_order || 0),
    isActive: Boolean(r.is_active),
  }));
}

export async function getActiveUserPlan(
  db: Database,
  userId: string,
): Promise<{
  plan: SubscriptionPlanDto;
  subscription: Row | null;
}> {
  const plans = await listSubscriptionPlans(db, "B2C");
  const freePlan =
    plans.find((p) => p.code === "FREE") ||
    plans[0] || {
      code: "FREE",
      audience: "B2C" as const,
      name: "Miễn phí",
      tagline: "",
      priceMonthlyVnd: 0,
      priceYearlyVnd: 0,
      quotas: {
        mockEvalDaily: 3,
        voiceSttDaily: 2,
        voiceTtsDaily: 5,
        eduAiDaily: 10,
        studyDeckMonthly: 2,
        studyMaxSources: 2,
        cvEnhanceDaily: 5,
        companyQaDaily: 5,
      },
      features: [],
      sortOrder: 1,
      isActive: true,
    };

  const sub = await db
    .one(
      `SELECT id, plan_code AS planCode, billing_cycle AS billingCycle, status, started_at AS startedAt, expires_at AS expiresAt
       FROM user_subscriptions
       WHERE user_id=? AND status='ACTIVE'
         AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(3))
       LIMIT 1`,
      [userId],
    )
    .catch(() => null);

  if (!sub) return { plan: freePlan, subscription: null };
  const matched = plans.find((p) => p.code === String(sub.planCode)) || freePlan;
  return { plan: matched, subscription: sub };
}

export async function getUserUsageSummary(db: Database, userId: string) {
  const { plan, subscription } = await getActiveUserPlan(db, userId);
  const todayRows = await db
    .all(
      "SELECT feature, used_count AS usedCount FROM ai_daily_usage WHERE user_id=? AND usage_date=UTC_DATE()",
      [userId],
    )
    .catch(() => []);
  const monthDeckRow = await db
    .one(
      "SELECT COALESCE(SUM(used_count), 0) AS total FROM ai_daily_usage WHERE user_id=? AND feature='studyDeckMonthly' AND usage_date >= DATE_FORMAT(UTC_DATE(), '%Y-%m-01')",
      [userId],
    )
    .catch(() => null);

  const usedMap: Record<string, number> = {};
  for (const r of todayRows) {
    usedMap[String(r.feature)] = Number(r.usedCount || 0);
  }
  usedMap.studyDeckMonthly = Number(monthDeckRow?.total || 0);

  const usage = (Object.keys(FEATURE_LABELS) as AiFeatureKey[]).map((key) => {
    const limit = Number(plan.quotas[key] ?? 10);
    const used = Number(usedMap[key] || 0);
    return {
      feature: key,
      label: FEATURE_LABELS[key],
      used,
      limit,
      unlimited: limit >= 9999,
      remaining: limit >= 9999 ? 9999 : Math.max(0, limit - used),
    };
  });

  return { plan, subscription, usage };
}

/**
 * Persistent database-backed AI quota enforcement tied to the user's active B2C plan.
 * Admins bypass quota ceilings smoothly so operations and QA never get blocked.
 */
export async function consumePersistentAiQuota(
  db: Database,
  user: Row,
  feature: AiFeatureKey,
): Promise<{ used: number; limit: number; planCode: string }> {
  const { plan } = await getActiveUserPlan(db, String(user.id));
  const limit = Number(plan.quotas[feature] ?? 10);
  const bypass = user.role === "ADMIN" || hasAdminPermission(user, "AI_CONFIG");

  if (!bypass && limit < 9999) {
    const usedRow =
      feature === "studyDeckMonthly"
        ? await db.one(
            "SELECT COALESCE(SUM(used_count), 0) AS total FROM ai_daily_usage WHERE user_id=? AND feature='studyDeckMonthly' AND usage_date >= DATE_FORMAT(UTC_DATE(), '%Y-%m-01')",
            [user.id],
          )
        : await db.one(
            "SELECT used_count AS total FROM ai_daily_usage WHERE user_id=? AND usage_date=UTC_DATE() AND feature=? LIMIT 1",
            [user.id, feature],
          );
    const current = Number(usedRow?.total || 0);
    if (current >= limit) {
      throw new HttpException(
        `Bạn đã dùng hết ${limit} lượt ${FEATURE_LABELS[feature]} của gói ${plan.name}. Hãy nâng cấp gói tại trang Bảng giá (/pricing) để tiếp tục không gián đoạn.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  await db
    .run(
      `INSERT INTO ai_daily_usage (user_id, usage_date, feature, used_count, updated_at)
       VALUES (?, UTC_DATE(), ?, 1, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE used_count = used_count + 1, updated_at = UTC_TIMESTAMP(3)`,
      [user.id, feature],
    )
    .catch(() => {});

  return { used: 1, limit, planCode: plan.code };
}

export async function activateSubscriptionForOrder(
  db: Database,
  order: Row,
  approverId: string | null,
) {
  const durationDays = order.billingCycle === "YEARLY" ? 365 : 30;
  const expiresAt = new Date(Date.now() + durationDays * 86_400_000).toISOString();

  if (order.audience === "B2C") {
    const existing = await db.one(
      "SELECT id FROM user_subscriptions WHERE user_id=? LIMIT 1",
      [order.userId],
    );
    if (existing) {
      await db.run(
        `UPDATE user_subscriptions
         SET plan_code=?, billing_cycle=?, status='ACTIVE', started_at=UTC_TIMESTAMP(3), expires_at=?, granted_by=?, updated_at=UTC_TIMESTAMP(3)
         WHERE user_id=?`,
        [order.planCode, order.billingCycle, expiresAt, approverId, order.userId],
      );
    } else {
      await db.run(
        `INSERT INTO user_subscriptions (id, user_id, plan_code, billing_cycle, status, started_at, expires_at, granted_by)
         VALUES (?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP(3), ?, ?)`,
        [randomUUID(), order.userId, order.planCode, order.billingCycle, expiresAt, approverId],
      );
    }
    await db
      .write("notifications", {
        userId: order.userId,
        type: "SUBSCRIPTION_ACTIVE",
        title: `Đã kích hoạt gói ${order.planCode}`,
        body: `Gói dịch vụ cá nhân ${order.planCode} đã được kích hoạt thành công (${durationDays} ngày).`,
        data: { planCode: order.planCode, url: "/pricing" },
      })
      .catch(() => {});
  } else if (order.audience === "B2B" && order.companyId && order.planCode === "WALLET_TOPUP") {
    const amountVnd = Number(order.amountVnd || 0);
    if (!Number.isSafeInteger(amountVnd) || amountVnd <= 0) {
      throw new BadRequestException("Số tiền nạp ví không hợp lệ.");
    }
    const wallet = await db.record("company_wallets", { companyId: order.companyId }, true);
    const nextBalance = Number(wallet?.balanceVnd || 0) + amountVnd;
    const nextDeposited = Number(wallet?.totalDepositedVnd || 0) + amountVnd;
    if (wallet) {
      await db.write(
        "company_wallets",
        { balanceVnd: nextBalance, totalDepositedVnd: nextDeposited },
        { companyId: order.companyId },
      );
    } else {
      await db.write("company_wallets", {
        companyId: order.companyId,
        balanceVnd: nextBalance,
        totalDepositedVnd: nextDeposited,
        totalSpentVnd: 0,
        planTier: "STARTER",
        cvCredits: 10,
      });
    }
    await db.write("wallet_transactions", {
      companyId: order.companyId,
      actorId: approverId || order.userId,
      kind: "TOPUP",
      amountVnd,
      balanceAfterVnd: nextBalance,
      referenceCode: String(order.referenceCode || `TOPUP-${randomUUID().slice(0, 8).toUpperCase()}`),
      note:
        typeof order.note === "string" && order.note.trim()
          ? order.note.slice(0, 200)
          : "Nạp ngân sách quảng cáo VietQR (đã đối soát)",
    });
    await db
      .write("notifications", {
        userId: order.userId,
        type: "SUBSCRIPTION_ACTIVE",
        title: `Đã cộng ${amountVnd.toLocaleString("vi-VN")} VNĐ vào Ví Doanh nghiệp`,
        body: `Đơn nạp ngân sách ${order.referenceCode} đã được đối soát và cộng vào ví doanh nghiệp.`,
        data: { companyId: order.companyId, url: "/workspace" },
      })
      .catch(() => {});
  } else if (order.audience === "B2B" && order.companyId) {
    const plans = await listSubscriptionPlans(db, "B2B");
    const plan = plans.find((p) => p.code === order.planCode);
    const creditsToAdd = Number(plan?.quotas?.monthlyCvCredits || 100);
    const wallet = await db.record("company_wallets", { companyId: order.companyId });
    if (wallet) {
      await db.run(
        "UPDATE company_wallets SET plan_tier=?, cv_credits=cv_credits+? WHERE company_id=?",
        [order.planCode, creditsToAdd, order.companyId],
      );
    } else {
      await db.write("company_wallets", {
        companyId: order.companyId,
        balanceVnd: 0,
        totalDepositedVnd: 0,
        totalSpentVnd: 0,
        planTier: order.planCode,
        cvCredits: creditsToAdd,
      });
    }
    await db
      .write("notifications", {
        userId: order.userId,
        type: "SUBSCRIPTION_ACTIVE",
        title: `Đã nâng cấp Tổ chức lên gói ${order.planCode}`,
        body: `Không gian doanh nghiệp đã kích hoạt gói ${order.planCode} (+${creditsToAdd} lượt sàng lọc CV AI).`,
        data: { planCode: order.planCode, url: "/workspace" },
      })
      .catch(() => {});
  }
}

export async function updateSubscriptionPlan(
  db: Database,
  code: string,
  input: Row,
): Promise<SubscriptionPlanDto> {
  const existing = await db.one(
    "SELECT * FROM subscription_plans WHERE code=? LIMIT 1",
    [code],
  );
  if (!existing) throw new BadRequestException("Không tìm thấy gói dịch vụ.");

  const name =
    typeof input.name === "string" && input.name.trim()
      ? input.name.trim().slice(0, 100)
      : String(existing.name);
  const tagline =
    typeof input.tagline === "string"
      ? input.tagline.trim().slice(0, 220)
      : String(existing.tagline || "");
  const priceMonthlyVnd = Math.max(
    0,
    Math.round(Number(input.priceMonthlyVnd ?? existing.price_monthly_vnd)),
  );
  const priceYearlyVnd = Math.max(
    0,
    Math.round(Number(input.priceYearlyVnd ?? existing.price_yearly_vnd)),
  );
  const prevQuotas = parseJsonField<Record<string, number>>(existing.quotas, {});
  const nextQuotas =
    input.quotas && typeof input.quotas === "object"
      ? { ...prevQuotas, ...(input.quotas as Record<string, number>) }
      : prevQuotas;
  const nextFeatures = Array.isArray(input.features)
    ? input.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 12)
    : parseJsonField<string[]>(existing.features, []);
  const isActive =
    input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active);

  await db.run(
    `UPDATE subscription_plans
     SET name=?, tagline=?, price_monthly_vnd=?, price_yearly_vnd=?, quotas=?, features=?, is_active=?, updated_at=UTC_TIMESTAMP(3)
     WHERE code=?`,
    [
      name,
      tagline,
      priceMonthlyVnd,
      priceYearlyVnd,
      JSON.stringify(nextQuotas),
      JSON.stringify(nextFeatures),
      isActive,
      code,
    ],
  );

  const all = await listSubscriptionPlans(db);
  return all.find((p) => p.code === code)!;
}
