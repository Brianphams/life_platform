"use client";

import { SealCheck, ShieldCheck } from "@phosphor-icons/react";

export type StarTierCode = "NONE" | "GOLD" | "BLUE" | "GREEN";
export type VerificationStatusCode =
  | "UNVERIFIED"
  | "EMAIL_VERIFIED"
  | "FULL_VERIFIED";

const ACTIVITY_TIER_META: Record<
  Exclude<StarTierCode, "NONE">,
  { label: string; tooltip: string; className: string }
> = {
  GOLD: {
    label: "Tích xanh · Thành viên đã xác minh",
    tooltip: "Tích xanh · Thành viên đã xác minh danh tính trên HMB Life",
    className: "is-verified-blue",
  },
  BLUE: {
    label: "Tích xanh dương · Vững chuyên môn",
    tooltip: "Tích xanh dương · Đã vượt qua nhiều bài kiểm tra chuyên môn đạt chuẩn trên HMB Life",
    className: "is-verified-deep-blue",
  },
  GREEN: {
    label: "Tích xanh lá · Chuyên gia luyện thi",
    tooltip: "Tích xanh lá · Năng lực chuyên môn xuất sắc qua hệ thống kiểm tra trên HMB Life",
    className: "is-verified-green",
  },
};

export function resolveDisplayStarTier(input: {
  starTier?: string | null;
  verificationStatus?: string | null;
  isVerified?: boolean | null;
}): StarTierCode {
  const raw = String(input.starTier ?? "").trim().toUpperCase();
  if (raw === "GOLD" || raw === "BLUE" || raw === "GREEN") return raw;
  if (raw === "NONE") return "NONE";
  const ver = String(input.verificationStatus || "").toUpperCase();
  if (ver === "FULL_VERIFIED" || input.isVerified) return "GOLD";
  return "NONE";
}

export function resolveIsIdentityVerified(input: {
  verificationStatus?: string | null;
  isVerified?: boolean | null;
}): VerificationStatusCode {
  const ver = String(input.verificationStatus || "").toUpperCase();
  if (ver === "FULL_VERIFIED" || input.isVerified) return "FULL_VERIFIED";
  if (ver === "EMAIL_VERIFIED") return "EMAIL_VERIFIED";
  return "UNVERIFIED";
}

/**
 * Loại 1 — Tích tích cực (Activity Tier Checkmark):
 * Icon-only scalloped checkmark rendered right next to the user's name/ID.
 */
export function UserStarBadge({
  starTier,
  verificationStatus,
  isVerified,
  size = 16,
}: {
  starTier?: string | null;
  verificationStatus?: string | null;
  isVerified?: boolean | null;
  showLabel?: boolean;
  showEmailBadge?: boolean;
  size?: number;
}) {
  const tier = resolveDisplayStarTier({ starTier, verificationStatus, isVerified });
  if (tier === "NONE") return null;
  const meta = ACTIVITY_TIER_META[tier];
  return (
    <span
      className={`user-verified-check ${meta.className}`}
      title={meta.tooltip}
      aria-label={meta.label}
    >
      <SealCheck size={size} weight="fill" />
    </span>
  );
}

/**
 * Loại 2 — Tích đã Verified (Identity Verification Badge):
 * Placed beside the user's location / address ("phần vị trí / địa chỉ") on profiles & cards.
 */
export function UserVerifiedBadge({
  verificationStatus,
  isVerified,
  compact = false,
  iconOnly = false,
  showEmailBadge = false,
  size = 14,
}: {
  verificationStatus?: string | null;
  isVerified?: boolean | null;
  compact?: boolean;
  iconOnly?: boolean;
  showEmailBadge?: boolean;
  size?: number;
}) {
  const status = resolveIsIdentityVerified({ verificationStatus, isVerified });
  if (status === "UNVERIFIED") return null;
  if (status === "EMAIL_VERIFIED" && !showEmailBadge) return null;

  const isFull = status === "FULL_VERIFIED";
  const label = isFull ? "Đã xác minh" : "Xác minh Email";
  const tooltip = isFull
    ? "Tài khoản đã xác minh danh tính (Verified)"
    : "Đã xác thực địa chỉ email";

  if (iconOnly) {
    return (
      <span
        className={`user-verified-loc-icon ${isFull ? "is-full" : "is-email"}`}
        title={tooltip}
        aria-label={label}
      >
        <ShieldCheck size={size} weight="fill" />
      </span>
    );
  }

  return (
    <span
      className={`user-verified-loc-badge ${isFull ? "is-full" : "is-email"} ${
        compact ? "is-compact" : ""
      }`}
      title={tooltip}
      aria-label={label}
    >
      <ShieldCheck size={size} weight="fill" />
      <span>{label}</span>
    </span>
  );
}
