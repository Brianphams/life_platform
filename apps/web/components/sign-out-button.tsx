"use client";
import { useState } from "react";
import { SignOut } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

export function SignOutButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await accountRequest("auth/logout", "POST");
      window.location.replace("/auth/sign-in");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể đăng xuất. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  return <>
    <button type="button" className={className} onClick={signOut} disabled={busy}>
      <SignOut size={20} aria-hidden="true" />
      <span>{busy ? "Đang đăng xuất…" : "Đăng xuất"}</span>
    </button>
    {error && <p className="signout-error" role="alert">{error}</p>}
  </>;
}
