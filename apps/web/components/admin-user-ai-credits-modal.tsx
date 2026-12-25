"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowCounterClockwise,
  CheckCircle,
  ClockCounterClockwise,
  Plus,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatSignedDotNumber } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";

export type AiCreditsTargetUser = {
  id: string;
  email: string;
  username?: string | null;
  fullName?: string | null;
  planCode?: string;
  aiBonusTotal?: number;
};

type UsageRow = {
  feature: string;
  label: string;
  used: number;
  limit: number;
  unlimited: boolean;
  remaining: number;
  planRemaining?: number;
  bonusDedicated?: number;
  bonusAll?: number;
};

type LedgerEntry = {
  id: string;
  feature: string;
  featureLabel: string;
  delta: number;
  balanceAfter: number;
  reason?: string | null;
  createdAt: string;
  actorHandle?: string | null;
  actorEmail?: string | null;
};

type AiCreditsPayload = {
  scopeLabels: Record<string, string>;
  summary: {
    plan: { code: string; name: string };
    bonusCredits: {
      all: number;
      byFeature: Record<string, number>;
      total: number;
    };
    usage: UsageRow[];
  };
  ledger: LedgerEntry[];
};

const QUICK_ADD_PRESETS = [10, 30, 50, 100, 300, 1000];

export function AdminUserAiCreditsModal({
  user,
  onClose,
  onUpdated,
}: {
  user: AiCreditsTargetUser;
  onClose: () => void;
  onUpdated: (msg: string) => void;
}) {
  const [data, setData] = useState<AiCreditsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const [feature, setFeature] = useState("ALL");
  const [mode, setMode] = useState<"ADD" | "SET">("ADD");
  const [amount, setAmount] = useState<string>("20");
  const [reason, setReason] = useState("");
  const [resetTodayUsage, setResetTodayUsage] = useState(false);

  const loadCredits = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await accountRequest(`admin/users/${user.id}/ai-credits`);
      setData(res as AiCreditsPayload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được thông tin hạn mức AI của thành viên.",
      );
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void loadCredits();
  }, [loadCredits]);

  async function submitAdjustment(
    override?: { mode?: "ADD" | "SET"; amount?: number; resetOnly?: boolean },
  ) {
    const effMode = override?.mode ?? mode;
    const effAmount = override?.resetOnly ? 0 : Number(override?.amount ?? amount);
    const effReset = override?.resetOnly ? true : resetTodayUsage;

    if (!effReset && (!Number.isFinite(effAmount) || (effMode === "ADD" && effAmount === 0))) {
      setError("Vui lòng nhập số lượt AI cần cộng/trừ (khác 0).");
      return;
    }

    setSaving(true);
    setError("");
    setOkMsg("");
    try {
      const res = await accountRequest(`admin/users/${user.id}/ai-credits`, "POST", {
        feature,
        mode: effMode,
        amount: effAmount,
        reason: reason.trim() || undefined,
        resetTodayUsage: effReset,
      });
      const adj = res?.adjustment;
      const msg = effReset && (!adj || adj.delta === 0)
        ? `Đã reset lượt hỏi AI hôm nay cho ${user.fullName || user.email}.`
        : adj?.delta > 0
          ? `Đã cộng +${formatDotNumber(adj.delta)} lượt AI (${adj.featureLabel}) cho ${user.fullName || user.email}. Số dư mới: ${formatDotNumber(adj.balanceAfter)} lượt.`
          : `Đã cập nhật số dư lượt AI (${adj?.featureLabel || feature}) thành ${formatDotNumber(adj?.balanceAfter ?? 0)} lượt.`;
      setOkMsg(msg);
      setReason("");
      setResetTodayUsage(false);
      await loadCredits();
      onUpdated(msg);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể cập nhật lượt hỏi AI.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitAdjustment();
  }

  const scopeEntries = data?.scopeLabels
    ? Object.entries(data.scopeLabels)
    : [["ALL", "Tất cả tính năng AI (Dùng chung)"]];

  return (
    <div
      className="adm-rbac-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Cộng lượt hỏi AI cho ${user.fullName || user.email}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="adm-rbac-modal" style={{ maxWidth: 740 }}>
        <header className="adm-rbac-head">
          <div>
            <h3>
              <Sparkle size={18} weight="fill" style={{ color: "var(--accent)" }} />{" "}
              Cộng &amp; Quản lý Lượt Hỏi AI của thành viên
            </h3>
            <p>
              <strong>{user.fullName || "Thành viên"}</strong>
              {user.username ? ` (@${user.username})` : ""} · {user.email}
              {data?.summary?.plan ? ` · Gói ${data.summary.plan.name}` : ""}
            </p>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            aria-label="Đóng hộp thoại lượt AI"
            onClick={onClose}
            disabled={saving}
          >
            <X size={16} />
          </button>
        </header>

        <div className="adm-rbac-body">
          {error && (
            <p role="alert" className="form-error" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          {okMsg && (
            <p role="status" className="admin-alert admin-alert-ok" style={{ margin: 0 }}>
              <CheckCircle size={16} weight="fill" /> {okMsg}
            </p>
          )}

          {loading ? (
            <p style={{ margin: "12px 0", color: "var(--muted)" }}>
              Đang tải hạn mức AI hiện tại…
            </p>
          ) : data ? (
            <>
              {/* Current Bonus Balance Highlight */}
              <section className="adm-rbac-section adm-ai-credits-hero">
                <div>
                  <span className="adm-ai-credits-eyebrow">SỐ DƯ LƯỢT AI THƯỞNG (KHÔNG HẾT HẠN QUA NGÀY)</span>
                  <div className="adm-ai-credits-kpi-row">
                    <div>
                      <strong className="mono" style={{ fontSize: 24, color: "var(--accent)" }}>
                        +{formatDotNumber(data.summary.bonusCredits.all)}
                      </strong>
                      <small>Lượt dùng chung mọi tính năng AI</small>
                    </div>
                    <div>
                      <strong className="mono" style={{ fontSize: 20 }}>
                        +{formatDotNumber(data.summary.bonusCredits.total)}
                      </strong>
                      <small>Tổng lượt thưởng (gồm cả theo mục)</small>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  disabled={saving}
                  onClick={() => void submitAdjustment({ resetOnly: true })}
                  title="Đặt lại toàn bộ lượt đã dùng trong ngày hôm nay về 0"
                >
                  <ArrowCounterClockwise size={14} /> Reset lượt hôm nay
                </button>
              </section>

              {/* Quick + Custom Adjustment Form */}
              <form className="adm-rbac-section" onSubmit={handleFormSubmit}>
                <div className="adm-rbac-sec-head">
                  <strong>Cộng nhanh lượt hỏi AI (1 chạm)</strong>
                </div>

                <div className="adm-ai-quick-row">
                  {QUICK_ADD_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="adm-ai-quick-pill"
                      disabled={saving}
                      onClick={() => void submitAdjustment({ mode: "ADD", amount: n })}
                    >
                      <Plus size={13} weight="bold" />
                      {formatDotNumber(n)} lượt
                    </button>
                  ))}
                </div>

                <div className="adm-rbac-meta-grid" style={{ marginTop: 12 }}>
                  <label>
                    <span>Phạm vi áp dụng</span>
                    <select
                      value={feature}
                      onChange={(e) => setFeature(e.target.value)}
                    >
                      {scopeEntries.map(([code, label]) => (
                        <option key={code} value={code}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span>Kiểu điều chỉnh</span>
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value === "SET" ? "SET" : "ADD")}
                    >
                      <option value="ADD">Cộng / Trừ thêm lượt (VD: +50 hoặc -10)</option>
                      <option value="SET">Đặt chính xác số dư mới (VD: 100)</option>
                    </select>
                  </label>

                  <label>
                    <span>{mode === "SET" ? "Số dư mới" : "Số lượt cộng (+) hoặc trừ (-)"}</span>
                    <DotNumberInput
                      allowNegative={mode === "ADD"}
                      value={amount}
                      onValueChange={(_num, rawDigits) => setAmount(rawDigits)}
                      placeholder={mode === "SET" ? "VD: 1.000" : "VD: 1.000 hoặc -50"}
                      required
                    />
                  </label>

                  <label>
                    <span>Lý do / Ghi chú (gửi thông báo tới user)</span>
                    <input
                      type="text"
                      maxLength={220}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="VD: Quà tặng sự kiện, hỗ trợ luyện phỏng vấn…"
                    />
                  </label>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    marginTop: 12,
                  }}
                >
                  <label className="adm-check-inline">
                    <input
                      type="checkbox"
                      checked={resetTodayUsage}
                      onChange={(e) => setResetTodayUsage(e.target.checked)}
                    />
                    <span>Đồng thời reset lượt đã dùng hôm nay về 0</span>
                  </label>
                  <button
                    type="submit"
                    className="adm-btn adm-btn-primary"
                    disabled={saving}
                  >
                    <Sparkle size={14} weight="fill" />{" "}
                    {saving
                      ? "Đang áp dụng…"
                      : mode === "SET"
                        ? "Đặt lại số dư AI"
                        : "Cộng lượt AI ngay"}
                  </button>
                </div>
              </form>

              {/* Today's Quota Breakdown */}
              <section className="adm-rbac-section">
                <div className="adm-rbac-sec-head">
                  <strong>Chi tiết hạn mức các tính năng AI hôm nay</strong>
                </div>
                <div className="adm-ai-usage-grid">
                  {data.summary.usage.map((u) => (
                    <div key={u.feature} className="adm-ai-usage-cell">
                      <span>{u.label}</span>
                      <div className="mono" style={{ fontSize: 12.5, marginTop: 3 }}>
                        Đã dùng: <strong>{formatDotNumber(u.used)}</strong> /{" "}
                        {u.unlimited ? "∞" : formatDotNumber(u.limit)}
                        {!u.unlimited && (
                          <span style={{ color: "var(--accent)", marginLeft: 6 }}>
                            (Còn {formatDotNumber(u.remaining)})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Recent Adjustment Ledger */}
              {data.ledger.length > 0 && (
                <section className="adm-rbac-section">
                  <div className="adm-rbac-sec-head">
                    <strong>
                      <ClockCounterClockwise size={14} style={{ verticalAlign: "-2px" }} />{" "}
                      Lịch sử cộng / điều chỉnh lượt AI gần đây
                    </strong>
                  </div>
                  <div className="adm-ai-ledger-list">
                    {data.ledger.slice(0, 8).map((entry) => (
                      <div key={entry.id} className="adm-ai-ledger-row">
                        <div>
                          <strong
                            className="mono"
                            style={{
                              color:
                                entry.delta > 0
                                  ? "#059669"
                                  : entry.delta < 0
                                    ? "#dc2626"
                                    : "var(--muted)",
                            }}
                          >
                            {formatSignedDotNumber(entry.delta)} lượt
                          </strong>{" "}
                          <span>· {entry.featureLabel}</span>
                          {entry.reason && (
                            <small style={{ display: "block", color: "var(--muted)" }}>
                              {entry.reason}
                            </small>
                          )}
                        </div>
                        <div style={{ textAlign: "right", fontSize: 11.5, color: "var(--muted)" }}>
                          <div>Số dư: <strong className="mono">{formatDotNumber(entry.balanceAfter)}</strong></div>
                          <div>{new Date(entry.createdAt).toLocaleString("vi-VN")}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>

        <footer className="adm-rbac-foot">
          <span className="adm-rbac-foot-summary">
            Lượt thưởng được tự động dùng ngay khi user chạm trần gói hàng ngày.
          </span>
          <button
            type="button"
            className="adm-btn adm-btn-ghost"
            onClick={onClose}
            disabled={saving}
          >
            Đóng
          </button>
        </footer>
      </div>
    </div>
  );
}
