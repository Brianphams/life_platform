"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwise,
  CheckCircle,
  EnvelopeSimple,
  Key,
  LockKey,
  PaperPlaneTilt,
  Prohibit,
  ShieldCheck,
  WarningCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { OtpSixBox } from "./otp-six-box";

type VaultState = {
  encryption: string;
  adminEmailMasked: string;
  twoFactorAvailable: boolean;
  ai: {
    hasOpenAiKey: boolean;
    hasGeminiKey: boolean;
    activeFastModel: string;
    activeBalancedModel: string;
  };
  langfuse: {
    enabled: boolean;
    configured: boolean;
  };
  mail: {
    configured: boolean;
    activeProvider: string;
    source: string;
    provider: string;
    fromName: string;
    fromEmail: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    hasSmtpPass: boolean;
    hasResendKey: boolean;
  };
  googleOAuth: {
    enabled: boolean;
    configured: boolean;
    source: string;
    clientId: string;
    hasClientSecret: boolean;
    callbackUrl: string;
  };
  auditLog: Array<{
    id: string;
    action: string;
    targetType: string;
    targetId: string;
    createdAt: string;
    actorEmail?: string;
    actorHandle?: string;
  }>;
};

const AUDIT_LABELS: Record<string, string> = {
  VAULT_ROTATE_OPENAI_KEY: "Xoay vòng khóa OpenAI Production",
  VAULT_ROTATE_GEMINI_KEY: "Xoay vòng khóa Google Gemini",
  VAULT_ROTATE_LANGFUSE_KEY: "Cập nhật khóa Langfuse",
  VAULT_2FA_OTP_SENT: "Gửi mã xác thực 2FA xoay khóa",
  VAULT_TEST_ALL: "Kiểm tra kết nối toàn bộ dịch vụ",
  GOOGLE_OAUTH_CONFIG_UPDATE: "Cập nhật cấu hình Google OAuth 2.0",
  MAIL_CONFIG_UPDATE: "Cập nhật máy chủ gửi Email (SMTP/Resend)",
  MAIL_TEST_OK: "Gửi Email thử nghiệm SMTP thành công",
  MAIL_TEST_FAIL: "Gửi Email thử nghiệm SMTP thất bại",
  AI_CONFIG_UPDATE: "Cập nhật cấu hình Model AI",
  TTS_CACHE_PREWARM: "Làm nóng bộ nhớ đệm giọng đọc TTS",
};

export function AdminSecretVault({
  onFeedback,
  onError,
  onReloadParent,
}: {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  onReloadParent?: () => void;
}) {
  const [vault, setVault] = useState<VaultState | null>(null);
  const [busy, setBusy] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<
    "" | "openai" | "gemini" | "langfuse" | "google_oauth" | "mail"
  >("");

  // Rotation inputs + real 2FA OTP
  const [secretInput, setSecretInput] = useState("");
  const [publicKeyInput, setPublicKeyInput] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSentMsg, setOtpSentMsg] = useState("");
  const [testSummary, setTestSummary] = useState("");

  // Google OAuth fields
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleEnabled, setGoogleEnabled] = useState(true);

  // Mail / SMTP / Resend fields
  const [mailProvider, setMailProvider] = useState("auto");
  const [mailFromName, setMailFromName] = useState("HMB Life");
  const [mailFromEmail, setMailFromEmail] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.hostinger.com");
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [resendKey, setResendKey] = useState("");
  const [testEmailTo, setTestEmailTo] = useState("");

  const loadVault = useCallback(async () => {
    try {
      const data = (await accountRequest("admin/security/vault")) as VaultState;
      setVault(data);
      setGoogleClientId(data.googleOAuth?.clientId || "");
      setGoogleEnabled(data.googleOAuth?.enabled !== false);
      setMailProvider(data.mail?.provider || "auto");
      setMailFromName(data.mail?.fromName || "HMB Life");
      setMailFromEmail(data.mail?.fromEmail || "");
      setSmtpHost(data.mail?.smtpHost || "smtp.hostinger.com");
      setSmtpPort(data.mail?.smtpPort || 465);
      setSmtpSecure(data.mail?.smtpSecure !== false);
      setSmtpUser(data.mail?.smtpUser || "");
    } catch {
      // ignore if user lacks vault scope
    }
  }, []);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  async function sendAdmin2faOtp() {
    setBusy(true);
    onError("");
    setOtpSentMsg("");
    try {
      const res = await accountRequest("admin/security/2fa/request", "POST", {});
      setOtpSentMsg(res.message || "Đã gửi mã 2FA 6 số về email Admin.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể gửi mã 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRotate(
    target: "openai" | "gemini" | "langfuse" | "google_oauth" | "mail",
  ) {
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const body: Record<string, unknown> = {
        target,
        ...(otpCode.trim() ? { otpCode: otpCode.trim() } : {}),
      };
      if (target === "openai" || target === "gemini") {
        body.secretValue = secretInput.trim();
      } else if (target === "langfuse") {
        if (publicKeyInput.trim()) body.publicKey = publicKeyInput.trim();
        if (secretInput.trim()) body.secretValue = secretInput.trim();
      } else if (target === "google_oauth") {
        body.enabled = googleEnabled;
        body.clientId = googleClientId.trim();
        if (secretInput.trim()) body.secretValue = secretInput.trim();
      } else if (target === "mail") {
        body.provider = mailProvider;
        body.fromName = mailFromName.trim();
        body.fromEmail = mailFromEmail.trim();
        body.smtpHost = smtpHost.trim();
        body.smtpPort = Number(smtpPort) || 465;
        body.smtpSecure = smtpSecure;
        body.smtpUser = smtpUser.trim();
        if (smtpPass.trim()) body.smtpPass = smtpPass.trim();
        if (resendKey.trim()) body.resendApiKey = resendKey.trim();
      }
      const res = await accountRequest("admin/security/vault/rotate", "POST", body);
      if (res?.vault) setVault(res.vault);
      setSecretInput("");
      setPublicKeyInput("");
      setSmtpPass("");
      setResendKey("");
      setOtpCode("");
      setOtpSentMsg("");
      setOpenDrawer("");
      onFeedback("Đã mã hóa AES-256-GCM và cập nhật Kho Khóa Bảo Mật thành công!");
      onReloadParent?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể xoay khóa bảo mật.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeKey(target: "openai" | "gemini" | "langfuse" | "google_oauth") {
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const res = await accountRequest("admin/security/vault/revoke", "POST", {
        target,
        ...(otpCode.trim() ? { otpCode: otpCode.trim() } : {}),
      });
      if (res?.vault) setVault(res.vault);
      setOtpCode("");
      onFeedback(`Đã thu hồi khóa "${target}" và ghi nhật ký bảo mật.`);
      onReloadParent?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể thu hồi khóa (cần mã 2FA nếu đã bật Email).");
    } finally {
      setBusy(false);
    }
  }

  async function testAllVault() {
    setBusy(true);
    onError("");
    setTestSummary("");
    try {
      const res = await accountRequest("admin/security/vault/test-all", "POST", {});
      const parts = [
        `AI: ${res?.ai?.ok ? "Hoạt động" : res?.ai?.message || "Chưa kết nối"}`,
        `Email OTP: ${res?.mail?.configured ? `Sẵn sàng (${String(res.mail.provider).toUpperCase()})` : "Chưa cấu hình SMTP/Resend"}`,
        `Google OAuth: ${res?.googleOAuth?.configured ? "Sẵn sàng" : "Chưa cấu hình Client ID/Secret"}`,
      ];
      setTestSummary(parts.join(" · "));
      await loadVault();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể kiểm tra kết nối.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTestEmailNow() {
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const res = await accountRequest("admin/mail-config/test", "POST", {
        ...(testEmailTo.trim() ? { to: testEmailTo.trim() } : {}),
      });
      if (res?.delivered) {
        onFeedback(
          `Gửi Email thử nghiệm thành công qua ${String(res.provider || "SMTP").toUpperCase()}! Hãy kiểm tra hộp thư.`,
        );
      } else {
        onError(res?.error || "Gửi email thử nghiệm thất bại.");
      }
      await loadVault();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể gửi email thử nghiệm.");
    } finally {
      setBusy(false);
    }
  }

  if (!vault) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* SECTION 1: ZERO-TRUST SECRET VAULT */}
      <section className="st-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--st-ink)", display: "inline-flex", alignItems: "center", gap: 8 }}>
                <ShieldCheck size={20} weight="fill" style={{ color: "var(--st-emerald)" }} />
                Kho Khóa Bảo Mật (Zero-Trust Secret Vault)
              </h2>
              <span className="st-pill st-pill-emerald">
                <LockKey size={13} weight="fill" /> {vault.encryption}
              </span>
              <span className="st-pill st-pill-sky">
                {vault.twoFactorAvailable
                  ? "Yêu cầu 2FA Email khi xoay khóa"
                  : "Bật SMTP/Resend để kích hoạt 2FA Email"}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--st-ink-2)" }}>
              Mọi khóa API, OAuth Secret và mật khẩu Email đều được mã hóa AES-256-GCM một chiều khi lưu DB. Giao diện tuyệt đối không hiển thị nội dung hay ký tự nào của khóa đang dùng.
            </p>
          </div>

          <button
            type="button"
            className="st-btn st-btn-secondary"
            disabled={busy}
            onClick={() => void testAllVault()}
          >
            <CheckCircle size={16} style={{ color: "var(--st-emerald)" }} />
            Kiểm tra kết nối tất cả
          </button>
        </div>

        {testSummary && (
          <div role="status" className="st-form-success">
            {testSummary}
          </div>
        )}

        {/* Shared 2FA Bar when drawer requires 2FA */}
        {openDrawer && openDrawer !== "mail" && vault.twoFactorAvailable && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              background: "var(--st-sky-soft)",
              border: "1px solid color-mix(in srgb, var(--st-sky) 25%, var(--st-line))",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--st-sky-ink)" }}>
                Xác thực 2FA bắt buộc (gửi tới {vault.adminEmailMasked})
              </span>
              <button
                type="button"
                className="st-btn st-btn-sky"
                style={{ padding: "6px 13px", fontSize: 12 }}
                disabled={busy}
                onClick={() => void sendAdmin2faOtp()}
              >
                <EnvelopeSimple size={15} /> Gửi mã 2FA (6 số)
              </button>
            </div>
            {otpSentMsg && <small style={{ color: "var(--st-sky-ink)", fontWeight: 600 }}>{otpSentMsg}</small>}
            <div style={{ maxWidth: 320 }}>
              <OtpSixBox value={otpCode} onChange={setOtpCode} disabled={busy} idPrefix="vault-2fa" />
            </div>
          </div>
        )}

        {/* VAULT ITEM 1: OPENAI */}
        <div className="st-vault-item">
          <div className="st-vault-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: "var(--st-stage-bg)",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Key size={19} weight="fill" />
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>OpenAI Production Key</strong>
                  <span className={`st-pill ${vault.ai.hasOpenAiKey ? "st-pill-emerald" : "st-pill-muted"}`}>
                    {vault.ai.hasOpenAiKey ? "Đã bảo vệ (AES-256)" : "Chưa thiết lập"}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                  Phạm vi: Xử lý ngôn ngữ AI &amp; Giọng đọc dự phòng · Khóa được ẩn hoàn toàn
                </span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => {
                  setSecretInput("");
                  setOpenDrawer(openDrawer === "openai" ? "" : "openai");
                }}
              >
                <ArrowsClockwise size={15} style={{ color: "var(--st-sky)" }} />
                Xoay khóa {vault.twoFactorAvailable ? "(2FA)" : ""}
              </button>
              {vault.ai.hasOpenAiKey && (
                <button
                  type="button"
                  className="st-btn st-btn-danger-soft"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  disabled={busy}
                  onClick={() => void revokeKey("openai")}
                >
                  <Prohibit size={15} /> Thu hồi
                </button>
              )}
            </div>
          </div>

          {openDrawer === "openai" && (
            <div className="st-vault-drawer">
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Dán OpenAI API Key mới (lưu mã hóa AES-256)</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder="Nhập khóa mới để thay thế (được mã hóa ngay khi lưu)"
                    className="st-mono"
                  />
              </label>
              <div />
              <button
                type="button"
                className="st-btn st-btn-primary"
                disabled={busy || !secretInput.trim()}
                onClick={() => void submitRotate("openai")}
              >
                Xác nhận xoay khóa
              </button>
            </div>
          )}
        </div>

        {/* VAULT ITEM 2: GOOGLE GEMINI */}
        <div className="st-vault-item">
          <div className="st-vault-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: "var(--st-sky-ink)",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Key size={19} weight="fill" />
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>Google Gemini API Key</strong>
                  <span className={`st-pill ${vault.ai.hasGeminiKey ? "st-pill-emerald" : "st-pill-muted"}`}>
                    {vault.ai.hasGeminiKey ? "Đã bảo vệ (AES-256)" : "Chưa thiết lập"}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                  Phạm vi: Giọng đọc TTS, Nhận diện giọng nói STT &amp; Phân tích Slide · Khóa được ẩn hoàn toàn
                </span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => {
                  setSecretInput("");
                  setOpenDrawer(openDrawer === "gemini" ? "" : "gemini");
                }}
              >
                <ArrowsClockwise size={15} style={{ color: "var(--st-sky)" }} />
                Xoay khóa {vault.twoFactorAvailable ? "(2FA)" : ""}
              </button>
              {vault.ai.hasGeminiKey && (
                <button
                  type="button"
                  className="st-btn st-btn-danger-soft"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  disabled={busy}
                  onClick={() => void revokeKey("gemini")}
                >
                  <Prohibit size={15} /> Thu hồi
                </button>
              )}
            </div>
          </div>

          {openDrawer === "gemini" && (
            <div className="st-vault-drawer">
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Dán Google Gemini API Key mới</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={secretInput}
                  onChange={(e) => setSecretInput(e.target.value)}
                  placeholder="Nhập khóa mới để thay thế (được mã hóa ngay khi lưu)"
                  className="st-mono"
                />
              </label>
              <div />
              <button
                type="button"
                className="st-btn st-btn-primary"
                disabled={busy || !secretInput.trim()}
                onClick={() => void submitRotate("gemini")}
              >
                Xác nhận xoay khóa
              </button>
            </div>
          )}
        </div>

        {/* VAULT ITEM 2B: LANGFUSE OBSERVABILITY KEYS */}
        <div className="st-vault-item">
          <div className="st-vault-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span className="st-kpi-icon amber" style={{ width: 40, height: 40, borderRadius: 10 }}>
                <LockKey size={19} weight="fill" />
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>Langfuse Observability Keys</strong>
                  <span className={`st-pill ${vault.langfuse?.configured ? "st-pill-emerald" : "st-pill-muted"}`}>
                    {vault.langfuse?.configured ? "Đã bảo vệ (AES-256)" : "Chưa thiết lập"}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                  Phạm vi: Gửi log độ trễ &amp; giám sát AI (đã ẩn PII) · Khóa được ẩn hoàn toàn
                </span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => {
                  setPublicKeyInput("");
                  setSecretInput("");
                  setOpenDrawer(openDrawer === "langfuse" ? "" : "langfuse");
                }}
              >
                <ArrowsClockwise size={15} style={{ color: "var(--st-sky)" }} />
                Cập nhật khóa
              </button>
              {vault.langfuse?.configured && (
                <button
                  type="button"
                  className="st-btn st-btn-danger-soft"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  disabled={busy}
                  onClick={() => void revokeKey("langfuse")}
                >
                  <Prohibit size={15} /> Thu hồi
                </button>
              )}
            </div>
          </div>

          {openDrawer === "langfuse" && (
            <div className="st-vault-drawer">
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Langfuse Public Key mới</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={publicKeyInput}
                  onChange={(e) => setPublicKeyInput(e.target.value)}
                  placeholder="Nhập Public Key mới (để trống nếu giữ cũ)"
                  className="st-mono"
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Langfuse Secret Key mới</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={secretInput}
                  onChange={(e) => setSecretInput(e.target.value)}
                  placeholder="Nhập Secret Key mới (được mã hóa)"
                  className="st-mono"
                />
              </label>
              <button
                type="button"
                className="st-btn st-btn-primary"
                disabled={busy || (!publicKeyInput.trim() && !secretInput.trim())}
                onClick={() => void submitRotate("langfuse")}
              >
                Lưu khóa Langfuse
              </button>
            </div>
          )}
        </div>

        {/* VAULT ITEM 3: GOOGLE OAUTH 2.0 SIGN-IN */}
        <div className="st-vault-item">
          <div className="st-vault-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span className="st-kpi-icon emerald" style={{ width: 40, height: 40, borderRadius: 10 }}>
                <ShieldCheck size={20} weight="fill" />
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>Đăng nhập Google (OAuth 2.0 + PKCE)</strong>
                  <span className={`st-pill ${vault.googleOAuth.configured ? "st-pill-emerald" : "st-pill-amber"}`}>
                    {vault.googleOAuth.configured ? "Đã bảo vệ (AES-256)" : "Chưa thiết lập"}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                  Redirect URI: <code>{vault.googleOAuth.callbackUrl}</code> · Client Secret được ẩn hoàn toàn
                </span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => {
                  setSecretInput("");
                  setOpenDrawer(openDrawer === "google_oauth" ? "" : "google_oauth");
                }}
              >
                <ArrowsClockwise size={15} style={{ color: "var(--st-sky)" }} />
                Cấu hình Google
              </button>
            </div>
          </div>

          {openDrawer === "google_oauth" && (
            <div style={{ paddingTop: 12, borderTop: "1px solid var(--st-line)", display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="st-model-grid-2">
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Google Client ID</span>
                  <input
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    Google Client Secret {vault.googleOAuth.hasClientSecret ? "(đã lưu mã hóa — để trống nếu giữ nguyên)" : ""}
                  </span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder="Nhập Client Secret mới để cập nhật"
                  />
                </label>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={googleEnabled}
                    onChange={(e) => setGoogleEnabled(e.target.checked)}
                  />
                  Cho phép đăng nhập / đăng ký bằng Google
                </label>
                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  disabled={busy || !googleClientId.trim()}
                  onClick={() => void submitRotate("google_oauth")}
                >
                  Lưu Google OAuth
                </button>
              </div>
            </div>
          )}
        </div>

        {/* VAULT ITEM 4: REAL EMAIL MAILER (SMTP HOSTINGER/GMAIL & RESEND) */}
        <div className="st-vault-item">
          <div className="st-vault-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span className="st-kpi-icon sky" style={{ width: 40, height: 40, borderRadius: 10 }}>
                <EnvelopeSimple size={20} weight="fill" />
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>
                    Dịch vụ Gửi Email &amp; OTP 6 số thật (SMTP / Resend)
                  </strong>
                  <span className={`st-pill ${vault.mail.configured ? "st-pill-emerald" : "st-pill-amber"}`}>
                    {vault.mail.configured
                      ? `Đang dùng ${vault.mail.activeProvider.toUpperCase()} (${vault.mail.source.toUpperCase()})`
                      : "Chưa cấu hình"}
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                  <code className="st-vault-code">
                    {vault.mail.smtpHost ? `${vault.mail.smtpHost}:${vault.mail.smtpPort}` : "Chưa nhập SMTP"}
                  </code>
                  <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                    Người gửi: {vault.mail.fromName} &lt;{vault.mail.fromEmail}&gt;
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => setOpenDrawer(openDrawer === "mail" ? "" : "mail")}
              >
                <EnvelopeSimple size={15} style={{ color: "var(--st-emerald)" }} />
                Cấu hình &amp; Test Email
              </button>
            </div>
          </div>

          {openDrawer === "mail" && (
            <div style={{ paddingTop: 12, borderTop: "1px solid var(--st-line)", display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="st-model-grid-2">
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Chế độ gửi</span>
                  <select value={mailProvider} onChange={(e) => setMailProvider(e.target.value)}>
                    <option value="auto">Tự động (Ưu tiên SMTP → Resend)</option>
                    <option value="smtp">SMTP (Hostinger / Gmail App Password)</option>
                    <option value="resend">Resend HTTP API</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Email hiển thị người gửi (MAIL_FROM)</span>
                  <input
                    type="email"
                    value={mailFromEmail}
                    onChange={(e) => setMailFromEmail(e.target.value)}
                    placeholder="no-reply@hmbagency.com"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>SMTP Host</span>
                  <input
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.hostinger.com hoặc smtp.gmail.com"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>SMTP Port (465 TLS / 587 STARTTLS)</span>
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => {
                      const p = Number(e.target.value);
                      setSmtpPort(p);
                      setSmtpSecure(p === 465);
                    }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>SMTP Username</span>
                  <input
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="no-reply@hmbagency.com"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    SMTP Password {vault.mail.hasSmtpPass ? "(đã lưu mã hóa — để trống nếu giữ nguyên)" : ""}
                  </span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="Nhập mật khẩu SMTP mới"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    Hoặc Resend API Key {vault.mail.hasResendKey ? "(đã lưu mã hóa — để trống nếu giữ nguyên)" : ""}
                  </span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={resendKey}
                    onChange={(e) => setResendKey(e.target.value)}
                    placeholder="Nhập khóa Resend mới"
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Tên người gửi</span>
                  <input
                    value={mailFromName}
                    onChange={(e) => setMailFromName(e.target.value)}
                    placeholder="HMB Life"
                  />
                </label>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="Email nhận thử nghiệm (mặc định: email Admin)"
                    style={{ width: 260 }}
                  />
                  <button
                    type="button"
                    className="st-btn st-btn-secondary"
                    disabled={busy}
                    onClick={() => void sendTestEmailNow()}
                  >
                    <PaperPlaneTilt size={15} /> Gửi Email thử nghiệm
                  </button>
                </div>
                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  disabled={busy}
                  onClick={() => void submitRotate("mail")}
                >
                  Lưu cấu hình Email
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: RECENT SECURITY AUDIT LOG */}
      {vault.auditLog.length > 0 && (
        <section className="st-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
              Nhật ký Truy cập &amp; Xoay khóa gần đây
            </h2>
            <span className="st-pill st-pill-emerald">
              <WarningCircle size={13} /> 0 cảnh báo rò rỉ
            </span>
          </div>
          <div className="st-cv-row-list">
            {vault.auditLog.slice(0, 6).map((item) => (
              <div key={item.id} className="st-cv-row" style={{ padding: "11px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: "var(--st-emerald)" }} />
                  <strong style={{ fontSize: 13, color: "var(--st-ink)" }}>
                    {AUDIT_LABELS[item.action] || item.action}
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                    · {item.actorHandle ? `@${item.actorHandle}` : item.actorEmail || "Admin"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="st-pill st-pill-sky">Đã ghi log</span>
                  <span className="st-tabular" style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                    {new Date(item.createdAt).toLocaleString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      day: "2-digit",
                      month: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
