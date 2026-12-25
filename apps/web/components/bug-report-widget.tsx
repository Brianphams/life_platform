"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bug, CheckCircle, PaperPlaneTilt, X } from "@phosphor-icons/react";

const REPORT_CATEGORIES = [
  { value: "AI", label: "Chức năng AI / Phỏng vấn / Sàng lọc" },
  { value: "UI", label: "Hiển thị / Giao diện / Bấm không phản hồi" },
  { value: "CV_FILE", label: "Tải lên hoặc xem CV / Tệp đính kèm" },
  { value: "AUTH", label: "Đăng nhập / Tài khoản / Phân quyền" },
  { value: "OTHER", label: "Sự cố kỹ thuật khác" },
] as const;

const NOISE_ERROR_RE =
  /ResizeObserver loop|Script error\.?|Non-Error promise rejection|AbortError|Loading chunk|ChunkLoadError/i;

export function reportClientCrashSilent(payload: {
  title: string;
  message: string;
  errorCode?: string;
  component?: string;
  digest?: string;
}) {
  if (typeof window === "undefined") return;
  if (NOISE_ERROR_RE.test(payload.message) || NOISE_ERROR_RE.test(payload.title)) return;
  try {
    void fetch("/api/v1/system/error-reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        source: "CLIENT_ERROR",
        errorCode: payload.errorCode || "CLIENT_RUNTIME_ERROR",
        title: payload.title.slice(0, 200),
        message: payload.message.slice(0, 1200),
        pagePath: window.location.pathname,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        component: payload.component,
        digest: payload.digest,
      }),
    }).catch(() => {});
  } catch {
    // Never throw inside error reporter
  }
}

export function GlobalClientErrorMonitor() {
  const sentCountRef = useRef(0);
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const emit = (title: string, message: string, errorCode: string) => {
      if (sentCountRef.current >= 4) return;
      if (!message || NOISE_ERROR_RE.test(message)) return;
      const key = `${errorCode}:${message.slice(0, 90)}`;
      if (seenRef.current.has(key)) return;
      seenRef.current.add(key);
      sentCountRef.current += 1;
      reportClientCrashSilent({ title, message, errorCode });
    };

    const onError = (ev: ErrorEvent) => {
      const msg = ev.error?.message || ev.message || "";
      if (!msg) return;
      emit(`JS Error: ${msg.slice(0, 110)}`, `${msg}${ev.filename ? ` @ ${ev.filename}:${ev.lineno}` : ""}`, "WINDOW_ERROR");
    };

    const onRejection = (ev: PromiseRejectionEvent) => {
      const reason = ev.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "";
      if (!msg) return;
      emit(`Unhandled Promise: ${msg.slice(0, 100)}`, msg, "UNHANDLED_REJECTION");
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}

export function BugReportTrigger({ label = "Báo lỗi hệ thống" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("AI");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  async function submitReport(e: FormEvent) {
    e.preventDefault();
    if (description.trim().length < 8) {
      setErr("Vui lòng mô tả ngắn sự cố bạn gặp phải (tối thiểu 8 ký tự).");
      return;
    }
    setBusy(true);
    setErr("");
    setDoneMsg("");
    try {
      const res = await fetch("/api/v1/system/error-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          source: "USER_REPORT",
          category,
          title: title.trim() || undefined,
          description: description.trim(),
          pagePath: typeof window !== "undefined" ? window.location.pathname : "/",
          viewport:
            typeof window !== "undefined"
              ? `${window.innerWidth}x${window.innerHeight}`
              : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : "Không thể gửi báo lỗi lúc này. Vui lòng thử lại sau.",
        );
      }
      setDoneMsg(
        data.message ||
          "Cảm ơn bạn đã báo lỗi! Đội ngũ kỹ thuật đã tiếp nhận và sẽ kiểm tra sớm nhất.",
      );
      setTitle("");
      setDescription("");
    } catch (cause) {
      setErr(cause instanceof Error ? cause.message : "Không gửi được báo lỗi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="st-footer-bug-btn"
        onClick={() => {
          setOpen(true);
          setErr("");
          setDoneMsg("");
        }}
      >
        <Bug size={14} weight="bold" /> {label}
      </button>

      {open && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Báo lỗi hệ thống cho đội ngũ kỹ thuật"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setOpen(false);
          }}
        >
          <div className="adm-rbac-modal" style={{ maxWidth: 520 }}>
            <header className="adm-rbac-head">
              <div>
                <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <Bug size={18} weight="fill" /> Báo lỗi &amp; Góp ý sự cố
                </h3>
                <p>
                  Báo cáo của bạn được gửi thẳng tới bảng theo dõi kỹ thuật để đội ngũ xử lý nhanh chóng.
                </p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                aria-label="Đóng"
                onClick={() => setOpen(false)}
              >
                <X size={16} />
              </button>
            </header>

            <form className="adm-rbac-body" onSubmit={submitReport}>
              {doneMsg ? (
                <div
                  role="status"
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    background: "var(--st-emerald-soft)",
                    color: "var(--st-emerald-ink)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle size={18} weight="fill" /> Đã tiếp nhận báo lỗi
                  </strong>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>{doneMsg}</p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setOpen(false)}
                    >
                      Đóng cửa sổ
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Khu vực gặp sự cố
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      disabled={busy}
                    >
                      {REPORT_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Tóm tắt ngắn (tùy chọn)
                    <input
                      type="text"
                      maxLength={140}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="VD: Bấm chấm điểm phỏng vấn báo đang bảo trì..."
                      disabled={busy}
                    />
                  </label>

                  <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Mô tả chi tiết điều vừa xảy ra *
                    <textarea
                      rows={4}
                      required
                      minLength={8}
                      maxLength={2000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Bạn đang thao tác ở mục nào và hệ thống hiển thị gì? (Hệ thống tự đính kèm đường dẫn trang hiện tại)"
                      disabled={busy}
                    />
                  </label>

                  {err && (
                    <p role="alert" className="form-error" style={{ margin: 0 }}>
                      {err}
                    </p>
                  )}

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() => setOpen(false)}
                    >
                      Hủy
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      <PaperPlaneTilt size={15} weight="fill" />
                      {busy ? "Đang gửi…" : "Gửi báo lỗi"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
