"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { LifeMark } from "./life-mark";
import {
  BugReportTrigger,
  GlobalClientErrorMonitor,
} from "./bug-report-widget";

export function SiteFooter() {
  const [role, setRole] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async (response) => setRole(response.ok ? (await response.json()).role || "" : ""))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return <footer className="tf-footer">
    <GlobalClientErrorMonitor />
    <div className="tf-footer-inner" data-role={role || "guest"}>
      <div>
        <Link className="tf-brand" href="/"><LifeMark /></Link>
        <p>Kết nối nghề nghiệp. Chuẩn bị hồ sơ.<br />Tìm cơ hội phù hợp với bạn.</p>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
          <small>© {new Date().getFullYear()} Life</small>
          <BugReportTrigger />
        </div>
      </div>
      {(role === "CANDIDATE" || role === "ADMIN") && <nav aria-label="Công cụ ứng viên">
        <h2>Phát triển sự nghiệp</h2>
        <Link href="/jobs">Khám phá việc làm</Link>
        <Link href="/cv-builder">Tạo CV chuyên nghiệp</Link>
        <Link href="/saved-jobs">Việc làm quan tâm</Link>
        <Link href="/applications">Theo dõi ứng tuyển</Link>
      </nav>}
      <nav aria-label="Cộng đồng">
        <h2>Cùng nhau tiến xa</h2>
        <Link href="/feed">Bảng tin nghề nghiệp</Link>
        <Link href="/network">Mạng lưới của bạn</Link>
        <Link href="/messages">Tin nhắn</Link>
        <Link href="/settings/privacy">Quyền riêng tư</Link>
      </nav>
      {(role === "RECRUITER" || role === "ADMIN") && <nav aria-label="Tuyển dụng">
        <h2>Dành cho doanh nghiệp</h2>
        <Link href="/recruiter/jobs/new">Đăng tin tuyển dụng</Link>
        <Link href="/recruiter/dashboard">Quản lý tuyển dụng</Link>
        <Link href="/recruiter/analytics">Thống kê tuyển dụng</Link>
      </nav>}
    </div>
  </footer>;
}
