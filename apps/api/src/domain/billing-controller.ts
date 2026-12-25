import { randomUUID } from "node:crypto";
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
import { actor, found, type Request } from "./access.js";
import { Database, type Row } from "./database.js";
import {
  activateSubscriptionForOrder,
  B2B_QUOTA_LABELS,
  FEATURE_LABELS,
  getUserUsageSummary,
  listSubscriptionPlans,
  updateSubscriptionPlan,
} from "./monetization.js";
import { requireOrgPermission } from "./org-rbac.js";
import { requireAdminPermission } from "./rbac.js";

@Controller("api/v1")
export class BillingController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get("billing/plans")
  async publicPlans(@Query("audience") audience?: string) {
    const cleanAudience =
      audience === "B2C" || audience === "B2B" ? audience : undefined;
    const [plans, vietQrRow] = await Promise.all([
      listSubscriptionPlans(this.db, cleanAudience),
      this.db
        .one(
          "SELECT setting_value FROM platform_settings WHERE setting_key='vietqr_bank_config' LIMIT 1",
        )
        .catch(() => null),
    ]);
    let savedBank: Record<string, string> | null = null;
    if (vietQrRow?.setting_value) {
      try {
        savedBank =
          typeof vietQrRow.setting_value === "string"
            ? JSON.parse(vietQrRow.setting_value)
            : (vietQrRow.setting_value as Record<string, string>);
      } catch {
        savedBank = null;
      }
    }
    return {
      plans: plans.filter((p) => p.isActive),
      vietQrBank: {
        bankName:
          savedBank?.bankName ||
          process.env.VIETQR_BANK_NAME ||
          "MB Bank (Ngân hàng Quân đội)",
        accountName:
          savedBank?.accountName ||
          process.env.VIETQR_ACCOUNT_NAME ||
          "HMB LIFE TECHNOLOGY",
        accountNumber:
          savedBank?.accountNumber ||
          process.env.VIETQR_ACCOUNT_NUMBER ||
          "LIEN-HE-ADMIN-DE-CAU-HINH",
        noteHint:
          savedBank?.noteHint ||
          process.env.VIETQR_NOTE_HINT ||
          "Giữ đúng mã đơn hàng khi chuyển khoản để hệ thống kích hoạt nhanh",
      },
    };
  }

  @Get("billing/me")
  async myBilling(@Req() request: Request) {
    const user = await actor(this.db, request);
    const [usageSummary, orders, myCompanies] = await Promise.all([
      getUserUsageSummary(this.db, user.id),
      this.db.all(
        `SELECT o.id, o.audience, o.plan_code AS planCode, o.billing_cycle AS billingCycle,
                o.amount_vnd AS amountVnd, o.payment_method AS paymentMethod,
                o.reference_code AS referenceCode, o.status, o.note, o.paid_at AS paidAt,
                o.created_at AS createdAt, c.name AS companyName
         FROM billing_orders o
         LEFT JOIN companies c ON c.id = o.company_id
         WHERE o.user_id = ?
         ORDER BY o.created_at DESC LIMIT 30`,
        [user.id],
      ),
      this.db.all(
        `SELECT c.id, c.name, cw.plan_tier AS planTier, cw.balance_vnd AS balanceVnd, cw.cv_credits AS cvCredits
         FROM company_members cm
         JOIN companies c ON c.id = cm.company_id
         LEFT JOIN company_wallets cw ON cw.company_id = c.id
         WHERE cm.user_id = ? AND cm.role IN ('OWNER','ADMIN')`,
        [user.id],
      ),
    ]);
    return {
      ...usageSummary,
      orders,
      myCompanies: myCompanies.map((c) => ({
        id: c.id,
        name: c.name,
        planTier: c.planTier || "STARTER",
        balanceVnd: Number(c.balanceVnd || 0),
        cvCredits: Number(c.cvCredits || 5),
      })),
    };
  }

  @Post("billing/orders")
  async createOrder(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    const planCode = String(input.planCode || "").trim().toUpperCase();
    const billingCycle =
      String(input.billingCycle || "MONTHLY").toUpperCase() === "YEARLY"
        ? "YEARLY"
        : "MONTHLY";
    const paymentMethodRaw = String(input.paymentMethod || "VIETQR").toUpperCase();

    const plans = await listSubscriptionPlans(this.db);
    const plan = plans.find((p) => p.code === planCode && p.isActive);
    if (!plan) throw new BadRequestException("Gói dịch vụ không tồn tại hoặc tạm ngưng.");

    const amountVnd =
      billingCycle === "YEARLY" ? plan.priceYearlyVnd : plan.priceMonthlyVnd;
    if (amountVnd <= 0) {
      throw new BadRequestException("Gói miễn phí không cần tạo đơn thanh toán.");
    }

    let companyId: string | null = null;
    if (plan.audience === "B2B") {
      companyId = typeof input.companyId === "string" ? input.companyId.trim() : "";
      if (!companyId) {
        throw new BadRequestException("Vui lòng chọn Tổ chức / Doanh nghiệp cần nâng cấp.");
      }
      await found(this.db, "companies", { id: companyId });
      await requireOrgPermission(this.db, user, companyId, "ORG_BILLING_MANAGE");
    }

    const referenceCode = `HMBLIFE-${plan.audience}-${randomUUID().slice(0, 8).toUpperCase()}`;

    // Instant activation if paying a B2B plan directly from Company Wallet balance
    if (plan.audience === "B2B" && paymentMethodRaw === "COMPANY_WALLET" && companyId) {
      return this.db.transaction(async (db) => {
        const wallet = await db.record("company_wallets", { companyId }, true);
        if (!wallet || Number(wallet.balanceVnd || 0) < amountVnd) {
          throw new BadRequestException(
            "Số dư ví doanh nghiệp chưa đủ. Vui lòng nạp thêm hoặc chọn chuyển khoản VietQR.",
          );
        }
        const nextBalance = Number(wallet.balanceVnd) - amountVnd;
        await db.write(
          "company_wallets",
          {
            balanceVnd: nextBalance,
            totalSpentVnd: Number(wallet.totalSpentVnd || 0) + amountVnd,
          },
          { companyId },
        );
        await db.write("wallet_transactions", {
          companyId,
          actorId: user.id,
          kind: "PLAN_UPGRADE",
          amountVnd: -amountVnd,
          balanceAfterVnd: nextBalance,
          referenceCode,
          note: `Nâng cấp gói tổ chức ${plan.name} (${billingCycle === "YEARLY" ? "Năm" : "Tháng"})`,
        });
        const order = await db.write("billing_orders", {
          userId: user.id,
          companyId,
          audience: "B2B",
          planCode: plan.code,
          billingCycle,
          amountVnd,
          paymentMethod: "COMPANY_WALLET",
          referenceCode,
          status: "PAID",
          note: `Thanh toán bằng Ví Doanh nghiệp`,
          approvedBy: user.id,
          paidAt: new Date().toISOString(),
        });
        await activateSubscriptionForOrder(db, order, user.id);
        return {
          ...order,
          activatedImmediately: true,
          message: `Đã nâng cấp thành công tổ chức lên gói ${plan.name}!`,
        };
      });
    }

    // Anti-spam guard: cap concurrent PENDING orders per user so Admin queue cannot be flooded
    const pendingRow = await this.db.one(
      "SELECT COUNT(*) AS total FROM billing_orders WHERE user_id=? AND status='PENDING'",
      [user.id],
    );
    if (Number(pendingRow?.total || 0) >= 5) {
      throw new BadRequestException(
        "Bạn đang có nhiều đơn thanh toán chờ đối soát. Vui lòng hoàn tất hoặc chờ duyệt các đơn hiện có trước khi tạo đơn mới.",
      );
    }

    // Standard VietQR transfer order -> Admin confirms in /admin -> Billing
    const order = await this.db.write("billing_orders", {
      userId: user.id,
      companyId,
      audience: plan.audience,
      planCode: plan.code,
      billingCycle,
      amountVnd,
      paymentMethod: "VIETQR",
      referenceCode,
      status: "PENDING",
      note:
        typeof input.note === "string" && input.note.trim()
          ? input.note.trim().slice(0, 260)
          : `Đăng ký gói ${plan.name} (${billingCycle === "YEARLY" ? "1 năm" : "1 tháng"})`,
    });

    return {
      ...order,
      activatedImmediately: false,
      message: `Đã tạo mã đơn thanh toán ${referenceCode}. Sau khi chuyển khoản VietQR, Quản trị viên sẽ đối soát và kích hoạt ngay.`,
    };
  }

  @Get("admin/billing/overview")
  async adminBillingOverview(@Req() request: Request) {
    const admin = await actor(this.db, request);
    requireAdminPermission(admin, "MONETIZATION");

    const [plans, orders, activeSubs, aiUsageRows] = await Promise.all([
      listSubscriptionPlans(this.db),
      this.db.all(
        `SELECT o.id, o.user_id AS userId, o.company_id AS companyId, o.audience,
                o.plan_code AS planCode, o.billing_cycle AS billingCycle,
                o.amount_vnd AS amountVnd, o.payment_method AS paymentMethod,
                o.reference_code AS referenceCode, o.status, o.note,
                o.paid_at AS paidAt, o.created_at AS createdAt,
                u.email AS userEmail, u.username AS userHandle, p.full_name AS userName,
                c.name AS companyName
         FROM billing_orders o
         JOIN users u ON u.id = o.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN companies c ON c.id = o.company_id
         ORDER BY FIELD(o.status,'PENDING','PAID','REJECTED','CANCELLED'), o.created_at DESC
         LIMIT 120`,
      ),
      this.db.all(
        `SELECT s.plan_code AS planCode, COUNT(*) AS total
         FROM user_subscriptions s
         WHERE s.status='ACTIVE' AND (s.expires_at IS NULL OR s.expires_at > UTC_TIMESTAMP(3))
         GROUP BY s.plan_code`,
      ),
      this.db.all(
        `SELECT feature, SUM(used_count) AS totalUsed, COUNT(DISTINCT user_id) AS uniqueUsers
         FROM ai_daily_usage
         WHERE usage_date >= DATE_SUB(UTC_DATE(), INTERVAL 13 DAY)
         GROUP BY feature
         ORDER BY totalUsed DESC`,
      ),
    ]);

    const totalPaidVnd = orders
      .filter((o) => o.status === "PAID")
      .reduce((sum, o) => sum + Number(o.amountVnd || 0), 0);
    const pendingOrdersCount = orders.filter((o) => o.status === "PENDING").length;

    return {
      plans,
      quotaLabels: {
        B2C: FEATURE_LABELS,
        B2B: B2B_QUOTA_LABELS,
      },
      orders: orders.map((o) => ({
        ...o,
        amountVnd: Number(o.amountVnd || 0),
      })),
      summary: {
        totalPaidVnd,
        pendingOrdersCount,
        activePaidUsers: activeSubs.reduce((s, r) => s + Number(r.total || 0), 0),
        subscribersByPlan: activeSubs.map((r) => ({
          planCode: r.planCode,
          total: Number(r.total || 0),
        })),
      },
      aiUsage14d: aiUsageRows.map((r) => ({
        feature: r.feature,
        totalUsed: Number(r.totalUsed || 0),
        uniqueUsers: Number(r.uniqueUsers || 0),
      })),
    };
  }

  @Put("admin/billing/plans/:code")
  async adminUpdatePlan(
    @Req() request: Request,
    @Param("code") code: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "MONETIZATION");
    const updated = await updateSubscriptionPlan(
      this.db,
      code.trim().toUpperCase(),
      input,
    );
    await this.db
      .run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(UUID(),?,?,?,?)",
        [admin.id, "BILLING_PLAN_UPDATE", "PLAN", updated.code],
      )
      .catch(() => {});
    return updated;
  }

  @Patch("admin/billing/orders/:id")
  async adminProcessOrder(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "MONETIZATION");
    const action = String(input.action || "").toUpperCase();
    if (!["APPROVE", "REJECT"].includes(action)) {
      throw new BadRequestException("Hành động duyệt đơn không hợp lệ.");
    }

    return this.db.transaction(async (db) => {
      const order = await found(db, "billing_orders", { id }, true);
      if (order.status !== "PENDING") {
        throw new BadRequestException("Đơn thanh toán này đã được xử lý trước đó.");
      }
      if (action === "APPROVE") {
        await db.write(
          "billing_orders",
          {
            status: "PAID",
            approvedBy: admin.id,
            paidAt: new Date().toISOString(),
          },
          { id },
        );
        await activateSubscriptionForOrder(db, order, admin.id);
      } else {
        await db.write(
          "billing_orders",
          {
            status: "REJECTED",
            approvedBy: admin.id,
            note:
              typeof input.reason === "string" && input.reason.trim()
                ? input.reason.trim().slice(0, 260)
                : order.note,
          },
          { id },
        );
      }
      await db
        .run(
          "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(UUID(),?,?,?,?)",
          [admin.id, `BILLING_ORDER_${action}`, "BILLING_ORDER", id],
        )
        .catch(() => {});
      return { ok: true, status: action === "APPROVE" ? "PAID" : "REJECTED" };
    });
  }

  @Post("admin/billing/grant")
  async adminGrantPlan(@Req() request: Request, @Body() input: Row) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "MONETIZATION");
    const planCode = String(input.planCode || "").trim().toUpperCase();
    const plans = await listSubscriptionPlans(this.db);
    const plan = plans.find((p) => p.code === planCode);
    if (!plan) throw new BadRequestException("Không tìm thấy mã gói dịch vụ.");

    const billingCycle =
      String(input.billingCycle || "MONTHLY").toUpperCase() === "YEARLY"
        ? "YEARLY"
        : "MONTHLY";
    const targetUserId =
      typeof input.userId === "string" ? input.userId.trim() : admin.id;
    const companyId =
      typeof input.companyId === "string" && input.companyId.trim()
        ? input.companyId.trim()
        : null;

    if (plan.audience === "B2B" && !companyId) {
      throw new BadRequestException("Cần chọn doanh nghiệp khi cấp gói B2B.");
    }
    await found(this.db, "users", { id: targetUserId });
    if (companyId) {
      await found(this.db, "companies", { id: companyId });
    }

    return this.db.transaction(async (db) => {
      const order = await db.write("billing_orders", {
        userId: targetUserId,
        companyId,
        audience: plan.audience,
        planCode: plan.code,
        billingCycle,
        amountVnd: 0,
        paymentMethod: "ADMIN_GRANT",
        referenceCode: `GRANT-${randomUUID().slice(0, 8).toUpperCase()}`,
        status: "PAID",
        note:
          typeof input.note === "string" && input.note.trim()
            ? input.note.trim().slice(0, 260)
            : `Admin cấp gói ${plan.name}`,
        approvedBy: admin.id,
        paidAt: new Date().toISOString(),
      });
      await activateSubscriptionForOrder(db, order, admin.id);
      await db
        .run(
          "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(UUID(),?,?,?,?)",
          [admin.id, "BILLING_ADMIN_GRANT", plan.audience, companyId || targetUserId],
        )
        .catch(() => {});
      return { ok: true, order };
    });
  }
}
