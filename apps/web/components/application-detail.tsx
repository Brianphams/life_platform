"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
type Application = {
  id: string;
  status: string;
  appliedAt: string;
  coverLetter?: string | null;
  job: { id: string; title: string; company?: { name: string } };
  cvFile: { fileName: string };
  offer?: {
    salaryAmount: number;
    salaryCurrency: string;
    startDate?: string;
    responseDeadline?: string;
    status: string;
  } | null;
  statusHistory: {
    id: string;
    fromStatus?: string;
    toStatus: string;
    changedAt: string;
    note?: string;
  }[];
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
export function ApplicationDetail({ id }: { id: string }) {
  const [item, setItem] = useState<Application | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [role, setRole] = useState(""),
    [offer, setOffer] = useState({
      salaryAmount: "",
      salaryCurrency: "VND",
      startDate: "",
      responseDeadline: "",
      note: "",
    });
  async function load() {
    setItem(await accountRequest(`applications/${id}`));
  }
  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được hồ sơ."),
    );
  }, [id]);
  useEffect(() => {
    void fetch("/api/v1/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((user) => setRole(user?.role || ""))
      .catch(() => undefined);
  }, []);
  async function respond(action: "accept" | "decline") {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/offer/respond`, "POST", {
        action,
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không phản hồi được đề nghị.");
    } finally {
      setBusy(false);
    }
  }
  async function sendOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await accountRequest(`applications/${id}/offer`, "POST", {
        ...offer,
        startDate: offer.startDate || null,
        salaryAmount: Number(offer.salaryAmount),
      });
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể gửi đề nghị tuyển dụng.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!item)
    return (
      <section className="account-page">
        <h1>Chi tiết hồ sơ</h1>
        {error ? (
          <p role="alert" className="form-error">
            {error}
          </p>
        ) : (
          <p role="status">Đang tải hồ sơ…</p>
        )}
      </section>
    );
  return (
    <section className="account-page">
      <Link href="/applications">← Hồ sơ ứng tuyển</Link>
      <p className="eyebrow">{labels[item.status] || item.status}</p>
      <h1>{item.job.title}</h1>
      <p>{item.job.company?.name || "Công ty"}</p>
      <div className="application-detail-grid">
        <article className="panel">
          <h2>Tiến trình hồ sơ</h2>
          <ol className="status-timeline">
            {[...item.statusHistory].reverse().map((step) => (
              <li key={step.id}>
                <strong>{labels[step.toStatus] || step.toStatus}</strong>
                <small>
                  {new Date(step.changedAt).toLocaleString("vi-VN")}
                </small>
                {step.note && <p>{step.note}</p>}
              </li>
            ))}
          </ol>
        </article>
        <aside className="panel">
          <h2>Thông tin đã gửi</h2>
          <p>CV: {item.cvFile.fileName}</p>
          {item.coverLetter && (
            <>
              <h3>Lời nhắn</h3>
              <p className="preserve-lines">{item.coverLetter}</p>
            </>
          )}
          {item.offer?.status === "PENDING" && item.status === "OFFER" && (
            <section className="offer-panel">
              <h3>Đề nghị tuyển dụng</h3>
              <p>
                Mức lương:{" "}
                {formatDotNumber(item.offer.salaryAmount)}{" "}
                {item.offer.salaryCurrency}
              </p>
              {item.offer.startDate && (
                <p>
                  Dự kiến bắt đầu:{" "}
                  {new Date(item.offer.startDate).toLocaleDateString("vi-VN")}
                </p>
              )}
              {item.offer.responseDeadline && (
                <p>
                  Phản hồi trước:{" "}
                  {new Date(item.offer.responseDeadline).toLocaleDateString(
                    "vi-VN",
                  )}
                </p>
              )}
              <div className="row">
                <button disabled={busy} onClick={() => respond("accept")}>
                  Chấp nhận
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => respond("decline")}
                >
                  Từ chối
                </button>
              </div>
            </section>
          )}
          {["RECRUITER", "ADMIN"].includes(role) &&
            !item.offer &&
            ["APPLIED", "AI_SCREENING", "HR_REVIEW", "INTERVIEW"].includes(
              item.status,
            ) && (
              <form className="offer-panel" onSubmit={sendOffer}>
                <h3>Gửi đề nghị tuyển dụng</h3>
                <label>
                  Mức lương
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    required
                    value={offer.salaryAmount}
                    onChange={(event) =>
                      setOffer({ ...offer, salaryAmount: event.target.value })
                    }
                  />
                </label>
                <label>
                  Đơn vị tiền tệ
                  <select
                    value={offer.salaryCurrency}
                    onChange={(event) =>
                      setOffer({ ...offer, salaryCurrency: event.target.value })
                    }
                  >
                    <option value="VND">VND</option>
                    <option value="USD">USD</option>
                  </select>
                </label>
                <label>
                  Ngày bắt đầu
                  <input
                    type="date"
                    value={offer.startDate}
                    onChange={(event) =>
                      setOffer({ ...offer, startDate: event.target.value })
                    }
                  />
                </label>
                <label>
                  Hạn phản hồi
                  <input
                    type="datetime-local"
                    required
                    value={offer.responseDeadline}
                    onChange={(event) =>
                      setOffer({
                        ...offer,
                        responseDeadline: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Lời nhắn
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={offer.note}
                    onChange={(event) =>
                      setOffer({ ...offer, note: event.target.value })
                    }
                  />
                </label>
                <button disabled={busy}>
                  {busy ? "Đang gửi…" : "Gửi offer"}
                </button>
              </form>
            )}
        </aside>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
