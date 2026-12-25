"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";
import {
  HrAiScreeningPanel,
  type HrApplicantItem,
} from "./hr-ai-screening-panel";

export function RecruiterApplicants({ jobId }: { jobId: string }) {
  const [items, setItems] = useState<HrApplicantItem[]>([]);
  const [job, setJob] = useState<{ title: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const [list, posting] = await Promise.all([
      accountRequest(`applications/job/${jobId}`),
      accountRequest(`jobs/${jobId}`),
    ]);
    setItems(Array.isArray(list) ? list : []);
    setJob(posting);
  }, [jobId]);

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được hồ sơ."),
    );
  }, [load]);

  async function changeStatus(id: string, status: string) {
    setError("");
    setNotice("");
    try {
      await accountRequest(`applications/${id}/status`, "PATCH", { status });
      setNotice("Đã cập nhật trạng thái ứng viên.");
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không cập nhật được trạng thái.",
      );
    }
  }

  async function scheduleInterview(
    event: React.FormEvent<HTMLFormElement>,
    id: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setError("");
    setNotice("");
    try {
      await accountRequest(`applications/${id}/schedule-interview`, "POST", {
        interviewAt: new Date(String(values.interviewAt)).toISOString(),
        note: values.note,
      });
      setNotice("Đã đặt lịch phỏng vấn và gửi thông báo tới ứng viên.");
      form.reset();
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể lên lịch phỏng vấn.",
      );
    }
  }

  return (
    <section className="account-page">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Link href="/workspace">← Không gian Doanh nghiệp</Link>
          <h1>{job ? `Ứng viên & AI Sàng lọc · ${job.title}` : "Ứng viên & AI Sàng lọc"}</h1>
        </div>
        <Link
          className="btn btn-outline"
          href={`/workspace?tab=hr&jobId=${encodeURIComponent(jobId)}&kit=1`}
        >
          Tạo bộ câu hỏi &amp; Phiếu chấm chuẩn →
        </Link>
      </div>
      <p>
        Lọc CV đa tiêu chí (xuyên nội dung CV, điểm AI, kỹ năng, kinh nghiệm), chấm điểm AI tức thì, so sánh ứng viên cạnh nhau và xuất danh sách Shortlist CSV.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" style={{ color: "#047857", fontWeight: 600 }}>
          {notice}
        </p>
      )}
      {!job && !error && <p role="status">Đang tải hồ sơ…</p>}
      {job && !items.length && (
        <div className="empty">
          <h2>Chưa có ứng viên</h2>
          <p>Hồ sơ mới sẽ xuất hiện tại đây.</p>
        </div>
      )}
      {job && items.length > 0 && (
        <HrAiScreeningPanel
          jobId={jobId}
          jobTitle={job.title}
          applicants={items}
          onReload={load}
          onStatusChange={changeStatus}
          onScheduleInterview={scheduleInterview}
          onNotice={setNotice}
          onError={setError}
        />
      )}
    </section>
  );
}
