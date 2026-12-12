"use client";

import { useState } from "react";
import { Buildings, CheckCircle, PencilSimple, SealCheck, X } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { UserStarBadge, UserVerifiedBadge } from "./user-star-badge";

export type EditableAdminUser = {
  id: string;
  email: string;
  username?: string | null;
  fullName?: string | null;
  headline?: string | null;
  role: string;
  roleLabel?: string | null;
  verificationStatus?: string;
  isVerified?: boolean;
  starTier?: string;
  starTierMode?: string;
  canCreateCompany?: boolean;
  cvCount?: number;
  interviewCount?: number;
};

export function AdminUserEditModal({
  user,
  onClose,
  onSaved,
}: {
  user: EditableAdminUser;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [headline, setHeadline] = useState(user.headline || "");
  const [roleLabel, setRoleLabel] = useState(user.roleLabel || "");
  const [verificationStatus, setVerificationStatus] = useState<string>(
    user.verificationStatus || (user.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
  );
  const [starTierMode, setStarTierMode] = useState<string>(
    user.starTierMode || "AUTO",
  );
  const [starTier, setStarTier] = useState<string>(
    user.starTier || (user.isVerified ? "GOLD" : "NONE"),
  );
  const [canCreateCompany, setCanCreateCompany] = useState<boolean>(
    Boolean(user.canCreateCompany),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave() {
    setSaving(true);
    setError("");
    try {
      await accountRequest(`admin/users/${user.id}/profile-meta`, "PATCH", {
        headline,
        roleLabel,
        verificationStatus,
        starTierMode,
        starTier,
        canCreateCompany,
      });
      onSaved(
        `Đã cập nhật chức danh, xác minh & tích xanh cho ${user.fullName || user.email}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể cập nhật hồ sơ thành viên.",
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
      aria-label={`Sửa thông tin & xác minh cho ${user.fullName || user.email}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="adm-rbac-modal" style={{ maxWidth: 680 }}>
        <header className="adm-rbac-head">
          <div>
            <h3>
              <PencilSimple size={18} weight="duotone" /> Sửa chức danh, Xác minh & Tích xanh
            </h3>
            <p>
              <strong>{user.fullName || "Thành viên"}</strong>
              {user.username ? ` (@${user.username})` : ""} · {user.email}
              {" · "}
              <span className="mono">
                {formatDotNumber(user.cvCount ?? 0)} CV · {formatDotNumber(user.interviewCount ?? 0)} phỏng vấn
              </span>
            </p>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            aria-label="Đóng hộp thoại sửa"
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

          {/* 1. Titles */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-meta-grid">
              <label>
                <span>Chức danh nghề nghiệp trên hồ sơ (Headline)</span>
                <input
                  type="text"
                  maxLength={180}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="VD: Senior Backend Engineer · Kiến trúc hệ thống"
                />
              </label>
              <label>
                <span>Chức danh quản trị / danh hiệu hiển thị</span>
                <input
                  type="text"
                  maxLength={80}
                  value={roleLabel}
                  onChange={(e) => setRoleLabel(e.target.value)}
                  placeholder="VD: Kiểm duyệt viên, Đối tác tuyển dụng…"
                />
              </label>
            </div>
          </section>

          {/* 2. Verification Status — Loại 2: Tích đã Verified (cạnh vị trí / địa chỉ) */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-sec-head">
              <strong>Tích đã Verified (Hiển thị cạnh vị trí / địa chỉ trên hồ sơ)</strong>
              <UserVerifiedBadge
                verificationStatus={verificationStatus}
                showEmailBadge
                compact
              />
            </div>
            <div className="adm-ver-grid">
              {[
                {
                  code: "UNVERIFIED",
                  title: "Chưa xác minh",
                  desc: "Tài khoản chưa xác thực email hoặc đã thu hồi xác minh.",
                },
                {
                  code: "EMAIL_VERIFIED",
                  title: "Xác minh Email",
                  desc: "Đã xác thực địa chỉ email, chưa bật tích Đã xác minh.",
                },
                {
                  code: "FULL_VERIFIED",
                  title: "Đã xác minh (Verified)",
                  desc: "Hiển thị tích Đã xác minh cạnh phần vị trí (địa chỉ) trên hồ sơ.",
                },
              ].map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`adm-rbac-preset-card ${
                    verificationStatus === opt.code ? "is-active" : ""
                  }`}
                  onClick={() => {
                    setVerificationStatus(opt.code);
                    if (opt.code === "FULL_VERIFIED" && starTier === "NONE" && starTierMode === "AUTO") {
                      setStarTier("GOLD");
                    } else if (opt.code !== "FULL_VERIFIED" && starTierMode === "AUTO") {
                      setStarTier("NONE");
                    }
                  }}
                >
                  <strong>{opt.title}</strong>
                  <span>{opt.desc}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 3. Activity Checkmark Tier — Loại 1: Tích tích cực (cạnh tên) */}
          <section className="adm-rbac-section">
            <div className="adm-rbac-sec-head">
              <strong>Tích tích cực (Hiển thị cạnh tên trên Hồ sơ & Bảng tin)</strong>
              <UserStarBadge
                starTier={starTier}
                verificationStatus={verificationStatus}
                size={18}
              />
            </div>

            <div className="adm-star-mode-row">
              <label className="adm-check-inline">
                <input
                  type="checkbox"
                  checked={starTierMode === "AUTO"}
                  onChange={(e) =>
                    setStarTierMode(e.target.checked ? "AUTO" : "MANUAL")
                  }
                />
                <span>
                  <strong>Tự động thăng hạng theo hoạt động CV & Phỏng vấn</strong>{" "}
                  (bỏ tick để Admin chỉ định riêng Tích tích cực thủ công)
                </span>
              </label>
            </div>

            <div className="adm-star-picker-grid">
              {[
                { code: "NONE", label: "Không tích tích cực", color: "#94a3b8" },
                { code: "GOLD", label: "Tích xanh (Chuẩn)", color: "#1d9bf0" },
                { code: "BLUE", label: "Xanh dương (Tích cực)", color: "#0284c7" },
                { code: "GREEN", label: "Xanh lá (Nổi bật)", color: "#10b981" },
              ].map((st) => (
                <button
                  key={st.code}
                  type="button"
                  className={`adm-star-pick-btn ${starTier === st.code ? "is-active" : ""}`}
                  onClick={() => {
                    setStarTier(st.code);
                    setStarTierMode("MANUAL");
                  }}
                >
                  <SealCheck
                    size={16}
                    weight={st.code === "NONE" ? "regular" : "fill"}
                    style={{ color: st.color }}
                  />
                  <span>{st.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 4. Organization Registration Permission */}
          <section className="adm-rbac-section">
            <label className="adm-check-inline">
              <input
                type="checkbox"
                checked={canCreateCompany}
                onChange={(e) => setCanCreateCompany(e.target.checked)}
              />
              <span>
                <Buildings size={15} style={{ verticalAlign: "-2px" }} />{" "}
                <strong>Cấp quyền đăng ký Doanh nghiệp / Tổ chức duyệt tức thì</strong>{" "}
                (không cần chờ hàng đợi phê duyệt)
              </span>
            </label>
          </section>
        </div>

        <footer className="adm-rbac-foot">
          <span className="adm-rbac-foot-summary">
            <CheckCircle size={15} weight="fill" style={{ color: "var(--accent)" }} />{" "}
            Chế độ tích xanh: {starTierMode === "AUTO" ? "Tự động theo CV/Phỏng vấn" : "Chỉ định tay bởi Admin"}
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
              {saving ? "Đang lưu…" : "Lưu thay đổi"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
