"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";
type Cv = { id: string; fileName: string; isPrimary: boolean };
export function ApplicationForm({ jobId }: { jobId: string }) {
  const [cvs, setCvs] = useState<Cv[]>([]),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  useEffect(() => {
    accountRequest("users/me/cv")
      .then(setCvs)
      .catch((cause) => {
        if (
          cause instanceof Error &&
          !cause.message.includes("Vui lòng đăng nhập")
        )
          setError(cause.message);
      })
      .finally(() => setLoaded(true));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await accountRequest("applications", "POST", {
        jobId,
        cvFileId: data.cvFileId,
        coverLetter: data.coverLetter || null,
      });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi hồ sơ.");
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <p role="status">
        Đã gửi hồ sơ. <Link href="/applications">Theo dõi tình trạng</Link>
      </p>
    );
  if (!loaded) return <button disabled>Đang kiểm tra hồ sơ…</button>;
  if (!cvs.length)
    return (
      <p className="notice">
        <Link href="/auth/sign-in">Đăng nhập</Link> và tải CV lên hồ sơ để ứng
        tuyển.
      </p>
    );
  return (
    <form className="apply-form" onSubmit={submit}>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <label>
        Chọn CV
        <select
          name="cvFileId"
          defaultValue={cvs.find((cv) => cv.isPrimary)?.id || cvs[0].id}
        >
          {cvs.map((cv) => (
            <option key={cv.id} value={cv.id}>
              {cv.fileName}
              {cv.isPrimary ? " (CV chính)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        Lời nhắn cho nhà tuyển dụng
        <textarea name="coverLetter" rows={4} maxLength={5000} />
      </label>
      <button disabled={busy}>{busy ? "Đang gửi…" : "Nộp hồ sơ"}</button>
    </form>
  );
}
