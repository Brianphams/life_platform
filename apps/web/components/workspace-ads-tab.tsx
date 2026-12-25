"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Crown, Fire, QrCode } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";
import type { WorkspaceOverview } from "./workspace-types";

export function WorkspaceAdsTab({
  selectedId,
  overview,
  jobs,
  onReloadWorkspace,
  onNotice,
  onError,
}: {
  selectedId: string;
  overview: WorkspaceOverview;
  jobs: Record<string, any>[];
  onReloadWorkspace: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [topupAmount, setTopupAmount] = useState(500000);
  const [adName, setAdName] = useState("");
  const [adKind, setAdKind] = useState<"BOOST_JOB" | "SPONSORED_POST">("BOOST_JOB");
  const [adJobId, setAdJobId] = useState(jobs[0]?.id || "");
  const [adPostContent, setAdPostContent] = useState("");
  const [adBidCpc, setAdBidCpc] = useState(5000);
  const [adDailyBudget, setAdDailyBudget] = useState(200000);
  const [adTargetReach, setAdTargetReach] = useState(3000);
  const [adStartDate, setAdStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [adEndDate, setAdEndDate] = useState(() =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );
  const [adSkills, setAdSkills] = useState("TypeScript, React, Golang");

  useEffect(() => {
    if (!adJobId && jobs[0]?.id) setAdJobId(jobs[0].id);
  }, [adJobId, jobs]);

  async function handleTopup() {
    if (!selectedId) return;
    setBusy(true);
    onError("");
    try {
      const res = await accountRequest(`workspace/companies/${selectedId}/wallet/topup`, "POST", {
        amountVnd: topupAmount,
        note: "Nạp ngân sách quảng cáo tuyển dụng (VietQR / Chuyển khoản)",
      });
      onNotice(
        `Đã nạp ${formatVnd(topupAmount)} vào ví công ty (Mã: ${res.referenceCode}). Số dư mới: ${formatVnd(res.balanceVnd)}`,
      );
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể nạp ngân sách.");
    } finally {
      setBusy(false);
    }
  }

  async function launchAdCampaign(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !adName.trim()) return;
    setBusy(true);
    onError("");
    try {
      await accountRequest(`workspace/companies/${selectedId}/campaigns`, "POST", {
        name: adName.trim(),
        kind: adKind,
        targetJobId: adKind === "BOOST_JOB" ? adJobId : undefined,
        postContent: adKind === "SPONSORED_POST" ? adPostContent.trim() : undefined,
        bidCpcVnd: adBidCpc,
        dailyBudgetVnd: adDailyBudget,
        totalBudgetVnd: adDailyBudget * 5,
        targetReachUsers: adTargetReach > 0 ? adTargetReach : undefined,
        startAt: adStartDate ? new Date(`${adStartDate}T00:00:00`).toISOString() : undefined,
        endAt: adEndDate ? new Date(`${adEndDate}T23:59:59`).toISOString() : undefined,
        targetSkills: adSkills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setAdName("");
      setAdPostContent("");
      onNotice("Đã tạo chiến dịch Quảng cáo thành công và tự động kích hoạt.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể khởi chạy chiến dịch.");
    } finally {
      setBusy(false);
    }
  }

  return (
              <div className="admin-grid-two">
                <section className="panel">
                  <h2>
                    <QrCode size={20} /> Ví Quảng cáo Doanh nghiệp (Self-Serve
                    Ads)
                  </h2>
                  <p style={{ fontSize: 14 }}>
                    Số dư khả dụng:{" "}
                    <strong style={{ fontSize: 20, color: "var(--accent)" }}>
                      {formatVnd(overview.wallet.balanceVnd)}
                    </strong>
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
                    Gói hiện tại: <b>{overview.wallet.planTier}</b> · Đã chi tiêu
                    Ads: {formatVnd(overview.wallet.totalSpentVnd)}
                  </p>
                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    {[200000, 500000, 2000000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={`audience-chip ${topupAmount === amt ? "selected" : ""}`}
                        onClick={() => setTopupAmount(amt)}
                      >
                        +{formatVnd(amt)}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleTopup()}
                    >
                      Nạp nhanh qua VietQR
                    </button>
                  </div>

                  <hr style={{ margin: "18px 0", borderColor: "var(--line)" }} />

                  <h3>Tạo Chiến dịch Phân phối Tin tuyển dụng / Bài tài trợ</h3>
                  <form className="account-form" onSubmit={launchAdCampaign}>
                    <label>
                      Tên chiến dịch
                      <input
                        required
                        value={adName}
                        onChange={(e) => setAdName(e.target.value)}
                        placeholder="VD: Đẩy tuyển Senior Backend Q4"
                      />
                    </label>
                    <label>
                      Hình thức quảng cáo
                      <select
                        value={adKind}
                        onChange={(e) =>
                          setAdKind(
                            e.target.value as "BOOST_JOB" | "SPONSORED_POST",
                          )
                        }
                      >
                        <option value="BOOST_JOB">Đẩy tin tuyển dụng</option>
                        <option value="SPONSORED_POST">Bài viết tài trợ</option>
                      </select>
                    </label>
                    {adKind === "BOOST_JOB" ? (
                      <label>
                        Chọn tin tuyển dụng cần đẩy
                        <select
                          value={adJobId}
                          onChange={(e) => setAdJobId(e.target.value)}
                        >
                          <option value="">-- Chọn tin tuyển dụng --</option>
                          {jobs.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label>
                        Nội dung bài viết quảng bá trên Bảng tin
                        <textarea
                          rows={3}
                          required
                          value={adPostContent}
                          onChange={(e) => setAdPostContent(e.target.value)}
                          placeholder="Giới thiệu môi trường kỹ thuật, đãi ngộ và cơ hội gia nhập đội ngũ..."
                        />
                      </label>
                    )}
                    <div className="scorecard-grid-three">
                      <label>
                        Số người muốn tiếp cận
                        <DotNumberInput
                          value={adTargetReach}
                          placeholder="VD: 5.000"
                          onValueChange={(num) => {
                            const r = Math.max(0, num ?? 0);
                            setAdTargetReach(r);
                            if (r >= 200) {
                              const estDays = Math.max(
                                1,
                                Math.ceil((Date.parse(adEndDate) - Date.parse(adStartDate)) / 86_400_000) + 1,
                              );
                              const sugDaily = Math.max(50000, Math.round((r * 0.035 * adBidCpc) / estDays / 10000) * 10000);
                              setAdDailyBudget(sugDaily);
                            }
                          }}
                        />
                      </label>
                      <label>
                        Ngày bắt đầu
                        <input
                          type="date"
                          value={adStartDate}
                          onChange={(e) => setAdStartDate(e.target.value)}
                        />
                      </label>
                      <label>
                        Ngày kết thúc
                        <input
                          type="date"
                          value={adEndDate}
                          onChange={(e) => setAdEndDate(e.target.value)}
                        />
                      </label>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "4px 0 8px" }}>
                      {[3, 7, 14, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          className="audience-chip"
                          onClick={() => {
                            const start = adStartDate || new Date().toISOString().slice(0, 10);
                            const end = new Date(Date.parse(start) + (d - 1) * 86_400_000)
                              .toISOString()
                              .slice(0, 10);
                            setAdEndDate(end);
                          }}
                        >
                          Chạy {d} ngày
                        </button>
                      ))}
                    </div>
                    <div className="adm-reach-estimator" style={{ marginBottom: 10 }}>
                      <strong>Đề xuất tiếp cận thông minh:</strong>
                      <p>
                        Mục tiêu <b>{formatDotNumber(adTargetReach)}</b> người → ước tính{" "}
                        <b>~{formatDotNumber(Math.round(adTargetReach * 0.035))}</b> lượt nhấp &{" "}
                        <b>~{formatDotNumber(Math.max(1, Math.round(adTargetReach * 0.006)))}</b> hồ sơ ứng tuyển.
                      </p>
                    </div>
                    <div className="scorecard-grid-three">
                      <label>
                        Giá thầu CPC tối đa (VNĐ)
                        <DotNumberInput
                          value={adBidCpc}
                          placeholder="VD: 5.000"
                          onValueChange={(num) => setAdBidCpc(Math.max(0, num ?? 0))}
                        />
                      </label>
                      <label>
                        Ngân sách ngày (VNĐ)
                        <DotNumberInput
                          value={adDailyBudget}
                          placeholder="VD: 200.000"
                          onValueChange={(num) => setAdDailyBudget(Math.max(0, num ?? 0))}
                        />
                      </label>
                    </div>
                    <label>
                      Nhắm mục tiêu theo kỹ năng ứng viên (cách nhau dấu phẩy)
                      <input
                        value={adSkills}
                        onChange={(e) => setAdSkills(e.target.value)}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Tạo chiến dịch
                    </button>
                  </form>
                </section>

                <section className="panel">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                    <h2 style={{ margin: 0 }}>Hiệu quả Chiến dịch & Chỉ số ROI ({overview.campaigns.length})</h2>
                    <Link className="btn btn-outline" href="/pricing">
                      Nâng cấp gói Tổ chức →
                    </Link>
                  </div>
                  {overview.adAnalytics && (
                    <div className="scorecard-grid-three" style={{ marginBottom: 14 }}>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>CTR trung bình</span>
                        <strong style={{ fontSize: 18 }}>{overview.adAnalytics.avgCtrPct}%</strong>
                        <small>
                          {formatDotNumber(overview.adAnalytics.totalClicks)} nhấp /{" "}
                          {formatDotNumber(overview.adAnalytics.totalImpressions)} xem
                        </small>
                      </div>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>Hồ sơ chuyển đổi</span>
                        <strong style={{ fontSize: 18 }}>{formatDotNumber(overview.adAnalytics.totalConversions)} CV</strong>
                        <small>CPA: {formatVnd(overview.adAnalytics.avgCpaVnd)}</small>
                      </div>
                      <div className="adm-kpi-card" style={{ padding: 12 }}>
                        <span>ROI ước tính</span>
                        <strong style={{ fontSize: 18, color: overview.adAnalytics.overallRoiPct >= 0 ? "#059669" : "#dc2626" }}>
                          {overview.adAnalytics.overallRoiPct >= 0
                            ? `+${formatDotNumber(overview.adAnalytics.overallRoiPct, 1)}%`
                            : `${formatDotNumber(overview.adAnalytics.overallRoiPct, 1)}%`}
                        </strong>
                        <small>Đã chi: {formatVnd(overview.adAnalytics.totalSpentVnd)}</small>
                      </div>
                    </div>
                  )}
                  {!overview.campaigns.length ? (
                    <p style={{ color: "var(--muted)" }}>
                      Chưa có chiến dịch quảng cáo nào.
                    </p>
                  ) : (
                    <div className="admin-table-list">
                      {overview.campaigns.map((c) => {
                        const isVip =
                          c.deliveryMode === "MANUAL_HOT" || Boolean(c.pinnedPriority);
                        return (
                        <article
                          key={c.id}
                          className={`admin-item-row ${isVip ? "is-vip-ad" : ""}`}
                        >
                          <div style={{ width: "100%" }}>
                            <strong style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              {isVip && (
                                <span className="vip-ad-badge is-compact">
                                  <Crown size={12} weight="fill" />
                                  <span>VIP · Hot {c.manualHotScore}/100</span>
                                </span>
                              )}
                              <span>[{c.kind === "BOOST_JOB" ? "Đẩy tin" : "Tài trợ"}] {c.name} · {c.status}</span>
                            </strong>
                            <p>
                              CPC thầu: {formatVnd(c.bidCpcVnd)} · Hiển thị: <b>{formatDotNumber(c.impressions)}</b>
                              {c.targetReachUsers ? ` / ${formatDotNumber(c.targetReachUsers)}` : ""} · Nhấp: <b>{formatDotNumber(c.clicks)}</b> ({c.ctrPct ?? 0}%) ·
                              ROI: <b style={{ color: (c.roiPct ?? 0) >= 0 ? "#059669" : "#dc2626" }}>{(c.roiPct ?? 0) >= 0 ? `+${formatDotNumber(c.roiPct ?? 0, 1)}%` : `${formatDotNumber(c.roiPct ?? 0, 1)}%`}</b>
                            </p>
                          </div>
                        </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
  );
}
