"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  At,
  CheckCircle,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  Key,
  WarningCircle,
} from "@phosphor-icons/react";
import { quickCheckPersonName } from "@talentflow/contracts";
import { OtpSixBox } from "./otp-six-box";

type HandleStatus = {
  normalized: string;
  valid: boolean;
  available: boolean;
  reason?: string | null;
  suggestions: string[];
};

type AuthProviders = {
  google: boolean;
  emailOtp: boolean;
  mailProvider: string;
};

const OAUTH_ERROR_COPY: Record<string, string> = {
  google_not_configured:
    "Đăng nhập Google chưa được kích hoạt trên máy chủ. Quản trị viên cần cấu hình Google Client ID/Secret trong /admin → Dữ liệu & API AI.",
  google_cancelled: "Bạn đã hủy đăng nhập bằng Google.",
  google_state_invalid:
    "Phiên xác thực Google đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.",
  google_failed:
    "Không thể hoàn tất xác thực với Google. Vui lòng thử lại hoặc đăng nhập bằng email.",
};

function GoogleGIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
      />
    </svg>
  );
}

async function fetchCsrf(): Promise<string> {
  const res = await fetch("/api/v1/auth/csrf", { cache: "no-store" });
  if (!res.ok) throw new Error("Dịch vụ tài khoản tạm thời không khả dụng.");
  const { csrfToken } = await res.json();
  return String(csrfToken || "");
}

function redirectAfterAuth() {
  const nextParam = new URLSearchParams(window.location.search).get("next");
  const target = nextParam ? new URL(nextParam, window.location.origin) : null;
  window.location.assign(
    target &&
      target.origin === window.location.origin &&
      !target.pathname.startsWith("/auth/")
      ? target.pathname + target.search
      : "/feed",
  );
}

const SHOW_GOOGLE_AUTH_UI = false;
const SHOW_OTP_SIGNIN_UI = false;

export function AuthForm({
  mode,
  token,
  next = "",
}: {
  mode: string;
  token: string;
  next?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [emailVal, setEmailVal] = useState("");
  const [handle, setHandle] = useState("");
  const [handleTouched, setHandleTouched] = useState(false);
  const [handleStatus, setHandleStatus] = useState<HandleStatus | null>(null);

  // Real Google OAuth + Email OTP states
  const [providers, setProviders] = useState<AuthProviders>({
    google: false,
    emailOtp: false,
    mailProvider: "none",
  });
  const [signinTab, setSigninTab] = useState<"password" | "otp">("password");
  const [otpEmail, setOtpEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [newPasswordOtp, setNewPasswordOtp] = useState("");

  const signup = mode === "sign-up";
  const signin = mode === "sign-in";
  const forgot = mode === "forgot-password";
  const reset = mode === "reset-password";
  const verify = mode === "verify-email";

  useEffect(() => {
    fetch("/api/v1/auth/providers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: AuthProviders | null) => {
        if (d) setProviders(d);
      })
      .catch(() => {});

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const oauthErr = sp.get("oauthError");
      if (oauthErr && OAUTH_ERROR_COPY[oauthErr]) {
        setError(OAUTH_ERROR_COPY[oauthErr]);
      }
      const emailHint = sp.get("email");
      if (emailHint) {
        setEmailVal(emailHint);
        setOtpEmail(emailHint);
      }
    }
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setInterval(() => {
      setOtpCooldown((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCooldown]);

  useEffect(() => {
    if (!signup) return;
    if (!handle.trim() && !fullName.trim() && !emailVal.trim()) {
      setHandleStatus(null);
      return;
    }
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({
        handle: handle.trim(),
        fullName: fullName.trim(),
        email: emailVal.trim(),
      });
      fetch(`/api/v1/auth/handle-check?${qs.toString()}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: HandleStatus | null) => {
          if (!data) return;
          setHandleStatus(data);
          if (!handleTouched && !handle && data.suggestions[0]) {
            setHandle(data.suggestions[0]);
          }
        })
        .catch(() => {});
    }, 260);
    return () => clearTimeout(timer);
  }, [signup, handle, fullName, emailVal, handleTouched]);

  function validatePasswordStrength(pw: string): boolean {
    return (
      Array.from(pw).length >= 8 &&
      Array.from(pw).length <= 30 &&
      /\p{Lu}/u.test(pw) &&
      /[\p{P}\p{S}]/u.test(pw)
    );
  }

  async function requestRealOtp(
    purpose: "LOGIN_OTP" | "RESET_PASSWORD" | "REGISTER_VERIFY",
    targetEmailInput: string,
  ) {
    const cleanEmail = targetEmailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Vui lòng nhập địa chỉ email hợp lệ để nhận mã OTP 6 số.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const csrfToken = await fetchCsrf();
      const res = await fetch("/api/v1/auth/otp/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ email: cleanEmail, purpose }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : "Không thể gửi mã OTP. Vui lòng thử lại.",
        );
      }
      setOtpEmail(cleanEmail);
      setOtpSent(true);
      setOtpCode("");
      setOtpCooldown(Number(data.resendAfterSeconds || 45));
      setMessage(
        data.message ||
          `Đã gửi mã OTP 6 số tới ${data.maskedEmail || cleanEmail}.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể gửi mã OTP lúc này.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitOtpVerify(
    purpose: "LOGIN_OTP" | "RESET_PASSWORD" | "REGISTER_VERIFY",
  ) {
    if (otpCode.length !== 6) {
      setError("Vui lòng nhập đủ 6 chữ số mã OTP.");
      return;
    }
    if (purpose === "RESET_PASSWORD" && !validatePasswordStrength(newPasswordOtp)) {
      setError(
        "Mật khẩu mới cần 8–30 ký tự, có ít nhất một chữ hoa và một ký tự đặc biệt.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const csrfToken = await fetchCsrf();
      const res = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          email: otpEmail || emailVal,
          purpose,
          code: otpCode,
          ...(purpose === "RESET_PASSWORD" ? { password: newPasswordOtp } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : "Mã OTP chưa hợp lệ hoặc đã hết hạn.",
        );
      }
      if (purpose === "LOGIN_OTP") {
        redirectAfterAuth();
        return;
      }
      if (purpose === "REGISTER_VERIFY") {
        setMessage("Email đã được xác thực thành công! Đang chuyển về trang chủ…");
        window.setTimeout(() => redirectAfterAuth(), 900);
        return;
      }
      setMessage(
        data.message || "Đã đặt lại mật khẩu thành công. Bạn có thể đăng nhập lại.",
      );
      setOtpSent(false);
      setOtpCode("");
      setNewPasswordOtp("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Xác thực OTP thất bại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    // Route OTP-based flows directly to real OTP endpoints
    if (signin && signinTab === "otp") {
      if (!otpSent) {
        await requestRealOtp("LOGIN_OTP", otpEmail);
      } else {
        await submitOtpVerify("LOGIN_OTP");
      }
      return;
    }
    if (forgot) {
      if (!otpSent) {
        await requestRealOtp("RESET_PASSWORD", emailVal);
      } else {
        await submitOtpVerify("RESET_PASSWORD");
      }
      return;
    }
    if (verify && !token) {
      if (!otpSent) {
        await requestRealOtp("REGISTER_VERIFY", emailVal);
      } else {
        await submitOtpVerify("REGISTER_VERIFY");
      }
      return;
    }

    setBusy(true);
    const input = Object.fromEntries(new FormData(event.currentTarget));
    if (
      (signup || reset) &&
      (typeof input.password !== "string" ||
        !validatePasswordStrength(input.password))
    ) {
      setError(
        "Mật khẩu cần 8–30 ký tự, có ít nhất một chữ hoa và một ký tự đặc biệt.",
      );
      setBusy(false);
      return;
    }
    try {
      const csrfToken = await fetchCsrf();
      const endpoint = signup ? "register" : signin ? "login" : mode;
      const payload = signin
        ? {
            identifier: input.identifier,
            email: input.identifier,
            password: input.password,
          }
        : { ...input, token };
      const response = await fetch(`/api/v1/auth/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : "Không thể hoàn tất. Vui lòng thử lại.",
        );
      if (signin || signup) {
        redirectAfterAuth();
      } else {
        setMessage(
          data.message ||
            (verify
              ? "Email đã được xác minh."
              : "Đã đổi mật khẩu. Bạn có thể đăng nhập lại."),
        );
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể kết nối. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  const googleStartHref = `/api/v1/auth/google/start${
    next ? `?next=${encodeURIComponent(next)}` : ""
  }`;

  return (
    <form className="account-form" onSubmit={submit} aria-busy={busy}>
      <div className="auth-form-heading">
        <span className="auth-form-kicker">HMB Life</span>
        <h2>
          {signup
            ? "Tạo tài khoản"
            : signin
              ? "Đăng nhập"
              : reset
                ? "Mật khẩu mới"
                : verify
                  ? "Xác minh email bằng OTP"
                  : "Khôi phục mật khẩu bằng OTP"}
        </h2>
        <p>
          {signup
            ? "Kết nối chuyên môn, luyện phỏng vấn AI và nắm bắt cơ hội nghề nghiệp."
            : signin
              ? "Tiếp tục hành trình nghề nghiệp của bạn cùng HMB Life."
              : forgot
                ? "Nhập email để nhận mã OTP 6 số và đặt lại mật khẩu ngay."
                : "Hoàn tất xác thực bảo mật để tiếp tục sử dụng HMB Life."}
        </p>
      </div>

      {(signin || signup) && (
        <nav className="auth-mode-nav" aria-label="Chọn cách tiếp tục">
          <Link
            href={`/auth/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            aria-current={signin ? "page" : undefined}
          >
            Đăng nhập
          </Link>
          <Link
            href={`/auth/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            aria-current={signup ? "page" : undefined}
          >
            Đăng ký
          </Link>
        </nav>
      )}

      {/* Real Google OAuth 2.0 Sign-In CTA (temporarily hidden) */}
      {SHOW_GOOGLE_AUTH_UI && (signin || signup) && (
        <div className="st-oauth-block">
          <a
            href={providers.google ? googleStartHref : "#google-setup"}
            onClick={(e) => {
              if (!providers.google) {
                e.preventDefault();
                setError(OAUTH_ERROR_COPY.google_not_configured);
              }
            }}
            className="st-google-btn"
          >
            <GoogleGIcon />
            <span>
              {signup ? "Đăng ký nhanh với Google" : "Tiếp tục với Google"}
            </span>
          </a>
          <div className="st-auth-divider" aria-hidden="true">
            <span>hoặc bằng Email</span>
          </div>
        </div>
      )}

      {/* Sign-in method toggle: Password vs Real Email 6-Digit OTP (temporarily hidden) */}
      {SHOW_OTP_SIGNIN_UI && signin && (
        <div className="st-signin-method-tabs" role="tablist" aria-label="Phương thức đăng nhập">
          <button
            type="button"
            role="tab"
            aria-selected={signinTab === "password"}
            className={signinTab === "password" ? "active" : ""}
            onClick={() => {
              setSigninTab("password");
              setError("");
              setMessage("");
            }}
          >
            <Key size={15} /> Mật khẩu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={signinTab === "otp"}
            className={signinTab === "otp" ? "active" : ""}
            onClick={() => {
              setSigninTab("otp");
              setOtpSent(false);
              setOtpCode("");
              setError("");
              setMessage("");
            }}
          >
            <EnvelopeSimple size={15} /> Mã OTP Email
          </button>
        </div>
      )}

      {signup && (
        <label>
          Họ và tên
          <input
            name="fullName"
            autoComplete="name"
            required
            maxLength={80}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nguyễn Văn An"
          />
          {fullName.trim().length > 0 && !quickCheckPersonName(fullName).valid && (
            <small className="handle-hint handle-warn">
              <WarningCircle size={14} weight="fill" />{" "}
              {quickCheckPersonName(fullName).reason}
            </small>
          )}
        </label>
      )}

      {signup && (
        <label>
          Tên người dùng
          <span className="auth-handle-field">
            <span className="auth-handle-at" aria-hidden="true">
              <At size={17} weight="bold" />
            </span>
            <input
              name="username"
              type="text"
              autoComplete="username"
              maxLength={30}
              value={handle}
              onChange={(e) => {
                setHandleTouched(true);
                setHandle(e.target.value.replace(/^@+/, "").toLowerCase());
              }}
              placeholder="nguyenvanan"
            />
          </span>
          {handle && handleStatus && (
            <small
              className={
                handleStatus.valid && handleStatus.available
                  ? "handle-hint handle-ok"
                  : "handle-hint handle-warn"
              }
            >
              {handleStatus.valid && handleStatus.available ? (
                <>
                  <CheckCircle size={14} weight="fill" /> @{handleStatus.normalized}{" "}
                  khả dụng
                </>
              ) : (
                <>
                  <WarningCircle size={14} weight="fill" />{" "}
                  {!handleStatus.valid
                    ? handleStatus.reason ||
                      "Dùng 3–30 ký tự chữ thường, số, dấu chấm hoặc gạch dưới."
                    : `@${handleStatus.normalized} đã được sử dụng.`}
                </>
              )}
            </small>
          )}
          {handleStatus &&
            handleStatus.suggestions.length > 0 &&
            (!handle || !handleStatus.available) && (
              <div className="handle-suggestions">
                <span>Gợi ý:</span>
                {handleStatus.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setHandleTouched(true);
                      setHandle(s);
                    }}
                  >
                    @{s}
                  </button>
                ))}
              </div>
            )}
        </label>
      )}

      {signin && signinTab === "password" && (
        <label>
          Email hoặc tên người dùng
          <input
            name="identifier"
            type="text"
            autoComplete="username"
            required
            maxLength={254}
            placeholder="ban@email.com hoặc tennguoidung"
          />
        </label>
      )}

      {signin && signinTab === "otp" && (
        <>
          <label>
            Email tài khoản
            <input
              name="otpEmail"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={otpEmail}
              onChange={(e) => setOtpEmail(e.target.value)}
              placeholder="ban@email.com"
              disabled={otpSent}
            />
          </label>
          {otpSent && (
            <div className="st-otp-section">
              <div className="st-otp-header">
                <span>Nhập mã OTP 6 số đã gửi qua email</span>
                <button
                  type="button"
                  className="st-link-btn"
                  disabled={busy || otpCooldown > 0}
                  onClick={() => void requestRealOtp("LOGIN_OTP", otpEmail)}
                >
                  {otpCooldown > 0 ? `Gửi lại (${otpCooldown}s)` : "Gửi lại mã"}
                </button>
              </div>
              <OtpSixBox value={otpCode} onChange={setOtpCode} disabled={busy} idPrefix="login-otp" />
            </div>
          )}
        </>
      )}

      {(signup || forgot || (verify && !token)) && (
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={emailVal}
            onChange={(e) => setEmailVal(e.target.value)}
            placeholder="ban@email.com"
            disabled={(forgot || verify) && otpSent}
          />
        </label>
      )}

      {(forgot || (verify && !token)) && otpSent && (
        <div className="st-otp-section">
          <div className="st-otp-header">
            <span>Mã OTP 6 số từ hộp thư</span>
            <button
              type="button"
              className="st-link-btn"
              disabled={busy || otpCooldown > 0}
              onClick={() =>
                void requestRealOtp(
                  forgot ? "RESET_PASSWORD" : "REGISTER_VERIFY",
                  emailVal,
                )
              }
            >
              {otpCooldown > 0 ? `Gửi lại (${otpCooldown}s)` : "Gửi lại mã"}
            </button>
          </div>
          <OtpSixBox
            value={otpCode}
            onChange={setOtpCode}
            disabled={busy}
            idPrefix={forgot ? "reset-otp" : "verify-otp"}
          />
          {forgot && (
            <label style={{ marginTop: 12 }}>
              Mật khẩu mới
              <span className="auth-password-field">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={30}
                  value={newPasswordOtp}
                  onChange={(e) => setNewPasswordOtp(e.target.value)}
                  placeholder="Ít nhất 8 ký tự, 1 chữ hoa & 1 ký tự đặc biệt"
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeSlash size={20} /> : <Eye size={20} />}
                </button>
              </span>
            </label>
          )}
        </div>
      )}

      {((signin && signinTab === "password") || signup || reset) && (
        <label>
          Mật khẩu
          <span className="auth-password-field">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={signin ? "current-password" : "new-password"}
              required
              minLength={signin ? 1 : 8}
              maxLength={signin ? undefined : 30}
              aria-describedby={!signin ? "password-help" : undefined}
            />
            <button
              type="button"
              className="auth-password-toggle"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeSlash size={20} /> : <Eye size={20} />}
            </button>
          </span>
          {!signin && (
            <small id="password-help">
              Từ 8 đến 30 ký tự, có ít nhất một chữ hoa và một ký tự đặc biệt.
            </small>
          )}
        </label>
      )}

      {verify && token && <p>Xác nhận địa chỉ email gắn với tài khoản của bạn.</p>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="st-form-success">
          {message}
        </p>
      )}
      {(!message || otpSent) && (
        <button
          type="submit"
          disabled={
            busy ||
            (reset && !token) ||
            (otpSent && otpCode.length !== 6)
          }
        >
          {busy
            ? "Đang xử lý…"
            : signin && signinTab === "otp"
              ? otpSent
                ? "Xác nhận OTP & Đăng nhập"
                : "Gửi mã OTP 6 số"
              : forgot
                ? otpSent
                  ? "Xác nhận OTP & Đổi mật khẩu"
                  : "Gửi mã OTP khôi phục"
                : verify && !token
                  ? otpSent
                    ? "Xác minh email ngay"
                    : "Gửi mã OTP xác minh"
                  : signup
                    ? "Tạo tài khoản"
                    : signin
                      ? "Đăng nhập"
                      : verify
                        ? "Xác minh email"
                        : "Đổi mật khẩu"}
        </button>
      )}
      {reset && !token && (
        <p role="alert">
          Liên kết thiếu mã xác nhận. Bạn có thể dùng{" "}
          <Link href="/auth/forgot-password">Khôi phục bằng OTP 6 số</Link>.
        </p>
      )}
      <div className="account-links">
        {signin && (
          <>
            <Link href="/auth/forgot-password">Quên mật khẩu?</Link>
            <Link
              href={`/auth/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            >
              Chưa có tài khoản? Đăng ký
            </Link>
          </>
        )}
        {signup && (
          <Link
            href={`/auth/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`}
          >
            Đã có tài khoản? Đăng nhập
          </Link>
        )}
        {!signin && !signup && (
          <Link href="/auth/sign-in">Quay lại đăng nhập</Link>
        )}
      </div>
    </form>
  );
}
