"use client";
import { useEffect, useState } from "react";
import { Heart } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";

// Shared module-level store eliminates N+1 requests across job cards on /jobs
let cachedSavedIds: Set<string> | null = null;
let fetchPromise: Promise<Set<string>> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) fn();
}

function loadSavedIdsOnce(): Promise<Set<string>> {
  if (cachedSavedIds) return Promise.resolve(cachedSavedIds);
  if (!fetchPromise) {
    fetchPromise = accountRequest("users/me/saved-jobs/ids")
      .then((ids: unknown) => {
        cachedSavedIds = new Set(Array.isArray(ids) ? ids.map(String) : []);
        notifyListeners();
        return cachedSavedIds;
      })
      .catch(() => {
        cachedSavedIds = new Set();
        return cachedSavedIds;
      })
      .finally(() => {
        fetchPromise = null;
      });
  }
  return fetchPromise;
}

export function SaveJobButton({
  jobId,
  showLabel = false,
  className = "",
}: {
  jobId: string;
  showLabel?: boolean;
  className?: string;
}) {
  const [saved, setSaved] = useState<boolean>(() => Boolean(cachedSavedIds?.has(jobId)));
  const [ready, setReady] = useState<boolean>(() => Boolean(cachedSavedIds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!active || !cachedSavedIds) return;
      setSaved(cachedSavedIds.has(jobId));
      setReady(true);
    };
    listeners.add(sync);
    void loadSavedIdsOnce().then(() => sync());
    return () => {
      active = false;
      listeners.delete(sync);
    };
  }, [jobId]);

  async function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setError("");
    const prev = saved;
    const next = !prev;
    // Optimistic 0ms UI update
    setSaved(next);
    if (!cachedSavedIds) cachedSavedIds = new Set();
    if (next) cachedSavedIds.add(jobId);
    else cachedSavedIds.delete(jobId);
    notifyListeners();

    setBusy(true);
    try {
      await accountRequest(`jobs/${jobId}/save`, prev ? "DELETE" : "POST");
    } catch (cause) {
      // Rollback optimistic update on failure (e.g., not logged in)
      setSaved(prev);
      if (prev) cachedSavedIds.add(jobId);
      else cachedSavedIds.delete(jobId);
      notifyListeners();
      setError(
        cause instanceof Error ? cause.message : "Vui lòng đăng nhập để quan tâm việc làm.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="save-job-control">
      <button
        type="button"
        className={`heart-save-btn ${saved ? "is-saved" : ""} ${showLabel ? "has-label" : ""} ${className}`}
        aria-pressed={saved}
        disabled={!ready && busy}
        onClick={toggle}
        title={saved ? "Bỏ quan tâm việc làm này" : "Quan tâm việc làm này"}
        aria-label={saved ? "Bỏ quan tâm việc làm" : "Quan tâm việc làm"}
      >
        <Heart
          size={showLabel ? 18 : 18}
          weight={saved ? "fill" : "bold"}
          aria-hidden="true"
        />
        {showLabel && <span>{saved ? "Đã quan tâm" : "Quan tâm"}</span>}
      </button>
      {error && (
        <small role="status" className="save-job-error">
          {error}
        </small>
      )}
      {ready && (
        <span className="sr-only" aria-live="polite">
          {saved ? "Đã thêm vào danh sách việc làm quan tâm" : "Đã bỏ quan tâm việc làm"}
        </span>
      )}
    </span>
  );
}
