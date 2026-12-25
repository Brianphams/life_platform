"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwise,
  Bug,
  CheckCircle,
  Copy,
  EyeSlash,
  Robot,
  TerminalWindow,
  Trash,
  UserCircle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type ErrorSource = "API_ERROR" | "LLM_ERROR" | "CLIENT_ERROR" | "USER_REPORT";
type ErrorSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
type ErrorStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "IGNORED";

type DebugBoardItem = {
  id: string;
  referenceCode: string;
  source: ErrorSource;
  severity: ErrorSeverity;
  status: ErrorStatus;
  errorCode: string;
  title: string;
  message: string;
  routePath: string | null;
  httpMethod: string | null;
  httpStatus: number | null;
  provider: string | null;
  model: string | null;
  context: Record<string, unknown> | null;
  occurrenceCount: number;
  lastUserId: string | null;
  lastUserEmail: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
};

type DebugSummary = {
  openTotal: number;
  criticalHighOpen: number;
  llmOpen: number;
  userReportsOpen: number;
  apiOpen: number;
  clientOpen: number;
  resolvedCount: number;
  occurrences24h: number;
};

const SOURCE_META: Record<ErrorSource, { label: string; tone: string }> = {
  LLM_ERROR: { label: "AI / LLM", tone: "warn" },
  API_ERROR: { label: "Máy chủ API", tone: "err" },
  CLIENT_ERROR: { label: "Trình duyệt (JS)", tone: "info" },
  USER_REPORT: { label: "Người dùng báo lỗi", tone: "neutral" },
};

const SEVERITY_META: Record<ErrorSeverity, { label: string; tone: string }> = {
  CRITICAL: { label: "Khẩn cấp", tone: "err" },
  HIGH: { label: "Cao", tone: "warn" },
  MEDIUM: { label: "Trung bình", tone: "info" },
  LOW: { label: "Thấp", tone: "neutral" },
};

const STATUS_META: Record<ErrorStatus, { label: string; tone: string }> = {
  OPEN: { label: "Mới / Đang mở", tone: "err" },
  INVESTIGATING: { label: "Đang xử lý", tone: "warn" },
  RESOLVED: { label: "Đã sửa", tone: "ok" },
  IGNORED: { label: "Đã bỏ qua", tone: "neutral" },
};

function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminDebugBoardPanel({
  search,
  onFeedback,
  onError,
  onOverviewRefresh,
}: {
  search: string;
  onFeedback: (msg: string) => void;
  onError: (err: string) => void;
  onOverviewRefresh: () => Promise<void>;
}) {
  const [sourceFilter, setSourceFilter] = useState<"ALL" | ErrorSource>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "ALL" | ErrorStatus>("ACTIVE");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | ErrorSeverity>("ALL");
  const [summary, setSummary] = useState<DebugSummary>({
    openTotal: 0,
    criticalHighOpen: 0,
    llmOpen: 0,
    userReportsOpen: 0,
    apiOpen: 0,
    clientOpen: 0,
    resolvedCount: 0,
    occurrences24h: 0,
  });
  const [items, setItems] = useState<DebugBoardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [expandedId, setExpandedId] = useState("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("source", sourceFilter);
      sp.set("status", statusFilter);
      sp.set("severity", severityFilter);
      if (search.trim()) sp.set("q", search.trim());
      const res = await accountRequest(`admin/debug-board?${sp.toString()}`);
      if (res?.summary) setSummary(res.summary);
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không tải được bảng Debug hệ thống.");
    } finally {
      setLoading(false);
    }
  }, [sourceFilter, statusFilter, severityFilter, search, onError]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  async function updateStatus(
    item: DebugBoardItem,
    nextStatus: ErrorStatus,
    okText: string,
  ) {
    setBusyId(item.id);
    onError("");
    try {
      await accountRequest(`admin/debug-board/${item.id}`, "PATCH", {
        status: nextStatus,
        resolutionNote: noteDrafts[item.id] ?? item.resolutionNote ?? undefined,
      });
      onFeedback(okText);
      await loadBoard();
      await onOverviewRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không cập nhật được trạng thái lỗi.");
    } finally {
      setBusyId("");
    }
  }

  async function runBulk(action: "RESOLVE_FILTERED" | "PRUNE_RESOLVED") {
    if (
      action === "RESOLVE_FILTERED" &&
      !window.confirm("Đánh dấu Đã sửa toàn bộ các lỗi đang mở trong bộ lọc hiện tại?")
    ) {
      return;
    }
    setBusyId("BULK");
    onError("");
    try {
      const res = await accountRequest("admin/debug-board/bulk-action", "POST", {
        action,
        source: sourceFilter,
      });
      onFeedback(res?.message || "Đã cập nhật hàng loạt.");
      await loadBoard();
      await onOverviewRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể thực hiện thao tác hàng loạt.");
    } finally {
      setBusyId("");
    }
  }

  function copyDiagnostic(item: DebugBoardItem) {
    const lines = [
      `[${item.referenceCode}] ${item.source} · ${item.severity} · ${item.errorCode}`,
      `Tiêu đề: ${item.title}`,
      `Đường dẫn: ${item.httpMethod || ""} ${item.routePath || "—"} ${item.httpStatus ? `(HTTP ${item.httpStatus})` : ""}`,
      item.provider ? `Provider/Model: ${item.provider}${item.model ? ` / ${item.model}` : ""}` : "",
      `Số lần gặp: ${item.occurrenceCount} (Lần đầu: ${fmtTime(item.firstSeenAt)} · Gần nhất: ${fmtTime(item.lastSeenAt)})`,
      item.lastUserEmail ? `Người dùng gần nhất: ${item.lastUserEmail}` : "",
      `Chi tiết: ${item.message}`,
      item.context ? `Ngữ cảnh: ${JSON.stringify(item.context)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    void navigator.clipboard?.writeText(lines);
    onFeedback(`Đã sao chép thông tin debug của ${item.referenceCode}.`);
  }

  return (
    <div className="adm-stack">
      {/* 4 KPI Summary Cards */}
      <div className="adm-kpi-grid">
        <div className="adm-kpi-card">
          <span>Lỗi đang mở / xử lý</span>
          <strong style={{ color: summary.openTotal > 0 ? "#dc2626" : "var(--ink)" }}>
            {formatDotNumber(summary.openTotal)}
          </strong>
          <small>
            24h gần nhất: {formatDotNumber(summary.occurrences24h)} lượt xảy ra · Đã sửa:{" "}
            {formatDotNumber(summary.resolvedCount)}
          </small>
        </div>
        <div className="adm-kpi-card">
          <span>Ưu tiên Cao / Khẩn cấp</span>
          <strong style={{ color: summary.criticalHighOpen > 0 ? "#d97706" : "var(--ink)" }}>
            {formatDotNumber(summary.criticalHighOpen)}
          </strong>
          <small>Lỗi API 5xx: {formatDotNumber(summary.apiOpen)} · Trình duyệt: {formatDotNumber(summary.clientOpen)}</small>
        </div>
        <div className="adm-kpi-card">
          <span>Lỗi AI / LLM đang mở</span>
          <strong>{formatDotNumber(summary.llmOpen)}</strong>
          <small>Người dùng thường chỉ thấy thông báo bảo trì lịch sự</small>
        </div>
        <div className="adm-kpi-card">
          <span>Người dùng gửi báo lỗi</span>
          <strong>{formatDotNumber(summary.userReportsOpen)}</strong>
          <small>Báo cáo trực tiếp từ nút Báo lỗi trên web</small>
        </div>
      </div>

      {/* Main Board Panel */}
      <section className="adm-panel">
        <div className="adm-panel-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Bug size={18} weight="fill" /> Trung tâm Debug &amp; Tiếp nhận Báo lỗi Toàn Hệ Thống
            </h2>
            <p className="adm-muted-sub">
              Tự động gom nhóm lỗi API 5xx, lỗi AI/LLM (OpenAI/Gemini/TTS/STT), lỗi crash trình duyệt và báo cáo từ người dùng. Mọi khóa bí mật đã được lọc bỏ trước khi lưu.
            </p>
          </div>
          <div className="adm-panel-head-actions">
            <button
              type="button"
              className="adm-btn adm-btn-ghost"
              disabled={loading || busyId === "BULK"}
              onClick={() => void loadBoard()}
            >
              <ArrowsClockwise size={15} /> Làm mới
            </button>
            {summary.openTotal > 0 && (
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={busyId === "BULK"}
                onClick={() => void runBulk("RESOLVE_FILTERED")}
              >
                <CheckCircle size={15} /> Đánh dấu đã sửa tất cả
              </button>
            )}
            <button
              type="button"
              className="adm-btn adm-btn-ghost"
              disabled={busyId === "BULK"}
              onClick={() => void runBulk("PRUNE_RESOLVED")}
              title="Xóa các lỗi đã sửa cũ hơn 30 ngày"
            >
              <Trash size={15} /> Dọn cũ (&gt;30 ngày)
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="adm-filter-bar" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                ["ALL", "Tất cả nguồn"],
                ["LLM_ERROR", `AI / LLM (${formatDotNumber(summary.llmOpen)})`],
                ["API_ERROR", `Máy chủ API (${formatDotNumber(summary.apiOpen)})`],
                ["CLIENT_ERROR", `Trình duyệt (${formatDotNumber(summary.clientOpen)})`],
                ["USER_REPORT", `Người dùng báo (${formatDotNumber(summary.userReportsOpen)})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`adm-pill-tab ${sourceFilter === val ? "active" : ""}`}
                onClick={() => setSourceFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select
              aria-label="Lọc trạng thái lỗi"
              className="adm-mini-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            >
              <option value="ACTIVE">Đang mở &amp; Đang xử lý</option>
              <option value="OPEN">Chỉ lỗi mới (OPEN)</option>
              <option value="INVESTIGATING">Đang điều tra</option>
              <option value="RESOLVED">Đã sửa</option>
              <option value="IGNORED">Đã bỏ qua</option>
              <option value="ALL">Mọi trạng thái</option>
            </select>
            <select
              aria-label="Lọc mức độ nghiêm trọng"
              className="adm-mini-select"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
            >
              <option value="ALL">Mọi mức độ</option>
              <option value="CRITICAL">Khẩn cấp</option>
              <option value="HIGH">Cao</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="LOW">Thấp</option>
            </select>
          </div>
        </div>

        {/* Error Cards List */}
        <div className="adm-panel-body">
          {loading && !items.length ? (
            <p className="adm-sub" style={{ padding: 20, textAlign: "center" }}>
              Đang tải dữ liệu Debug Board…
            </p>
          ) : !items.length ? (
            <div style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
              <CheckCircle size={36} weight="duotone" style={{ color: "#10b981", marginBottom: 8 }} />
              <div style={{ fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                Không có lỗi nào trong bộ lọc hiện tại
              </div>
              <small>Hệ thống đang vận hành ổn định. Mọi lỗi API 5xx, lỗi AI/LLM và báo cáo người dùng sẽ xuất hiện ngay tại đây.</small>
            </div>
          ) : (
            <div className="adm-report-cards">
              {items.map((item) => {
                const src = SOURCE_META[item.source] || SOURCE_META.API_ERROR;
                const sev = SEVERITY_META[item.severity] || SEVERITY_META.MEDIUM;
                const st = STATUS_META[item.status] || STATUS_META.OPEN;
                const isOpen = expandedId === item.id;
                const rowBusy = busyId === item.id;
                return (
                  <article key={item.id} className="adm-report-card">
                    <div className="adm-report-head">
                      <div className="adm-report-badges">
                        <span className="adm-status adm-status-neutral mono" style={{ fontWeight: 700 }}>
                          {item.referenceCode}
                        </span>
                        <span className={`adm-status adm-status-${src.tone}`}>
                          {item.source === "LLM_ERROR" && <Robot size={12} style={{ marginRight: 4 }} />}
                          {item.source === "API_ERROR" && <TerminalWindow size={12} style={{ marginRight: 4 }} />}
                          {item.source === "USER_REPORT" && <UserCircle size={12} style={{ marginRight: 4 }} />}
                          {src.label}
                        </span>
                        <span className={`adm-status adm-status-${sev.tone}`}>
                          {item.severity === "CRITICAL" && <WarningOctagon size={12} style={{ marginRight: 3 }} />}
                          {sev.label}
                        </span>
                        <span className={`adm-status adm-status-${st.tone}`}>
                          {st.label}
                        </span>
                        {item.occurrenceCount > 1 && (
                          <span className="adm-status adm-status-err mono">
                            ×{formatDotNumber(item.occurrenceCount)} lần
                          </span>
                        )}
                        {item.provider && (
                          <span className="adm-status adm-status-info mono">
                            {item.provider}
                            {item.model ? ` / ${item.model}` : ""}
                          </span>
                        )}
                      </div>
                      <span className="adm-sub mono">
                        Gần nhất: {fmtTime(item.lastSeenAt)}
                      </span>
                    </div>

                    <div className="adm-report-body">
                      <div className="adm-report-reason-line">
                        <strong>{item.title}</strong>
                        <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: "var(--muted)" }}>
                          ({item.errorCode})
                        </span>
                      </div>

                      <div className="adm-sub" style={{ marginTop: 4, display: "flex", gap: 14, flexWrap: "wrap" }}>
                        {item.routePath && (
                          <span className="mono">
                            {item.httpMethod ? `${item.httpMethod} ` : ""}
                            {item.routePath}
                            {item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}
                          </span>
                        )}
                        {item.lastUserEmail && (
                          <span>
                            Người dùng: <strong>{item.lastUserEmail}</strong>
                          </span>
                        )}
                        <span>Lần đầu: {fmtTime(item.firstSeenAt)}</span>
                      </div>

                      <div
                        className="adm-report-target-box"
                        style={{ marginTop: 8, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                      >
                        {item.message}
                      </div>

                      {isOpen && item.context && (
                        <pre
                          style={{
                            margin: "8px 0 0",
                            padding: 10,
                            borderRadius: 10,
                            background: "var(--canvas)",
                            border: "1px solid var(--line)",
                            fontSize: 11.5,
                            overflowX: "auto",
                            color: "var(--muted)",
                          }}
                        >
                          {JSON.stringify(item.context, null, 2)}
                        </pre>
                      )}

                      {item.resolutionNote && (
                        <div className="adm-sub" style={{ marginTop: 6, color: "var(--accent)" }}>
                          <strong>Ghi chú xử lý:</strong> {item.resolutionNote}
                        </div>
                      )}
                    </div>

                    <div className="adm-report-footer">
                      <input
                        type="text"
                        className="adm-note-input"
                        placeholder="Ghi chú nguyên nhân / cách đã fix (tùy chọn)…"
                        value={noteDrafts[item.id] ?? item.resolutionNote ?? ""}
                        onChange={(e) =>
                          setNoteDrafts((old) => ({ ...old, [item.id]: e.target.value }))
                        }
                      />
                      <div className="adm-actions">
                        {item.context && (
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            onClick={() => setExpandedId(isOpen ? "" : item.id)}
                          >
                            {isOpen ? "Ẩn ngữ cảnh" : "Xem ngữ cảnh"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost"
                          onClick={() => copyDiagnostic(item)}
                        >
                          <Copy size={14} /> Copy debug
                        </button>
                        {item.status === "OPEN" && (
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={rowBusy}
                            onClick={() =>
                              void updateStatus(item, "INVESTIGATING", `Đã chuyển ${item.referenceCode} sang Đang xử lý.`)
                            }
                          >
                            Đang xử lý
                          </button>
                        )}
                        {item.status !== "RESOLVED" ? (
                          <button
                            type="button"
                            className="adm-btn adm-btn-primary"
                            disabled={rowBusy}
                            onClick={() =>
                              void updateStatus(item, "RESOLVED", `Đã đánh dấu ${item.referenceCode} là Đã sửa.`)
                            }
                          >
                            <CheckCircle size={14} /> Đã sửa
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={rowBusy}
                            onClick={() =>
                              void updateStatus(item, "OPEN", `Đã mở lại lỗi ${item.referenceCode}.`)
                            }
                          >
                            Mở lại
                          </button>
                        )}
                        {item.status !== "IGNORED" && (
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={rowBusy}
                            onClick={() =>
                              void updateStatus(item, "IGNORED", `Đã bỏ qua lỗi ${item.referenceCode}.`)
                            }
                          >
                            <EyeSlash size={14} /> Bỏ qua
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
