"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";

export type DetailDrawerTarget =
  | { kind: "company"; id: string }
  | { kind: "job"; id: string };

export function AdminDetailDrawer({
  target,
  onClose,
  onChanged,
}: {
  target: DetailDrawerTarget | null;
  onClose: () => void;
  onChanged: (msg: string) => void;
}) {
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scamReason, setScamReason] = useState(
    "Xác nhận tin tuyển dụng lừa đảo / vi phạm an toàn ứng viên.",
  );

  useEffect(() => {
    if (!target) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const endpoint =
      target.kind === "company"
        ? `admin/companies/${target.id}`
        : `admin/jobs/${target.id}`;
    accountRequest(endpoint)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được chi tiết.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  if (!target) return null;

  async function runCompanyAction(action: string, msg: string) {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(`admin/companies/${target.id}`, "PATCH", { action });
      const refreshed = await accountRequest(`admin/companies/${target.id}`);
      setData(refreshed);
      onChanged(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAiQuarantine(block: boolean) {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(`admin/companies/${target.id}/ai-quarantine`, "POST", {
        block,
      });
      const refreshed = await accountRequest(`admin/companies/${target.id}`);
      setData(refreshed);
      onChanged(
        block
          ? "Đã khóa quyền tạo đề AI & cách ly toàn bộ câu hỏi của doanh nghiệp."
          : "Đã mở lại quyền tạo đề AI cho doanh nghiệp.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmScamJob() {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountRequest(`admin/jobs/${target.id}/confirm-scam`, "POST", {
        reason: scamReason.trim(),
        suspendCompany: true,
      });
      const refreshed = await accountRequest(`admin/jobs/${target.id}`);
      setData(refreshed);
      onChanged(
        `Đã xác nhận tin giả, thu hồi quyền tải CV, đóng băng ví DN và gửi cảnh báo tới ${res?.notifiedApplicants || 0} ứng viên.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể xác nhận tin giả.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={target.kind === "company" ? "Chi tiết doanh nghiệp" : "Chi tiết tin tuyển dụng"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(15, 23, 42, 0.56)",
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "stretch",
      }}
    >
      <div
        style={{
          width: "min(620px, 100vw)",
          height: "100%",
          background: "var(--surface, #ffffff)",
          color: "var(--ink, #0f172a)",
          overflowY: "auto",
          padding: "20px 22px 28px",
          boxShadow: "-12px 0 36px rgba(0,0,0,0.22)",
          display: "grid",
          alignContent: "start",
          gap: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            borderBottom: "1px solid var(--line)",
            paddingBottom: 12,
          }}
        >
          <div>
            <small style={{ color: "var(--muted)", textTransform: "uppercase", fontWeight: 700 }}>
              {target.kind === "company" ? "Hồ sơ pháp lý Doanh nghiệp" : "Chi tiết Tin tuyển dụng"}
            </small>
            <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>
              {data ? (target.kind === "company" ? data.name : data.title) : "Đang tải…"}
            </h2>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            onClick={onClose}
            aria-label="Đóng khung chi tiết"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div role="alert" className="adm-banner adm-banner-err">
            <span>{error}</span>
          </div>
        )}
        {loading && !data && <p className="adm-sub">Đang tải thông tin chi tiết…</p>}

        {data && target.kind === "company" && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
                padding: 14,
                borderRadius: 12,
                border: "1px solid var(--line)",
                fontSize: 13.5,
              }}
            >
              <div><strong>Chủ sở hữu:</strong> {data.ownerName || "—"}</div>
              <div><strong>Giám đốc:</strong> {data.directorName || "—"}</div>
              <div><strong>Quy mô nhân sự:</strong> {data.sizeRange || "—"}</div>
              <div><strong>Mã số thuế (MST):</strong> {data.taxCode || "—"}</div>
              <div><strong>Email công ty:</strong> {data.businessEmail || "—"}</div>
              <div><strong>SĐT liên hệ (Nội bộ):</strong> {data.contactPhone || "—"}</div>
              <div><strong>Cấp xác thực:</strong> {data.verificationTier || "INSTANT"}</div>
              <div><strong>Tên miền đã xác thực:</strong> {data.verifiedDomain || "—"}</div>
              <div><strong>Lĩnh vực:</strong> {[data.domainName || data.industry, data.subdomainName].filter(Boolean).join(" → ") || "—"}</div>
              <div><strong>Hạn mức tin mở:</strong> {data.maxActiveJobs || 2} tin</div>
              <div><strong>Website:</strong> {data.website || "—"}</div>
              <div><strong>Địa chỉ:</strong> {data.address || "—"}</div>
            </div>

            {data.description && (
              <div style={{ fontSize: 13.5 }}>
                <strong>Giới thiệu doanh nghiệp:</strong>
                <p style={{ margin: "4px 0 0", color: "var(--muted)", whiteSpace: "pre-wrap" }}>
                  {data.description}
                </p>
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 8,
                padding: 12,
                borderRadius: 10,
                background: "var(--surface-soft, rgba(148,163,184,0.08))",
                fontSize: 13,
              }}
            >
              <div>Số dư ví: <strong>{formatVnd(data.wallet?.balanceVnd || 0)}</strong></div>
              <div>Đóng băng: <strong style={{ color: data.wallet?.frozenVnd > 0 ? "#dc2626" : undefined }}>{formatVnd(data.wallet?.frozenVnd || 0)}</strong></div>
              <div>Tổng chi QC: <strong>{formatVnd(data.wallet?.totalSpentVnd || 0)}</strong></div>
              <div>Gói: <strong>{data.wallet?.planTier || "FREE"}</strong></div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {data.approvalStatus !== "APPROVED" && (
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={busy}
                  onClick={() => void runCompanyAction("APPROVE_ORG", `Đã phê duyệt "${data.name}".`)}
                >
                  Phê duyệt tổ chức
                </button>
              )}
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={busy}
                onClick={() =>
                  void runCompanyAction(
                    data.isVerified ? "UNVERIFY" : "VERIFY",
                    data.isVerified ? "Đã gỡ xác thực doanh nghiệp." : "Đã cấp xác thực Doanh nghiệp (Cấp 3).",
                  )
                }
              >
                {data.isVerified ? "Gỡ xác thực DN" : "Cấp xác thực DN (Cấp 3)"}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-danger-outline"
                disabled={busy}
                onClick={() => void toggleAiQuarantine(!data.aiTestPrivilegeBlocked)}
              >
                {data.aiTestPrivilegeBlocked
                  ? "Mở lại quyền tạo đề AI"
                  : "Khóa & Cách ly đề AI của DN"}
              </button>
              <Link href={`/company/${data.id}`} className="adm-btn adm-btn-ghost">
                Mở trang công khai ↗
              </Link>
            </div>

            <div>
              <strong>Thành viên quản trị ({formatDotNumber(Array.isArray(data.members) ? data.members.length : 0)})</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13, display: "grid", gap: 4 }}>
                {(data.members || []).map((m: Record<string, any>) => (
                  <li key={m.userId}>
                    <b>{m.fullName || m.username || m.email}</b> ({m.role}) — {m.email}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <strong>Tin tuyển dụng gần đây ({formatDotNumber(Array.isArray(data.jobs) ? data.jobs.length : 0)})</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13, display: "grid", gap: 4 }}>
                {(data.jobs || []).map((j: Record<string, any>) => (
                  <li key={j.id}>
                    <Link href={`/jobs/${j.id}`}>{j.title}</Link> · {j.status} · {formatDotNumber(j.applicationCount || 0)} hồ sơ
                    {j.scamConfirmed ? " · [TIN GIẢ]" : ""}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {data && target.kind === "job" && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
                padding: 14,
                borderRadius: 12,
                border: "1px solid var(--line)",
                fontSize: 13.5,
              }}
            >
              <div><strong>Doanh nghiệp:</strong> {data.company?.name}</div>
              <div><strong>Cấp xác thực DN:</strong> {data.company?.verificationTier || "INSTANT"}</div>
              <div><strong>Chủ sở hữu / Giám đốc:</strong> {[data.company?.ownerName, data.company?.directorName].filter(Boolean).join(" · ") || "—"}</div>
              <div><strong>MST / SĐT nội bộ:</strong> {[data.company?.taxCode, data.company?.contactPhone].filter(Boolean).join(" · ") || "—"}</div>
              <div><strong>Người đăng:</strong> {data.poster?.fullName || data.poster?.username || data.poster?.email || "—"}</div>
              <div><strong>Lĩnh vực:</strong> {[data.domainName || data.category, data.subdomainName].filter(Boolean).join(" → ") || "—"}</div>
              <div><strong>Điểm tin cậy tin:</strong> {data.authenticityScore ?? 50}/100</div>
              <div><strong>Trạng thái:</strong> {data.scamConfirmed ? "TIN GIẢ ĐÃ KHÓA" : data.status}</div>
              <div>
                <strong>Hồ sơ ứng tuyển:</strong> {formatDotNumber(data.applicationStats?.total || 0)} (
                {formatDotNumber(data.applicationStats?.withCv || 0)} CV / {formatDotNumber(data.applicationStats?.infoOnly || 0)} thông tin ·{" "}
                {formatDotNumber(data.applicationStats?.revokedCv || 0)} CV đã thu hồi)
              </div>
            </div>

            {data.softWarningNote && (
              <div style={{ padding: 10, borderRadius: 10, background: "rgba(245,158,11,0.12)", fontSize: 13 }}>
                <strong>Ghi chú rủi ro:</strong> {data.softWarningNote}
              </div>
            )}

            <div style={{ fontSize: 13.5 }}>
              <strong>Mô tả công việc:</strong>
              <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap", color: "var(--muted)", maxHeight: 240, overflowY: "auto" }}>
                {data.description}
              </p>
            </div>

            {!data.scamConfirmed && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  border: "1px solid rgba(239, 68, 68, 0.4)",
                  background: "rgba(239, 68, 68, 0.06)",
                  display: "grid",
                  gap: 8,
                }}
              >
                <strong style={{ color: "#dc2626" }}>
                  Xử lý 1 chạm nếu xác nhận Tin Giả / Lừa đảo
                </strong>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
                  Hệ thống sẽ đóng tin ngay lập tức, thu hồi quyền tải CV của toàn bộ ứng viên đã nộp, đóng băng số dư ví doanh nghiệp, đưa MST/SĐT/JD vào Blacklist và gửi cảnh báo an toàn cho ứng viên (không cấp credit ảo, không tự chuyển CV).
                </p>
                <input
                  value={scamReason}
                  onChange={(e) => setScamReason(e.target.value)}
                  placeholder="Lý do xác nhận tin giả…"
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-danger"
                    disabled={busy}
                    onClick={() => void confirmScamJob()}
                  >
                    {busy ? "Đang xử lý…" : "Xác nhận Tin Giả & Thu hồi CV"}
                  </button>
                  <Link href={`/jobs/${data.id}`} className="adm-btn adm-btn-ghost">
                    Xem trang công khai ↗
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
