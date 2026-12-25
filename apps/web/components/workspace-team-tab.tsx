"use client";
import { useState, type FormEvent } from "react";
import { Key, Trash, UserMinus } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import type { OrgMemberTarget } from "./org-member-rbac-modal";
import { UserStarBadge } from "./user-star-badge";
import { ROLE_LABELS, type WorkspaceOverview } from "./workspace-types";

export function WorkspaceTeamTab({
  selectedId,
  overview,
  setEditingMember,
  onReloadWorkspace,
  onNotice,
  onError,
}: {
  selectedId: string;
  overview: WorkspaceOverview;
  setEditingMember: (m: OrgMemberTarget | null) => void;
  onReloadWorkspace: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [inviteId, setInviteId] = useState("");
  const [inviteRole, setInviteRole] = useState("RECRUITER");
  const [inviteDept, setInviteDept] = useState("Phòng Nhân sự (TA)");
  const [inviteFilter, setInviteFilter] = useState<"PENDING" | "HISTORY">("PENDING");

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !inviteId.trim()) return;
    setBusy(true);
    onError("");
    onNotice("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/invitations`,
        "POST",
        {
          identifier: inviteId.trim(),
          role: inviteRole,
          department: inviteDept.trim(),
        },
      );
      setInviteId("");
      onNotice("Đã gửi lời mời tham gia đội ngũ công ty.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể gửi lời mời.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvitation(invitationId: string) {
    if (!selectedId) return;
    setBusy(true);
    onError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/invitations/${invitationId}`,
        "DELETE",
      );
      onNotice("Đã thu hồi lời mời.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể thu hồi lời mời.");
    } finally {
      setBusy(false);
    }
  }

  async function removeCompanyMember(memberId: string, displayName: string) {
    if (!selectedId) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Xác nhận gỡ ${displayName} khỏi không gian tổ chức?`)
    ) {
      return;
    }
    setBusy(true);
    onError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/members/${memberId}`,
        "DELETE",
      );
      onNotice(`Đã gỡ ${displayName} khỏi đội ngũ tổ chức.`);
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể gỡ nhân sự.");
    } finally {
      setBusy(false);
    }
  }

  return (
              <div className="adm-stack">
                <div className="admin-grid-two">
                  <section className="panel">
                    <h2>Mời thành viên vào Tổ chức</h2>
                    <form className="account-form" onSubmit={sendInvite}>
                      <label>
                        Email hoặc tên người dùng (@handle)
                        <input
                          required
                          value={inviteId}
                          onChange={(e) => setInviteId(e.target.value)}
                          placeholder="email@congty.vn hoặc @tennguoidung"
                        />
                      </label>
                      <label>
                        Vai trò trong tổ chức
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value)}
                        >
                          <option value="HR_MANAGER">
                            Trưởng phòng Nhân sự (HR Manager · 6 quyền)
                          </option>
                          <option value="RECRUITER">
                            Chuyên viên Tuyển dụng (TA/HR · 4 quyền)
                          </option>
                          <option value="INTERVIEWER">
                            Hội đồng Phỏng vấn (Hiring Manager · 2 quyền)
                          </option>
                          <option value="TRAINER">
                            Phụ trách Đào tạo & Hội nhập (L&D · 2 quyền)
                          </option>
                          <option value="ADMIN">
                            Quản trị viên Tổ chức (10 quyền)
                          </option>
                        </select>
                      </label>
                      <label>
                        Phòng ban / Bộ phận
                        <input
                          value={inviteDept}
                          onChange={(e) => setInviteDept(e.target.value)}
                          placeholder="VD: Khối Kỹ thuật / Phòng Tuyển dụng"
                        />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busy}>
                        Gửi lời mời tham gia
                      </button>
                    </form>
                  </section>

                  {/* Sent Invitations Management (Pending + History + Revoke) */}
                  <section className="panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                      <h2 style={{ margin: 0 }}>
                        Lời mời đã gửi ({overview.invitations.length})
                      </h2>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className={`adm-pill-tab ${inviteFilter === "PENDING" ? "active" : ""}`}
                          onClick={() => setInviteFilter("PENDING")}
                        >
                          Đang chờ ({overview.invitations.filter((i) => i.status === "PENDING").length})
                        </button>
                        <button
                          type="button"
                          className={`adm-pill-tab ${inviteFilter === "HISTORY" ? "active" : ""}`}
                          onClick={() => setInviteFilter("HISTORY")}
                        >
                          Lịch sử ({overview.invitations.filter((i) => i.status !== "PENDING").length})
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const shown = overview.invitations.filter((i) =>
                        inviteFilter === "PENDING"
                          ? i.status === "PENDING"
                          : i.status !== "PENDING",
                      );
                      if (!shown.length) {
                        return (
                          <p style={{ color: "var(--muted)", fontSize: 13.5 }}>
                            {inviteFilter === "PENDING"
                              ? "Hiện không có lời mời nào đang chờ xác nhận."
                              : "Chưa có lịch sử lời mời đã xử lý hoặc đã thu hồi."}
                          </p>
                        );
                      }
                      return (
                        <div className="admin-table-list">
                          {shown.map((inv) => (
                            <article key={inv.id} className="admin-item-row">
                              <div>
                                <strong>
                                  {inv.inviteeFullName || inv.inviteeEmail}{" "}
                                  {inv.inviteeUsername && (
                                    <span className="inline-handle">@{inv.inviteeUsername}</span>
                                  )}
                                </strong>
                                <p>
                                  {ROLE_LABELS[inv.role] || inv.role}
                                  {inv.department ? ` · ${inv.department}` : ""} ·{" "}
                                  <span
                                    className={`adm-status ${
                                      inv.status === "PENDING"
                                        ? "adm-status-warn"
                                        : inv.status === "ACCEPTED"
                                          ? "adm-status-ok"
                                          : "adm-status-neutral"
                                    }`}
                                  >
                                    {inv.status === "PENDING"
                                      ? "Đang chờ"
                                      : inv.status === "ACCEPTED"
                                        ? "Đã tham gia"
                                        : inv.status === "REVOKED"
                                          ? "Đã thu hồi"
                                          : "Từ chối"}
                                  </span>
                                </p>
                              </div>
                              {inv.status === "PENDING" && (
                                <div className="admin-row-actions">
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-danger-outline"
                                    disabled={busy}
                                    onClick={() => void revokeInvitation(inv.id)}
                                  >
                                    Thu hồi lời mời
                                  </button>
                                </div>
                              )}
                            </article>
                          ))}
                        </div>
                      );
                    })()}
                  </section>
                </div>

                {/* Current Organization Members with Granular 10-Permission Modal & Remove Action */}
                <section className="panel">
                  <h2>Đội ngũ Hiện tại & Phân quyền Tổ chức ({overview.members.length})</h2>
                  <div className="admin-table-list">
                    {overview.members.map((m) => {
                      const canManageTeam = (overview.myPermissions || []).includes("ORG_TEAM_MANAGE");
                      const isOwner = m.role === "OWNER";
                      const isSelf = m.userId === overview.myUserId;
                      return (
                        <article key={m.userId} className="admin-item-row">
                          <div>
                            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {m.fullName || m.email}
                              <UserStarBadge
                                starTier={m.starTier}
                                isVerified={Boolean(m.isVerified)}
                                size={13}
                              />
                              {m.username && (
                                <span className="inline-handle">@{m.username}</span>
                              )}
                            </strong>
                            <p>
                              {ROLE_LABELS[m.role] || m.role}
                              {m.department ? ` · ${m.department}` : ""}
                              {" · "}
                              <span className="mono">
                                {Array.isArray(m.permissions) ? m.permissions.length : 10}/10 quyền
                              </span>
                            </p>
                          </div>
                          {canManageTeam && !isOwner && (
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="adm-btn adm-btn-ghost"
                                disabled={busy}
                                onClick={() =>
                                  setEditingMember({
                                    userId: m.userId,
                                    email: m.email,
                                    username: m.username,
                                    fullName: m.fullName,
                                    role: m.role,
                                    department: m.department,
                                    permissions: Array.isArray(m.permissions) ? m.permissions : [],
                                  })
                                }
                              >
                                <Key size={14} /> Phân quyền
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger-outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void removeCompanyMember(
                                      m.userId,
                                      m.fullName || m.email,
                                    )
                                  }
                                >
                                  <UserMinus size={14} /> Gỡ khỏi DN
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              </div>
  );
}
