"use client";
import { useCallback, useEffect, useState } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";

type SeriesPoint = {
  date: string;
  label: string;
  pageViews?: number;
  uniqueVisitors?: number;
  newUsers: number;
  activeUsers: number;
  newJobs: number;
  applications: number;
  appsWithCv: number;
  appsInfoOnly: number;
  aiSessions: number;
  aiTestSessions: number;
  safetyBlocked: number;
  safetyFlagged: number;
  adSpendVnd?: number;
  adClicks?: number;
};

type AnalyticsData = {
  range: "7d" | "30d" | "90d";
  days: number;
  canViewRevenue: boolean;
  series: SeriesPoint[];
  totals: {
    pageViews?: number;
    uniqueVisitors?: number;
    newUsers: number;
    peakDau: number;
    newJobs: number;
    applications: number;
    appsWithCv: number;
    appsInfoOnly: number;
    aiSessions: number;
    safetyBlocked: number;
    adSpendVnd?: number;
  };
  funnel: {
    APPLIED: number;
    HR_REVIEW: number;
    INTERVIEW: number;
    OFFER: number;
    HIRED: number;
    REJECTED: number;
    responseRatePct: number;
    avgResponseHours: number | null;
    overdueSla48h: number;
  };
  topDomains: Array<{
    id: string;
    code: string;
    name: string;
    shortLabel: string;
    jobCount: number;
    appCount: number;
    questionCount: number;
  }>;
  companyTiers: Array<{ tier: string; total: number }>;
  safety: {
    scamConfirmedJobs: number;
    openClaims: number;
    pendingReports: number;
    mutedBadReporters: number;
    aiCallsInRange: number;
    aiGuardrailTriggered: number;
    aiCacheHits: number;
    llmBudget: {
      hourCount: number;
      dayCount: number;
      maxHourly: number;
      maxDaily: number;
      emergencyFallback: boolean;
    };
  };
};

const TIER_LABELS: Record<string, { label: string; color: string }> = {
  BUSINESS_VERIFIED: { label: "Cấp 3 · Xác thực MST & Email", color: "#059669" },
  DOMAIN_VERIFIED: { label: "Cấp 2 · Xác thực Email Công ty", color: "#0284c7" },
  TRUSTED_RECRUITER: { label: "Cấp 1 · NTD Uy tín (SLA tốt)", color: "#7c3aed" },
  INSTANT: { label: "Cấp 0 · Đăng nhanh (Chưa xác thực)", color: "#d97706" },
};

function SvgAreaLineChart({
  data,
  seriesA,
  seriesB,
  labelA,
  labelB,
  colorA = "#10b981",
  colorB = "#0ea5e9",
  width = 560,
  height = 190,
}: {
  data: SeriesPoint[];
  seriesA: (p: SeriesPoint) => number;
  seriesB: (p: SeriesPoint) => number;
  labelA: string;
  labelB: string;
  colorA?: string;
  colorB?: string;
  width?: number;
  height?: number;
}) {
  const W = width;
  const H = height;
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const valsA = data.map(seriesA);
  const valsB = data.map(seriesB);
  const maxVal = Math.max(4, ...valsA, ...valsB);
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const toCoords = (vals: number[]) =>
    vals.map((v, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (v / maxVal) * plotH,
      v,
    }));

  const ptsA = toCoords(valsA);
  const ptsB = toCoords(valsB);

  const linePath = (pts: { x: number; y: number }[]) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const areaPath = (pts: { x: number; y: number }[]) =>
    pts.length
      ? `${linePath(pts)} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : "";

  const labelStep = Math.max(1, Math.ceil(data.length / (W >= 800 ? 10 : 7)));
  const showDots = data.length <= 35;

  return (
    <div>
      <div style={{ display: "flex", gap: 14, fontSize: 12, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <i style={{ width: 10, height: 10, borderRadius: 99, background: colorA, display: "inline-block" }} />
          {labelA}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <i style={{ width: 10, height: 10, borderRadius: 99, background: colorB, display: "inline-block" }} />
          {labelB}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label={`${labelA} và ${labelB}`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          const v = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                opacity={0.55}
              >
                {formatDotNumber(v)}
              </text>
            </g>
          );
        })}
        {ptsB.length > 1 && <path d={areaPath(ptsB)} fill={colorB} fillOpacity={0.12} />}
        {ptsA.length > 1 && <path d={areaPath(ptsA)} fill={colorA} fillOpacity={0.16} />}
        {ptsB.length > 1 && (
          <path d={linePath(ptsB)} fill="none" stroke={colorB} strokeWidth={2.2} strokeLinejoin="round" />
        )}
        {ptsA.length > 1 && (
          <path d={linePath(ptsA)} fill="none" stroke={colorA} strokeWidth={2.4} strokeLinejoin="round" />
        )}
        {showDots &&
          ptsA.map((p, i) => (
            <g key={`dot-${data[i].date}`}>
              <circle cx={p.x} cy={p.y} r={3.2} fill={colorA}>
                <title>{`${data[i].label}: ${labelA} = ${formatDotNumber(p.v)} · ${labelB} = ${formatDotNumber(ptsB[i]?.v ?? 0)}`}</title>
              </circle>
              <circle cx={ptsB[i].x} cy={ptsB[i].y} r={2.6} fill={colorB}>
                <title>{`${data[i].label}: ${labelA} = ${formatDotNumber(p.v)} · ${labelB} = ${formatDotNumber(ptsB[i]?.v ?? 0)}`}</title>
              </circle>
            </g>
          ))}
        {data.map((d, i) => {
          if (i % labelStep !== 0 && i !== data.length - 1) return null;
          const x = padL + i * stepX;
          return (
            <text
              key={d.date}
              x={x}
              y={H - 6}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
              opacity={0.6}
            >
              {d.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

function SvgBarChart({
  data,
  seriesA,
  seriesB,
  labelA,
  labelB,
  colorA = "#6366f1",
  colorB = "#f59e0b",
}: {
  data: SeriesPoint[];
  seriesA: (p: SeriesPoint) => number;
  seriesB: (p: SeriesPoint) => number;
  labelA: string;
  labelB: string;
  colorA?: string;
  colorB?: string;
}) {
  const W = 560;
  const H = 190;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Compress 90d into ~18 buckets so bars stay crisp and readable
  const step = data.length > 31 ? Math.ceil(data.length / 18) : 1;
  const buckets: { label: string; a: number; b: number }[] = [];
  for (let i = 0; i < data.length; i += step) {
    const slice = data.slice(i, i + step);
    buckets.push({
      label: slice[0].label,
      a: slice.reduce((s, x) => s + seriesA(x), 0),
      b: slice.reduce((s, x) => s + seriesB(x), 0),
    });
  }
  const maxVal = Math.max(4, ...buckets.map((x) => Math.max(x.a, x.b)));
  const slotW = buckets.length ? plotW / buckets.length : plotW;
  const barW = Math.max(3, Math.min(12, slotW * 0.36));
  const labelStep = Math.max(1, Math.ceil(buckets.length / 7));

  return (
    <div>
      <div style={{ display: "flex", gap: 14, fontSize: 12, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <i style={{ width: 10, height: 10, borderRadius: 2, background: colorA, display: "inline-block" }} />
          {labelA}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <i style={{ width: 10, height: 10, borderRadius: 2, background: colorB, display: "inline-block" }} />
          {labelB}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label={`${labelA} và ${labelB}`}
      >
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                opacity={0.55}
              >
                {Math.round(maxVal * t)}
              </text>
            </g>
          );
        })}
        {buckets.map((b, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const hA = (b.a / maxVal) * plotH;
          const hB = (b.b / maxVal) * plotH;
          return (
            <g key={`${b.label}-${i}`}>
              <rect
                x={cx - barW - 1}
                y={padT + plotH - hA}
                width={barW}
                height={Math.max(1, hA)}
                rx={2}
                fill={colorA}
                opacity={0.9}
              >
                <title>{`${b.label}: ${labelA} = ${b.a}`}</title>
              </rect>
              <rect
                x={cx + 1}
                y={padT + plotH - hB}
                width={barW}
                height={Math.max(1, hB)}
                rx={2}
                fill={colorB}
                opacity={0.9}
              >
                <title>{`${b.label}: ${labelB} = ${b.b}`}</title>
              </rect>
              {(i % labelStep === 0 || i === buckets.length - 1) && (
                <text
                  x={cx}
                  y={H - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.6}
                >
                  {b.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AdminAnalyticsPanel() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [trafficMode, setTrafficMode] = useState<"daily" | "cumulative">("daily");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (r: "7d" | "30d" | "90d") => {
    setLoading(true);
    try {
      const res = await accountRequest(`admin/analytics?range=${r}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load]);

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await accountRequest(`admin/analytics/export-csv?range=${range}`);
      if (res?.csv) {
        const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename || `hmb-life-analytics-${range}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
    } finally {
      setExporting(false);
    }
  }

  if (loading && !data) {
    return (
      <section className="adm-panel">
        <div className="adm-panel-body">
          <p className="adm-sub">Đang tổng hợp biểu đồ phân tích hệ thống…</p>
        </div>
      </section>
    );
  }
  if (!data) return null;

  const funnelStages = [
    { key: "APPLIED", label: "Đã nộp hồ sơ", val: data.funnel.APPLIED, color: "#64748b" },
    { key: "HR_REVIEW", label: "HR xem xét", val: data.funnel.HR_REVIEW, color: "#0ea5e9" },
    { key: "INTERVIEW", label: "Phỏng vấn", val: data.funnel.INTERVIEW, color: "#8b5cf6" },
    { key: "OFFER", label: "Đề nghị Offer", val: data.funnel.OFFER, color: "#f59e0b" },
    { key: "HIRED", label: "Đã tuyển", val: data.funnel.HIRED, color: "#10b981" },
  ];
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.val));
  const totalTierCompanies = Math.max(
    1,
    data.companyTiers.reduce((s, t) => s + t.total, 0),
  );
  const maxDomainJobs = Math.max(
    1,
    ...data.topDomains.map((d) => d.jobCount + d.questionCount),
  );

  // Build cumulative progress series for Website Traffic chart
  let cumViews = 0;
  let cumUniques = 0;
  const trafficSeries: SeriesPoint[] = data.series.map((pt) => {
    const pv = Number(pt.pageViews || 0);
    const uv = Number(pt.uniqueVisitors || 0);
    cumViews += pv;
    cumUniques += uv;
    return trafficMode === "cumulative"
      ? { ...pt, pageViews: cumViews, uniqueVisitors: cumUniques }
      : { ...pt, pageViews: pv, uniqueVisitors: uv };
  });
  const totalRangeViews = Number(data.totals.pageViews || 0);
  const totalRangeUniques = Number(data.totals.uniqueVisitors || 0);
  const peakDayViews = Math.max(0, ...data.series.map((p) => Number(p.pageViews || 0)));
  const avgDayViews = data.days > 0 ? Math.round(totalRangeViews / data.days) : 0;

  return (
    <div className="adm-stack">
      <section className="adm-panel">
        <div className="adm-panel-head">
          <div>
            <h2>Biểu đồ Tăng trưởng, Tuyển dụng & An toàn</h2>
            <p className="adm-muted-sub">
              Tổng hợp theo thời gian thực · Chu kỳ {data.days} ngày gần nhất
            </p>
          </div>
          <div className="adm-panel-head-actions">
            {(["7d", "30d", "90d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`adm-pill-tab ${range === r ? "active" : ""}`}
                onClick={() => setRange(r)}
              >
                {r === "7d" ? "7 ngày" : r === "30d" ? "30 ngày" : "90 ngày"}
              </button>
            ))}
            <button
              type="button"
              className="adm-btn adm-btn-ghost"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
            >
              {exporting ? "Đang xuất…" : "Xuất CSV"}
            </button>
          </div>
        </div>

        <div className="adm-panel-body">
        {/* Full-Width Website Traffic Progress Chart */}
        <div className="adm-subpanel" style={{ marginBottom: 14 }}>
          <div className="adm-subpanel-head" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <strong>Tiến độ Lượt truy cập Website ({data.days} ngày)</strong>
              <span className="adm-sub" style={{ display: "block", marginTop: 2 }}>
                Tổng: <b>{formatDotNumber(totalRangeViews)}</b> lượt xem ·{" "}
                <b>{formatDotNumber(totalRangeUniques)}</b> khách duy nhất ·{" "}
                TB <b>{formatDotNumber(avgDayViews)}</b> lượt/ngày · Đỉnh{" "}
                <b>{formatDotNumber(peakDayViews)}</b>/ngày
              </span>
            </div>
            <div className="adm-panel-head-actions" style={{ gap: 6 }}>
              <button
                type="button"
                className={`adm-pill-tab ${trafficMode === "daily" ? "active" : ""}`}
                onClick={() => setTrafficMode("daily")}
              >
                Theo ngày
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${trafficMode === "cumulative" ? "active" : ""}`}
                onClick={() => setTrafficMode("cumulative")}
              >
                Lũy tiến (Tiến độ)
              </button>
            </div>
          </div>
          <SvgAreaLineChart
            data={trafficSeries}
            seriesA={(p) => Number(p.pageViews || 0)}
            seriesB={(p) => Number(p.uniqueVisitors || 0)}
            labelA={trafficMode === "cumulative" ? "Tổng lượt xem lũy tiến" : "Lượt xem trang / ngày"}
            labelB={trafficMode === "cumulative" ? "Khách truy cập lũy tiến" : "Khách duy nhất / ngày"}
            colorA="#059669"
            colorB="#0284c7"
            width={920}
            height={215}
          />
        </div>

        <div className="adm-two-cols">
          <div className="adm-subpanel">
            <div className="adm-subpanel-head">
              <strong>Tăng trưởng Người dùng</strong>
              <span className="adm-sub">
                +{formatDotNumber(data.totals.newUsers)} mới · Peak DAU {formatDotNumber(data.totals.peakDau)}
              </span>
            </div>
            <SvgAreaLineChart
              data={data.series}
              seriesA={(p) => p.newUsers}
              seriesB={(p) => p.activeUsers}
              labelA="Đăng ký mới"
              labelB="Người dùng hoạt động (DAU)"
              colorA="#10b981"
              colorB="#0ea5e9"
            />
          </div>

          <div className="adm-subpanel">
            <div className="adm-subpanel-head">
              <strong>Hồ sơ Ứng tuyển & Luyện AI</strong>
              <span className="adm-sub">
                {formatDotNumber(data.totals.applications)} hồ sơ ({data.totals.appsWithCv} CV / {data.totals.appsInfoOnly} thông tin) · {formatDotNumber(data.totals.aiSessions)} phiên AI
              </span>
            </div>
            <SvgBarChart
              data={data.series}
              seriesA={(p) => p.applications}
              seriesB={(p) => p.aiSessions}
              labelA="Hồ sơ ứng tuyển"
              labelB="Phiên Luyện AI"
              colorA="#6366f1"
              colorB="#f59e0b"
            />
          </div>
        </div>

        <div className="adm-two-cols">
          <div className="adm-subpanel">
            <div className="adm-subpanel-head">
              <strong>Phễu Tuyển dụng & SLA 48 giờ</strong>
              <span className="adm-sub">
                Phản hồi: <b>{data.funnel.responseRatePct}%</b>
                {data.funnel.avgResponseHours != null ? ` · TB ${data.funnel.avgResponseHours}h` : ""}
              </span>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {funnelStages.map((st) => (
                <div key={st.key}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 3 }}>
                    <span>{st.label}</span>
                    <strong>{formatDotNumber(st.val)}</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 99, background: "rgba(148,163,184,0.18)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${Math.max(3, Math.round((st.val / funnelMax) * 100))}%`,
                        height: "100%",
                        background: st.color,
                        borderRadius: 99,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            {data.funnel.overdueSla48h > 0 && (
              <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "#d97706" }}>
                Đang có <strong>{data.funnel.overdueSla48h}</strong> hồ sơ quá hạn phản hồi 48 giờ.
              </p>
            )}
          </div>

          <div className="adm-subpanel">
            <strong className="adm-subpanel-title">
              Phân bố Xác thực Doanh nghiệp & An toàn AI
            </strong>
            <div style={{ display: "grid", gap: 7, marginBottom: 12 }}>
              {data.companyTiers.map((t) => {
                const meta = TIER_LABELS[t.tier] || { label: t.tier, color: "#64748b" };
                const pct = Math.round((t.total / totalTierCompanies) * 100);
                return (
                  <div key={t.tier}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 2 }}>
                      <span>{meta.label}</span>
                      <strong>
                        {formatDotNumber(t.total)} ({pct}%)
                      </strong>
                    </div>
                    <div style={{ height: 7, borderRadius: 99, background: "rgba(148,163,184,0.18)", overflow: "hidden" }}>
                      <div style={{ width: `${Math.max(4, pct)}%`, height: "100%", background: meta.color, borderRadius: 99 }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, fontSize: 12.5 }}>
              <div style={{ padding: 8, borderRadius: 8, background: "rgba(239,68,68,0.08)" }}>
                Tin giả đã gỡ: <strong>{data.safety.scamConfirmedJobs}</strong> · Khiếu nại mở: <strong>{data.safety.openClaims}</strong>
              </div>
              <div style={{ padding: 8, borderRadius: 8, background: "rgba(14,165,233,0.08)" }}>
                Ngân sách LLM: <strong>{data.safety.llmBudget.dayCount}/{data.safety.llmBudget.maxDaily}</strong>/ngày
                {data.safety.llmBudget.emergencyFallback ? " (Fallback ON)" : ""}
              </div>
            </div>
          </div>
        </div>

        <div className="adm-two-cols">
          <div className="adm-subpanel">
            <strong className="adm-subpanel-title">
              Top Lĩnh vực (Tin tuyển dụng & Ngân hàng câu hỏi)
            </strong>
            <div style={{ display: "grid", gap: 7 }}>
              {data.topDomains.slice(0, 6).map((dom) => (
                <div key={dom.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>{dom.shortLabel || dom.name}</span>
                    <span className="adm-sub">
                      {dom.jobCount} tin · {dom.questionCount} câu hỏi AI
                    </span>
                  </div>
                  <div style={{ height: 6, borderRadius: 99, background: "rgba(148,163,184,0.16)", marginTop: 3 }}>
                    <div
                      style={{
                        width: `${Math.max(6, Math.round(((dom.jobCount + dom.questionCount) / maxDomainJobs) * 100))}%`,
                        height: "100%",
                        background: "#059669",
                        borderRadius: 99,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {data.canViewRevenue && (
            <div className="adm-subpanel">
              <div className="adm-subpanel-head">
                <strong>Thương mại & Chi tiêu Quảng cáo</strong>
                <span className="adm-sub">
                  Tổng chi {range}: <b>{formatVnd(data.totals.adSpendVnd || 0)}</b>
                </span>
              </div>
              <SvgBarChart
                data={data.series}
                seriesA={(p) => Math.round((p.adSpendVnd || 0) / 1000)}
                seriesB={(p) => p.adClicks || 0}
                labelA="Chi tiêu (nghìn VND)"
                labelB="Lượt nhấp QC"
                colorA="#059669"
                colorB="#0284c7"
              />
            </div>
          )}
        </div>
        </div>
      </section>
    </div>
  );
}
