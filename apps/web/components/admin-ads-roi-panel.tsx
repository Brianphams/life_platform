"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChartLineUp,
  CheckCircle,
  Crown,
  Fire,
  SlidersHorizontal,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";

type CampaignRow = Record<string, any>;
type BillingOverview = {
  plans: Array<{
    code: string;
    audience: "B2C" | "B2B";
    name: string;
    tagline: string;
    priceMonthlyVnd: number;
    priceYearlyVnd: number;
    quotas: Record<string, number>;
    features: string[];
    isActive: boolean;
  }>;
  quotaLabels?: {
    B2C: Record<string, string>;
    B2B: Record<string, string>;
  };
  orders: Array<Record<string, any>>;
  summary: {
    totalPaidVnd: number;
    pendingOrdersCount: number;
    activePaidUsers: number;
  };
  aiUsage14d: Array<{ feature: string; totalUsed: number; uniqueUsers: number }>;
};

export type AdsRoiSubTab = "campaigns" | "wallets" | "plans";

export function AdminAdsRoiPanel({
  activeSubTab,
  monetization,
  onReload,
  onFeedback,
  onError,
}: {
  activeSubTab?: AdsRoiSubTab;
  monetization: {
    campaigns: CampaignRow[];
    transactions: Record<string, any>[];
    wallets: Record<string, any>[];
    dailyStats?: Array<{
      date: string;
      label: string;
      impressions: number;
      clicks: number;
      spendVnd: number;
      conversions: number;
    }>;
    roiSummary?: {
      totalImpressions: number;
      totalClicks: number;
      totalSpentVnd: number;
      totalConversions: number;
      totalEstimatedRevenueVnd: number;
      avgCtrPct: number;
      avgCpcVnd: number;
      avgCpaVnd: number;
      overallRoiPct: number;
    };
  };
  onReload: () => Promise<void>;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<AdsRoiSubTab>(activeSubTab || "campaigns");

  useEffect(() => {
    if (activeSubTab) setSubTab(activeSubTab);
  }, [activeSubTab]);
  const [editingAd, setEditingAd] = useState<CampaignRow | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<"ALGO" | "MANUAL_HOT">("ALGO");
  const [hotScore, setHotScore] = useState(50);
  const [pinned, setPinned] = useState(false);
  const [targetReach, setTargetReach] = useState<number>(2000);
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [convVal, setConvVal] = useState(1500000);
  const [busy, setBusy] = useState(false);

  // Paid Plans, Limits (Quotas) & Orders
  const [billing, setBilling] = useState<BillingOverview | null>(null);
  const [editingPlan, setEditingPlan] = useState<BillingOverview["plans"][number] | null>(null);
  const [planMonthly, setPlanMonthly] = useState(0);
  const [planYearly, setPlanYearly] = useState(0);
  const [planQuotas, setPlanQuotas] = useState<Record<string, number>>({});

  const loadBilling = useCallback(async () => {
    try {
      const res = (await accountRequest("admin/billing/overview")) as BillingOverview;
      setBilling(res);
    } catch {
      // ignore if user lacks billing view
    }
  }, []);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  function openManualEditor(c: CampaignRow) {
    setEditingAd(c);
    setDeliveryMode(c.deliveryMode === "MANUAL_HOT" ? "MANUAL_HOT" : "ALGO");
    setHotScore(Number(c.manualHotScore || 65));
    setPinned(Boolean(c.pinnedPriority));
    setTargetReach(Number(c.targetReachUsers || 2000));
    setStartAt(c.startAt ? String(c.startAt).slice(0, 10) : new Date().toISOString().slice(0, 10));
    setEndAt(
      c.endAt
        ? String(c.endAt).slice(0, 10)
        : new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    );
    setConvVal(Number(c.conversionValueVnd || 1500000));
  }

  async function saveManualHotOverride() {
    if (!editingAd) return;
    setBusy(true);
    try {
      await accountRequest(`admin/campaigns/${editingAd.id}`, "PATCH", {
        action: "UPDATE_DELIVERY",
        deliveryMode,
        manualHotScore: hotScore,
        pinnedPriority: pinned,
        targetReachUsers: targetReach > 0 ? targetReach : null,
        startAt: startAt ? new Date(`${startAt}T00:00:00Z`).toISOString() : null,
        endAt: endAt ? new Date(`${endAt}T23:59:59Z`).toISOString() : null,
        conversionValueVnd: convVal,
      });
      onFeedback(
        `Đã cập nhật phân phối ${deliveryMode === "MANUAL_HOT" ? `Độ Hot thủ công (${hotScore}/100)` : "Thuật toán"} cho chiến dịch "${editingAd.name}".`,
      );
      setEditingAd(null);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể cập nhật chiến dịch.");
    } finally {
      setBusy(false);
    }
  }

  async function moderateStatus(id: string, action: "APPROVE" | "PAUSE" | "REJECT") {
    setBusy(true);
    try {
      await accountRequest(`admin/campaigns/${id}`, "PATCH", { action });
      onFeedback("Đã cập nhật trạng thái chiến dịch.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể đổi trạng thái chiến dịch.");
    } finally {
      setBusy(false);
    }
  }

  async function savePlanConfig() {
    if (!editingPlan) return;
    setBusy(true);
    try {
      await accountRequest(`admin/billing/plans/${editingPlan.code}`, "PUT", {
        priceMonthlyVnd: planMonthly,
        priceYearlyVnd: planYearly,
        quotas: planQuotas,
      });
      onFeedback(`Đã cập nhật bảng giá & hạn mức dịch vụ cho gói ${editingPlan.name} (${editingPlan.code}).`);
      setEditingPlan(null);
      await loadBilling();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể cập nhật gói dịch vụ.");
    } finally {
      setBusy(false);
    }
  }

  async function processOrder(id: string, action: "APPROVE" | "REJECT") {
    setBusy(true);
    try {
      await accountRequest(`admin/billing/orders/${id}`, "PATCH", { action });
      onFeedback(
        action === "APPROVE"
          ? "Đã duyệt đơn thanh toán & kích hoạt gói cho khách hàng."
          : "Đã từ chối đơn thanh toán.",
      );
      await loadBilling();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể xử lý đơn thanh toán.");
    } finally {
      setBusy(false);
    }
  }

  const roi = monetization.roiSummary || {
    totalImpressions: 0,
    totalClicks: 0,
    totalSpentVnd: 0,
    totalConversions: 0,
    totalEstimatedRevenueVnd: 0,
    avgCtrPct: 0,
    avgCpcVnd: 0,
    avgCpaVnd: 0,
    overallRoiPct: 0,
  };
  const daily = monetization.dailyStats || [];
  const maxImp = Math.max(5, ...daily.map((d) => d.impressions));
  const maxRoiAbs = Math.max(
    100,
    ...monetization.campaigns.map((c) => Math.abs(Number(c.roiPct || 0))),
  );

  // Reach Estimator Preview inside manual editor
  const durationDays =
    startAt && endAt
      ? Math.max(1, Math.ceil((Date.parse(endAt) - Date.parse(startAt)) / 86_400_000) + 1)
      : 7;
  const estClicks = Math.round(targetReach * 0.035);
  const estTotalBudget = estClicks * Number(editingAd?.bidCpcVnd || 5000);
  const estDailyBudget = Math.round(estTotalBudget / durationDays);

  return (
    <div className="adm-stack">
      {/* Sub-navigation tabs (hidden when controlled by Admin sidebar tree) */}
      {!activeSubTab && (
      <div className="adm-filter-bar" style={{ background: "var(--surface)", padding: 12, borderRadius: 12, border: "1px solid var(--line)" }}>
        <button
          type="button"
          className={`adm-pill-tab ${subTab === "campaigns" ? "active" : ""}`}
          onClick={() => setSubTab("campaigns")}
        >
          Chiến dịch & Biểu đồ ROI ({formatDotNumber(monetization.campaigns.length)})
        </button>
        <button
          type="button"
          className={`adm-pill-tab ${subTab === "wallets" ? "active" : ""}`}
          onClick={() => setSubTab("wallets")}
        >
          Ví doanh nghiệp ({formatDotNumber(monetization.wallets.length)})
        </button>
        <button
          type="button"
          className={`adm-pill-tab ${subTab === "plans" ? "active" : ""}`}
          onClick={() => setSubTab("plans")}
        >
          <Crown size={14} /> Gói trả phí & Đơn VietQR
          {billing && billing.summary.pendingOrdersCount > 0
            ? ` (${formatDotNumber(billing.summary.pendingOrdersCount)} chờ)`
            : ""}
        </button>
      </div>
      )}

      {subTab === "campaigns" && (
        <>
          {/* ROI Summary Strip */}
          <div className="adm-kpi-grid">
            <div className="adm-kpi-card">
              <span>Tổng hiển thị / Tiếp cận</span>
              <strong>{formatDotNumber(roi.totalImpressions)}</strong>
              <small>
                {formatDotNumber(roi.totalClicks)} nhấp · CTR {roi.avgCtrPct}%
              </small>
            </div>
            <div className="adm-kpi-card">
              <span>Chi phí Ads thực tế</span>
              <strong>{formatVnd(roi.totalSpentVnd)}</strong>
              <small>CPC trung bình: {formatVnd(roi.avgCpcVnd)}</small>
            </div>
            <div className="adm-kpi-card">
              <span>Chuyển đổi hồ sơ (CV)</span>
              <strong>{formatDotNumber(roi.totalConversions)}</strong>
              <small>CPA: {formatVnd(roi.avgCpaVnd)} / hồ sơ</small>
            </div>
            <div className="adm-kpi-card">
              <span>ROI Quảng cáo ước tính</span>
              <strong style={{ color: roi.overallRoiPct >= 0 ? "#059669" : "#dc2626" }}>
                {roi.overallRoiPct >= 0 ? `+${formatDotNumber(roi.overallRoiPct, 1)}%` : `${formatDotNumber(roi.overallRoiPct, 1)}%`}
              </strong>
              <small>Giá trị quy đổi: {formatVnd(roi.totalEstimatedRevenueVnd)}</small>
            </div>
          </div>

          {/* 2 Interactive Analytics Charts */}
          <div className="adm-two-col">
            <section className="adm-panel" style={{ padding: 18 }}>
              <div className="adm-panel-head">
                <div>
                  <h2>
                    <ChartLineUp size={17} /> Xu hướng Hiển thị & Lượt nhấp (14 ngày)
                  </h2>
                  <p className="adm-muted-sub">Ghi nhận tự động từ dữ liệu hiển thị, lượt nhấp và chuyển đổi mỗi ngày.</p>
                </div>
              </div>
              <div className="adm-chart-legend">
                <span>
                  <i style={{ background: "#0284c7" }} /> Hiển thị
                </span>
                <span>
                  <i style={{ background: "#10b981" }} /> Lượt nhấp
                </span>
              </div>
              <div className="adm-svg-chart-wrap">
                <svg viewBox="0 0 560 185" className="adm-svg-chart" role="img" aria-label="Xu hướng quảng cáo 14 ngày">
                  {[0, 0.5, 1].map((frac, idx) => {
                    const y = 148 - frac * 120;
                    return (
                      <g key={idx}>
                        <line x1={32} y1={y} x2={550} y2={y} stroke="var(--line)" strokeDasharray="3 3" />
                        <text x={26} y={y + 4} textAnchor="end" fontSize={10} fill="var(--muted)">
                          {formatDotNumber(Math.round(maxImp * frac))}
                        </text>
                      </g>
                    );
                  })}
                  {daily.map((d, i) => {
                    const slotW = 514 / Math.max(1, daily.length);
                    const x = 36 + i * slotW;
                    const bw = Math.max(5, Math.min(14, slotW * 0.36));
                    const impH = (d.impressions / maxImp) * 120;
                    const clkH = ((d.clicks * 5) / maxImp) * 120;
                    return (
                      <g key={d.date}>
                        <title>{`${d.label}: ${formatDotNumber(d.impressions)} hiển thị · ${formatDotNumber(d.clicks)} nhấp · ${formatVnd(d.spendVnd)}`}</title>
                        <rect x={x} y={148 - impH} width={bw} height={Math.max(2, impH)} rx={3} fill="#0284c7" opacity={d.impressions > 0 ? 0.9 : 0.2} />
                        <rect x={x + bw + 2} y={148 - Math.min(120, clkH)} width={bw} height={Math.max(2, Math.min(120, clkH))} rx={3} fill="#10b981" opacity={d.clicks > 0 ? 0.95 : 0.2} />
                        <text x={x + bw} y={166} textAnchor="middle" fontSize={9.5} fill="var(--muted)">
                          {d.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            <section className="adm-panel" style={{ padding: 18 }}>
              <div className="adm-panel-head">
                <div>
                  <h2>So sánh ROI (%) & Độ phủ theo chiến dịch</h2>
                  <p className="adm-muted-sub">Đánh giá trực quan hiệu quả đầu tư và tiến độ mục tiêu người tiếp cận.</p>
                </div>
              </div>
              {monetization.campaigns.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: 13 }}>Chưa có chiến dịch nào để vẽ biểu đồ ROI.</p>
              ) : (
                <div className="adm-bucket-bars">
                  {monetization.campaigns.slice(0, 6).map((c) => {
                    const pct = Math.min(100, Math.round((Math.abs(Number(c.roiPct || 0)) / maxRoiAbs) * 100));
                    const positive = Number(c.roiPct || 0) >= 0;
                    return (
                      <div key={c.id} className="adm-bucket-row">
                        <div className="adm-bucket-top">
                          <strong>{c.name}</strong>
                          <span className="mono" style={{ color: positive ? "#059669" : "#dc2626" }}>
                            ROI {positive ? `+${c.roiPct}%` : `${c.roiPct}%`} · CTR {c.ctrPct}%
                          </span>
                        </div>
                        <div className="adm-progress-track">
                          <div
                            className="adm-progress-fill"
                            style={{
                              width: `${Math.max(5, pct)}%`,
                              background: positive ? "#10b981" : "#ef4444",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Campaigns Table with Manual Hot Override Trigger */}
          <section className="adm-panel">
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Chiến dịch</th>
                    <th>Chế độ phân phối</th>
                    <th>Tiếp cận / Lịch chạy</th>
                    <th>Hiệu quả & ROI</th>
                    <th>Trạng thái</th>
                    <th className="adm-col-right">Điều chỉnh & Duyệt</th>
                  </tr>
                </thead>
                <tbody>
                  {monetization.campaigns.map((c) => {
                    const isVip =
                      c.deliveryMode === "MANUAL_HOT" || Boolean(c.pinnedPriority);
                    return (
                    <tr key={c.id} className={isVip ? "adm-row-vip" : ""}>
                      <td>
                        <div className="adm-cell-primary">
                          <strong style={{ display: "inline-flex", alignItems: "flex-start", gap: 6, flexWrap: "nowrap" }}>
                            {isVip && (
                              <Crown
                                size={15}
                                weight="fill"
                                style={{ color: "#d97706", flexShrink: 0, marginTop: 2 }}
                              />
                            )}
                            <span>{c.name}</span>
                          </strong>
                          <span>
                            {c.companyName} · {c.kind === "BOOST_JOB" ? "Đẩy tin tuyển dụng" : "Bài tài trợ Bảng tin"}
                          </span>
                        </div>
                      </td>
                      <td>
                        {isVip ? (
                          <span className="vip-ad-badge is-compact">
                            <Crown size={12} weight="fill" />
                            <span>
                              VIP · Hot {c.manualHotScore}/100
                              {c.pinnedPriority ? " · Ghim Top" : ""}
                            </span>
                          </span>
                        ) : (
                          <span className="adm-status adm-status-info">Thuật toán GSP</span>
                        )}
                      </td>
                      <td>
                        <div className="adm-cell-primary">
                          <strong className="mono">
                            {formatDotNumber(c.impressions)}
                            {c.targetReachUsers
                              ? ` / ${formatDotNumber(c.targetReachUsers)} người`
                              : " hiển thị"}
                          </strong>
                          <span>
                            {c.startAt ? new Date(c.startAt).toLocaleDateString("vi-VN") : "Chạy ngay"}
                            {" → "}
                            {c.endAt ? new Date(c.endAt).toLocaleDateString("vi-VN") : "Không giới hạn"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="adm-cell-primary">
                          <strong className="mono">
                            CTR {c.ctrPct}% · ROI{" "}
                            <span style={{ color: c.roiPct >= 0 ? "#059669" : "#dc2626" }}>
                              {c.roiPct >= 0 ? `+${formatDotNumber(c.roiPct, 1)}%` : `${formatDotNumber(c.roiPct, 1)}%`}
                            </span>
                          </strong>
                          <span>
                            {formatDotNumber(c.clicks)} nhấp · {formatDotNumber(c.conversionsCount)} CV · {formatVnd(c.spentTotalVnd)}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            c.status === "ACTIVE"
                              ? "adm-status-ok"
                              : c.status === "PAUSED"
                                ? "adm-status-warn"
                                : "adm-status-err"
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="adm-col-right">
                        <div className="adm-actions">
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={busy}
                            onClick={() => openManualEditor(c)}
                          >
                            <SlidersHorizontal size={14} /> Chỉnh Độ Hot
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={busy}
                            onClick={() =>
                              void moderateStatus(
                                c.id,
                                c.status === "ACTIVE" ? "PAUSE" : "APPROVE",
                              )
                            }
                          >
                            {c.status === "ACTIVE" ? "Tạm dừng" : "Chạy"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {!monetization.campaigns.length && (
                    <tr>
                      <td colSpan={6} className="adm-empty-cell">
                        Chưa có chiến dịch quảng cáo nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {subTab === "wallets" && (
        <section className="adm-panel">
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Doanh nghiệp</th>
                  <th>Gói B2B</th>
                  <th>Số dư khả dụng</th>
                  <th>Tổng nạp</th>
                  <th>Tổng chi Ads</th>
                  <th>CV Credits</th>
                </tr>
              </thead>
              <tbody>
                {monetization.wallets.map((w) => (
                  <tr key={w.companyId}>
                    <td><strong>{w.companyName}</strong></td>
                    <td><span className="adm-status adm-status-info">{w.planTier}</span></td>
                    <td className="mono">{formatVnd(w.balanceVnd)}</td>
                    <td className="mono">{formatVnd(w.totalDepositedVnd)}</td>
                    <td className="mono">{formatVnd(w.totalSpentVnd)}</td>
                    <td className="mono">{formatDotNumber(w.cvCredits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === "plans" && billing && (
        <div className="adm-stack">
          <div className="adm-kpi-grid">
            <div className="adm-kpi-card">
              <span>Doanh thu Gói dịch vụ</span>
              <strong>{formatVnd(billing.summary.totalPaidVnd)}</strong>
              <small>Đơn đã đối soát thành công</small>
            </div>
            <div className="adm-kpi-card">
              <span>Đơn VietQR chờ duyệt</span>
              <strong>{formatDotNumber(billing.summary.pendingOrdersCount)}</strong>
              <small>Bấm duyệt để kích hoạt ngay</small>
            </div>
            <div className="adm-kpi-card">
              <span>Thành viên trả phí B2C</span>
              <strong>{formatDotNumber(billing.summary.activePaidUsers)}</strong>
              <small>Đang sử dụng Pro / Elite AI+</small>
            </div>
          </div>

          <section className="adm-panel">
            <div className="adm-panel-head" style={{ padding: "16px 18px 8px" }}>
              <div>
                <h2>Quản trị Bảng giá &amp; Hạn mức (Limit) Gói Dịch vụ</h2>
                <p className="adm-muted-sub">
                  Chỉnh giá tháng/năm và giới hạn lượt dùng AI (Chấm phỏng vấn, Đọc giọng Việt TTS, Ghi âm STT, Gia sư Edu, Sàng lọc CV) cho từng gói. Nhập 9999 = Không giới hạn.
                </p>
              </div>
            </div>
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Gói</th>
                    <th>Phân khúc</th>
                    <th>Hạn mức AI / Dịch vụ chính</th>
                    <th>Giá Tháng / Năm</th>
                    <th className="adm-col-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.plans.map((p) => {
                    const fmtLim = (v?: number) => (Number(v ?? 0) >= 9999 ? "∞" : String(v ?? 0));
                    const quotaSummary =
                      p.audience === "B2C"
                        ? `Chấm AI: ${fmtLim(p.quotas.mockEvalDaily)}/ngày · Phiên PV: ${fmtLim(p.quotas.mockSessionDaily ?? 2)}/ngày · Giọng TTS: ${fmtLim(p.quotas.voiceTtsDaily)}/ngày · STT: ${fmtLim(p.quotas.voiceSttDaily)}/ngày`
                        : `Lọc CV AI: ${fmtLim(p.quotas.monthlyCvCredits)}/tháng · Tin mở: ${fmtLim(p.quotas.maxActiveJobs)} · HR: ${fmtLim(p.quotas.maxTeamMembers)}`;
                    return (
                      <tr key={p.code}>
                        <td>
                          <div className="adm-cell-primary">
                            <strong>{p.name} ({p.code})</strong>
                            <span>{p.tagline}</span>
                          </div>
                        </td>
                        <td>
                          <span className={`adm-status ${p.audience === "B2B" ? "adm-status-warn" : "adm-status-ok"}`}>
                            {p.audience === "B2B" ? "Tổ chức" : "Cá nhân"}
                          </span>
                        </td>
                        <td style={{ fontSize: 12.5, color: "var(--muted)" }}>{quotaSummary}</td>
                        <td className="mono">
                          <strong>{formatVnd(p.priceMonthlyVnd)}</strong>
                          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                            Năm: {formatVnd(p.priceYearlyVnd)}
                          </div>
                        </td>
                        <td className="adm-col-right">
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            onClick={() => {
                              setEditingPlan(p);
                              setPlanMonthly(p.priceMonthlyVnd);
                              setPlanYearly(p.priceYearlyVnd);
                              setPlanQuotas({
                                ...(p.audience === "B2C"
                                  ? {
                                      mockEvalDaily: 3,
                                      mockSessionDaily: 2,
                                      voiceTtsDaily: 5,
                                      voiceSttDaily: 2,
                                      eduAiDaily: 10,
                                      cvEnhanceDaily: 5,
                                      companyQaDaily: 5,
                                      studyDeckMonthly: 2,
                                    }
                                  : {
                                      monthlyCvCredits: 50,
                                      maxActiveJobs: 5,
                                      maxTeamMembers: 3,
                                      adBonusPct: 0,
                                    }),
                                ...(p.quotas || {}),
                              });
                            }}
                          >
                            <SlidersHorizontal size={14} /> Sửa giá &amp; Limit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="adm-panel">
            <div className="adm-panel-head" style={{ padding: "16px 18px 8px" }}>
              <div>
                <h2>Đơn đăng ký gói dịch vụ & Đối soát VietQR ({formatDotNumber(billing.orders.length)})</h2>
              </div>
            </div>
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Mã tham chiếu</th>
                    <th>Khách hàng</th>
                    <th>Gói đăng ký</th>
                    <th>Số tiền</th>
                    <th>Trạng thái</th>
                    <th className="adm-col-right">Duyệt</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="mono"><strong>{o.referenceCode}</strong></td>
                      <td>
                        <div className="adm-cell-primary">
                          <strong>{o.companyName || o.userName || o.userEmail}</strong>
                          <span>{o.userEmail}</span>
                        </div>
                      </td>
                      <td>
                        {o.planCode} ({o.billingCycle === "YEARLY" ? "1 năm" : "1 tháng"})
                      </td>
                      <td className="mono">{formatVnd(o.amountVnd)}</td>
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
                          {o.status}
                        </span>
                      </td>
                      <td className="adm-col-right">
                        {o.status === "PENDING" && (
                          <div className="adm-actions">
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary"
                              disabled={busy}
                              onClick={() => void processOrder(o.id, "APPROVE")}
                            >
                              Duyệt & Kích hoạt
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-danger-outline"
                              disabled={busy}
                              onClick={() => void processOrder(o.id, "REJECT")}
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!billing.orders.length && (
                    <tr>
                      <td colSpan={6} className="adm-empty-cell">
                        Chưa có đơn đăng ký gói trả phí nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Plan Pricing & Service Limit (Quota) Editor Modal */}
      {editingPlan && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Chỉnh giá và hạn mức gói dịch vụ"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingPlan(null);
          }}
        >
          <div className="adm-rbac-modal" style={{ maxWidth: 680 }}>
            <header className="adm-rbac-head">
              <div>
                <h3>
                  <Crown size={18} weight="fill" /> Chỉnh giá &amp; Hạn mức (Limit) — {editingPlan.name} ({editingPlan.code})
                </h3>
                <p>
                  Áp dụng ngay lập tức cho toàn bộ người dùng thuộc gói này. Nhập <strong>9999</strong> nếu muốn không giới hạn.
                </p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setEditingPlan(null)}
              >
                <X size={16} />
              </button>
            </header>
            <div className="adm-rbac-body">
              <div className="adm-rbac-meta-grid">
                <label>
                  <span>Giá gói theo Tháng (VNĐ)</span>
                  <DotNumberInput
                    value={planMonthly}
                    placeholder="VD: 199.000"
                    onValueChange={(num) => setPlanMonthly(Math.max(0, num ?? 0))}
                  />
                </label>
                <label>
                  <span>Giá gói theo Năm (VNĐ)</span>
                  <DotNumberInput
                    value={planYearly}
                    placeholder="VD: 1.790.000"
                    onValueChange={(num) => setPlanYearly(Math.max(0, num ?? 0))}
                  />
                </label>
              </div>

              <div className="adm-rbac-meta-grid" style={{ marginTop: 12 }}>
                {Object.entries(
                  editingPlan.audience === "B2C"
                    ? billing?.quotaLabels?.B2C || {
                        mockEvalDaily: "Chấm điểm Phỏng vấn AI / ngày",
                        mockSessionDaily: "Tạo phiên Phỏng vấn thử AI / ngày",
                        voiceTtsDaily: "Đọc câu hỏi giọng Việt AI (TTS) / ngày",
                        voiceSttDaily: "Ghi âm chuyển chữ AI / ngày",
                        eduAiDaily: "Gia sư AI & Giải thích Slide / ngày",
                        cvEnhanceDaily: "Nâng cấp nội dung CV AI / ngày",
                        companyQaDaily: "Hỏi đáp Doanh nghiệp AI / ngày",
                        studyDeckMonthly: "Tạo bộ Slide từ tài liệu / tháng",
                      }
                    : billing?.quotaLabels?.B2B || {
                        monthlyCvCredits: "Lượt sàng lọc CV bằng AI / tháng",
                        maxActiveJobs: "Số tin tuyển dụng đang mở tối đa",
                        maxTeamMembers: "Số thành viên HR tối đa",
                        adBonusPct: "Ưu đãi ngân sách Ads (%)",
                      },
                ).map(([qKey, qLabel]) => (
                  <label key={qKey}>
                    <span>{qLabel}</span>
                    <DotNumberInput
                      value={Number(planQuotas[qKey] ?? 0)}
                      onValueChange={(num) =>
                        setPlanQuotas((prev) => ({
                          ...prev,
                          [qKey]: Math.max(0, Math.min(99999, Math.round(num ?? 0))),
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
            <footer className="adm-rbac-foot">
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={busy}
                onClick={() => setEditingPlan(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                disabled={busy}
                onClick={() => void savePlanConfig()}
              >
                <CheckCircle size={15} /> {busy ? "Đang lưu…" : "Lưu giá & Hạn mức"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Manual Hot & Schedule Override Modal */}
      {editingAd && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Điều chỉnh Độ Hot & Lịch chạy chiến dịch"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingAd(null);
          }}
        >
          <div className="adm-rbac-modal" style={{ maxWidth: 640 }}>
            <header className="adm-rbac-head">
              <div>
                <h3>
                  <Fire size={18} weight="fill" /> Điều chỉnh Độ Hot Thủ công & Lịch chạy
                </h3>
                <p>
                  <strong>{editingAd.name}</strong> · {editingAd.companyName}
                </p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setEditingAd(null)}
              >
                <X size={16} />
              </button>
            </header>
            <div className="adm-rbac-body">
              <div className="adm-rbac-meta-grid">
                <label>
                  <span>Chế độ phân phối</span>
                  <select
                    value={deliveryMode}
                    onChange={(e) =>
                      setDeliveryMode(e.target.value as "ALGO" | "MANUAL_HOT")
                    }
                  >
                    <option value="ALGO">Tự động theo thuật toán đấu giá GSP</option>
                    <option value="MANUAL_HOT">Chỉnh Độ Hot thủ công (Bỏ qua thuật toán)</option>
                  </select>
                </label>
                <label>
                  <span>Mục tiêu số lượng người tiếp cận</span>
                  <DotNumberInput
                    value={targetReach}
                    placeholder="VD: 10.000"
                    onValueChange={(num) => setTargetReach(Math.max(0, num ?? 0))}
                  />
                </label>
              </div>

              {deliveryMode === "MANUAL_HOT" && (
                <div className="adm-hot-slider-box">
                  <div className="adm-rbac-sec-head">
                    <strong>Độ Hot thủ công: {hotScore} / 100</strong>
                    <label className="adm-check-inline">
                      <input
                        type="checkbox"
                        checked={pinned}
                        onChange={(e) => setPinned(e.target.checked)}
                      />
                      <span>Ghim vị trí ưu tiên Top 1</span>
                    </label>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hotScore}
                    onChange={(e) => setHotScore(Number(e.target.value))}
                    style={{ width: "100%" }}
                  />
                </div>
              )}

              <div className="adm-rbac-meta-grid">
                <label>
                  <span>Ngày bắt đầu chạy</span>
                  <input
                    type="date"
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                  />
                </label>
                <label>
                  <span>Ngày kết thúc</span>
                  <input
                    type="date"
                    value={endAt}
                    onChange={(e) => setEndAt(e.target.value)}
                  />
                </label>
              </div>

              <label>
                <span>Giá trị quy đổi mỗi hồ sơ ứng tuyển (để tính ROI — VNĐ)</span>
                <DotNumberInput
                  value={convVal}
                  placeholder="VD: 1.500.000"
                  onValueChange={(num) => setConvVal(Math.max(0, num ?? 0))}
                />
              </label>

              <div className="adm-reach-estimator">
                <strong>Dự báo theo Số người & Thời gian ({formatDotNumber(durationDays)} ngày):</strong>
                <p>
                  Tiếp cận <b>{formatDotNumber(targetReach)}</b> người → ước tính{" "}
                  <b>~{formatDotNumber(estClicks)}</b> lượt nhấp · Ngân sách gợi ý:{" "}
                  <b>{formatVnd(estDailyBudget)}/ngày</b> (Tổng ~{formatVnd(estTotalBudget)}).
                </p>
              </div>
            </div>
            <footer className="adm-rbac-foot">
              <span className="adm-rbac-foot-summary">
                <CheckCircle size={15} weight="fill" style={{ color: "var(--accent)" }} />{" "}
                Áp dụng tức thì cho phân phối Bảng tin & Việc làm
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => setEditingAd(null)}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={busy}
                  onClick={() => void saveManualHotOverride()}
                >
                  {busy ? "Đang lưu…" : "Lưu cấu hình quảng cáo"}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
