"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { accountRequest } from "../lib/account";
type Application = {
  id: string;
  status: string;
  appliedAt: string;
  job: { id: string; title: string; company: { name: string } };
};
const status: Record<string, string> = {
  APPLIED: "Đã nhận",
  AI_SCREENING: "Đang xử lý CV",
  HR_REVIEW: "Đang xem xét",
  INTERVIEW: "Phỏng vấn",
  OFFER: "Đề nghị tuyển dụng",
  HIRED: "Đã tuyển",
  REJECTED: "Đã kết thúc",
  WITHDRAWN: "Đã rút",
};
export function ApplicationList() {
  const [items, setItems] = useState<Application[]>([]),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  useEffect(() => {
    accountRequest("applications/me")
      .then(setItems)
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Không thể tải hồ sơ ứng tuyển.",
        ),
      )
      .finally(() => setReady(true));
  }, []);
  return (
    <section className="account-page">
      <h1>Hồ sơ ứng tuyển</h1>
      <p>Theo dõi cập nhật từ nhà tuyển dụng.</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!ready && <p role="status">Đang tải hồ sơ…</p>}
      {ready && !error && !items.length && (
        <div className="empty">
          <h2>Bạn chưa ứng tuyển công việc nào.</h2>
          <Link className="button" href="/jobs">
            Tìm việc làm
          </Link>
        </div>
      )}
      <ul className="application-list">
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <Link href={`/jobs/${item.job.id}`}>
                <strong>{item.job.title}</strong>
              </Link>
              <p>{item.job.company.name}</p>
            </div>
            <span>{status[item.status] || item.status}</span>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <Link
                href={`/career-growth?mode=mock&jobId=${encodeURIComponent(item.job.id)}`}
              >
                Chuẩn bị phỏng vấn
              </Link>
              <Link href={`/applications/${item.id}`}>Chi tiết</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
