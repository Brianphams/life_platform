"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Buildings,
  CheckCircle,
  Copy,
  Crown,
  QrCode,
  Sparkle,
  User,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd as formatVndNum } from "../lib/format";

type PlanItem = {
  code: string;
  audience: "B2C" | "B2B";
  name: string;
  tagline: string;
  priceMonthlyVnd: number;
  priceYearlyVnd: number;
  quotas: Record<string, number>;
  features: string[];
};

type UsageRow = {
  feature: string;
  label: string;
  used: number;
  limit: number;
  unlimited: boolean;
  remaining: number;
};

const formatVnd = (n: number) => (n <= 0 ? "Miễn phí" : formatVndNum(n));

export function PricingHub() {
  const [audience, setAudience] = useState<"B2C" | "B2B">("B2C");
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [bankInfo, setBankInfo] = useState<Record<string, string> | null>(null);
  const [myPlanCode, setMyPlanCode] = useState("FREE");
  const [bonusCreditsTotal, setBonusCreditsTotal] = useState(0);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [orders, setOrders] = useState<Record<string, any>[]>([]);
  const [myCompanies, setMyCompanies] = useState<
    Array<{ id: string; name: string; planTier: string; balanceVnd: number }>
  >([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [checkoutPlan, setCheckoutPlan] = useState<PlanItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"VIETQR" | "COMPANY_WALLET">("VIETQR");
  const [createdOrder, setCreatedOrder] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copiedRef, setCopiedRef] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/billing/plans", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPlans(Array.isArray(data?.plans) ? data.plans : []);
        setBankInfo(data?.vietQrBank || null);
      }
      const me = await accountRequest("billing/me").catch(() => null);
      if (me) {
        setMyPlanCode(me.plan?.code || "FREE");
        setBonusCreditsTotal(Number(me.bonusCredits?.total || 0));
        setUsage(Array.isArray(me.usage) ? me.usage : []);
        setOrders(Array.isArray(me.orders) ? me.orders : []);
        const comps = Array.isArray(me.myCompanies) ? me.myCompanies : [];
        setMyCompanies(comps);
        if (comps[0] && !selectedCompanyId) setSelectedCompanyId(comps[0].id);
      }
    } catch {
      // ignore guest state
    }
  }, [selectedCompanyId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function submitOrder() {
    if (!checkoutPlan) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await accountRequest("billing/orders", "POST", {
        planCode: checkoutPlan.code,
        billingCycle: cycle,
        companyId: checkoutPlan.audience === "B2B" ? selectedCompanyId : undefined,
        paymentMethod:
          checkoutPlan.audience === "B2B" ? paymentMethod : "VIETQR",
      });
      setCreatedOrder(res);
      setNotice(res.message || "Đã tạo đơn đăng ký gói thành công.");
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tạo đơn nâng cấp gói.",
      );
    } finally {
      setBusy(false);
    }
  }

  const visiblePlans = plans.filter((p) => p.audience === audience);

  return (
    <div className="portal-container" style={{ maxWidth: 1180 }}>
      <header className="portal-header" style={{ marginBottom: 20 }}>
        <nav className="portal-breadcrumb" aria-label="Đường dẫn">
          <Link href="/">Trang chủ</Link>
          <span>/</span>
          <span>Gói dịch vụ & Nâng cấp AI</span>
        </nav>
        <div className="portal-title-row">
          <div>
            <p className="eyebrow">GÓI DỊCH VỤ HMB LIFE</p>
            <h1 className="portal-title">Nâng cấp Trợ lý AI, Phỏng vấn & Tuyển dụng Doanh nghiệp</h1>
            <p className="portal-desc">
              Mở khóa toàn bộ hạn mức Trợ lý AI phỏng vấn, Giọng nói AI tiếng Việt tự nhiên, học liệu thông minh đa tệp, CV Studio AI và phân quyền tổ chức.
            </p>
          </div>
        </div>
      </header>

      {notice && (
        <p role="status" className="admin-alert admin-alert-ok" style={{ marginBottom: 14 }}>
          <CheckCircle size={17} weight="fill" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error" style={{ marginBottom: 14 }}>
          {error}
        </p>
      )}

      {/* Audience & Billing Cycle Controls */}
      <div className="pricing-toolbar">
        <div className="notif-tabs-bar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`notif-tab-btn ${audience === "B2C" ? "is-active" : ""}`}
            onClick={() => setAudience("B2C")}
          >
            <User size={15} /> Cá nhân (AI & Sự nghiệp)
          </button>
          <button
            type="button"
            className={`notif-tab-btn ${audience === "B2B" ? "is-active" : ""}`}
            onClick={() => setAudience("B2B")}
          >
            <Buildings size={15} /> Tổ chức & Doanh nghiệp
          </button>
        </div>

        <div className="notif-tabs-bar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`notif-tab-btn ${cycle === "MONTHLY" ? "is-active" : ""}`}
            onClick={() => setCycle("MONTHLY")}
          >
            Thanh toán Tháng
          </button>
          <button
            type="button"
            className={`notif-tab-btn ${cycle === "YEARLY" ? "is-active" : ""}`}
            onClick={() => setCycle("YEARLY")}
          >
            Thanh toán Năm <span className="notif-tab-count">-25%</span>
          </button>
        </div>
      </div>

      {/* Pricing Cards */}
      <div className="pricing-grid">
        {visiblePlans.map((p, idx) => {
          const price = cycle === "YEARLY" ? p.priceYearlyVnd : p.priceMonthlyVnd;
          const isFeatured = idx === 1;
          const isElite = idx === 2;
          const isCurrent =
            p.audience === "B2C" && p.code === myPlanCode;
          return (
            <article
              key={p.code}
              className={`panel pricing-card ${isFeatured ? "is-featured" : ""} ${isElite ? "is-elite" : ""}`}
            >
              <div className="pricing-card-head">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <h2>{p.name}</h2>
                  {isFeatured && (
                    <span className="rag-chip">
                      <Crown size={12} weight="fill" /> Phổ biến nhất
                    </span>
                  )}
                  {isCurrent && (
                    <span className="adm-status adm-status-ok">Gói hiện tại</span>
                  )}
                </div>
                <p>{p.tagline}</p>
              </div>

              <div className="pricing-price-box">
                <strong className="mono">{formatVnd(price)}</strong>
                {price > 0 && (
                  <span>/ {cycle === "YEARLY" ? "năm" : "tháng"}</span>
                )}
              </div>

              <ul className="pricing-features">
                {p.features.map((feat, i) => (
                  <li key={i}>
                    <CheckCircle size={15} weight="fill" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                className={
                  isFeatured
                    ? "btn btn-primary"
                    : isElite
                      ? "btn pricing-btn-elite"
                      : "btn btn-outline"
                }
                style={{ width: "100%", marginTop: "auto" }}
                disabled={price <= 0 || isCurrent}
                onClick={() => {
                  setCheckoutPlan(p);
                  setCreatedOrder(null);
                  setPaymentMethod(p.audience === "B2B" ? "COMPANY_WALLET" : "VIETQR");
                }}
              >
                {price <= 0
                  ? "Đang bao gồm mặc định"
                  : isCurrent
                    ? "Đang sử dụng gói này"
                    : `Đăng ký gói ${p.name}`}
              </button>
            </article>
          );
        })}
      </div>

      {/* Live AI Quota Usage Strip for Signed-In User */}
      {usage.length > 0 && (
        <section className="panel" style={{ marginTop: 22, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                <Sparkle size={17} weight="fill" style={{ color: "var(--accent)", verticalAlign: "-2px" }} />{" "}
                Hạn mức sử dụng AI hôm nay của bạn (Gói {myPlanCode})
              </h2>
              <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--muted)" }}>
                Tự động làm mới lúc 00:00 mỗi ngày (riêng bộ Slide NotebookLM tính theo tháng).
                {bonusCreditsTotal > 0 && (
                  <strong style={{ color: "var(--accent)", marginLeft: 8 }}>
                    ✨ Bạn đang có +{formatDotNumber(bonusCreditsTotal)} lượt hỏi AI thưởng (dùng tự động khi hết lượt gói ngày).
                  </strong>
                )}
              </p>
            </div>
          </div>
          <div className="pricing-usage-grid">
            {usage.map((u) => {
              const pct = u.unlimited
                ? 8
                : Math.min(100, Math.round((u.used / Math.max(1, u.limit)) * 100));
              return (
                <div key={u.feature} className="pricing-usage-card">
                  <div className="adm-bucket-top">
                    <span>{u.label}</span>
                    <strong className="mono">
                      {u.unlimited
                        ? `${formatDotNumber(u.used)} / ∞`
                        : `${formatDotNumber(u.used)} / ${formatDotNumber(u.limit)}`}
                    </strong>
                  </div>
                  <div className="adm-progress-track">
                    <div
                      className="adm-progress-fill"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        background: pct >= 90 ? "#ef4444" : "var(--accent)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Billing Orders */}
      {orders.length > 0 && (
        <section className="panel" style={{ marginTop: 18, padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Lịch sử đăng ký gói của bạn</h2>
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Gói</th>
                  <th>Số tiền</th>
                  <th>Phương thức</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="mono"><strong>{o.referenceCode}</strong></td>
                    <td>{o.planCode} ({o.billingCycle === "YEARLY" ? "Năm" : "Tháng"})</td>
                    <td className="mono">{formatVnd(Number(o.amountVnd || 0))}</td>
                    <td>{o.paymentMethod}</td>
                    <td>
                      <span
                        className={`adm-status ${
                          o.status === "PAID"
                            ? "adm-status-ok"
                            : o.status === "PENDING"
                              ? "adm-status-warn"
                              : "adm-status-err"
                        }`}
                      >
                        {o.status === "PAID"
                          ? "Đã kích hoạt"
                          : o.status === "PENDING"
                            ? "Chờ đối soát VietQR"
                            : o.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Checkout Modal (VietQR + Company Wallet) */}
      {checkoutPlan && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Đăng ký gói ${checkoutPlan.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setCheckoutPlan(null);
          }}
        >
          <div className="adm-rbac-modal" style={{ maxWidth: 540 }}>
            <header className="adm-rbac-head">
              <div>
                <h3>
                  <QrCode size={18} /> Nâng cấp gói {checkoutPlan.name}
                </h3>
                <p>
                  Chu kỳ: {cycle === "YEARLY" ? "1 năm (-25%)" : "1 tháng"} ·{" "}
                  <strong>
                    {formatVnd(
                      cycle === "YEARLY"
                        ? checkoutPlan.priceYearlyVnd
                        : checkoutPlan.priceMonthlyVnd,
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setCheckoutPlan(null)}
              >
                <X size={16} />
              </button>
            </header>

            <div className="adm-rbac-body">
              {createdOrder ? (
                <div className="pricing-vietqr-box">
                  <div className="pricing-ref-row">
                    <span>Mã đối soát chuyển khoản:</span>
                    <strong className="mono">{createdOrder.referenceCode}</strong>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      onClick={() => {
                        navigator.clipboard?.writeText(String(createdOrder.referenceCode || ""));
                        setCopiedRef(true);
                        window.setTimeout(() => setCopiedRef(false), 1800);
                      }}
                    >
                      <Copy size={13} /> {copiedRef ? "Đã chép" : "Chép"}
                    </button>
                  </div>
                  {!createdOrder.activatedImmediately && bankInfo && (
                    <div className="pricing-bank-lines">
                      <p>Ngân hàng: <strong>{bankInfo.bankName}</strong></p>
                      <p>Số tài khoản: <strong className="mono">{bankInfo.accountNumber}</strong></p>
                      <p>Chủ tài khoản: <strong>{bankInfo.accountName}</strong></p>
                      <p>Nội dung CK: <strong className="mono">{createdOrder.referenceCode}</strong></p>
                    </div>
                  )}
                  <p style={{ margin: 0, fontSize: 13, color: "var(--accent)" }}>
                    {createdOrder.message}
                  </p>
                </div>
              ) : (
                <>
                  {checkoutPlan.audience === "B2B" && (
                    <>
                      <label>
                        <span>Chọn Tổ chức / Doanh nghiệp cần nâng cấp</span>
                        <select
                          value={selectedCompanyId}
                          onChange={(e) => setSelectedCompanyId(e.target.value)}
                        >
                          <option value="">-- Chọn doanh nghiệp --</option>
                          {myCompanies.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} (Gói {c.planTier} · Ví {formatVnd(c.balanceVnd)})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Phương thức thanh toán</span>
                        <select
                          value={paymentMethod}
                          onChange={(e) =>
                            setPaymentMethod(
                              e.target.value as "VIETQR" | "COMPANY_WALLET",
                            )
                          }
                        >
                          <option value="COMPANY_WALLET">
                            Trừ trực tiếp Ví Doanh nghiệp (Kích hoạt ngay lập tức)
                          </option>
                          <option value="VIETQR">
                            Chuyển khoản VietQR (Admin đối soát kích hoạt)
                          </option>
                        </select>
                      </label>
                    </>
                  )}
                  {checkoutPlan.audience === "B2C" && bankInfo && (
                    <div className="pricing-bank-lines">
                      <p>Chuyển khoản qua <strong>{bankInfo.bankName}</strong> ({bankInfo.accountNumber}).</p>
                      <p>{bankInfo.noteHint}.</p>
                    </div>
                  )}
                </>
              )}
            </div>

            <footer className="adm-rbac-foot">
              <span className="adm-rbac-foot-summary">
                Bảo mật hóa đơn điện tử & hỗ trợ 24/7
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => setCheckoutPlan(null)}
                >
                  Đóng
                </button>
                {!createdOrder && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={
                      busy || (checkoutPlan.audience === "B2B" && !selectedCompanyId)
                    }
                    onClick={() => void submitOrder()}
                  >
                    {busy ? "Đang xử lý…" : "Xác nhận đăng ký gói"}
                  </button>
                )}
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
