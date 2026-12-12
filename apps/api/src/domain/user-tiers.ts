import type { Database, Row } from "./database.js";

export type VerificationStatus =
  | "UNVERIFIED"
  | "EMAIL_VERIFIED"
  | "FULL_VERIFIED";
export type StarTier = "NONE" | "GOLD" | "BLUE" | "GREEN";
export type StarTierMode = "AUTO" | "MANUAL";
export type StarRuleMode = "HYBRID" | "CV_ONLY" | "INTERVIEW_ONLY";
export type CvCountMode = "DISTINCT_JOBS" | "ALL_APPLICATIONS";

export interface StarTierConfig {
  mode: StarRuleMode;
  countMode: CvCountMode;
  blueCvThreshold: number;
  blueInterviewThreshold: number;
  greenCvThreshold: number;
  greenInterviewThreshold: number;
  autoUpgradeEnabled: boolean;
}

export const DEFAULT_STAR_TIER_CONFIG: StarTierConfig = {
  mode: "HYBRID",
  countMode: "DISTINCT_JOBS",
  blueCvThreshold: 5,
  blueInterviewThreshold: 1,
  greenCvThreshold: 20,
  greenInterviewThreshold: 2,
  autoUpgradeEnabled: true,
};

export function normalizeStarTierConfig(raw: unknown): StarTierConfig {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawMode = String(obj.mode || DEFAULT_STAR_TIER_CONFIG.mode).toUpperCase();
  const mode: StarRuleMode =
    rawMode === "CV_ONLY" || rawMode === "INTERVIEW_ONLY" ? rawMode : "HYBRID";
  const countMode: CvCountMode =
    String(obj.countMode || "").toUpperCase() === "ALL_APPLICATIONS"
      ? "ALL_APPLICATIONS"
      : "DISTINCT_JOBS";

  const blueCv = Math.max(
    1,
    Math.min(500, Math.round(Number(obj.blueCvThreshold ?? DEFAULT_STAR_TIER_CONFIG.blueCvThreshold) || 5)),
  );
  const greenCv = Math.max(
    blueCv + 1,
    Math.min(2000, Math.round(Number(obj.greenCvThreshold ?? DEFAULT_STAR_TIER_CONFIG.greenCvThreshold) || 20)),
  );
  const blueIv = Math.max(
    0,
    Math.min(100, Math.round(Number(obj.blueInterviewThreshold ?? DEFAULT_STAR_TIER_CONFIG.blueInterviewThreshold))),
  );
  const greenIv = Math.max(
    0,
    Math.min(500, Math.round(Number(obj.greenInterviewThreshold ?? DEFAULT_STAR_TIER_CONFIG.greenInterviewThreshold))),
  );

  return {
    mode,
    countMode,
    blueCvThreshold: blueCv,
    blueInterviewThreshold: Number.isFinite(blueIv) ? blueIv : 1,
    greenCvThreshold: greenCv,
    greenInterviewThreshold: Number.isFinite(greenIv) ? greenIv : 2,
    autoUpgradeEnabled: obj.autoUpgradeEnabled !== false,
  };
}

/**
 * Pure deterministic Star Tier computation (supports HYBRID, CV_ONLY, INTERVIEW_ONLY).
 * Requires FULL_VERIFIED to unlock colored stars (GOLD -> BLUE -> GREEN).
 */
export function computeAutoStarTier(
  input: {
    verificationStatus: VerificationStatus;
    cvCount: number;
    interviewCount: number;
  },
  config: StarTierConfig = DEFAULT_STAR_TIER_CONFIG,
): StarTier {
  if (input.verificationStatus !== "FULL_VERIFIED") return "NONE";

  const cv = Math.max(0, Number(input.cvCount || 0));
  const iv = Math.max(0, Number(input.interviewCount || 0));

  if (config.mode === "CV_ONLY") {
    if (cv >= config.greenCvThreshold) return "GREEN";
    if (cv >= config.blueCvThreshold) return "BLUE";
    return "GOLD";
  }

  if (config.mode === "INTERVIEW_ONLY") {
    const gIv = Math.max(1, config.greenInterviewThreshold);
    const bIv = Math.max(1, config.blueInterviewThreshold);
    if (iv >= gIv) return "GREEN";
    if (iv >= bIv) return "BLUE";
    return "GOLD";
  }

  // HYBRID (Recommended):
  // GREEN: >= greenCvThreshold AND >= greenInterviewThreshold (if > 0)
  // BLUE : >= blueCvThreshold OR (>= blueInterviewThreshold if > 0)
  // GOLD : FULL_VERIFIED baseline
  const meetsGreen =
    cv >= config.greenCvThreshold &&
    (config.greenInterviewThreshold <= 0 || iv >= config.greenInterviewThreshold);
  if (meetsGreen) return "GREEN";

  const meetsBlue =
    cv >= config.blueCvThreshold ||
    (config.blueInterviewThreshold > 0 && iv >= config.blueInterviewThreshold);
  if (meetsBlue) return "BLUE";

  return "GOLD";
}

export function resolveEffectiveVerificationStatus(row: Row): VerificationStatus {
  const raw = String(row.verificationStatus || row.verification_status || "").toUpperCase();
  if (raw === "FULL_VERIFIED" || raw === "EMAIL_VERIFIED" || raw === "UNVERIFIED") {
    return raw;
  }
  return row.isVerified || row.is_verified ? "FULL_VERIFIED" : "UNVERIFIED";
}

export function resolveEffectiveStarTier(row: Row): StarTier {
  const raw = String(row.starTier || row.star_tier || "").toUpperCase();
  const mode = String(row.starTierMode || row.star_tier_mode || "AUTO").toUpperCase();
  if (raw === "GOLD" || raw === "BLUE" || raw === "GREEN") {
    return raw;
  }
  if (raw === "NONE") {
    if (mode === "MANUAL") return "NONE";
    return resolveEffectiveVerificationStatus(row) === "FULL_VERIFIED" ? "GOLD" : "NONE";
  }
  return resolveEffectiveVerificationStatus(row) === "FULL_VERIFIED" ? "GOLD" : "NONE";
}

export async function getStarTierConfig(db: Database): Promise<StarTierConfig> {
  const row = await db
    .one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key='user_star_tier_config' LIMIT 1",
    )
    .catch(() => null);
  if (!row?.val) return { ...DEFAULT_STAR_TIER_CONFIG };
  try {
    const parsed = typeof row.val === "string" ? JSON.parse(row.val) : row.val;
    return normalizeStarTierConfig(parsed);
  } catch {
    return { ...DEFAULT_STAR_TIER_CONFIG };
  }
}

export async function saveStarTierConfig(
  db: Database,
  input: Partial<StarTierConfig>,
  adminId: string,
): Promise<StarTierConfig> {
  const current = await getStarTierConfig(db);
  const next = normalizeStarTierConfig({ ...current, ...input });
  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES ('user_star_tier_config', ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [JSON.stringify(next), adminId],
  );
  return next;
}

export interface UserActivityCounts {
  totalCvCount: number;
  distinctJobCvCount: number;
  interviewCount: number;
  offerOrHiredCount: number;
}

export async function getUserActivityCountsMap(
  db: Database,
  userIds?: string[],
): Promise<Map<string, UserActivityCounts>> {
  const map = new Map<string, UserActivityCounts>();
  let rows: Row[] = [];
  if (userIds && userIds.length === 0) return map;

  if (userIds && userIds.length > 0) {
    const placeholders = userIds.map(() => "?").join(",");
    rows = await db.all(
      `SELECT candidate_id AS userId,
              COUNT(*) AS totalCvCount,
              COUNT(DISTINCT job_id) AS distinctJobCvCount,
              SUM(CASE WHEN status IN ('INTERVIEW','OFFER','HIRED') OR interview_scheduled_at IS NOT NULL THEN 1 ELSE 0 END) AS interviewCount,
              SUM(CASE WHEN status IN ('OFFER','HIRED') THEN 1 ELSE 0 END) AS offerOrHiredCount
       FROM applications
       WHERE candidate_id IN (${placeholders}) AND status <> 'WITHDRAWN'
       GROUP BY candidate_id`,
      userIds,
    );
  } else {
    rows = await db.all(
      `SELECT candidate_id AS userId,
              COUNT(*) AS totalCvCount,
              COUNT(DISTINCT job_id) AS distinctJobCvCount,
              SUM(CASE WHEN status IN ('INTERVIEW','OFFER','HIRED') OR interview_scheduled_at IS NOT NULL THEN 1 ELSE 0 END) AS interviewCount,
              SUM(CASE WHEN status IN ('OFFER','HIRED') THEN 1 ELSE 0 END) AS offerOrHiredCount
       FROM applications
       WHERE status <> 'WITHDRAWN'
       GROUP BY candidate_id`,
    );
  }

  for (const r of rows) {
    map.set(String(r.userId), {
      totalCvCount: Number(r.totalCvCount || 0),
      distinctJobCvCount: Number(r.distinctJobCvCount || 0),
      interviewCount: Number(r.interviewCount || 0),
      offerOrHiredCount: Number(r.offerOrHiredCount || 0),
    });
  }
  return map;
}

const STAR_RANK_ORDER: Record<StarTier, number> = {
  NONE: 0,
  GOLD: 1,
  BLUE: 2,
  GREEN: 3,
};

const STAR_TIER_NAMES: Record<StarTier, string> = {
  NONE: "Chưa xếp hạng",
  GOLD: "Sao Vàng (Đã xác minh)",
  BLUE: "Sao Xanh nước biển (Tích cực)",
  GREEN: "Sao Xanh lá (Tinh hoa)",
};

export async function syncUserStarTier(
  db: Database,
  userId: string,
  notifyOnUpgrade = true,
): Promise<StarTier | null> {
  const user = await db.one(
    "SELECT id, is_verified AS isVerified, verification_status AS verificationStatus, star_tier AS starTier, star_tier_mode AS starTierMode FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
    [userId],
  );
  if (!user) return null;
  if (String(user.starTierMode || "AUTO").toUpperCase() === "MANUAL") {
    return resolveEffectiveStarTier(user);
  }
  const cfg = await getStarTierConfig(db);
  if (!cfg.autoUpgradeEnabled) return resolveEffectiveStarTier(user);

  const countsMap = await getUserActivityCountsMap(db, [userId]);
  const counts = countsMap.get(userId) || {
    totalCvCount: 0,
    distinctJobCvCount: 0,
    interviewCount: 0,
    offerOrHiredCount: 0,
  };
  const effectiveCv =
    cfg.countMode === "ALL_APPLICATIONS"
      ? counts.totalCvCount
      : counts.distinctJobCvCount;
  const nextTier = computeAutoStarTier(
    {
      verificationStatus: resolveEffectiveVerificationStatus(user),
      cvCount: effectiveCv,
      interviewCount: counts.interviewCount,
    },
    cfg,
  );
  const prevTier = resolveEffectiveStarTier(user);
  if (nextTier !== prevTier) {
    await db.run("UPDATE users SET star_tier=? WHERE id=?", [nextTier, userId]);
    if (notifyOnUpgrade && STAR_RANK_ORDER[nextTier] > STAR_RANK_ORDER[prevTier]) {
      await db
        .write("notifications", {
          userId,
          type: "STAR_TIER_UPGRADED",
          title: `Chúc mừng thăng hạng ${STAR_TIER_NAMES[nextTier]}`,
          body: `Dựa trên hoạt động nộp CV & phỏng vấn tích cực của bạn, hồ sơ đã được nâng lên ${STAR_TIER_NAMES[nextTier]}.`,
          data: { starTier: nextTier, url: "/profile" },
        })
        .catch(() => {});
    }
  }
  return nextTier;
}

export async function syncAllAutoStarTiers(db: Database): Promise<{
  updatedCount: number;
  totalChecked: number;
}> {
  const cfg = await getStarTierConfig(db);
  const users = await db.all(
    "SELECT id, is_verified AS isVerified, verification_status AS verificationStatus, star_tier AS starTier, star_tier_mode AS starTierMode FROM users WHERE deleted_at IS NULL",
  );
  const countsMap = await getUserActivityCountsMap(db);
  let updatedCount = 0;

  for (const u of users) {
    if (String(u.starTierMode || "AUTO").toUpperCase() === "MANUAL") continue;
    const c = countsMap.get(String(u.id)) || {
      totalCvCount: 0,
      distinctJobCvCount: 0,
      interviewCount: 0,
      offerOrHiredCount: 0,
    };
    const effectiveCv =
      cfg.countMode === "ALL_APPLICATIONS" ? c.totalCvCount : c.distinctJobCvCount;
    const nextTier = computeAutoStarTier(
      {
        verificationStatus: resolveEffectiveVerificationStatus(u),
        cvCount: effectiveCv,
        interviewCount: c.interviewCount,
      },
      cfg,
    );
    const currentTier = String(u.starTier || "NONE").toUpperCase();
    if (nextTier !== currentTier) {
      await db.run("UPDATE users SET star_tier=? WHERE id=?", [nextTier, u.id]);
      updatedCount++;
    }
  }
  return { updatedCount, totalChecked: users.length };
}

export async function getAdminCvAndStarAnalytics(db: Database, days = 14) {
  const safeDays = Math.max(7, Math.min(60, Math.round(days || 14)));
  const cfg = await getStarTierConfig(db);

  const [users, dailyRows, countsMap] = await Promise.all([
    db.all(
      `SELECT u.id, u.email, u.username, u.role, u.role_label AS roleLabel,
              u.is_verified AS isVerified, u.verification_status AS verificationStatus,
              u.star_tier AS starTier, u.star_tier_mode AS starTierMode,
              u.can_create_company AS canCreateCompany, u.created_at AS createdAt,
              p.full_name AS fullName, p.headline
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.deleted_at IS NULL
       ORDER BY u.created_at DESC LIMIT 200`,
    ),
    db.all(
      `SELECT DATE_FORMAT(applied_at, '%Y-%m-%d') AS day,
              COUNT(*) AS cvSubmitted,
              COUNT(DISTINCT candidate_id) AS uniqueApplicants,
              SUM(CASE WHEN status IN ('INTERVIEW','OFFER','HIRED') OR interview_scheduled_at IS NOT NULL THEN 1 ELSE 0 END) AS interviews
       FROM applications
       WHERE applied_at >= DATE_SUB(UTC_DATE(), INTERVAL ? DAY)
         AND status <> 'WITHDRAWN'
       GROUP BY DATE_FORMAT(applied_at, '%Y-%m-%d')
       ORDER BY day ASC`,
      [safeDays - 1],
    ),
    getUserActivityCountsMap(db),
  ]);

  // Fill every calendar day in range so chart has smooth continuous axis
  const dailyByDate = new Map<
    string,
    { cvSubmitted: number; uniqueApplicants: number; interviews: number }
  >();
  for (const r of dailyRows) {
    dailyByDate.set(String(r.day), {
      cvSubmitted: Number(r.cvSubmitted || 0),
      uniqueApplicants: Number(r.uniqueApplicants || 0),
      interviews: Number(r.interviews || 0),
    });
  }
  const dailyTrend: Array<{
    date: string;
    label: string;
    cvSubmitted: number;
    uniqueApplicants: number;
    interviews: number;
  }> = [];
  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    const hit = dailyByDate.get(iso) || {
      cvSubmitted: 0,
      uniqueApplicants: 0,
      interviews: 0,
    };
    dailyTrend.push({
      date: iso,
      label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
      ...hit,
    });
  }

  const verificationBreakdown = { UNVERIFIED: 0, EMAIL_VERIFIED: 0, FULL_VERIFIED: 0 };
  const starBreakdown = { NONE: 0, GOLD: 0, BLUE: 0, GREEN: 0 };
  const cvBuckets = [
    { key: "ZERO", label: "0 CV", count: 0 },
    { key: "LOW", label: `1–${Math.max(1, cfg.blueCvThreshold - 1)} CV`, count: 0 },
    {
      key: "MID",
      label: `${cfg.blueCvThreshold}–${Math.max(cfg.blueCvThreshold, cfg.greenCvThreshold - 1)} CV`,
      count: 0,
    },
    { key: "HIGH", label: `≥ ${cfg.greenCvThreshold} CV`, count: 0 },
  ];

  let totalApplicationsAllTime = 0;
  let totalInterviewsAllTime = 0;

  const leaderboard = users.map((u) => {
    const vs = resolveEffectiveVerificationStatus(u);
    const st = resolveEffectiveStarTier(u);
    verificationBreakdown[vs] += 1;
    starBreakdown[st] += 1;

    const c = countsMap.get(String(u.id)) || {
      totalCvCount: 0,
      distinctJobCvCount: 0,
      interviewCount: 0,
      offerOrHiredCount: 0,
    };
    totalApplicationsAllTime += c.totalCvCount;
    totalInterviewsAllTime += c.interviewCount;

    const effectiveCv =
      cfg.countMode === "ALL_APPLICATIONS" ? c.totalCvCount : c.distinctJobCvCount;
    if (effectiveCv === 0) cvBuckets[0].count += 1;
    else if (effectiveCv < cfg.blueCvThreshold) cvBuckets[1].count += 1;
    else if (effectiveCv < cfg.greenCvThreshold) cvBuckets[2].count += 1;
    else cvBuckets[3].count += 1;

    const recommendedTier = computeAutoStarTier(
      { verificationStatus: vs, cvCount: effectiveCv, interviewCount: c.interviewCount },
      cfg,
    );

    return {
      id: u.id,
      email: u.email,
      username: u.username,
      fullName: u.fullName || u.username || u.email,
      headline: u.headline || "",
      role: u.role,
      roleLabel: u.roleLabel || "",
      verificationStatus: vs,
      starTier: st,
      starTierMode: String(u.starTierMode || "AUTO").toUpperCase(),
      recommendedTier,
      canCreateCompany: Boolean(u.canCreateCompany),
      totalCvCount: c.totalCvCount,
      distinctJobCvCount: c.distinctJobCvCount,
      effectiveCvCount: effectiveCv,
      interviewCount: c.interviewCount,
      offerOrHiredCount: c.offerOrHiredCount,
    };
  });

  leaderboard.sort(
    (a, b) =>
      b.effectiveCvCount - a.effectiveCvCount ||
      b.interviewCount - a.interviewCount ||
      STAR_RANK_ORDER[b.starTier] - STAR_RANK_ORDER[a.starTier],
  );

  return {
    config: cfg,
    summary: {
      totalUsers: users.length,
      totalApplications: totalApplicationsAllTime,
      totalInterviews: totalInterviewsAllTime,
      interviewConversionRate:
        totalApplicationsAllTime > 0
          ? Math.round((totalInterviewsAllTime / totalApplicationsAllTime) * 1000) / 10
          : 0,
      verificationBreakdown,
      starBreakdown,
    },
    cvBuckets,
    dailyTrend,
    users: leaderboard,
  };
}
