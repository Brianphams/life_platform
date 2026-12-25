"use client";
import { useEffect, useState } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
type Company = { id: string; name: string };
type Metric = {
  jobs: { status: string; total: number }[];
  applications: { status: string; total: number }[];
  scores: { averageScore: number | null };
};
export function RecruiterAnalytics() {
  const [companies, setCompanies] = useState<Company[]>([]),
    [selected, setSelected] = useState(""),
    [metric, setMetric] = useState<Metric | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    void accountRequest("companies?mine=true")
      .then((rows: Company[]) => {
        setCompanies(rows);
        if (rows[0]) setSelected(rows[0].id);
      })
      .catch((cause) =>
        setError(
          cause instanceof Error ? cause.message : "Không tải được công ty.",
        ),
      );
  }, []);
  useEffect(() => {
    if (!selected) return;
    void accountRequest(`companies/${selected}/analytics`)
      .then(setMetric)
      .catch((cause) =>
        setError(
          cause instanceof Error ? cause.message : "Không tải được số liệu.",
        ),
      );
  }, [selected]);
  const total = (rows: { total: number }[] = []) =>
    rows.reduce((sum, row) => sum + Number(row.total), 0);
  return (
    <section className="account-page">
      <p className="eyebrow">BẢNG ĐIỀU KHIỂN TUYỂN DỤNG</p>
      <h1>Thống kê tuyển dụng</h1>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <label>
        Công ty
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>
      </label>
      {!companies.length && !error ? (
        <p>Chưa có công ty tuyển dụng.</p>
      ) : (
        metric && (
          <>
            <div className="analytics-grid">
              <article className="panel">
                <span>Tin tuyển dụng</span>
                <strong>{formatDotNumber(total(metric.jobs))}</strong>
              </article>
              <article className="panel">
                <span>Hồ sơ ứng tuyển</span>
                <strong>{formatDotNumber(total(metric.applications))}</strong>
              </article>
              <article className="panel">
                <span>Điểm sàng lọc trung bình</span>
                <strong>
                  {metric.scores.averageScore == null
                    ? "—"
                    : Math.round(metric.scores.averageScore)}
                </strong>
              </article>
            </div>
            <div className="form-columns">
              <section className="panel">
                <h2>Tin theo trạng thái</h2>
                <ul>
                  {metric.jobs.map((row) => (
                    <li key={row.status}>
                      {row.status}: {formatDotNumber(row.total)}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="panel">
                <h2>Hồ sơ theo trạng thái</h2>
                <ul>
                  {metric.applications.map((row) => (
                    <li key={row.status}>
                      {row.status}: {formatDotNumber(row.total)}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )
      )}
    </section>
  );
}
