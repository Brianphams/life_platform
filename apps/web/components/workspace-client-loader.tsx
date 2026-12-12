"use client";
import dynamic from "next/dynamic";

const CompanyWorkspace = dynamic(() => import("./company-workspace"), {
  ssr: false,
  loading: () => (
    <div className="portal-container">
      <p role="status">Đang khởi tạo Không gian Quản trị Doanh nghiệp & HR…</p>
    </div>
  ),
});

export function WorkspaceClientLoader() {
  return <CompanyWorkspace />;
}
