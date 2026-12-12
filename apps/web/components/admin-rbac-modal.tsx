"use client";

import { useMemo, useState } from "react";
import { CheckCircle, ShieldCheck, X } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

export type RbacPermissionSpec = {
  code: string;
  label: string;
  description: string;
  group: "CORE" | "TRUST_CONTENT" | "AI_BUSINESS";
  groupLabel: string;
};

export type RbacRolePreset = {
  id: string;
  label: string;
  description: string;
  baseRole: string;
  roleLabel: string;
  permissions: string[];
};

export type RbacTargetUser = {
  id: string;
  email: string;
  username?: string | null;
  fullName?: string | null;
  role: string;
  roleLabel?: string | null;
  adminPermissions?: string[];
  isSuperAdmin?: boolean;
};

type Props = {
  user: RbacTargetUser;
  permissions: RbacPermissionSpec[];
  presets: RbacRolePreset[];
  myPermissions: string[];
  actorIsSuperAdmin: boolean;
  actorUserId: string;
  onSaved: (message: string) => void;
  onClose: () => void;
};

const GROUPS: Array<{ key: RbacPermissionSpec["group"]; title: string }> = [
  { key: "CORE", title: "Điều hành & Tài khoản" },
  { key: "TRUST_CONTENT", title: "Kiểm duyệt & Nội dung" },
  { key: "AI_BUSINESS", title: "AI, Edu & Thương mại" },
];

export function AdminRbacModal({
  user,
  permissions,
  presets,
  myPermissions,
  actorIsSuperAdmin,
  actorUserId,
  onSaved,
  onClose,
}: Props) {
  const [role, setRole] = useState<string>(user.role || "USER");
  const [roleLabel, setRoleLabel] = useState<string>(user.roleLabel || "");
  const [selected, setSelected] = useState<string[]>(
    Array.isArray(user.adminPermissions) ? [...user.adminPermissions] : [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isSelf = user.id === actorUserId;

  const activePresetId = useMemo(() => {
    const sortedSel = [...selected].sort().join(",");
    const match = presets.find((p) => {
      const sortedPreset = [...p.permissions].sort().join(",");
      return sortedPreset === sortedSel && (p.baseRole === role || p.id !== "SUPER_ADMIN");
    });
    return match?.id || "";
  }, [presets, role, selected]);

  function applyPreset(preset: RbacRolePreset) {
    setError("");
    if (preset.id === "SUPER_ADMIN" && !actorIsSuperAdmin) {
      setError("Chỉ Quản trị viên toàn quyền mới có thể cấp nhóm Toàn quyền hệ thống.");
      return;
    }
    const allowedPerms = actorIsSuperAdmin
      ? [...preset.permissions]
      : preset.permissions.filter((p) => myPermissions.includes(p));
    setRole(preset.baseRole);
    setRoleLabel(preset.roleLabel);
    setSelected(allowedPerms);
  }

  function togglePerm(code: string) {
    setError("");
    if (isSelf && code === "ROLE_GRANT" && selected.includes("ROLE_GRANT")) {
      setError("Bạn không thể tự bỏ quyền Phân quyền quản trị của chính mình.");
      return;
    }
    if (!actorIsSuperAdmin && !myPermissions.includes(code)) {
      return;
    }
    setSelected((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    try {
      await accountRequest(`admin/users/${user.id}/permissions`, "PUT", {
        role,
        roleLabel: roleLabel.trim(),
        permissions: selected,
      });
      onSaved(
        `Đã cập nhật phân quyền cho ${user.fullName || user.username || user.email} (${selected.length} quyền quản trị).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật phân quyền.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="adm-rbac-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Phân quyền cho ${user.fullName || user.email}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="adm-rbac-modal">
        <header className="adm-rbac-head">
          <div>
            <h3>
              <ShieldCheck size={19} weight="duotone" /> Phân quyền quản trị
            </h3>
            <p>
              <strong>{user.fullName || "Thành viên"}</strong>
              {user.username ? ` (@${user.username})` : ""} · {user.email}
            </p>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            aria-label="Đóng hộp thoại phân quyền"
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

          {/* 1. Quick Role Presets */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-sec-head">
              <strong>Nhóm quyền mẫu (Áp dụng 1 chạm)</strong>
              <span>Chọn nhanh cấu hình chuẩn rồi tùy chỉnh chi tiết bên dưới</span>
            </div>
            <div className="adm-rbac-presets">
              {presets.map((preset) => {
                const disabled = preset.id === "SUPER_ADMIN" && !actorIsSuperAdmin;
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    className={`adm-rbac-preset-card ${isActive ? "is-active" : ""}`}
                    onClick={() => applyPreset(preset)}
                  >
                    <div className="adm-rbac-preset-top">
                      <strong>{preset.label}</strong>
                      <span className="mono">{preset.permissions.length} quyền</span>
                    </div>
                    <span>{preset.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Base Role & Custom Title */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-meta-grid">
              <label>
                <span>Vai trò tài khoản cơ bản</span>
                <select
                  value={role}
                  disabled={!actorIsSuperAdmin && user.role === "ADMIN"}
                  onChange={(e) => {
                    const next = e.target.value;
                    setRole(next);
                    if (next === "ADMIN" && selected.length === 0) {
                      setSelected(permissions.map((p) => p.code));
                    }
                  }}
                >
                  <option value="USER">Thành viên (USER)</option>
                  <option value="CANDIDATE">Ứng viên (CANDIDATE)</option>
                  <option value="RECRUITER">Nhà tuyển dụng (RECRUITER)</option>
                  {actorIsSuperAdmin && <option value="ADMIN">Quản trị viên (ADMIN)</option>}
                </select>
              </label>
              <label>
                <span>Chức danh quản trị hiển thị (tùy chọn)</span>
                <input
                  type="text"
                  maxLength={80}
                  value={roleLabel}
                  onChange={(e) => setRoleLabel(e.target.value)}
                  placeholder="VD: Kiểm duyệt viên cộng đồng, Quản trị Edu & AI…"
                />
              </label>
            </div>
          </section>

          {/* 3. Granular 10-Scope Permission Matrix */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-sec-head">
              <strong>Ma trận quyền chi tiết ({selected.length} / {permissions.length} quyền)</strong>
              <div style={{ display: "flex", gap: 6 }}>
                {actorIsSuperAdmin && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setSelected(permissions.map((p) => p.code))}
                  >
                    Chọn tất cả
                  </button>
                )}
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => {
                    if (isSelf) {
                      setError("Không thể xóa trắng toàn bộ quyền của chính bạn.");
                      return;
                    }
                    setSelected([]);
                    if (role === "ADMIN") setRole("USER");
                  }}
                >
                  Bỏ chọn hết
                </button>
              </div>
            </div>

            <div className="adm-rbac-groups">
              {GROUPS.map((grp) => {
                const items = permissions.filter((p) => p.group === grp.key);
                if (!items.length) return null;
                return (
                  <div key={grp.key} className="adm-rbac-group">
                    <h4>{grp.title}</h4>
                    <div className="adm-rbac-perm-grid">
                      {items.map((perm) => {
                        const checked = selected.includes(perm.code);
                        const locked =
                          (!actorIsSuperAdmin && !myPermissions.includes(perm.code)) ||
                          (isSelf && perm.code === "ROLE_GRANT");
                        return (
                          <label
                            key={perm.code}
                            className={`adm-rbac-perm-item ${checked ? "is-checked" : ""} ${
                              locked ? "is-locked" : ""
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => togglePerm(perm.code)}
                            />
                            <div>
                              <strong>{perm.label}</strong>
                              <span>{perm.description}</span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="adm-rbac-foot">
          <span className="adm-rbac-foot-summary">
            <CheckCircle size={15} weight="fill" style={{ color: "var(--accent)" }} />{" "}
            {selected.length > 0
              ? `Được truy cập cổng /admin với ${selected.length} quyền đã chọn`
              : "Không có quyền truy cập cổng /admin (thành viên thường)"}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="adm-btn adm-btn-ghost"
              onClick={onClose}
              disabled={saving}
            >
              Hủy
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? "Đang lưu…" : "Lưu phân quyền"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
