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
  mode: "TEST_ONLY" | "TEST_AND_INTERVIEW" | "HYBRID" | "CV_ONLY" | "INTERVIEW_ONLY";
  countMode: "DISTINCT_JOBS" | "ALL_APPLICATIONS";
  testCountMode: "DISTINCT_TESTS" | "ALL_PASSED_ATTEMPTS";
  blueTestThreshold: number;
  blueMinAvgScore: number;
  greenTestThreshold: number;
  greenMinAvgScore: number;
  allowEmailVerifiedForTestStar: boolean;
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
    totalTestAttempts: number;
    totalCompletedTestAttempts: number;
    totalPassedTestAttempts: number;
    testPassRatePct: number;
    avgPlatformTestScore: number;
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
  testBuckets: Array<{ key: string; label: string; count: number }>;
  cvBuckets: Array<{ key: string; label: string; count: number }>;
  dailyTrend: Array<{
    date: string;
    label: string;
    cvSubmitted: number;
    uniqueApplicants: number;
    interviews: number;
    testAttempts: number;
    uniqueTestTakers: number;
    testPassed: number;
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
    totalTestAttempts: number;
    completedTestAttempts: number;
    passedTestsDistinct: number;
    passedAttemptsTotal: number;
    effectivePassedTests: number;
    avgTestScore: number;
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
    mode: "TEST_ONLY",
    countMode: "DISTINCT_JOBS",
    testCountMode: "DISTINCT_TESTS",
    blueTestThreshold: 3,
    blueMinAvgScore: 70,
    greenTestThreshold: 8,
    greenMinAvgScore: 80,
    allowEmailVerifiedForTestStar: true,
    blueCvThreshold: 5,
    blueInterviewThreshold: 1,
    greenCvThreshold: 20,
    greenInterviewThreshold: 2,
    autoUpgradeEnabled: true,
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (rangeDays = days) => {
      setBusy(true);
      try {
        const res = (await accountRequest(
          `admin/star-tiers/analytics?days=${rangeDays}`,
        )) as StarAnalyticsPayload;
        setData(res);
        if (res?.config) setCfg(res.config);
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : "Không tải được thống kê Tích xanh & Luyện thi.",
        );
      } finally {
        setBusy(false);
      }
    },
    [days, onError],
  );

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
        `Đã lưu quy tắc Tích xanh & Luyện thi, đồng bộ ${formatDotNumber(res.updatedCount ?? 0)} tài khoản.`,
      );
      await load(days);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể lưu cấu hình Tích xanh.");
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
        onFeedback("Đã bật xét Tích xanh tự động theo kết quả luyện thi chuyên môn.");
      } else {
        await accountRequest(`admin/users/${userId}/profile-meta`, "PATCH", {
          starTierMode: "MANUAL",
          starTier: tier,
        });
        onFeedback(`Đã chỉ định hạng Tích xanh (${tier}) cho thành viên.`);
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
        <p style={{ color: "var(--muted)", margin: 0 }}>
          Đang tải thống kê Tích xanh &amp; Luyện thi…
        </p>
      </section>
    );
  }

  const isTestMode = cfg.mode === "TEST_ONLY" || cfg.mode === "TEST_AND_INTERVIEW";
  const maxDailyMetric = Math.max(
    4,
    ...data.dailyTrend.map((d) =>
      isTestMode
        ? Math.max(d.testAttempts || 0, d.testPassed || 0)
        : Math.max(d.cvSubmitted, d.interviews),
    ),
  );
  const activeBuckets = isTestMode ? data.testBuckets || data.cvBuckets : data.cvBuckets;
  const maxBucket = Math.max(1, ...activeBuckets.map((b) => b.count));

  return (
    <div className="adm-stack">
      {/* KPI Summary Cards */}
      <div className="adm-kpi-grid">
        <div className="adm-kpi-card">
          <span>{isTestMode ? "Lượt làm bài kiểm tra" : "Tổng lượt nộp CV"}</span>
          <strong>
            {formatDotNumber(
              isTestMode ? data.summary.totalTestAttempts || 0 : data.summary.totalApplications,
            )}
          </strong>
          <small>
            {isTestMode
              ? `${formatDotNumber(data.summary.totalPassedTestAttempts || 0)} lượt đạt (${data.summary.testPassRatePct ?? 0}%) · TB ${data.summary.avgPlatformTestScore ?? 0}đ`
              : `${formatDotNumber(data.summary.totalInterviews)} lượt mời phỏng vấn (${data.summary.interviewConversionRate}%)`}
          </small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh (Đã xác minh)</span>
          <strong style={{ color: "#1d9bf0" }}>
            {formatDotNumber(data.summary.starBreakdown.GOLD)}
          </strong>
          <small>
            {formatDotNumber(data.summary.verificationBreakdown.FULL_VERIFIED)} tài khoản xác minh đầy đủ
          </small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh dương (Vững chuyên môn)</span>
          <strong style={{ color: "#0284c7" }}>
            {formatDotNumber(data.summary.starBreakdown.BLUE)}
          </strong>
          <small>
            {isTestMode
              ? `Ngưỡng: ≥ ${cfg.blueTestThreshold} đề đạt · TB ≥ ${cfg.blueMinAvgScore}đ`
              : `Ngưỡng: ≥ ${formatDotNumber(cfg.blueCvThreshold)} CV`}
          </small>
        </div>
        <div className="adm-kpi-card">
          <span>Tích xanh lá (Chuyên gia luyện thi)</span>
          <strong style={{ color: "#059669" }}>
            {formatDotNumber(data.summary.starBreakdown.GREEN)}
          </strong>
          <small>
            {isTestMode
              ? `Ngưỡng: ≥ ${cfg.greenTestThreshold} đề đạt · TB ≥ ${cfg.greenMinAvgScore}đ`
              : `Ngưỡng: ≥ ${formatDotNumber(cfg.greenCvThreshold)} CV`}
          </small>
        </div>
      </div>

      {/* Rule & Threshold Configuration Panel */}
      <section className="adm-panel" style={{ padding: 18 }}>
        <div className="adm-panel-head">
          <div>
            <h2>
              <SlidersHorizontal size={17} /> Cấu hình Tích xanh &amp; Quy tắc Xét hạng theo Luyện thi
            </h2>
            <p className="adm-muted-sub">
              Khuyến khích ứng viên rèn luyện thực chất qua các bài kiểm tra chuyên môn đạt chuẩn để nhận Tích xanh dương &amp; Tích xanh lá (chống spam rải CV ảo).
            </p>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy}
            onClick={() => void saveConfigAndSync()}
          >
            <ArrowsClockwise size={14} /> Lưu &amp; Đồng bộ hạng
          </button>
        </div>

        <div className="adm-star-cfg-grid">
          <label>
            <span>Chế độ xét Tích xanh tự động</span>
            <select
              value={cfg.mode}
              onChange={(e) =>
                setCfg((c) => ({ ...c, mode: e.target.value as StarConfig["mode"] }))
              }
            >
              <option value="TEST_ONLY">
                Theo Bài kiểm tra chuyên môn (Khuyên dùng · Chống spam CV)
              </option>
              <option value="TEST_AND_INTERVIEW">
                Kết hợp Bài kiểm tra + Phỏng vấn thực tế
              </option>
              <option value="HYBRID">Kết hợp Nộp CV + Phỏng vấn (Kiểu cũ)</option>
              <option value="CV_ONLY">Chỉ tính theo số lượng CV đã nộp</option>
              <option value="INTERVIEW_ONLY">Chỉ tính theo số lượt được mời phỏng vấn</option>
            </select>
          </label>

          {isTestMode ? (
            <>
              <label>
                <span>Quy tắc đếm bài kiểm tra chống farm</span>
                <select
                  value={cfg.testCountMode}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      testCountMode: e.target.value as StarConfig["testCountMode"],
                    }))
                  }
                >
                  <option value="DISTINCT_TESTS">
                    Theo số đề kiểm tra khác nhau Đạt chuẩn (Chống làm lặp 1 đề)
                  </option>
                  <option value="ALL_PASSED_ATTEMPTS">
                    Tổng tất cả lượt làm bài đạt chuẩn
                  </option>
                </select>
              </label>

              <label>
                <span>Số đề Đạt lên Tích xanh dương</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={cfg.blueTestThreshold}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      blueTestThreshold: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                />
              </label>

              <label>
                <span>Điểm TB tối thiểu Tích xanh dương (/100)</span>
                <input
                  type="number"
                  min={30}
                  max={100}
                  value={cfg.blueMinAvgScore}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      blueMinAvgScore: Math.max(30, Math.min(100, Number(e.target.value) || 70)),
                    }))
                  }
                />
              </label>

              <label>
                <span>Số đề Đạt lên Tích xanh lá (Tinh hoa)</span>
                <input
                  type="number"
                  min={2}
                  max={500}
                  value={cfg.greenTestThreshold}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      greenTestThreshold: Math.max(2, Number(e.target.value) || 8),
                    }))
                  }
                />
              </label>

              <label>
                <span>Điểm TB tối thiểu Tích xanh lá (/100)</span>
                <input
                  type="number"
                  min={40}
                  max={100}
                  value={cfg.greenMinAvgScore}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      greenMinAvgScore: Math.max(40, Math.min(100, Number(e.target.value) || 80)),
                    }))
                  }
                />
              </label>

              <label className="adm-check-inline" style={{ gridColumn: "1 / -1" }}>
                <input
                  type="checkbox"
                  checked={cfg.allowEmailVerifiedForTestStar}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      allowEmailVerifiedForTestStar: e.target.checked,
                    }))
                  }
                />
                <span>
                  Cho phép tài khoản đã xác minh Email (EMAIL_VERIFIED) nhận Tích xanh dương / Xanh lá ngay khi vượt qua đủ bài kiểm tra chuẩn
                </span>
              </label>
            </>
          ) : (
            <>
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
                  <option value="DISTINCT_JOBS">Theo số tin tuyển dụng khác nhau</option>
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
                    setCfg((c) => ({
                      ...c,
                      blueCvThreshold: Math.max(1, Number(e.target.value) || 1),
                    }))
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
                    setCfg((c) => ({
                      ...c,
                      greenCvThreshold: Math.max(2, Number(e.target.value) || 2),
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
        {/* Chart 1: Daily Test Attempts & Passed OR Daily CV */}
        <section className="adm-panel" style={{ padding: 18 }}>
          <div className="adm-panel-head">
            <div>
              <h2>
                <ChartBar size={17} />{" "}
                {isTestMode
                  ? "Biểu đồ Lượt làm bài kiểm tra & Đạt chuẩn theo ngày"
                  : "Biểu đồ Số lượng CV đã nộp theo ngày"}
              </h2>
              <p className="adm-muted-sub">
                {isTestMode
                  ? "Theo dõi tần suất rèn luyện và chất lượng vượt qua bài kiểm tra toàn hệ thống."
                  : "Theo dõi lưu lượng nộp CV & lượt mời phỏng vấn."}
              </p>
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
              <i style={{ background: "#0284c7" }} />{" "}
              {isTestMode ? "Lượt làm bài kiểm tra" : "CV đã nộp"}
            </span>
            <span>
              <i style={{ background: "#10b981" }} />{" "}
              {isTestMode ? "Lượt đạt chuẩn" : "Được mời phỏng vấn"}
            </span>
          </div>

          <div className="adm-svg-chart-wrap">
            <svg
              viewBox="0 0 560 190"
              className="adm-svg-chart"
              role="img"
              aria-label="Biểu đồ luyện thi theo ngày"
            >
              {[0, 0.5, 1].map((frac, idx) => {
                const y = 152 - frac * 124;
                const val = Math.round(maxDailyMetric * frac);
                return (
                  <g key={idx}>
                    <line
                      x1={32}
                      y1={y}
                      x2={550}
                      y2={y}
                      stroke="var(--line)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={26}
                      y={y + 4}
                      textAnchor="end"
                      fontSize={10}
                      fill="var(--muted)"
                    >
                      {formatDotNumber(val)}
                    </text>
                  </g>
                );
              })}
              {data.dailyTrend.map((d, i) => {
                const slotW = 514 / Math.max(1, data.dailyTrend.length);
                const x = 36 + i * slotW;
                const barW = Math.max(4, Math.min(14, slotW * 0.36));
                const primaryVal = isTestMode ? d.testAttempts || 0 : d.cvSubmitted;
                const secondaryVal = isTestMode ? d.testPassed || 0 : d.interviews;
                const h1 = (primaryVal / maxDailyMetric) * 124;
                const h2 = (secondaryVal / maxDailyMetric) * 124;
                const showLabel =
                  data.dailyTrend.length <= 14 ||
                  i % Math.ceil(data.dailyTrend.length / 8) === 0;
                return (
                  <g key={d.date}>
                    <title>
                      {isTestMode
                        ? `${d.label}: ${formatDotNumber(primaryVal)} lượt làm · ${formatDotNumber(secondaryVal)} lượt đạt`
                        : `${d.label}: ${formatDotNumber(primaryVal)} CV · ${formatDotNumber(secondaryVal)} phỏng vấn`}
                    </title>
                    <rect
                      x={x}
                      y={152 - h1}
                      width={barW}
                      height={Math.max(2, h1)}
                      rx={3}
                      fill="#0284c7"
                      opacity={primaryVal > 0 ? 0.92 : 0.2}
                    />
                    <rect
                      x={x + barW + 2}
                      y={152 - h2}
                      width={barW}
                      height={Math.max(2, h2)}
                      rx={3}
                      fill="#10b981"
                      opacity={secondaryVal > 0 ? 0.95 : 0.2}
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

        {/* Chart 2: Bucket Distribution & Verification Breakdown */}
        <section className="adm-panel" style={{ padding: 18 }}>
          <div className="adm-panel-head">
            <div>
              <h2>
                {isTestMode
                  ? "Phân bổ thành viên theo Số bài kiểm tra Đạt chuẩn"
                  : "Phân bổ người dùng theo bậc CV & Xác minh"}
              </h2>
              <p className="adm-muted-sub">
                {isTestMode
                  ? "Đo mật độ thành viên vượt qua từng mốc bài kiểm tra để căn chỉnh ngưỡng Tích xanh."
                  : "Đo mật độ ứng viên ở từng mốc CV."}
              </p>
            </div>
          </div>

          <div className="adm-bucket-bars">
            {activeBuckets.map((b, idx) => {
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

      {/* User Competency Leaderboard + 1-click Tick Tier */}
      <section className="adm-panel">
        <div className="adm-panel-head" style={{ padding: "16px 18px 8px" }}>
          <div>
            <h2>Bảng Năng lực Luyện thi &amp; Tick đổi hạng Tích xanh</h2>
            <p className="adm-muted-sub">
              Hạng Tích xanh hiển thị cạnh tên thành viên dựa trên số bài kiểm tra đạt chuẩn (và có thể cấp tay bất cứ lúc nào).
            </p>
          </div>
        </div>
        <div className="adm-table-scroll">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Thành viên</th>
                <th>Xác minh</th>
                <th>Bài KT đạt / Lượt làm</th>
                <th>CV / PV</th>
                <th>Hạng hiện tại</th>
                <th className="adm-col-right">Tick đổi hạng nhanh</th>
              </tr>
            </thead>
            <tbody>
              {data.users.slice(0, 50).map((u) => (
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
                      <UserVerifiedBadge
                        verificationStatus={u.verificationStatus}
                        showEmailBadge
                        compact
                      />
                    ) : (
                      <span className="adm-status adm-status-neutral">Chưa xác minh</span>
                    )}
                  </td>
                  <td>
                    <span className="mono">
                      <strong style={{ color: "#059669" }}>
                        {formatDotNumber(u.effectivePassedTests || 0)}
                      </strong>{" "}
                      đạt / {formatDotNumber(u.totalTestAttempts || 0)} lượt
                      {u.avgTestScore > 0 ? ` · TB ${u.avgTestScore}đ` : ""}
                    </span>
                  </td>
                  <td>
                    <span className="mono">
                      {formatDotNumber(u.effectiveCvCount)} CV · {formatDotNumber(u.interviewCount)} PV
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
                        title="Xếp hạng tự động theo Luyện thi"
                        onClick={() => void quickTickTier(u.id, "AUTO")}
                      >
                        <CheckCircle
                          size={13}
                          weight={u.starTierMode === "AUTO" ? "fill" : "bold"}
                        />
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
