"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Buildings,
  UsersThree,
  ChartBar,
  FileText,
  Megaphone,
  GraduationCap,
  WarningCircle,
  CheckCircle,
  Check,
  EnvelopeSimple,
  ShieldCheck,
  Plus,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber, formatVnd } from "../lib/format";
import {
  OrgMemberRbacModal,
  type OrgMemberTarget,
  type OrgPermSpec,
  type OrgRolePresetSpec,
} from "./org-member-rbac-modal";
import {
  ROLE_LABELS,
  type CompanySummary,
  type InternalDocItem,
  type WorkspaceOverview,
} from "./workspace-types";

const WorkspaceHrTab = dynamic(
  () => import("./workspace-hr-tab").then((m) => m.WorkspaceHrTab),
  { ssr: false },
);
const WorkspaceSubmittedCvsTab = dynamic(
  () =>
    import("./workspace-submitted-cvs-tab").then(
      (m) => m.WorkspaceSubmittedCvsTab,
    ),
  { ssr: false },
);
const WorkspaceTeamTab = dynamic(
  () => import("./workspace-team-tab").then((m) => m.WorkspaceTeamTab),
  { ssr: false },
);
const WorkspaceAdsTab = dynamic(
  () => import("./workspace-ads-tab").then((m) => m.WorkspaceAdsTab),
  { ssr: false },
);
const WorkspaceLmsTab = dynamic(
  () => import("./workspace-lms-tab").then((m) => m.WorkspaceLmsTab),
  { ssr: false },
);

export default function CompanyWorkspace() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [myInvites, setMyInvites] = useState<Record<string, any>[]>([]);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [jobs, setJobs] = useState<Record<string, any>[]>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [tab, setTab] = useState<"cvs" | "hr" | "team" | "ads" | "lms">("cvs");

  // Company creation & MST auto-lookup
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [showEditCompany, setShowEditCompany] = useState(false);
  const [editCompName, setEditCompName] = useState("");
  const [editCompOwner, setEditCompOwner] = useState("");
  const [editCompDirector, setEditCompDirector] = useState("");
  const [editCompSize, setEditCompSize] = useState("");
  const [editCompPhone, setEditCompPhone] = useState("");
  const [editCompAddress, setEditCompAddress] = useState("");
  const [editCompWebsite, setEditCompWebsite] = useState("");
  const [editCompIndustry, setEditCompIndustry] = useState("");
  const [editCompDesc, setEditCompDesc] = useState("");
  const [editCompLogo, setEditCompLogo] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [newCompName, setNewCompName] = useState("");
  const [newCompOwner, setNewCompOwner] = useState("");
  const [newCompDirector, setNewCompDirector] = useState("");
  const [newCompSize, setNewCompSize] = useState("16 - 50 nhân sự");
  const [newCompPhone, setNewCompPhone] = useState("");
  const [newCompAddress, setNewCompAddress] = useState("");
  const [newCompWebsite, setNewCompWebsite] = useState("");
  const [newCompIndustry, setNewCompIndustry] = useState("Công nghệ thông tin");
  const [newCompOrgType, setNewCompOrgType] = useState("ENTERPRISE");
  const [newCompTaxCode, setNewCompTaxCode] = useState("");
  const [newCompEmail, setNewCompEmail] = useState("");
  const [mstHint, setMstHint] = useState("");
  const [mstBusy, setMstBusy] = useState(false);

  // 10-Second Work Email OTP Self-Verification
  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyOtp, setVerifyOtp] = useState("");
  const [otpSentInfo, setOtpSentInfo] = useState("");

  // Org RBAC Modal + HR Kit query trigger + Internal docs
  const [orgPermsCatalog, setOrgPermsCatalog] = useState<OrgPermSpec[]>([]);
  const [orgPresetsCatalog, setOrgPresetsCatalog] = useState<OrgRolePresetSpec[]>([]);
  const [editingMember, setEditingMember] = useState<OrgMemberTarget | null>(null);
  const [initialShowKit, setInitialShowKit] = useState(false);
  const [autoKitJobId, setAutoKitJobId] = useState("");
  const [internalDocs, setInternalDocs] = useState<InternalDocItem[]>([]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "cvs" || t === "hr" || t === "team" || t === "ads" || t === "lms") {
      setTab(t);
    }
    const jid = sp.get("jobId");
    if (jid) {
      setSelectedJobId(jid);
      if (sp.get("kit") === "1") {
        setTab("hr");
        setInitialShowKit(true);
        setAutoKitJobId(jid);
      }
    }
  }, []);

  const loadCompanies = useCallback(async (preferCompanyId?: string) => {
    const [mine, invites] = await Promise.all([
      accountRequest("companies?mine=true"),
      accountRequest("workspace/my-invitations").catch(() => []),
    ]);
    const list = Array.isArray(mine) ? mine : [];
    setCompanies(list);
    setMyInvites(Array.isArray(invites) ? invites : []);
    if (preferCompanyId && list.some((c) => c.id === preferCompanyId)) {
      setSelectedId(preferCompanyId);
    } else if (list.length > 0) {
      setSelectedId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0].id,
      );
    }
  }, []);

  const loadWorkspace = useCallback(async (compId: string) => {
    if (!compId) return;
    setError("");
    const [ws, ownJobs, docsRes, rbacCat] = await Promise.all([
      accountRequest(`workspace/companies/${compId}/overview`),
      accountRequest("recruiter/jobs").catch(() => []),
      accountRequest(`workspace/companies/${compId}/internal-docs`).catch(() => ({
        items: [],
      })),
      accountRequest("workspace/org-rbac/catalog").catch(() => null),
    ]);
    setOverview(ws);
    if (rbacCat) {
      setOrgPermsCatalog(Array.isArray(rbacCat.permissions) ? rbacCat.permissions : []);
      setOrgPresetsCatalog(Array.isArray(rbacCat.presets) ? rbacCat.presets : []);
    }
    setInternalDocs(Array.isArray(docsRes?.items) ? docsRes.items : []);
    const compJobs = Array.isArray(ownJobs)
      ? ownJobs.filter((j) => j.companyId === compId)
      : [];
    setJobs(compJobs);
    setSelectedJobId((prev) =>
      compJobs.some((j) => j.id === prev) ? prev : compJobs[0]?.id || "",
    );
  }, []);

  useEffect(() => {
    void loadCompanies().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được danh sách công ty."),
    );
  }, [loadCompanies]);

  useEffect(() => {
    if (selectedId) {
      void loadWorkspace(selectedId).catch((e) =>
        setError(e instanceof Error ? e.message : "Không tải được dữ liệu công ty."),
      );
    }
  }, [selectedId, loadWorkspace]);

  async function lookupCompanyMst() {
    const clean = newCompTaxCode.replace(/[^0-9-]/g, "").trim();
    if (!clean) {
      setMstHint("Nhập Mã số thuế 10 hoặc 13 chữ số để tra cứu.");
      return;
    }
    setMstBusy(true);
    setMstHint("");
    try {
      const res = await accountRequest(
        `companies/lookup-tax-code?taxCode=${encodeURIComponent(clean)}`,
      );
      if (res?.found) {
        if (res.name) setNewCompName(String(res.name));
        if (res.address) setNewCompAddress(String(res.address));
        if (res.directorName) setNewCompDirector(String(res.directorName));
        setMstHint("Đã tự điền Tên công ty, Giám đốc & Địa chỉ từ MST!");
      } else {
        setMstHint(res?.message || "Không tìm thấy MST này.");
      }
    } catch (err) {
      setMstHint(err instanceof Error ? err.message : "Tra cứu MST lỗi.");
    } finally {
      setMstBusy(false);
    }
  }

  async function requestDomainOtp() {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    setOtpSentInfo("");
    try {
      const res = await accountRequest(
        `companies/${selectedId}/verify-domain/request`,
        "POST",
        { businessEmail: verifyEmail.trim() || overview?.company?.businessEmail || "" },
      );
      setOtpSentInfo(res?.message || "Đã gửi mã OTP 6 số tới email công ty.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi được mã OTP.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDomainOtp(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !verifyOtp.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountRequest(
        `companies/${selectedId}/verify-domain/confirm`,
        "POST",
        { otp: verifyOtp.trim() },
      );
      setVerifyOtp("");
      setOtpSentInfo("");
      setNotice(res?.message || "Xác thực Email công ty thành công!");
      await loadCompanies();
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mã OTP chưa chính xác.");
    } finally {
      setBusy(false);
    }
  }

  async function createCompany(e: FormEvent) {
    e.preventDefault();
    if (!newCompName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const normalizedWebsite = newCompWebsite.trim()
        ? /^https?:\/\//i.test(newCompWebsite.trim())
          ? newCompWebsite.trim()
          : `https://${newCompWebsite.trim()}`
        : undefined;
      const created = await accountRequest("companies", "POST", {
        name: newCompName.trim(),
        ownerName: newCompOwner.trim() || undefined,
        directorName: newCompDirector.trim() || undefined,
        sizeRange: newCompSize.trim() || undefined,
        contactPhone: newCompPhone.trim() || undefined,
        address: newCompAddress.trim() || undefined,
        website: normalizedWebsite,
        industry: newCompIndustry.trim(),
        orgType: newCompOrgType,
        taxCode: newCompTaxCode.trim() || undefined,
        businessEmail: newCompEmail.trim() || undefined,
      });
      setNewCompName("");
      setNewCompOwner("");
      setNewCompDirector("");
      setNewCompPhone("");
      setNewCompAddress("");
      setNewCompWebsite("");
      setNewCompTaxCode("");
      setNewCompEmail("");
      setMstHint("");
      setShowNewCompany(false);
      setNotice(
        created.approvalStatus === "PENDING_APPROVAL"
          ? `Đã gửi hồ sơ đăng ký tổ chức "${created.name}". Quản trị viên sẽ phê duyệt trước khi mở đăng tin & quảng cáo.`
          : `Đã khởi tạo không gian tổ chức "${created.name}". Bạn có thể đăng tin ngay hoặc xác thực Email công ty để tăng hạn mức.`,
      );
      if (created?.id) {
        setCompanies((prev) => [
          created as CompanySummary,
          ...prev.filter((c) => c.id !== created.id),
        ]);
        setSelectedJobId("");
        setSelectedId(created.id);
      }
      await loadCompanies(created?.id).catch(() => {});
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("hmb:auth-refresh"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo công ty.");
    } finally {
      setBusy(false);
    }
  }

  function openEditCompanyPanel() {
    const c = overview?.company;
    if (!c) return;
    setEditCompName(String(c.name || ""));
    setEditCompOwner(String(c.ownerName || ""));
    setEditCompDirector(String(c.directorName || ""));
    setEditCompSize(String(c.sizeRange || ""));
    setEditCompPhone(String(c.contactPhone || ""));
    setEditCompAddress(String(c.address || ""));
    setEditCompWebsite(String(c.website || ""));
    setEditCompIndustry(String(c.industry || ""));
    setEditCompDesc(String(c.description || ""));
    setEditCompLogo(String(c.logoUrl || ""));
    setShowNewCompany(false);
    setShowEditCompany((v) => !v);
  }

  async function uploadCompanyLogoFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setError("Ảnh logo cần nhỏ hơn 2 MB (JPG, PNG hoặc WebP).");
      return;
    }
    setLogoUploading(true);
    setError("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
        reader.readAsDataURL(file);
      });
      const uploaded = await accountRequest("files/media", "POST", {
        contentBase64: dataUrl,
        fileName: file.name,
      });
      if (uploaded?.url) {
        setEditCompLogo(String(uploaded.url));
        setNotice("Đã tải ảnh logo lên thành công — hãy bấm Lưu thông tin công ty để áp dụng!");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải lên ảnh logo.");
    } finally {
      setLogoUploading(false);
    }
  }

  async function saveCompanyProfile(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !editCompName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const normalizedWebsite = editCompWebsite.trim()
        ? /^https?:\/\//i.test(editCompWebsite.trim())
          ? editCompWebsite.trim()
          : `https://${editCompWebsite.trim()}`
        : null;
      await accountRequest(`companies/${selectedId}`, "PATCH", {
        name: editCompName.trim(),
        ownerName: editCompOwner.trim() || null,
        directorName: editCompDirector.trim() || null,
        sizeRange: editCompSize.trim() || null,
        contactPhone: editCompPhone.trim() || null,
        address: editCompAddress.trim() || null,
        website: normalizedWebsite,
        industry: editCompIndustry.trim() || null,
        description: editCompDesc.trim() || null,
        ...(editCompLogo ? { logoUrl: editCompLogo } : {}),
      });
      setShowEditCompany(false);
      setNotice("Đã cập nhật hồ sơ & logo doanh nghiệp thành công!");
      await loadCompanies(selectedId).catch(() => {});
      await loadWorkspace(selectedId).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật thông tin công ty.");
    } finally {
      setBusy(false);
    }
  }

  async function respondInvite(invId: string, action: "ACCEPT" | "DECLINE") {
    setBusy(true);
    try {
      const res = await accountRequest(
        `workspace/invitations/${invId}/respond`,
        "POST",
        { action },
      );
      setNotice(
        action === "ACCEPT"
          ? "Đã tham gia không gian làm việc của công ty!"
          : "Đã từ chối lời mời.",
      );
      await loadCompanies();
      if (res.companyId) setSelectedId(res.companyId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý lời mời.");
    } finally {
      setBusy(false);
    }
  }

  const reloadCurrent = useCallback(async () => {
    if (selectedId) await loadWorkspace(selectedId);
  }, [selectedId, loadWorkspace]);

  return (
    <div className="portal-container">
      <nav className="portal-breadcrumb" aria-label="Đường dẫn">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Doanh nghiệp</span>
      </nav>

      {myInvites.length > 0 && (
        <div className="workspace-invite-banner">
          {myInvites.map((inv) => (
            <div key={inv.id} className="workspace-invite-row">
              <div>
                <strong>📩 Lời mời tham gia {inv.companyName}</strong>
                <p>
                  Vai trò: <b>{ROLE_LABELS[inv.role] || inv.role}</b>
                  {inv.department ? ` · ${inv.department}` : ""}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void respondInvite(inv.id, "ACCEPT")}
                >
                  Chấp nhận
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => void respondInvite(inv.id, "DECLINE")}
                >
                  Từ chối
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <section className="st-ws-identity-bar" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: "1 1 360px" }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 14,
              background: "var(--st-emerald)",
              color: "var(--st-on-emerald)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 18,
              fontWeight: 700,
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            {overview?.company?.logoUrl ? (
              <img
                src={overview.company.logoUrl}
                alt={overview.company.name}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              (overview?.company?.name || "DN").slice(0, 2).toUpperCase()
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <span className="st-pill st-pill-emerald">
                <Buildings size={13} weight="fill" /> HỒ SƠ DOANH NGHIỆP
              </span>
              {overview?.company && (
                <span className="st-pill st-pill-amber st-tabular">
                  Gói {overview.company.verificationTier || "INSTANT"} ·{" "}
                  {formatDotNumber(jobs.filter((j) => j.status === "ACTIVE").length)}/
                  {formatDotNumber(overview.company.maxActiveJobs || 2)} tin mở
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "var(--st-ink)" }}>
                Quản trị tuyển dụng &amp; nhân sự
              </h1>
              {companies.length > 0 && (
                <select
                  aria-label="Chọn doanh nghiệp"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  style={{
                    padding: "5px 12px",
                    borderRadius: 9999,
                    border: "1px solid var(--st-line)",
                    background: "var(--st-canvas)",
                    color: "var(--st-ink)",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--st-ink-2)" }}>
              Quản lý hồ sơ công ty, sàng lọc CV bằng AI, phân quyền nhân sự và theo dõi lộ trình hội nhập.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="st-btn st-btn-secondary"
            onClick={() => {
              setShowEditCompany(false);
              setShowNewCompany((v) => !v);
            }}
          >
            <Plus size={15} /> Tạo trang công ty
          </button>
          {selectedId && overview?.company && (
            <button
              type="button"
              className="st-btn st-btn-secondary"
              onClick={openEditCompanyPanel}
            >
              Cập nhật hồ sơ &amp; Logo
            </button>
          )}
          {selectedId && (
            <Link className="st-btn st-btn-primary" href="/recruiter/jobs/new">
              <Plus size={15} weight="bold" /> Đăng tin tuyển dụng
            </Link>
          )}
        </div>
      </section>

      {notice && (
        <p role="status" className="admin-alert admin-alert-ok">
          <CheckCircle size={18} weight="fill" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {showEditCompany && selectedId && (
        <form
          className="panel account-form"
          style={{ marginBottom: 20 }}
          onSubmit={saveCompanyProfile}
        >
          <h2>Cập nhật Hồ sơ &amp; Logo Doanh nghiệp</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14, flexWrap: "wrap" }}>
            {editCompLogo ? (
              <img
                src={editCompLogo}
                alt="Logo công ty"
                style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 12, border: "1px solid var(--line)" }}
              />
            ) : (
              <div style={{ width: 64, height: 64, borderRadius: 12, border: "1px dashed var(--line)", display: "grid", placeItems: "center", fontSize: 12, color: "var(--muted)" }}>
                Chưa có logo
              </div>
            )}
            <label className="btn btn-outline" style={{ cursor: "pointer" }}>
              {logoUploading ? "Đang tải logo…" : "Tải ảnh Logo mới (PNG/JPG/WebP)"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                disabled={logoUploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadCompanyLogoFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="adm-rbac-meta-grid">
            <label>
              Tên doanh nghiệp *
              <input required value={editCompName} onChange={(e) => setEditCompName(e.target.value)} />
            </label>
            <label>
              Lĩnh vực hoạt động
              <input value={editCompIndustry} onChange={(e) => setEditCompIndustry(e.target.value)} />
            </label>
            <label>
              Chủ sở hữu / Người đại diện
              <input value={editCompOwner} onChange={(e) => setEditCompOwner(e.target.value)} />
            </label>
            <label>
              Giám đốc / Tổng Giám đốc
              <input value={editCompDirector} onChange={(e) => setEditCompDirector(e.target.value)} />
            </label>
            <label>
              Quy mô nhân sự
              <input value={editCompSize} onChange={(e) => setEditCompSize(e.target.value)} placeholder="VD: 50-100 nhân sự" />
            </label>
            <label>
              Số điện thoại liên hệ
              <input value={editCompPhone} onChange={(e) => setEditCompPhone(e.target.value)} />
            </label>
            <label>
              Website
              <input type="text" inputMode="url" value={editCompWebsite} onChange={(e) => setEditCompWebsite(e.target.value)} placeholder="https://congty.vn" />
            </label>
            <label>
              Địa chỉ trụ sở
              <input value={editCompAddress} onChange={(e) => setEditCompAddress(e.target.value)} />
            </label>
          </div>
          <label style={{ display: "block", marginTop: 10 }}>
            Giới thiệu công ty
            <textarea rows={3} value={editCompDesc} onChange={(e) => setEditCompDesc(e.target.value)} />
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="submit" className="btn btn-primary" disabled={busy || logoUploading}>
              {busy ? "Đang lưu…" : "Lưu thông tin công ty"}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setShowEditCompany(false)}>
              Đóng
            </button>
          </div>
        </form>
      )}

      {showNewCompany && (
        <form
          className="panel account-form"
          style={{ marginBottom: 20 }}
          onSubmit={createCompany}
        >
          <h2>Đăng ký & Khởi tạo Không gian Doanh nghiệp / Tuyển dụng</h2>
          <div className="adm-rbac-meta-grid">
            <label>
              Mã số thuế (tra cứu tự điền)
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  value={newCompTaxCode}
                  onChange={(e) => setNewCompTaxCode(e.target.value)}
                  placeholder="VD: 0316889922"
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={mstBusy}
                  onClick={() => void lookupCompanyMst()}
                  style={{ whiteSpace: "nowrap" }}
                >
                  {mstBusy ? "Đang tra…" : "Tra cứu MST"}
                </button>
              </div>
              {mstHint && <small style={{ color: "var(--muted)" }}>{mstHint}</small>}
            </label>
            <label>
              Tên doanh nghiệp / Tổ chức *
              <input
                required
                value={newCompName}
                onChange={(e) => setNewCompName(e.target.value)}
                placeholder="Ví dụ: Công ty Công nghệ HMB Việt Nam"
              />
            </label>
            <label>
              Tên chủ sở hữu / Người đại diện
              <input
                value={newCompOwner}
                onChange={(e) => setNewCompOwner(e.target.value)}
                placeholder="VD: Nguyễn Văn A"
              />
            </label>
            <label>
              Tên Giám đốc / Tổng Giám đốc
              <input
                value={newCompDirector}
                onChange={(e) => setNewCompDirector(e.target.value)}
                placeholder="VD: Trần Thị B"
              />
            </label>
            <label>
              Quy mô nhân sự
              <select
                value={newCompSize}
                onChange={(e) => setNewCompSize(e.target.value)}
              >
                <option value="1 - 15 nhân sự">1 - 15 nhân sự</option>
                <option value="16 - 50 nhân sự">16 - 50 nhân sự</option>
                <option value="51 - 200 nhân sự">51 - 200 nhân sự</option>
                <option value="201 - 500 nhân sự">201 - 500 nhân sự</option>
                <option value="500+ nhân sự">500+ nhân sự</option>
              </select>
            </label>
            <label>
              Loại hình tổ chức
              <select
                value={newCompOrgType}
                onChange={(e) => setNewCompOrgType(e.target.value)}
              >
                <option value="ENTERPRISE">Doanh nghiệp (Enterprise)</option>
                <option value="STARTUP">Startup / Công ty công nghệ</option>
                <option value="AGENCY">Đơn vị Tuyển dụng / Headhunt (Agency)</option>
                <option value="SCHOOL_ORG">Trường học / Tổ chức đào tạo</option>
              </select>
            </label>
            <label>
              Lĩnh vực hoạt động
              <input
                value={newCompIndustry}
                onChange={(e) => setNewCompIndustry(e.target.value)}
              />
            </label>
            <label>
              SĐT liên hệ nội bộ (ẩn công khai)
              <input
                value={newCompPhone}
                onChange={(e) => setNewCompPhone(e.target.value)}
                placeholder="09xx xxx xxx"
              />
            </label>
            <label>
              Email công ty chính thức (dùng để tự xác thực 10s)
              <input
                type="email"
                value={newCompEmail}
                onChange={(e) => setNewCompEmail(e.target.value)}
                placeholder="hr@congty.vn"
              />
            </label>
            <label>
              Website doanh nghiệp
              <input
                type="text"
                inputMode="url"
                value={newCompWebsite}
                onChange={(e) => setNewCompWebsite(e.target.value)}
                placeholder="https://congty.vn"
              />
            </label>
          </div>
          <label>
            Địa chỉ trụ sở
            <input
              value={newCompAddress}
              onChange={(e) => setNewCompAddress(e.target.value)}
              placeholder="Số nhà, Quận/Huyện, Tỉnh/Thành phố"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Khởi tạo Không gian Doanh nghiệp & bắt đầu tuyển dụng
          </button>
        </form>
      )}

      {!companies.length && !showNewCompany ? (
        <div className="tf-empty">
          <Buildings size={36} />
          <h3>Bạn chưa tham gia không gian doanh nghiệp nào</h3>
          <p>
            Bạn có thể khởi tạo trang công ty mới hoặc nhận lời mời từ phòng
            Nhân sự.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowNewCompany(true)}
          >
            Khởi tạo Công ty đầu tiên
          </button>
        </div>
      ) : (
        overview && (
          <>
            {overview.company?.approvalStatus &&
              overview.company.approvalStatus !== "APPROVED" && (
                <div className="sla-warning-banner" role="status" style={{ marginBottom: 14 }}>
                  <WarningCircle size={20} weight="fill" />{" "}
                  {overview.company.approvalStatus === "REJECTED" ? (
                    <span>
                      Hồ sơ đăng ký tổ chức chưa được duyệt.{" "}
                      {overview.company.rejectionReason || "Vui lòng liên hệ Quản trị viên."}
                    </span>
                  ) : (
                    <span>
                      <strong>Tổ chức đang chờ Quản trị viên phê duyệt đăng ký.</strong>{" "}
                      Bạn có thể thiết lập sẵn đội ngũ nội bộ; chức năng đăng tin tuyển dụng & chạy quảng cáo sẽ mở ngay sau khi được duyệt.
                    </span>
                  )}
                </div>
              )}
            {overview.company &&
              !["DOMAIN_VERIFIED", "BUSINESS_VERIFIED"].includes(
                String(overview.company.verificationTier || "INSTANT"),
              ) && (
                <section aria-label="Xác thực email doanh nghiệp" className="st-ws-verify-card" style={{ marginBottom: 18 }}>
                  <div className="st-ws-verify-info">
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span className="st-ws-verify-icon" aria-hidden="true">
                        <ShieldCheck size={22} weight="fill" />
                      </span>
                      <span className="st-pill st-pill-emerald" style={{ fontSize: 11.5 }}>
                        Xác thực tự động · 10 giây
                      </span>
                    </div>
                    <h2 className="st-ws-verify-title">
                      Xác thực Email tên miền công ty
                    </h2>
                    <p className="st-ws-verify-sub">
                      Khẳng định uy tín tổ chức bằng email doanh nghiệp (không cần chờ duyệt thủ công) để mở khóa đầy đủ quyền tuyển dụng:
                    </p>
                    <ul className="st-ws-verify-perks">
                      <li>
                        <Check size={14} weight="bold" />
                        <span>Mở ngay hạn mức <strong>12–100 tin tuyển dụng</strong> hoạt động cùng lúc</span>
                      </li>
                      <li>
                        <Check size={14} weight="bold" />
                        <span>Hiển thị đầy đủ <strong>SĐT &amp; Email liên hệ</strong> của ứng viên nộp hồ sơ</span>
                      </li>
                      <li>
                        <Check size={14} weight="bold" />
                        <span>Kích hoạt chiến dịch <strong>Quảng cáo tuyển dụng</strong> &amp; gắn huy hiệu xác thực</span>
                      </li>
                    </ul>
                  </div>

                  <div className="st-ws-verify-box">
                    <label className="st-ws-verify-label" htmlFor="ws-domain-email">
                      Email tên miền công ty của bạn
                    </label>
                    <div className="st-ws-verify-input-row">
                      <span className="st-ws-verify-input-icon" aria-hidden="true">
                        <EnvelopeSimple size={17} />
                      </span>
                      <input
                        id="ws-domain-email"
                        type="email"
                        placeholder={overview.company.businessEmail || "hr@tencongty.vn"}
                        value={verifyEmail}
                        onChange={(e) => setVerifyEmail(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="st-btn st-btn-primary"
                      style={{ width: "100%", padding: "10px 16px" }}
                      disabled={busy}
                      onClick={() => void requestDomainOtp()}
                    >
                      {busy ? "Đang gửi mã OTP…" : "Gửi mã xác thực 6 số"}
                    </button>

                    {otpSentInfo && (
                      <div className="st-ws-verify-otp-wrap">
                        <small style={{ color: "var(--st-emerald)", fontWeight: 700, lineHeight: 1.4 }}>
                          {otpSentInfo}
                        </small>
                        <form onSubmit={confirmDomainOtp} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <input
                            className="st-mono"
                            aria-label="Nhập mã OTP 6 chữ số"
                            style={{
                              flex: "1 1 auto",
                              padding: "9px 12px",
                              borderRadius: 10,
                              border: "1.5px solid var(--st-emerald)",
                              background: "var(--st-card)",
                              color: "var(--st-ink)",
                              textAlign: "center",
                              fontSize: 16,
                              letterSpacing: "0.24em",
                              fontWeight: 700,
                            }}
                            maxLength={6}
                            placeholder="000000"
                            value={verifyOtp}
                            onChange={(e) => setVerifyOtp(e.target.value.replace(/\D/g, ""))}
                          />
                          <button
                            type="submit"
                            className="st-btn st-btn-primary"
                            style={{ flexShrink: 0, padding: "10px 16px" }}
                            disabled={busy || verifyOtp.length !== 6}
                          >
                            Xác thực ngay
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </section>
              )}

            {overview.overdueSlaTotal > 0 && (
              <div className="sla-warning-banner" role="alert" style={{ marginBottom: 16 }}>
                <WarningCircle size={20} weight="fill" /> Có{" "}
                <strong>{overview.overdueSlaTotal} hồ sơ ứng viên</strong> đã quá
                hạn cam kết phản hồi 48 giờ (SLA)! Trưởng phòng HR cần kiểm tra
                và điều phối ngay.
              </div>
            )}

            {/* 2-Column Enterprise Shell: Vertical Left Sidebar + Main Workspace Content */}
            <div className="st-ws-shell">
              <aside className="st-ws-sidebar" aria-label="Danh mục quản trị doanh nghiệp">
                <div className="st-ws-sidebar-group-title">Quản trị tuyển dụng</div>
                <nav className="st-ws-nav">
                  <button
                    type="button"
                    className={`st-ws-nav-item ${tab === "cvs" ? "is-active" : ""}`}
                    aria-current={tab === "cvs" ? "page" : undefined}
                    onClick={() => setTab("cvs")}
                  >
                    <FileText size={18} weight={tab === "cvs" ? "fill" : "regular"} />
                    <span>Các CV đã nộp</span>
                  </button>
                  <button
                    type="button"
                    className={`st-ws-nav-item ${tab === "hr" ? "is-active" : ""}`}
                    aria-current={tab === "hr" ? "page" : undefined}
                    onClick={() => setTab("hr")}
                  >
                    <ChartBar size={18} weight={tab === "hr" ? "fill" : "regular"} />
                    <span>Tiến độ HR &amp; Sàng lọc AI</span>
                  </button>
                  <button
                    type="button"
                    className={`st-ws-nav-item ${tab === "team" ? "is-active" : ""}`}
                    aria-current={tab === "team" ? "page" : undefined}
                    onClick={() => setTab("team")}
                  >
                    <UsersThree size={18} weight={tab === "team" ? "fill" : "regular"} />
                    <span>Đội ngũ &amp; Phân quyền</span>
                    {overview.members.length > 0 && (
                      <em className="st-ws-nav-count st-tabular">
                        {formatDotNumber(overview.members.length)}
                      </em>
                    )}
                  </button>
                  <button
                    type="button"
                    className={`st-ws-nav-item ${tab === "ads" ? "is-active" : ""}`}
                    aria-current={tab === "ads" ? "page" : undefined}
                    onClick={() => setTab("ads")}
                  >
                    <Megaphone size={18} weight={tab === "ads" ? "fill" : "regular"} />
                    <span>Quảng cáo &amp; Ví</span>
                  </button>
                  <button
                    type="button"
                    className={`st-ws-nav-item ${tab === "lms" ? "is-active" : ""}`}
                    aria-current={tab === "lms" ? "page" : undefined}
                    onClick={() => setTab("lms")}
                  >
                    <GraduationCap size={18} weight={tab === "lms" ? "fill" : "regular"} />
                    <span>Hội nhập &amp; Đào tạo</span>
                    {overview.onboardings.length > 0 && (
                      <em className="st-ws-nav-count st-tabular">
                        {formatDotNumber(overview.onboardings.length)}
                      </em>
                    )}
                  </button>
                </nav>
              </aside>

              <div className="st-ws-main">
                {tab === "cvs" && (
                  <WorkspaceSubmittedCvsTab
                    companyId={selectedId}
                    overview={overview}
                    jobs={jobs}
                    onReloadWorkspace={reloadCurrent}
                    onNotice={(msg) => setNotice(msg)}
                    onError={(err) => setError(err)}
                  />
                )}

                {tab === "hr" && (
                  <WorkspaceHrTab
                    selectedId={selectedId}
                    overview={overview}
                    jobs={jobs}
                    selectedJobId={selectedJobId}
                    setSelectedJobId={setSelectedJobId}
                    initialShowKit={initialShowKit}
                    initialAutoKitJobId={autoKitJobId}
                    onClearAutoKit={() => setAutoKitJobId("")}
                    onReloadWorkspace={reloadCurrent}
                    onNotice={(msg) => setNotice(msg)}
                    onError={(err) => setError(err)}
                  />
                )}

                {tab === "team" && (
                  <WorkspaceTeamTab
                    selectedId={selectedId}
                    overview={overview}
                    setEditingMember={setEditingMember}
                    onReloadWorkspace={reloadCurrent}
                    onNotice={(msg) => setNotice(msg)}
                    onError={(err) => setError(err)}
                  />
                )}

                {tab === "ads" && (
                  <WorkspaceAdsTab
                    selectedId={selectedId}
                    overview={overview}
                    jobs={jobs}
                    onReloadWorkspace={reloadCurrent}
                    onNotice={(msg) => setNotice(msg)}
                    onError={(err) => setError(err)}
                  />
                )}

                {tab === "lms" && (
                  <WorkspaceLmsTab
                    selectedId={selectedId}
                    overview={overview}
                    internalDocs={internalDocs}
                    onReloadWorkspace={reloadCurrent}
                    onNotice={(msg) => setNotice(msg)}
                    onError={(err) => setError(err)}
                  />
                )}
              </div>
            </div>
          </>
        )
      )}

      {editingMember && selectedId && (
        <OrgMemberRbacModal
          companyId={selectedId}
          member={editingMember}
          permissions={orgPermsCatalog}
          presets={orgPresetsCatalog}
          onClose={() => setEditingMember(null)}
          onSaved={async (msg) => {
            setEditingMember(null);
            setNotice(msg);
            await loadWorkspace(selectedId);
          }}
        />
      )}
    </div>
  );
}
