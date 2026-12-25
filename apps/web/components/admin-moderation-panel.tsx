"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import type { DetailDrawerTarget } from "./admin-detail-drawer";

const VISIBILITY_LABELS: Record<string, string> = {
  PUBLIC: "Công khai",
  CONNECTIONS: "Kết nối",
  CONNECTIONS_EXCEPT: "Kết nối (loại trừ)",
  SPECIFIC_USERS: "Chỉ định",
  CUSTOM_LIST: "Nhóm riêng",
  COMPANY_INTERNAL: "Nội bộ DN",
  PRIVATE: "Riêng tư",
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  POST: "Bài đăng",
  COMMENT: "Bình luận",
  PROFILE: "Hồ sơ",
  JOB: "Việc làm",
  COMPANY: "Doanh nghiệp",
  MESSAGE: "Tin nhắn",
  AI_QUESTION: "Câu hỏi AI",
};

const SEVERITY_LABELS: Record<string, { label: string; tone: string }> = {
  CRITICAL: { label: "Khẩn cấp", tone: "err" },
  HIGH: { label: "Ưu tiên cao", tone: "warn" },
  MEDIUM: { label: "Trung bình", tone: "info" },
  LOW: { label: "Thấp", tone: "neutral" },
};

const SOURCE_LABELS: Record<string, string> = {
  USER: "Báo cáo cộng đồng",
  AUTO_FILTER: "Bộ lọc Tầng 1",
  AI_FLAG: "AI phân xử Tầng 2",
};

const SAFETY_SCOPE_LABELS: Record<string, string> = {
  FULL_NAME: "Họ tên",
  HANDLE: "Tên người dùng (@)",
  POST: "Bài viết",
  COMMENT: "Bình luận",
  JOB: "Tin tuyển dụng",
  COMPANY: "Doanh nghiệp",
  PROFILE: "Giới thiệu hồ sơ",
  MESSAGE: "Tin nhắn",
};

const SAFETY_SIM_SAMPLES: Array<{ label: string; scope: string; text: string }> = [
  { label: "Tên nhạy cảm (Đỏ)", scope: "FULL_NAME", text: "N1gga Official" },
  { label: "Tên rác / giả mạo (Đỏ)", scope: "FULL_NAME", text: "Admin HMB 123" },
  { label: "Tên Việt hợp lệ (Xanh)", scope: "FULL_NAME", text: "Nguyễn Thị Ánh Tuyết" },
  {
    label: "Vùng Xám: Bài cảnh báo lừa đảo",
    scope: "POST",
    text: "Cảnh báo các bạn sinh viên: gần đây nhiều nhóm giả mạo tuyển dụng bắt đóng phí đặt cọc rồi kéo qua Telegram chốt đơn, tuyệt đối đừng chuyển tiền nhé!",
  },
  {
    label: "Vùng Xám: Nhiệm vụ Telegram",
    scope: "POST",
    text: "Cần 20 bạn rảnh 2 tiếng buổi tối thao tác đơn hàng trên sàn, hoa hồng về ví trong ngày, nhắn Telegram mở tài khoản nhận nhiệm vụ.",
  },
  {
    label: "Vùng Đỏ: Tục tĩu lách luật",
    scope: "COMMENT",
    text: "Thằng HR này đúng là đồ đ.m làm ăn v*l thật sự",
  },
];

const formatShortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("vi-VN") : "—";

export type ModerationSubTab =
  | "reports"
  | "claims"
  | "safety"
  | "safetyEvents"
  | "posts"
  | "recoveries";

export function AdminModerationPanel({
  activeSubTab,
  search,
  actorIsRootAdmin,
  setDetailDrawer,
  onFeedback,
  onError,
  onOverviewRefresh,
}: {
  activeSubTab?: ModerationSubTab;
  search: string;
  actorIsRootAdmin: boolean;
  setDetailDrawer: (target: DetailDrawerTarget | null) => void;
  onFeedback: (msg: string) => void;
  onError: (err: string) => void;
  onOverviewRefresh: () => Promise<void>;
}) {
  const [modTab, setModTab] = useState<ModerationSubTab>(activeSubTab || "reports");

  useEffect(() => {
    if (activeSubTab) setModTab(activeSubTab);
  }, [activeSubTab]);
  const [busy, setBusy] = useState(false);
  const [posts, setPosts] = useState<Record<string, any>[]>([]);
  const [reports, setReports] = useState<Record<string, any>[]>([]);
  const [recoveries, setRecoveries] = useState<Record<string, any>[]>([]);
  const [incidentClaims, setIncidentClaims] = useState<Record<string, any>[]>([]);
  const [reportStatusFilter, setReportStatusFilter] = useState<"PENDING" | "RESOLVED" | "ALL">("PENDING");
  const [reportTypeFilter, setReportTypeFilter] = useState("ALL");
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [safetyConfig, setSafetyConfig] = useState<Record<string, any> | null>(null);
  const [safetyKeywordsText, setSafetyKeywordsText] = useState("");
  const [safetyNamesText, setSafetyNamesText] = useState("");
  const [safetyDomainsText, setSafetyDomainsText] = useState("");
  const [safetyWhitelistText, setSafetyWhitelistText] = useState("");
  const [safetyEvents, setSafetyEvents] = useState<Record<string, any>[]>([]);
  const [safetySummary, setSafetySummary] = useState<Record<string, number>>({
    totalEvents: 0,
    blockedCount: 0,
    flaggedCount: 0,
    aiTier2Count: 0,
    invalidNameCount: 0,
  });
  const [simScope, setSimScope] = useState("FULL_NAME");
  const [simText, setSimText] = useState("");
  const [simResult, setSimResult] = useState<Record<string, any> | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const qLower = search.trim().toLowerCase();
  const matchText = (...parts: unknown[]) =>
    !qLower ||
    parts.map((p) => String(p || "").toLowerCase()).some((s) => s.includes(qLower));

  const loadModeration = useCallback(async () => {
    setBusy(true);
    try {
      const [p, r, rec, sCfg, sEv, claimsRes] = await Promise.all([
        accountRequest("admin/posts").catch(() => []),
        accountRequest("moderation/reports").catch(() => []),
        accountRequest("moderation/recovery-requests").catch(() => []),
        accountRequest("admin/safety-config").catch(() => null),
        accountRequest("admin/safety-events").catch(() => null),
        accountRequest("admin/incident-claims").catch(() => []),
      ]);
      setPosts(Array.isArray(p) ? p : []);
      setReports(Array.isArray(r) ? r : []);
      setRecoveries(Array.isArray(rec) ? rec : []);
      setIncidentClaims(Array.isArray(claimsRes) ? claimsRes : []);
      if (sCfg) {
        setSafetyConfig(sCfg);
        setSafetyKeywordsText((sCfg.customBlockedKeywords || []).join("\n"));
        setSafetyNamesText((sCfg.customBlockedNames || []).join("\n"));
        setSafetyDomainsText((sCfg.customBlockedDomains || []).join("\n"));
        setSafetyWhitelistText((sCfg.whitelistWords || []).join("\n"));
      }
      if (sEv) {
        setSafetyEvents(Array.isArray(sEv.events) ? sEv.events : []);
        if (sEv.summary) setSafetySummary(sEv.summary);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không tải được dữ liệu kiểm duyệt.");
    } finally {
      setBusy(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  async function runAction(
    path: string,
    method: string,
    body?: unknown,
    okMsg = "Đã cập nhật thành công.",
  ) {
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      await accountRequest(path, method, body);
      onFeedback(okMsg);
      await loadModeration();
      await onOverviewRefresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể thực hiện thao tác.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSafetySettings(event: FormEvent) {
    event.preventDefault();
    if (!safetyConfig) return;
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const splitLines = (s: string) =>
        s
          .split(/[\n,;]+/)
          .map((x) => x.trim())
          .filter(Boolean);
      const saved = await accountRequest("admin/safety-config", "PUT", {
        ...safetyConfig,
        customBlockedKeywords: splitLines(safetyKeywordsText),
        customBlockedNames: splitLines(safetyNamesText),
        customBlockedDomains: splitLines(safetyDomainsText),
        whitelistWords: splitLines(safetyWhitelistText),
      });
      setSafetyConfig(saved);
      onFeedback("Đã lưu cấu hình Bộ lọc thông minh.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không lưu được cấu hình bộ lọc.");
    } finally {
      setBusy(false);
    }
  }

  async function runSafetySimulation(scopeOverride?: string, textOverride?: string) {
    const scope = scopeOverride || simScope;
    const text = (textOverride ?? simText).trim();
    if (!text) return;
    setSimBusy(true);
    onError("");
    try {
      const res = await accountRequest("admin/safety-test", "POST", { scope, text });
      setSimResult(res);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không chạy được kiểm thử bộ lọc.");
    } finally {
      setSimBusy(false);
    }
  }

  return (
          <section className="adm-panel">
            {!activeSubTab && (
            <div className="adm-filter-bar">
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "reports" ? "active" : ""}`}
                onClick={() => setModTab("reports")}
              >
                Báo cáo vi phạm ({formatDotNumber(reports.filter((r) => r.status === "PENDING").length)} chờ / {formatDotNumber(reports.length)})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "claims" ? "active" : ""}`}
                onClick={() => setModTab("claims")}
              >
                Khiếu nại sự cố ({formatDotNumber(incidentClaims.filter((c) => c.status === "OPEN" || c.status === "UNDER_REVIEW").length)})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "safety" ? "active" : ""}`}
                onClick={() => setModTab("safety")}
              >
                Bộ lọc thông minh
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "safetyEvents" ? "active" : ""}`}
                onClick={() => setModTab("safetyEvents")}
              >
                Nhật ký lọc ({formatDotNumber(safetySummary.totalEvents)})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "posts" ? "active" : ""}`}
                onClick={() => setModTab("posts")}
              >
                Bài đăng ({formatDotNumber(posts.length)})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${modTab === "recoveries" ? "active" : ""}`}
                onClick={() => setModTab("recoveries")}
              >
                Khôi phục ({formatDotNumber(recoveries.length)})
              </button>
            </div>
            )}

            {modTab === "posts" && (
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Nội dung bài viết</th>
                      <th>Tác giả</th>
                      <th>Hiển thị</th>
                      <th>Báo cáo</th>
                      <th>Trạng thái</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posts
                      .filter((p) =>
                        matchText(p.content, p.authorName, p.authorHandle),
                      )
                      .map((p) => (
                        <tr key={p.id}>
                          <td className="adm-col-wide">
                            <p className="adm-clamp-2">
                              {String(p.content || "(Đính kèm hình ảnh)")}
                            </p>
                          </td>
                          <td>
                            <div className="adm-cell-primary">
                              <strong>{p.authorName || p.authorEmail}</strong>
                              {p.authorHandle && <span>@{p.authorHandle}</span>}
                            </div>
                          </td>
                          <td>
                            {VISIBILITY_LABELS[p.visibility] || p.visibility}
                            {Boolean(p.isSponsored) && (
                              <span className="adm-status adm-status-info" style={{ marginLeft: 6 }}>
                                Tài trợ
                              </span>
                            )}
                          </td>
                          <td>
                            {Number(p.pendingReportCount || 0) > 0 ? (
                              <span className="adm-status adm-status-err">
                                {p.pendingReportCount} chờ duyệt
                              </span>
                            ) : Number(p.totalReportCount || 0) > 0 ? (
                              <span className="adm-status adm-status-neutral">
                                {p.totalReportCount} đã xử lý
                              </span>
                            ) : (
                              <span className="adm-sub">0</span>
                            )}
                          </td>
                          <td>
                            {p.deletedAt ? (
                              <span className="adm-status adm-status-neutral">
                                Đã ẩn
                              </span>
                            ) : (
                              <span className="adm-status adm-status-ok">
                                Hiển thị
                              </span>
                            )}
                          </td>
                          <td className="adm-col-right">
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`admin/posts/${p.id}`, "PATCH", {
                                  action: p.deletedAt ? "RESTORE" : "HIDE",
                                })
                              }
                            >
                              {p.deletedAt ? "Khôi phục" : "Ẩn bài"}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {modTab === "reports" && (
              <div className="adm-mod-wrap">
                <div className="adm-sub-filters">
                  <div className="adm-sub-filter-group">
                    {(
                      [
                        ["PENDING", "Chờ xử lý"],
                        ["RESOLVED", "Đã xử lý"],
                        ["ALL", "Tất cả"],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        className={`adm-mini-chip ${reportStatusFilter === code ? "is-active" : ""}`}
                        onClick={() => setReportStatusFilter(code)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Lọc theo loại nội dung"
                    className="adm-mini-select"
                    value={reportTypeFilter}
                    onChange={(e) => setReportTypeFilter(e.target.value)}
                  >
                    <option value="ALL">Mọi loại nội dung</option>
                    <option value="POST">Bài đăng</option>
                    <option value="COMMENT">Bình luận</option>
                    <option value="PROFILE">Hồ sơ người dùng</option>
                    <option value="JOB">Tin tuyển dụng</option>
                    <option value="COMPANY">Doanh nghiệp</option>
                  </select>
                </div>

                <div className="adm-report-cards">
                  {reports
                    .filter((r) => {
                      if (reportStatusFilter === "PENDING" && r.status !== "PENDING") return false;
                      if (reportStatusFilter === "RESOLVED" && r.status === "PENDING") return false;
                      if (reportTypeFilter !== "ALL" && r.targetType !== reportTypeFilter) return false;
                      return matchText(
                        r.reason,
                        r.details,
                        r.targetSummary?.excerpt,
                        r.targetSummary?.authorName,
                        r.reporter?.fullName,
                      );
                    })
                    .map((r) => {
                      const sev = SEVERITY_LABELS[r.severity] || SEVERITY_LABELS.MEDIUM;
                      const aiTriage =
                        typeof r.aiTriage === "string"
                          ? (() => {
                              try {
                                return JSON.parse(r.aiTriage);
                              } catch {
                                return null;
                              }
                            })()
                          : r.aiTriage;
                      return (
                        <article key={r.id} className="adm-report-card">
                          <div className="adm-report-head">
                            <div className="adm-report-badges">
                              <span className="adm-status adm-status-info">
                                {TARGET_TYPE_LABELS[r.targetType] || r.targetType}
                              </span>
                              <span className={`adm-status adm-status-${sev.tone}`}>
                                {sev.label}
                              </span>
                              <span className="adm-status adm-status-neutral">
                                {SOURCE_LABELS[r.source] || "Báo cáo cộng đồng"}
                              </span>
                              {Number(r.groupReportCount || 1) > 1 && (
                                <span className="adm-status adm-status-err">
                                  ×{r.groupReportCount} lượt báo cáo
                                </span>
                              )}
                              {Boolean(r.autoHidden) && (
                                <span className="adm-status adm-status-warn">
                                  Đang tạm ẩn tự động
                                </span>
                              )}
                            </div>
                            <span className="adm-sub">
                              {formatShortDate(r.createdAt)} ·{" "}
                              {r.status === "PENDING"
                                ? "Chờ xử lý"
                                : r.status === "DISMISSED"
                                  ? "Đã giữ nội dung"
                                  : "Đã xử lý vi phạm"}
                            </span>
                          </div>

                          <div className="adm-report-body">
                            <div className="adm-report-reason-line">
                              <strong>{r.categoryLabel || r.reason}</strong>
                              {r.reason && r.reason !== r.categoryLabel && (
                                <span> — {r.reason}</span>
                              )}
                            </div>
                            {r.details && (
                              <p className="adm-report-details">{r.details}</p>
                            )}

                            {r.targetSummary && (
                              <div className="adm-report-target-box">
                                <div className="adm-report-target-meta">
                                  <span>
                                    Tác giả:{" "}
                                    <strong>{r.targetSummary.authorName || "Thành viên"}</strong>
                                    {r.targetSummary.authorHandle
                                      ? ` (@${r.targetSummary.authorHandle})`
                                      : ""}
                                    {r.targetSummary.authorSuspended ? " · Đã khóa" : ""}
                                  </span>
                                  {r.targetSummary.href && (
                                    <Link href={r.targetSummary.href} target="_blank">
                                      Mở nội dung gốc ↗
                                    </Link>
                                  )}
                                </div>
                                <p className="adm-report-excerpt">
                                  “{r.targetSummary.excerpt}”
                                </p>
                              </div>
                            )}

                            {aiTriage?.explanation && (
                              <div className="adm-ai-triage-note">
                                <strong>Nhận định AI (điểm rủi ro {aiTriage.riskScore ?? "—"}/100):</strong>{" "}
                                {aiTriage.explanation}
                              </div>
                            )}

                            <div className="adm-sub" style={{ marginTop: 6 }}>
                              Người báo cáo:{" "}
                              <strong>{r.reporter?.fullName || "Hệ thống"}</strong>
                              {r.reporter?.username ? ` (@${r.reporter.username})` : ""}
                              {r.resolutionNote ? ` · Ghi chú xử lý: ${r.resolutionNote}` : ""}
                            </div>
                          </div>

                          {r.status === "PENDING" && (
                            <div className="adm-report-footer">
                              <input
                                type="text"
                                className="adm-note-input"
                                placeholder="Ghi chú lý do xử lý / nội dung cảnh cáo gửi tác giả (tùy chọn)…"
                                value={reportNotes[r.id] || ""}
                                onChange={(e) =>
                                  setReportNotes((old) => ({ ...old, [r.id]: e.target.value }))
                                }
                              />
                              <div className="adm-actions">
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-ghost"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "KEEP", note: reportNotes[r.id] || undefined },
                                      "Đã giữ nội dung và đóng các báo cáo liên quan.",
                                    )
                                  }
                                >
                                  {r.autoHidden ? "Giữ & Khôi phục" : "Giữ lại"}
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-ghost"
                                  disabled={busy}
                                  title="Đánh dấu người báo cáo cố tình báo sai sự thật (+1 strike; 3 strike khóa quyền báo cáo 7 ngày)"
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      {
                                        action: "KEEP",
                                        markFalseReport: true,
                                        note:
                                          reportNotes[r.id] ||
                                          "Đánh dấu báo cáo sai sự thật (+1 strike).",
                                      },
                                      "Đã giữ nội dung và cộng +1 cảnh cáo báo cáo sai sự thật.",
                                    )
                                  }
                                >
                                  Báo sai (+1 strike)
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger-outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "HIDE_CONTENT", note: reportNotes[r.id] || undefined },
                                      "Đã gỡ nội dung vi phạm.",
                                    )
                                  }
                                >
                                  Gỡ nội dung
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-warn"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `moderation/reports/${r.id}`,
                                      "PATCH",
                                      { action: "WARN_AUTHOR", note: reportNotes[r.id] || undefined },
                                      "Đã gỡ nội dung và gửi cảnh cáo tác giả.",
                                    )
                                  }
                                >
                                  Gỡ & Cảnh cáo
                                </button>
                                {r.targetSummary?.authorId && !r.targetSummary?.authorSuspended && (
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-danger"
                                    disabled={busy}
                                    onClick={() =>
                                      void runAction(
                                        `moderation/reports/${r.id}`,
                                        "PATCH",
                                        { action: "SUSPEND_AUTHOR", note: reportNotes[r.id] || undefined },
                                        "Đã gỡ nội dung và tạm khóa tài khoản vi phạm.",
                                      )
                                    }
                                  >
                                    Gỡ & Khóa TK
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  {!reports.filter((r) => {
                    if (reportStatusFilter === "PENDING" && r.status !== "PENDING") return false;
                    if (reportStatusFilter === "RESOLVED" && r.status === "PENDING") return false;
                    if (reportTypeFilter !== "ALL" && r.targetType !== reportTypeFilter) return false;
                    return true;
                  }).length && (
                    <div className="adm-empty-cell" style={{ padding: 28, textAlign: "center" }}>
                      Không có báo cáo vi phạm nào phù hợp bộ lọc hiện tại.
                    </div>
                  )}
                </div>
              </div>
            )}

            {modTab === "safety" && safetyConfig && (
              <div className="adm-safety-grid">
                <form className="adm-compact-form" onSubmit={saveSafetySettings}>
                  <div className="adm-panel-head" style={{ padding: 0, marginBottom: 8 }}>
                    <div>
                      <h3 style={{ margin: 0 }}>Cấu hình Bộ lọc Thông minh (Tầng 1 tức thì + Tầng 2 AI vùng xám)</h3>
                      <p className="adm-sub" style={{ margin: "4px 0 0" }}>
                        Tầng 1 (0ms) chặn ngay tên không hợp lệ, tên nhạy cảm/phân biệt đối xử, giả mạo quản trị, tục tĩu lách luật & lừa đảo rõ ràng. Tầng 2 AI chỉ chạy cho Vùng Xám ({safetyConfig.grayZoneMin}–{safetyConfig.blockThreshold - 1} điểm) để không chặn oan.
                      </p>
                    </div>
                  </div>

                  <div className="adm-toggle-grid">
                    {(
                      [
                        ["enabled", "Bật toàn bộ Bộ lọc thông minh"],
                        ["enableNameFilter", "Chặn tên không hợp lệ, rác, giả mạo & tên nhạy cảm"],
                        ["enableProfanityFilter", "Chặn từ ngữ nhạy cảm, phân biệt đối xử & tục tĩu lách luật"],
                        ["enableScamFilter", "Phát hiện lừa đảo tuyển dụng, đặt cọc, cờ bạc"],
                        ["enableSpamFilter", "Chặn spam lặp bài & nhồi liên kết rác"],
                        ["enableAiTier2", "Bật AI Tầng 2 phân xử ngữ cảnh cho Vùng Xám"],
                        ["aiHoldOnHighRisk", "Tạm ẩn bài chờ duyệt khi AI chấm rủi ro rất cao (≥ 85)"],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="adm-check-card">
                        <input
                          type="checkbox"
                          checked={Boolean(safetyConfig[field])}
                          onChange={(e) =>
                            setSafetyConfig((prev) =>
                              prev ? { ...prev, [field]: e.target.checked } : prev,
                            )
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="adm-three-cols">
                    <label>
                      Ngưỡng bắt đầu Vùng Xám (Gọi AI Tầng 2)
                      <input
                        type="number"
                        min={15}
                        max={60}
                        value={safetyConfig.grayZoneMin}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev ? { ...prev, grayZoneMin: Number(e.target.value) || 25 } : prev,
                          )
                        }
                      />
                    </label>
                    <label>
                      Ngưỡng Vùng Đỏ (Chặn cứng Tầng 1)
                      <input
                        type="number"
                        min={45}
                        max={95}
                        value={safetyConfig.blockThreshold}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev ? { ...prev, blockThreshold: Number(e.target.value) || 70 } : prev,
                          )
                        }
                      />
                    </label>
                    <label>
                      Số người báo cáo để tự động ẩn bài tạm thời
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={safetyConfig.autoHideReportThreshold}
                        onChange={(e) =>
                          setSafetyConfig((prev) =>
                            prev
                              ? { ...prev, autoHideReportThreshold: Number(e.target.value) || 3 }
                              : prev,
                          )
                        }
                      />
                    </label>
                  </div>

                  <div className="adm-two-cols">
                    <label>
                      Từ khóa / Cụm từ cấm bổ sung (mỗi dòng 1 mục)
                      <textarea
                        rows={4}
                        value={safetyKeywordsText}
                        onChange={(e) => setSafetyKeywordsText(e.target.value)}
                        placeholder="Ví dụ: ban keo tron&#10;tuyen ctv nap the"
                      />
                    </label>
                    <label>
                      Tên / Handle cấm bổ sung (chống giả mạo & nhạy cảm)
                      <textarea
                        rows={4}
                        value={safetyNamesText}
                        onChange={(e) => setSafetyNamesText(e.target.value)}
                        placeholder="Ví dụ: ceo hmb&#10;tuyen dung chinh thuc"
                      />
                    </label>
                  </div>

                  <div className="adm-two-cols">
                    <label>
                      Tên miền chặn (cá độ, lừa đảo, liên kết độc hại)
                      <textarea
                        rows={3}
                        value={safetyDomainsText}
                        onChange={(e) => setSafetyDomainsText(e.target.value)}
                      />
                    </label>
                    <label>
                      Từ ngoại lệ an toàn (tránh bắt nhầm từ hợp lệ)
                      <textarea
                        rows={3}
                        value={safetyWhitelistText}
                        onChange={(e) => setSafetyWhitelistText(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="adm-actions">
                    <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                      {busy ? "Đang lưu…" : "Lưu cấu hình Bộ lọc thông minh"}
                    </button>
                  </div>
                </form>

                {/* LIVE FILTER SIMULATOR */}
                <div className="adm-sim-box">
                  <h3 style={{ margin: "0 0 6px" }}>Thử nghiệm Bộ lọc trực tiếp (Tầng 1 & Tầng 2)</h3>
                  <p className="adm-sub" style={{ margin: "0 0 12px" }}>
                    Nhập thử Họ tên, Tên người dùng, Bài viết hoặc Tin tuyển dụng để xem bộ lọc phân loại vào Vùng Xanh, Vùng Xám (gọi AI) hay Vùng Đỏ.
                  </p>
                  <div className="adm-sim-samples">
                    {SAFETY_SIM_SAMPLES.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="adm-mini-chip"
                        onClick={() => {
                          setSimScope(s.scope);
                          setSimText(s.text);
                          void runSafetySimulation(s.scope, s.text);
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="adm-sim-row">
                    <select
                      aria-label="Chọn phạm vi kiểm thử"
                      value={simScope}
                      onChange={(e) => setSimScope(e.target.value)}
                    >
                      {Object.entries(SAFETY_SCOPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={simText}
                      onChange={(e) => setSimText(e.target.value)}
                      placeholder="Nhập nội dung cần kiểm thử..."
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={simBusy || !simText.trim()}
                      onClick={() => void runSafetySimulation()}
                    >
                      {simBusy ? "Đang kiểm tra…" : "Kiểm thử ngay"}
                    </button>
                  </div>

                  {simResult && (
                    <div
                      className={`adm-sim-result is-${String(simResult.action || "ALLOW").toLowerCase()}`}
                      role="status"
                    >
                      <div className="adm-report-badges" style={{ marginBottom: 6 }}>
                        <span
                          className={`adm-status ${
                            simResult.action === "BLOCK"
                              ? "adm-status-err"
                              : simResult.action === "HOLD" || simResult.action === "FLAG"
                                ? "adm-status-warn"
                                : "adm-status-ok"
                          }`}
                        >
                          {simResult.action === "BLOCK"
                            ? "BỊ CHẶN"
                            : simResult.action === "HOLD"
                              ? "TẠM ẨN CHỜ DUYỆT"
                              : simResult.action === "FLAG"
                                ? "GẮN CỜ CHO ADMIN"
                                : "HỢP LỆ — CHO QUA"}
                        </span>
                        <span className="adm-status adm-status-info">
                          Vùng {simResult.zone === "RED" ? "Đỏ" : simResult.zone === "GRAY" ? "Xám" : "Xanh"} · Điểm rủi ro: {simResult.riskScore}/100
                        </span>
                        <span className="adm-status adm-status-neutral">
                          {simResult.calledAi
                            ? `Xử lý bởi Tầng 2 AI (${simResult.aiModel || "AI"})`
                            : "Dừng tại Tầng 1 (0ms · không gọi AI)"}
                        </span>
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: 13.5 }}>
                        <strong>Kết luận:</strong> {simResult.reason}
                      </p>
                      {Array.isArray(simResult.matchedRules) && simResult.matchedRules.length > 0 && (
                        <small className="adm-sub" style={{ display: "block", marginTop: 4 }}>
                          Tín hiệu ghi nhận: {simResult.matchedRules.join(", ")}
                        </small>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {modTab === "safetyEvents" && (
              <div>
                <div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
                  <div className="adm-kpi-card">
                    <span>Sự kiện lọc (30 ngày)</span>
                    <strong>{safetySummary.totalEvents}</strong>
                    <small>Tự động bảo vệ nền tảng</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Đã chặn tức thì</span>
                    <strong>{safetySummary.blockedCount}</strong>
                    <small>Chặn ngay ở cửa vào</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Đã gắn cờ / tạm ẩn</span>
                    <strong>{safetySummary.flaggedCount}</strong>
                    <small>Chuyển quản trị viên rà soát</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Chặn tên & handle lỗi</span>
                    <strong>{safetySummary.invalidNameCount}</strong>
                    <small>Tên nhạy cảm, rác, giả mạo</small>
                  </div>
                </div>
                <div className="adm-table-scroll">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Thời gian</th>
                        <th>Phạm vi</th>
                        <th>Tầng & Hành động</th>
                        <th>Điểm rủi ro</th>
                        <th>Trích đoạn & Lý do</th>
                      </tr>
                    </thead>
                    <tbody>
                      {safetyEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td>{formatShortDate(ev.createdAt)}</td>
                          <td>{SAFETY_SCOPE_LABELS[ev.scope] || ev.scope}</td>
                          <td>
                            <span
                              className={`adm-status ${
                                ev.action === "BLOCK"
                                  ? "adm-status-err"
                                  : "adm-status-warn"
                              }`}
                            >
                              {ev.action === "BLOCK"
                                ? "Đã chặn"
                                : ev.action === "HOLD"
                                  ? "Tạm ẩn"
                                  : "Gắn cờ"}
                            </span>
                            <div className="adm-sub">
                              {ev.tier === "TIER2" ? "Tầng 2 AI" : "Tầng 1 tức thì"}
                            </div>
                          </td>
                          <td>
                            <strong>{ev.riskScore}/100</strong>
                          </td>
                          <td className="adm-col-wide">
                            <div className="adm-cell-primary">
                              <strong>{ev.reason}</strong>
                              <span className="adm-clamp-2">“{ev.excerpt}”</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!safetyEvents.length && (
                        <tr>
                          <td colSpan={5} className="adm-empty-cell">
                            Chưa ghi nhận lượt chặn hoặc gắn cờ tự động nào.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {modTab === "claims" && (
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Người gửi & Sự cố</th>
                      <th>Tin & Doanh nghiệp</th>
                      <th>Cờ chống trục lợi</th>
                      <th>Trạng thái</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incidentClaims.map((cl) => (
                      <tr key={cl.id}>
                        <td className="adm-col-wide">
                          <div className="adm-cell-primary">
                            <strong>
                              {cl.claimant?.fullName || cl.claimant?.username} ({cl.impactLevel})
                            </strong>
                            <span className="adm-clamp-2">{cl.description}</span>
                          </div>
                        </td>
                        <td>
                          <div className="adm-cell-primary">
                            <strong>{cl.jobTitle}</strong>
                            <span>
                              {cl.companyName} · {cl.jobScamConfirmed ? "Đã xác nhận tin giả" : "Chưa kết luận"}
                            </span>
                          </div>
                        </td>
                        <td>
                          {Array.isArray(cl.collusionFlags) && cl.collusionFlags.length > 0 ? (
                            <span className="adm-status adm-status-warn">
                              {cl.collusionFlags.join(", ")}
                            </span>
                          ) : (
                            <span className="adm-status adm-status-ok">Bình thường</span>
                          )}
                        </td>
                        <td>
                          <span className="adm-status adm-status-info">{cl.status}</span>
                        </td>
                        <td className="adm-col-right">
                          <div className="adm-actions">
                            <button
                              type="button"
                              className="adm-btn adm-btn-ghost"
                              onClick={() =>
                                setDetailDrawer({ kind: "job", id: cl.jobId })
                              }
                            >
                              Xem tin
                            </button>
                            {["OPEN", "UNDER_REVIEW"].includes(cl.status) && (
                              <>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-primary"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `admin/incident-claims/${cl.id}`,
                                      "PATCH",
                                      {
                                        status: "RESOLVED",
                                        resolutionNote:
                                          "Đã xác minh, thu hồi quyền truy cập CV và hỗ trợ bảo vệ dữ liệu ứng viên.",
                                      },
                                      "Đã đánh dấu hoàn tất xử lý khiếu nại.",
                                    )
                                  }
                                >
                                  Hoàn tất hỗ trợ
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger-outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(
                                      `admin/incident-claims/${cl.id}`,
                                      "PATCH",
                                      {
                                        status: "REJECTED",
                                        resolutionNote: "Chưa đủ cơ sở xác minh vi phạm.",
                                      },
                                      "Đã từ chối hồ sơ khiếu nại.",
                                    )
                                  }
                                >
                                  Từ chối
                                </button>
                              </>
                            )}
                            {actorIsRootAdmin && (
                              <button
                                type="button"
                                className="adm-btn adm-btn-ghost"
                                onClick={async () => {
                                  const pkg = await accountRequest(
                                    `admin/incident-claims/${cl.id}/evidence-package`,
                                  );
                                  const blob = new Blob([JSON.stringify(pkg, null, 2)], {
                                    type: "application/json",
                                  });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = `evidence-claim-${cl.id.slice(0, 8)}.json`;
                                  document.body.appendChild(a);
                                  a.click();
                                  a.remove();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                Xuất chứng cứ
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!incidentClaims.length && (
                      <tr>
                        <td colSpan={5} className="adm-empty-cell">
                          Chưa có yêu cầu hỗ trợ sự cố nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {modTab === "recoveries" && (
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Tài khoản yêu cầu</th>
                      <th>Ngày gửi</th>
                      <th>Trạng thái</th>
                      <th className="adm-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recoveries.map((rec) => (
                      <tr key={rec.id}>
                        <td>
                          <strong>{rec.email || rec.phone}</strong>
                        </td>
                        <td>{formatShortDate(rec.createdAt)}</td>
                        <td>
                          <span
                            className={`adm-status ${
                              rec.status === "PENDING"
                                ? "adm-status-warn"
                                : "adm-status-ok"
                            }`}
                          >
                            {rec.status === "PENDING" ? "Chờ hỗ trợ" : "Đã hỗ trợ"}
                          </span>
                        </td>
                        <td className="adm-col-right">
                          {rec.status === "PENDING" && (
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  `moderation/recovery-requests/${rec.id}`,
                                  "PATCH",
                                )
                              }
                            >
                              Xác nhận đã hỗ trợ
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!recoveries.length && (
                      <tr>
                        <td colSpan={4} className="adm-empty-cell">
                          Không có yêu cầu khôi phục mật khẩu nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
  );
}
