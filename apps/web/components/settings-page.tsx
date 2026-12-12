"use client";
import Link from "next/link";
import { AppearanceSettings } from "./appearance-settings";
import { ChangePassword } from "./change-password";
import { SignOutButton } from "./sign-out-button";
import { useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
type Profile = {
  fullName?: string;
  headline?: string;
  about?: string;
  location?: string;
};
type Privacy = {
  profileVisibility: "PUBLIC" | "CONNECTIONS" | "PRIVATE";
  allowMessages: "EVERYONE" | "CONNECTIONS" | "NOBODY";
  showActivity: boolean;
  showConnections: boolean;
};
const defaults: Privacy = {
  profileVisibility: "PUBLIC",
  allowMessages: "EVERYONE",
  showActivity: true,
  showConnections: true,
};
export function SettingsPage({ section = "account" }: { section?: string }) {
  const [profile, setProfile] = useState<Profile>({}),
    [privacy, setPrivacy] = useState(defaults),
    [email, setEmail] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [theme, setTheme] = useState("light");
  useEffect(() => {
    try {
      setTheme(localStorage.getItem("talentflow:theme") || "light");
    } catch {}
  }, []);
  useEffect(() => {
    void Promise.all([
      accountRequest("users/me/profile"),
      accountRequest("privacy/settings"),
      accountRequest("auth/me"),
    ])
      .then(([p, v, u]) => {
        setProfile(p.profile || {});
        setPrivacy({ ...defaults, ...v });
        setEmail(u.email || "");
      })
      .catch((cause) =>
        setError(
          cause instanceof Error ? cause.message : "Không thể tải cài đặt.",
        ),
      );
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (section === "profile")
        await accountRequest("users/me/profile", "PATCH", profile);
      else if (section === "privacy")
        await accountRequest("privacy/settings", "PATCH", privacy);
      setMessage("Đã lưu cài đặt.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể lưu cài đặt.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-page">
      <p className="eyebrow">TÀI KHOẢN LIFE</p>
      <h1>Cài đặt</h1>
      <nav className="settings-tabs" aria-label="Cài đặt">
        <Link
          href="/settings/account"
          aria-current={section === "account" ? "page" : undefined}
        >
          Tài khoản
        </Link>
        <Link
          href="/settings/profile"
          aria-current={section === "profile" ? "page" : undefined}
        >
          Hồ sơ
        </Link>
        <Link
          href="/settings/privacy"
          aria-current={section === "privacy" ? "page" : undefined}
        >
          Quyền riêng tư
        </Link>
        <Link
          href="/settings/appearance"
          aria-current={section === "appearance" ? "page" : undefined}
        >
          Giao diện
        </Link>
        <Link
          href="/settings/notifications"
          aria-current={section === "notifications" ? "page" : undefined}
        >
          Thông báo
        </Link>
        <Link
          href="/settings/security"
          aria-current={section === "security" ? "page" : undefined}
        >
          Bảo mật
        </Link>
      </nav>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {section === "appearance" ? (
        <AppearanceSettings />
      ) : section === "profile" ? (
        <form className="account-form" onSubmit={save}>
          <h2>Thông tin cá nhân</h2>
          <label>Họ và tên<input value={profile.fullName || ""} onChange={event => setProfile({ ...profile, fullName: event.target.value })} maxLength={120} /></label>
          <label>Giới thiệu ngắn<input value={profile.headline || ""} onChange={event => setProfile({ ...profile, headline: event.target.value })} /></label>
          <label>Địa điểm<input value={profile.location || ""} onChange={event => setProfile({ ...profile, location: event.target.value })} /></label>
          <label>Tiểu sử<textarea value={profile.about || ""} onChange={event => setProfile({ ...profile, about: event.target.value })} rows={5} /></label>
          <button disabled={busy}>Lưu hồ sơ</button>
        </form>
      ) : section === "privacy" ? (
        <form className="account-form" onSubmit={save}>
          <h2>Quyền riêng tư</h2>
          <label>Ai có thể xem hồ sơ<select value={privacy.profileVisibility} onChange={event => setPrivacy({ ...privacy, profileVisibility: event.target.value as Privacy["profileVisibility"] })}><option value="PUBLIC">Mọi người</option><option value="CONNECTIONS">Kết nối</option><option value="PRIVATE">Chỉ mình tôi</option></select></label>
          <label>Ai có thể nhắn tin<select value={privacy.allowMessages} onChange={event => setPrivacy({ ...privacy, allowMessages: event.target.value as Privacy["allowMessages"] })}><option value="EVERYONE">Mọi người</option><option value="CONNECTIONS">Kết nối</option><option value="NOBODY">Không ai</option></select></label>
          <button disabled={busy}>Lưu quyền riêng tư</button>
        </form>
      ) : section === "notifications" ? (
        <div className="panel settings-panel">
          <h2>Thông báo</h2>
          <p>Quản lý thông báo việc làm và tin nhắn tại trang thông báo.</p>
          <Link className="button" href="/notifications">
            Mở thông báo
          </Link>
          <p>
            Để nhận tin mới theo tiêu chí của bạn, hãy tạo thông báo việc làm
            trong trang tìm việc.
          </p>
        </div>
      ) : section === "security" ? (
        <div className="panel settings-panel settings-security">
          <h2>Bảo mật tài khoản</h2>
          <p>Địa chỉ email: {email || "—"}</p>
          <ChangePassword />
          <div className="settings-security-actions">
            <Link href="/auth/forgot-password">Quên mật khẩu? Đặt lại qua email</Link>
            <SignOutButton className="settings-signout" />
          </div>
        </div>
      ) : (
        <div className="panel settings-panel">
          <h2>Tài khoản</h2>
          <p>Email đăng nhập: {email || "—"}</p>
          <p>
            Quản lý thông tin hồ sơ, quyền riêng tư và bảo mật từ các mục phía
            trên.
          </p>
        </div>
      )}
    </section>
  );
}
