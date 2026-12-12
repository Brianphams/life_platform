"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";

type Applicant = {
  id: string;
  status: string;
  appliedAt: string;
  coverLetter?: string | null;
  cvFile: { id: string; fileName: string; fileUrl: string };
  candidate: {
    id: string;
    profile?: {
      fullName?: string;
      headline?: string;
    } | null;
  };
  aiResult?: { overallScore?: number } | null;
};
const labels: Record<string, string> = {
  APPLIED: "Đã nhận",
  AI_SCREENING: "Đang sàng lọc",
  HR_REVIEW: "Đang xem xét",
  INTERVIEW: "Phỏng vấn",
  OFFER: "Đề nghị tuyển dụng",
  HIRED: "Đã tuyển",
  REJECTED: "Đã kết thúc",
  WITHDRAWN: "Đã rút",
};

export function RecruiterApplicants({ jobId }: { jobId: string }) {
  const [items, setItems] = useState<Applicant[]>([]),
    [job, setJob] = useState<{ title: string } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  async function load() {
    const [list, posting] = await Promise.all([
      accountRequest(`applications/job/${jobId}`),
      accountRequest(`jobs/${jobId}`),
    ]);
    setItems(list);
    setJob(posting);
  }
  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được hồ sơ."),
    );
  }, [jobId]);
  async function change(id: string, status: string) {
    setBusy(id);
    setError("");
    try {
      await accountRequest(`applications/${id}/status`, "PATCH", { status });
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không cập nhật được trạng thái.",
      );
    } finally {
      setBusy("");
    }
  }
  async function rescreen(id: string) {
    setBusy(id);
    setError("");
    try {
      await accountRequest(`applications/${id}/rescreen`, "POST", {});
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể xếp hàng sàng lọc.");
    } finally {
      setBusy("");
    }
  }
  async function schedule(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(id);
    setError("");
    try {
      await accountRequest(`applications/${id}/schedule-interview`, "POST", {
        interviewAt: new Date(String(values.interviewAt)).toISOString(),
        note: values.note,
      });
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể lên lịch phỏng vấn.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="account-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <Link href="/recruiter/dashboard">← Không gian tuyển dụng</Link>
          <h1>{job ? `Ứng viên · ${job.title}` : "Ứng viên"}</h1>
        </div>
        <Link
          className="btn btn-outline"
          href={`/workspace?tab=hr&jobId=${encodeURIComponent(jobId)}&kit=1`}
        >
          Tạo bộ câu hỏi & Phiếu chấm chuẩn →
        </Link>
      </div>
      <p>
        Xem hồ sơ và quản lý tiến trình tuyển dụng. Điểm AI chỉ là tín hiệu tham
        khảo.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!job && !error && <p role="status">Đang tải hồ sơ…</p>}
      {job && !items.length && (
        <div className="empty">
          <h2>Chưa có ứng viên</h2>
          <p>Hồ sơ mới sẽ xuất hiện tại đây.</p>
        </div>
      )}
      <ul className="application-list applicant-list">
        {items.map((app) => {
          const profile = app.candidate.profile;
          const name = profile?.fullName || "Ứng viên";
          return (
            <li key={app.id}>
              <div>
                <strong>{name}</strong>
                <p>{profile?.headline || "Chưa có tiêu đề hồ sơ"}</p>
                <p>{app.coverLetter || "Không có thư giới thiệu."}</p>
                <a href={app.cvFile.fileUrl} target="_blank" rel="noreferrer">
                  Mở CV: {app.cvFile.fileName}
                </a>
              </div>
              <div className="applicant-meta">
                <span>{labels[app.status] || app.status}</span>
                {typeof app.aiResult?.overallScore === "number" && (
                  <small>Gợi ý AI: {app.aiResult.overallScore}/100</small>
                )}
                <small>
                  {new Date(app.appliedAt).toLocaleDateString("vi-VN")}
                </small>
              </div>
              <div className="applicant-actions">
                <Link href={`/applications/${app.id}`}>Chi tiết hồ sơ</Link>
                {app.status === "APPLIED" && (
                  <button
                    disabled={!!busy}
                    onClick={() => change(app.id, "HR_REVIEW")}
                  >
                    Xem xét
                  </button>
                )}
                {["APPLIED", "AI_SCREENING", "HR_REVIEW"].includes(
                  app.status,
                ) && (
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => rescreen(app.id)}
                  >
                    Sàng lọc lại
                  </button>
                )}
                {app.status === "HR_REVIEW" && (
                  <form
                    className="interview-form"
                    onSubmit={(event) => void schedule(event, app.id)}
                  >
                    <label>
                      Thời gian phỏng vấn
                      <input
                        name="interviewAt"
                        type="datetime-local"
                        required
                      />
                    </label>
                    <label>
                      Ghi chú
                      <input name="note" maxLength={2000} />
                    </label>
                    <button className="secondary" disabled={!!busy}>
                      Lên lịch phỏng vấn
                    </button>
                  </form>
                )}
                {["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(
                  app.status,
                ) && (
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => change(app.id, "REJECTED")}
                  >
                    Kết thúc
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
