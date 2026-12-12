"use client";
import dynamic from "next/dynamic";

const CvEditor = dynamic(() => import("./cv/cv-editor"), {
  ssr: false,
  loading: () => (
    <div className="portal-container">
      <p role="status">Đang tải trình tạo CV…</p>
    </div>
  ),
});

export function CvStudioLoader() {
  return <CvEditor />;
}
