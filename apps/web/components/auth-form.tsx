"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  At,
  CheckCircle,
  Eye,
  EyeSlash,
  WarningCircle,
} from "@phosphor-icons/react";

import { quickCheckPersonName } from "@talentflow/contracts";

type HandleStatus = {
  normalized: string;
  valid: boolean;
  available: boolean;
  reason?: string | null;
  suggestions: string[];
};

export function AuthForm({
  mode,
  token,
  next = "",
}: {
  mode: string;
  token: string;
  next?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [emailVal, setEmailVal] = useState("");
  const [handle, setHandle] = useState("");
  const [handleTouched, setHandleTouched] = useState(false);
  const [handleStatus, setHandleStatus] = useState<HandleStatus | null>(null);

  const signup = mode === "sign-up",
    signin = mode === "sign-in",
    reset = mode === "reset-password",
    verify = mode === "verify-email";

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const input = Object.fromEntries(new FormData(event.currentTarget));
    if (
      (signup || reset) &&
      (typeof input.password !== "string" ||
        Array.from(input.password).length < 8 ||
        Array.from(input.password).length > 30 ||
        !/\p{Lu}/u.test(input.password) ||
        !/[\p{P}\p{S}]/u.test(input.password))
    ) {
      setError(
        "Mật khẩu cần 8–30 ký tự, có ít nhất một chữ hoa và một ký tự đặc biệt.",
      );
      setBusy(false);
      return;
    }
    try {
      const csrfResponse = await fetch("/api/v1/auth/csrf", {
        cache: "no-store",
      });
      if (!csrfResponse.ok)
        throw new Error("Dịch vụ tài khoản tạm thời không khả dụng.");
      const { csrfToken } = await csrfResponse.json();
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
        const nextParam = new URLSearchParams(window.location.search).get(
          "next",
        );
        const target = nextParam
          ? new URL(nextParam, window.location.origin)
          : null;
        window.location.assign(
          target &&
            target.origin === window.location.origin &&
            !target.pathname.startsWith("/auth/")
            ? target.pathname + target.search
            : "/feed",
        );
      } else
        setMessage(
          data.message ||
            (verify
              ? "Email đã được xác minh."
              : "Đã đổi mật khẩu. Bạn có thể đăng nhập lại."),
        );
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
                  ? "Xác minh email"
                  : "Lấy lại mật khẩu"}
        </h2>
        <p>
          {signup
            ? "Kết nối chuyên môn và nắm bắt cơ hội nghề nghiệp."
            : signin
              ? "Tiếp tục hành trình nghề nghiệp của bạn."
              : "Hoàn tất bước này để tiếp tục sử dụng Life."}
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

      {signin && (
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

      {!signin && !reset && !verify && (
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
          />
        </label>
      )}

      {(signin || signup || reset) && (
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

      {verify && <p>Xác nhận địa chỉ email gắn với tài khoản của bạn.</p>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!message && (
        <button type="submit" disabled={busy || ((verify || reset) && !token)}>
          {busy
            ? "Đang xử lý…"
            : signup
              ? "Tạo tài khoản"
              : signin
                ? "Đăng nhập"
                : verify
                  ? "Xác minh email"
                  : reset
                    ? "Đổi mật khẩu"
                    : "Gửi hướng dẫn"}
        </button>
      )}
      {(verify || reset) && !token && (
        <p role="alert">
          Liên kết thiếu mã xác nhận. Vui lòng mở liên kết trong email.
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
