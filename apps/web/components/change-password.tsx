"use client";
import { useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";

export function ChangePassword() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get("currentPassword") || "");
    const newPassword = String(data.get("newPassword") || "");
    if (Array.from(newPassword).length < 8 || Array.from(newPassword).length > 30 || !/\p{Lu}/u.test(newPassword) || !/[\p{P}\p{S}]/u.test(newPassword)) {
      setError("Mật khẩu mới cần 8–30 ký tự, có chữ hoa và ký tự đặc biệt.");
      return;
    }
    setBusy(true); setError("");
    try { await accountRequest("auth/change-password", "POST", { currentPassword, newPassword }); window.location.assign("/auth/sign-in"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Không thể đổi mật khẩu."); setBusy(false); }
  }
  return <form className="account-form change-password-form" onSubmit={submit}>
    <h3>Đổi mật khẩu</h3>
    <label>Mật khẩu hiện tại<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
    <label>Mật khẩu mới<input name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={30} required /><small>8–30 ký tự, có chữ hoa và ký tự đặc biệt.</small></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" disabled={busy}>{busy ? "Đang đổi…" : "Đổi mật khẩu"}</button>
  </form>;
}
