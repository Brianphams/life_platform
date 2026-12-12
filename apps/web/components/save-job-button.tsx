"use client";
import { useEffect, useState } from "react";
import { accountRequest } from "../lib/account";
export function SaveJobButton({ jobId }: { jobId: string }) {
  const [saved, setSaved] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    accountRequest("users/me/saved-jobs/ids")
      .then((ids: string[]) => setSaved(ids.includes(jobId)))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [jobId]);
  async function toggle() {
    setError("");
    try {
      await accountRequest(`jobs/${jobId}/save`, saved ? "DELETE" : "POST");
      setSaved(!saved);
      setReady(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể lưu việc làm.",
      );
    }
  }
  return (
    <span className="save-job-control">
      <button
        type="button"
        className={`bookmark-btn ${saved ? "saved" : ""}`}
        aria-pressed={saved}
        disabled={!ready}
        onClick={toggle}
        title={saved ? "Đã lưu việc làm" : "Lưu việc làm"}
        aria-label={saved ? "Bỏ lưu việc làm" : "Lưu việc làm"}
      >
        <svg
          width="16"
          height="16"
          fill={saved ? "currentColor" : "none"}
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
      </button>
      {error && (
        <small role="status" className="save-job-error">
          {error}
        </small>
      )}
      {ready && (
        <span className="sr-only" aria-live="polite">
          {saved ? "Đã lưu việc làm" : "Đã bỏ lưu việc làm"}
        </span>
      )}
    </span>
  );
}
