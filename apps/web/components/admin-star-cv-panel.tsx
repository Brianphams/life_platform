"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwise,
  ChartBar,
  CheckCircle,
  SealCheck,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

type StarConfig = {
  mode: "HYBRID" | "CV_ONLY" | "INTERVIEW_ONLY";
  countMode: "DISTINCT_JOBS" | "ALL_APPLICATIONS";
  blueCvThreshold: number;
  blueInterviewThreshold: number;
  greenCvThreshold: number;
  greenInterviewThreshold: number;
  autoUpgradeEnabled: boolean;
};

type StarAnalyticsPayload = {
  config: StarConfig;
  summary: {
    totalUsers: number;
    totalApplications: number;
    totalInterviews: number;
    interviewConversionRate: number;
    verificationBreakdown: {
      UNVERIFIED: number;
      EMAIL_VERIFIED: number;
      FULL_VERIFIED: number;
    };
    starBreakdown: {
      NONE: number;
      GOLD: number;
      BLUE: number;
      GREEN: number;
    };
  };
  cvBuckets: Array<{ key: string; label: string; count: number }>;
  dailyTrend: Array<{
    date: string;
    label: string;
    cvSubmitted: number;
    uniqueApplicants: number;
    interviews: number;
  }>;
  users: Array<{
    id: string;
    email: string;
    username?: string | null;
    fullName: string;
    headline: string;
    verificationStatus: string;
    starTier: string;
    starTierMode: string;
    recommendedTier: string;
    totalCvCount: number;
    distinctJobCvCount: number;
    effectiveCvCount: number;
    interviewCount: number;
    offerOrHiredCount: number;
  }>;
};

export function AdminStarCvPanel({
  onFeedback,
  onError,
}: {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [data, setData] = useState<StarAnalyticsPayload | null>(null);
  const [days, setDays] = useState(14);
  const [cfg, setCfg] = useState<StarConfig>({
    mode: "HYBRID",
    countMode: "DISTINCT_JOBS",
    blueCvThreshold: 5,
    blueInterviewThreshold: 1,
    greenCvThreshold: 20,
    greenInterviewThreshold: 2,
    autoUpgradeEnabled: true,
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (rangeDays = days) => {
    setBusy(true);
    try {
      const res = (await accountRequest(
        `admin/star-tiers/analytics?days=${rangeDays}`,
      )) as StarAnalyticsPayload;
      setData(res);
      if (res?.config) setCfg(res.config);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không tải được thống kê Hạng Sao & CV.");
    } finally {
      setBusy(false);
    }
  }, [days, onError]);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  async function saveConfigAndSync() {
    setBusy(true);
    try {
      const res = await accountRequest("admin/star-tiers/config", "PUT", {
        ...cfg,
        syncNow: true,
      });
      onFeedback(
        `Đã lưu ngưỡng nâng hạng Tích xanh & đồng bộ ${formatDotNumber(res.updatedCount ?? 0)} tài khoản.`,
      );
      await load(days);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể lưu cấu hình ngưỡng Sao.");
    } finally {
      setBusy(false);
    }
  }

  async function quickTickTier(
    userId: string,
    tier: "AUTO" | "GOLD" | "BLUE" | "GREEN" | "NONE",
  ) {
    setBusy(true);
    try {
      if (tier === "AUTO") {
        await accountRequest(`admin/users/${userId}/profile-meta`, "PATCH", {
          starTierMode: "AUTO",
        });
        onFeedback("Đã bật tự động xếp hạng Tích tích cực theo hoạt động CV & Phỏng vấn.");
      } else {
        await accountRequest(`admin/users/${userId}/profile-meta`, "PATCH", {
          starTierMode: "MANUAL",
          starTier: tier,
        });
        onFeedback(`Đã cập nhật Tích tích cực (${tier}) cho thành viên.`);
      }
      await load(days);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể cập nhật hạng tích xanh.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <section className="adm-panel" style={{ padding: 24 }}>
        <p style={{ color: "var(--muted)", margin: 0 }}>Đang tải biểu đồ CV & cấu hình Tích xanh…</p>
      </section>
    );
  }

  const maxDailyCv = Math.max(
    4,
    ...data.dailyTrend.map((d) => Math.max(d.cvSubmitted, d.interviews)),
  );
  const maxBucket = Math.max(1, ...data.cvBuckets.map((b) => b.count));

  return (
    <div className="adm-stack">
      {/* KPI Summary Cards */}
      <div className="adm-kpi-grid">
        <div className="adm-kpi-card">
          <span>Tổng lượt nộp CV</span>
          <strong>{formatDotNumber(data.summary.totalApplications)}</strong>
          <small>
            {formatDotNumber(data.summary.totalInterviews)} lượt mời phỏng vấn (
            {data.summary.interviewConversionRate}%)
          </small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh (Đã xác minh)</span>
          <strong style={{ color: "#1d9bf0" }}>{formatDotNumber(data.summary.starBreakdown.GOLD)}</strong>
          <small>{formatDotNumber(data.summary.verificationBreakdown.FULL_VERIFIED)} tài khoản xác minh đầy đủ</small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh dương (Tích cực)</span>
          <strong style={{ color: "#0284c7" }}>{formatDotNumber(data.summary.starBreakdown.BLUE)}</strong>
          <small>Ngưỡng: ≥ {formatDotNumber(cfg.blueCvThreshold)} CV</small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh lá (Tinh hoa)</span>
          <strong style={{ color: "#059669" }}>{formatDotNumber(data.summary.starBreakdown.GREEN)}</strong>
          <small>Ngưỡng: ≥ {formatDotNumber(cfg.greenCvThreshold)} CV</small>
        </div>
      </div>

      {/* Rule & Threshold Configuration Panel */}
      <section className="adm-panel" style={{ padding: 18 }}>
        <div className="adm-panel-head">
          <div>
            <h2>
              <SlidersHorizontal size={17} /> Cấu hình Ngưỡng CV & Quy tắc Tích xanh theo hoạt động
            </h2>
            <p className="adm-muted-sub">
              Admin tùy chỉnh linh hoạt số lượng CV và mốc phỏng vấn để tự động nâng hạng Tích xanh → Xanh dương → Xanh lá.
            </p>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy}
            onClick={() => void saveConfigAndSync()}
          >
            <ArrowsClockwise size={14} /> Lưu & Đồng bộ hạng
          </button>
        </div>

        <div className="adm-star-cfg-grid">
          <label>
            <span>Chế độ xét hạng hoạt động</span>
            <select
              value={cfg.mode}
              onChange={(e) =>
                setCfg((c) => ({ ...c, mode: e.target.value as StarConfig["mode"] }))
              }
            >
              <option value="HYBRID">Kết hợp CV + Phỏng vấn (Khuyên dùng · Chống spam)</option>
              <option value="CV_ONLY">Chỉ tính theo số lượng CV đã nộp</option>
              <option value="INTERVIEW_ONLY">Chỉ tính theo số lượt được mời phỏng vấn</option>
            </select>
          </label>
          <label>
            <span>Quy tắc đếm CV chống spam</span>
            <select
              value={cfg.countMode}
              onChange={(e) =>
                setCfg((c) => ({
                  ...c,
                  countMode: e.target.value as StarConfig["countMode"],
                }))
              }
            >
              <option value="DISTINCT_JOBS">Theo số tin tuyển dụng khác nhau (Chống rải lặp)</option>
              <option value="ALL_APPLICATIONS">Tổng tất cả lượt nộp CV hợp lệ</option>
            </select>
          </label>
          <label>
            <span>Ngưỡng CV lên Tích xanh dương</span>
            <input
              type="number"
              min={1}
              max={500}
              value={cfg.blueCvThreshold}
              onChange={(e) =>
                setCfg((c) => ({ ...c, blueCvThreshold: Math.max(1, Number(e.target.value) || 1) }))
              }
            />
          </label>
          <label>
            <span>Ngưỡng CV lên Tích xanh lá</span>
            <input
              type="number"
              min={2}
              max={2000}
              value={cfg.greenCvThreshold}
              onChange={(e) =>
                setCfg((c) => ({ ...c, greenCvThreshold: Math.max(2, Number(e.target.value) || 2) }))
              }
            />
          </label>
          {cfg.mode !== "CV_ONLY" && (
            <>
              <label>
                <span>Mốc Phỏng vấn lên Tích xanh dương (0 = bỏ qua)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cfg.blueInterviewThreshold}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      blueInterviewThreshold: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </label>
              <label>
                <span>Mốc Phỏng vấn lên Tích xanh lá (0 = chỉ cần đủ CV)</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={cfg.greenInterviewThreshold}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      greenInterviewThreshold: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </label>
            </>
          )}
        </div>
      </section>

      {/* Dual Charts Grid */}
      <div className="adm-two-col">
        {/* Chart 1: Daily CV & Interview Submission Bar Chart */}
        <section className="adm-panel" style={{ padding: 18 }}>
          <div className="adm-panel-head">
            <div>
              <h2>
                <ChartBar size={17} /> Biểu đồ Số lượng CV đã nộp theo ngày
              </h2>
              <p className="adm-muted-sub">Theo dõi lưu lượng nộp CV & lượt mời phỏng vấn để kiểm soát chất lượng.</p>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`adm-pill-tab ${days === d ? "active" : ""}`}
                  onClick={() => setDays(d)}
                >
                  {d}N
                </button>
              ))}
            </div>
          </div>

          <div className="adm-chart-legend">
            <span>
              <i style={{ background: "#0284c7" }} /> CV đã nộp
            </span>
            <span>
              <i style={{ background: "#10b981" }} /> Được mời phỏng vấn
            </span>
          </div>

          <div className="adm-svg-chart-wrap">
            <svg viewBox="0 0 560 190" className="adm-svg-chart" role="img" aria-label="Biểu đồ CV nộp theo ngày">
              {[0, 0.5, 1].map((frac, idx) => {
                const y = 152 - frac * 124;
                const val = Math.round(maxDailyCv * frac);
                return (
                  <g key={idx}>
                    <line x1={32} y1={y} x2={550} y2={y} stroke="var(--line)" strokeDasharray="3 3" />
                    <text x={26} y={y + 4} textAnchor="end" fontSize={10} fill="var(--muted)">
                      {formatDotNumber(val)}
                    </text>
                  </g>
                );
              })}
              {data.dailyTrend.map((d, i) => {
                const slotW = 514 / Math.max(1, data.dailyTrend.length);
                const x = 36 + i * slotW;
                const barW = Math.max(4, Math.min(14, slotW * 0.36));
                const cvH = (d.cvSubmitted / maxDailyCv) * 124;
                const ivH = (d.interviews / maxDailyCv) * 124;
                const showLabel =
                  data.dailyTrend.length <= 14 || i % Math.ceil(data.dailyTrend.length / 8) === 0;
                return (
                  <g key={d.date}>
                    <title>{`${d.label}: ${formatDotNumber(d.cvSubmitted)} CV · ${formatDotNumber(d.interviews)} phỏng vấn`}</title>
                    <rect
                      x={x}
                      y={152 - cvH}
                      width={barW}
                      height={Math.max(2, cvH)}
                      rx={3}
                      fill="#0284c7"
                      opacity={d.cvSubmitted > 0 ? 0.92 : 0.2}
                    />
                    <rect
                      x={x + barW + 2}
                      y={152 - ivH}
                      width={barW}
                      height={Math.max(2, ivH)}
                      rx={3}
                      fill="#10b981"
                      opacity={d.interviews > 0 ? 0.95 : 0.2}
                    />
                    {showLabel && (
                      <text
                        x={x + barW}
                        y={170}
                        textAnchor="middle"
                        fontSize={9.5}
                        fill="var(--muted)"
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Chart 2: CV Bucket Distribution & Verification Breakdown */}
        <section className="adm-panel" style={{ padding: 18 }}>
          <div className="adm-panel-head">
            <div>
              <h2>Phân bổ người dùng theo bậc CV & Xác minh</h2>
              <p className="adm-muted-sub">Đo mật độ ứng viên ở từng mốc CV để căn chỉnh ngưỡng Tích xanh hợp lý.</p>
            </div>
          </div>

          <div className="adm-bucket-bars">
            {data.cvBuckets.map((b, idx) => {
              const pct = Math.round((b.count / maxBucket) * 100);
              const colors = ["#94a3b8", "#1d9bf0", "#0284c7", "#10b981"];
              return (
                <div key={b.key} className="adm-bucket-row">
                  <div className="adm-bucket-top">
                    <strong>{b.label}</strong>
                    <span className="mono">{formatDotNumber(b.count)} người dùng</span>
                  </div>
                  <div className="adm-progress-track">
                    <div
                      className="adm-progress-fill"
                      style={{ width: `${Math.max(3, pct)}%`, background: colors[idx] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="adm-ver-summary-pills">
            <span className="adm-status adm-status-neutral">
              Chưa xác minh: {formatDotNumber(data.summary.verificationBreakdown.UNVERIFIED)}
            </span>
            <span className="adm-status adm-status-info">
              Xác minh Email: {formatDotNumber(data.summary.verificationBreakdown.EMAIL_VERIFIED)}
            </span>
            <span className="adm-status adm-status-ok">
              Xác minh đầy đủ: {formatDotNumber(data.summary.verificationBreakdown.FULL_VERIFIED)}
            </span>
          </div>
        </section>
      </div>

      {/* User Activity Leaderboard + 1-click Tick Verified Tier */}
      <section className="adm-panel">
        <div className="adm-panel-head" style={{ padding: "16px 18px 8px" }}>
          <div>
            <h2>Kiểm soát CV & Tick đổi Tích tích cực từng thành viên</h2>
            <p className="adm-muted-sub">
              Tích tích cực hiển thị cạnh tên theo mức độ nộp CV / phỏng vấn; Tích đã Verified hiển thị cạnh phần vị trí (địa chỉ) trên hồ sơ.
            </p>
          </div>
        </div>
        <div className="adm-table-scroll">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Thành viên</th>
                <th>Xác minh</th>
                <th>CV đã nộp / Phỏng vấn</th>
                <th>Hạng hiện tại</th>
                <th className="adm-col-right">Tick đổi hạng nhanh</th>
              </tr>
            </thead>
            <tbody>
              {data.users.slice(0, 40).map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="adm-cell-primary">
                      <strong>{u.fullName}</strong>
                      <span>
                        {u.username ? `@${u.username} · ` : ""}
                        {u.headline || u.email}
                      </span>
                    </div>
                  </td>
                  <td>
                    {u.verificationStatus === "FULL_VERIFIED" ? (
                      <UserVerifiedBadge verificationStatus={u.verificationStatus} compact />
                    ) : u.verificationStatus === "EMAIL_VERIFIED" ? (
                      <UserVerifiedBadge verificationStatus={u.verificationStatus} showEmailBadge compact />
                    ) : (
                      <span className="adm-status adm-status-neutral">Chưa xác minh</span>
                    )}
                  </td>
                  <td>
                    <span className="mono">
                      <strong>{formatDotNumber(u.effectiveCvCount)}</strong> CV ·{" "}
                      <strong>{formatDotNumber(u.interviewCount)}</strong> PV
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <UserStarBadge
                        starTier={u.starTier}
                        verificationStatus={u.verificationStatus}
                        size={17}
                      />
                      {u.starTier === "NONE" && (
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>Chưa có</span>
                      )}
                      <small style={{ color: "var(--muted)", fontSize: 11.5 }}>
                        ({u.starTierMode === "AUTO" ? "Tự động" : "Tay"})
                      </small>
                    </div>
                  </td>
                  <td className="adm-col-right">
                    <div className="adm-actions adm-actions-star-ticks">
                      <button
                        type="button"
                        className={`adm-star-tick-mini is-auto ${u.starTierMode === "AUTO" ? "is-active" : ""}`}
                        disabled={busy}
                        title="Xếp hạng tự động theo CV & Phỏng vấn"
                        onClick={() => void quickTickTier(u.id, "AUTO")}
                      >
                        <CheckCircle size={13} weight={u.starTierMode === "AUTO" ? "fill" : "bold"} />
                        <span>Auto</span>
                      </button>
                      {(
                        [
                          ["GOLD", "is-blue", "#1d9bf0", "Tích xanh"],
                          ["BLUE", "is-blue", "#0284c7", "Xanh dương"],
                          ["GREEN", "is-green", "#059669", "Xanh lá"],
                        ] as const
                      ).map(([code, cls, color, lbl]) => (
                        <button
                          key={code}
                          type="button"
                          className={`adm-star-tick-mini ${cls} ${
                            u.starTier === code && u.starTierMode === "MANUAL"
                              ? "is-active"
                              : ""
                          }`}
                          disabled={busy}
                          title={`Chỉ định ${lbl}`}
                          onClick={() => void quickTickTier(u.id, code)}
                        >
                          <SealCheck size={14} weight="fill" style={{ color }} />
                          <span>{lbl}</span>
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
