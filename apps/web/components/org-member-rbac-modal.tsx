"use client";

import { useState } from "react";
import { CheckCircle, ShieldCheck, X } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

export type OrgPermSpec = {
  code: string;
  label: string;
  description: string;
  group: string;
};

export type OrgRolePresetSpec = {
  role: string;
  label: string;
  description: string;
  permissions: string[];
};

export type OrgMemberTarget = {
  userId: string;
  email: string;
  username?: string | null;
  fullName?: string | null;
  role: string;
  department?: string | null;
  permissions: string[];
};

const GROUPS = [
  { key: "GOVERNANCE", title: "Tổ chức & Nhân sự" },
  { key: "RECRUITING", title: "Tuyển dụng & Phỏng vấn" },
  { key: "GROWTH", title: "Quảng cáo & Tài chính" },
  { key: "LEARNING", title: "Hội nhập & Đào tạo nội bộ" },
];

export function OrgMemberRbacModal({
  companyId,
  member,
  permissions,
  presets,
  onClose,
  onSaved,
}: {
  companyId: string;
  member: OrgMemberTarget;
  permissions: OrgPermSpec[];
  presets: OrgRolePresetSpec[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [role, setRole] = useState(member.role);
  const [department, setDepartment] = useState(member.department || "");
  const [selected, setSelected] = useState<string[]>(member.permissions || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function applyRolePreset(preset: OrgRolePresetSpec) {
    setRole(preset.role);
    setSelected([...preset.permissions]);
  }

  function togglePerm(code: string) {
    setSelected((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      await accountRequest(
        `workspace/companies/${companyId}/members/${member.userId}`,
        "PATCH",
        {
          role,
          department: department.trim() || null,
          permissions: selected,
        },
      );
      onSaved(
        `Đã cập nhật phân quyền tổ chức cho ${member.fullName || member.email} (${selected.length}/10 quyền).`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể cập nhật phân quyền thành viên.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="adm-rbac-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Phân quyền tổ chức cho ${member.fullName || member.email}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="adm-rbac-modal">
        <header className="adm-rbac-head">
          <div>
            <h3>
              <ShieldCheck size={19} weight="duotone" /> Phân quyền nội bộ Tổ chức (10 phạm vi)
            </h3>
            <p>
              <strong>{member.fullName || member.email}</strong>
              {member.username ? ` (@${member.username})` : ""} · {member.email}
            </p>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            aria-label="Đóng hộp thoại phân quyền tổ chức"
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

          <section className="adm-rbac-section">
            <div className="adm-rbac-sec-head">
              <strong>Vai trò mẫu trong Tổ chức (Áp dụng 1 chạm)</strong>
              <span>Chọn mẫu rồi tùy chỉnh từng quyền chi tiết bên dưới</span>
            </div>
            <div className="adm-rbac-presets">
              {presets
                .filter((p) => p.role !== "OWNER")
                .map((preset) => (
                  <button
                    key={preset.role}
                    type="button"
                    className={`adm-rbac-preset-card ${role === preset.role ? "is-active" : ""}`}
                    onClick={() => applyRolePreset(preset)}
                  >
                    <div className="adm-rbac-preset-top">
                      <strong>{preset.label}</strong>
                      <span className="mono">{preset.permissions.length} quyền</span>
                    </div>
                    <span>{preset.description}</span>
                  </button>
                ))}
            </div>
          </section>

          <section className="adm-rbac-section">
            <div className="adm-rbac-meta-grid">
              <label>
                <span>Phòng ban / Bộ phận</span>
                <input
                  type="text"
                  maxLength={120}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="VD: Phòng Nhân sự, Khối Kỹ thuật…"
                />
              </label>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => setSelected(permissions.map((p) => p.code))}
                >
                  Chọn tất cả
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => setSelected([])}
                >
                  Bỏ chọn hết
                </button>
              </div>
            </div>
          </section>

          <section className="adm-rbac-section">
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
                        return (
                          <label
                            key={perm.code}
                            className={`adm-rbac-perm-item ${checked ? "is-checked" : ""}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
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
            Đang cấp {selected.length} / {permissions.length} quyền trong tổ chức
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
              onClick={() => void save()}
            >
              {saving ? "Đang lưu…" : "Lưu phân quyền tổ chức"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
