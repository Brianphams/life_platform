"use client";
import { useState } from "react";
import { UserPlus, UserMinus } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

export function FollowButton({
  userId,
  initialFollowing,
  initialCount,
  followingCount,
}: {
  userId: string;
  initialFollowing: boolean;
  initialCount: number;
  followingCount: number;
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const result = await accountRequest(
        `social/users/${userId}/follow`,
        following ? "DELETE" : "POST",
      );
      setFollowing(Boolean(result.following));
      setCount(Number(result.followerCount) || 0);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Chưa cập nhật được theo dõi.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="profile-follow-action">
      <div className="profile-stat-line" aria-live="polite">
        <span>
          <strong>{formatDotNumber(count)}</strong> người theo dõi
        </span>
        <span>
          <strong>{formatDotNumber(followingCount)}</strong> đang theo dõi
        </span>
      </div>
      <button
        className={following ? "btn btn-outline" : "btn btn-primary"}
        type="button"
        disabled={busy}
        onClick={() => void toggle()}
        aria-pressed={following}
      >
        {following ? <UserMinus size={18} /> : <UserPlus size={18} />}
        {busy ? "Đang cập nhật…" : following ? "Đang theo dõi" : "Theo dõi"}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
