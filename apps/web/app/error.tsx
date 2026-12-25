"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportClientCrashSilent } from "../components/bug-report-widget";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientCrashSilent({
      title: `Page Crash: ${error?.message?.slice(0, 100) || "Unexpected render error"}`,
      message: error?.message || "Unexpected React page error",
      errorCode: "NEXT_ROUTE_ERROR",
      component: "AppRouterErrorBoundary",
      digest: error?.digest,
    });
  }, [error]);

  return (
    <div
      style={{
        maxWidth: 560,
        margin: "72px auto",
        padding: 28,
        borderRadius: 18,
        border: "1px solid var(--line)",
        background: "var(--surface)",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <span
        style={{
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "var(--accent)",
        }}
      >
        HMB Life · Bảo trì tạm thời
      </span>
      <h1 style={{ margin: 0, fontSize: 22 }}>
        Trang này đang gặp sự cố nhỏ
      </h1>
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: "var(--muted)" }}>
        Hệ thống đã tự động ghi nhận sự cố này gửi tới đội ngũ kỹ thuật để khắc phục sớm nhất. Mong bạn thông cảm và thử tải lại trang.
      </p>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          Thử tải lại trang
        </button>
        <Link href="/feed" className="btn btn-outline">
          Về Bảng tin
        </Link>
      </div>
    </div>
  );
}
