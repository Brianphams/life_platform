import type { Row } from "./database.js";

export interface PymkFeatureInput {
  candidateId: string;
  viewerNeighbors: Set<string>;
  candidateNeighbors: Set<string>;
  degreeMap: Map<string, number>;
  viewerCompanies: Set<string>;
  candidateCompanies: Set<string>;
  viewerSchools: Set<string>;
  candidateSchools: Set<string>;
  viewerSkills: Set<string>;
  candidateSkills: Set<string>;
  viewerTokens: Set<string>;
  candidateTokens: Set<string>;
  sameLocation: boolean;
  isVerified: boolean;
  dismissedRecently: boolean;
}

export interface PymkScoredResult {
  candidateId: string;
  score: number;
  mutualCount: number;
  adamicAdar: number;
  reasonLabel: string;
}

export function tokenizeText(text: unknown): Set<string> {
  if (typeof text !== "string" || !text.trim()) return new Set();
  const matches = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && t.length <= 32);
  return new Set(matches);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  const smaller = a.size <= b.size ? a : b;
  const larger = a.size <= b.size ? b : a;
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function setCosineSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  return intersection / Math.sqrt(a.size * b.size);
}

export function computeAdamicAdar(
  viewerNeighbors: Set<string>,
  candidateNeighbors: Set<string>,
  degreeMap: Map<string, number>,
): { adamicAdar: number; mutualCount: number } {
  let sum = 0;
  let mutualCount = 0;
  for (const w of viewerNeighbors) {
    if (!candidateNeighbors.has(w)) continue;
    mutualCount += 1;
    const deg = Math.max(2, degreeMap.get(w) || 2);
    sum += 1 / Math.log(1 + deg);
  }
  return { adamicAdar: sum, mutualCount };
}

export function scorePymkCandidate(input: PymkFeatureInput): PymkScoredResult {
  const { adamicAdar, mutualCount } = computeAdamicAdar(
    input.viewerNeighbors,
    input.candidateNeighbors,
    input.degreeMap,
  );
  // Normalize Adamic-Adar cleanly with saturation curve 1 - exp(-0.85 * AA)
  const normAA = 1 - Math.exp(-0.85 * adamicAdar);

  let sharedCompany = "";
  for (const comp of input.viewerCompanies) {
    if (input.candidateCompanies.has(comp)) {
      sharedCompany = comp;
      break;
    }
  }
  let sharedSchool = "";
  for (const school of input.viewerSchools) {
    if (input.candidateSchools.has(school)) {
      sharedSchool = school;
      break;
    }
  }

  const orgScore = (sharedCompany ? 0.65 : 0) + (sharedSchool ? 0.35 : 0);
  const skillJaccard = jaccardSimilarity(
    input.viewerSkills,
    input.candidateSkills,
  );
  const semanticSim = setCosineSimilarity(
    input.viewerTokens,
    input.candidateTokens,
  );

  let sharedSkillCount = 0;
  for (const s of input.viewerSkills) {
    if (input.candidateSkills.has(s)) sharedSkillCount += 1;
  }

  const rawScore =
    42 * normAA +
    28 * orgScore +
    20 * skillJaccard +
    7 * semanticSim +
    (input.sameLocation ? 3 : 0) +
    (input.isVerified ? 1.5 : 0) -
    (input.dismissedRecently ? 60 : 0);

  let reasonLabel = "Gợi ý mở rộng mạng lưới chuyên môn";
  if (sharedCompany && mutualCount > 0) {
    reasonLabel = `Cùng kinh nghiệm tại ${sharedCompany} · ${mutualCount} kết nối chung`;
  } else if (mutualCount > 0) {
    reasonLabel = `${mutualCount} người kết nối chung trong ngành`;
  } else if (sharedCompany) {
    reasonLabel = `Cùng từng làm việc tại ${sharedCompany}`;
  } else if (sharedSchool) {
    reasonLabel = `Cùng học tại ${sharedSchool}`;
  } else if (sharedSkillCount > 0) {
    reasonLabel = `Trùng ${sharedSkillCount} kỹ năng chuyên môn`;
  } else if (input.sameLocation) {
    reasonLabel = "Cùng khu vực hoạt động với bạn";
  }

  return {
    candidateId: input.candidateId,
    score: Math.round(rawScore * 100) / 100,
    mutualCount,
    adamicAdar: Math.round(adamicAdar * 1000) / 1000,
    reasonLabel,
  };
}

export interface FeedRankingContext {
  viewerId: string | null;
  connectedAuthorIds: Set<string>;
  followedAuthorIds: Set<string>;
  interactedAuthorWeights: Map<string, number>;
  viewerSkills: Set<string>;
  postEngagementWeights: Map<string, number>;
  nowMs?: number;
}

export function evaluatePostQuality(post: Row): number {
  const content = String(post.content || "");
  const length = content.trim().length;
  const hashtags = (content.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const hasMedia = Array.isArray(post.mediaUrls) && post.mediaUrls.length > 0;

  let quality = 1.0;
  if (length >= 120 && length <= 2500) quality += 0.16;
  else if (length < 15 && !hasMedia) quality -= 0.18;
  if (hasMedia) quality += 0.08;
  if (hashtags > 8) quality -= Math.min(0.35, (hashtags - 8) * 0.05);
  return Math.max(0.6, Math.min(1.28, quality));
}

export function scoreFeedPosts(
  posts: Row[],
  ctx: FeedRankingContext,
): Row[] {
  const now = ctx.nowMs ?? Date.now();
  const prelim: Row[] = posts.map((post) => {
    const isConnected = ctx.connectedAuthorIds.has(post.authorId);
    const isFollowed = ctx.followedAuthorIds.has(post.authorId);
    const pastAffinity = Math.min(
      0.8,
      ctx.interactedAuthorWeights.get(post.authorId) || 0,
    );
    const isSelf = ctx.viewerId === post.authorId;

    const affinity =
      1 +
      (isSelf ? 0.45 : 0) +
      (isConnected ? 0.55 : 0) +
      (isFollowed ? 0.35 : 0) +
      pastAffinity;

    const postTokens = tokenizeText(post.content);
    let matchedSkills = 0;
    for (const skill of ctx.viewerSkills) {
      if (postTokens.has(skill)) matchedSkills += 1;
    }

    const deepWeight = ctx.postEngagementWeights.get(post.id) || 0;
    const engagementValue =
      1.5 +
      Number(post.likeCount || 0) * 1.2 +
      Number(post.commentCount || 0) * 3.8 +
      deepWeight * 2.5 +
      Math.min(3, matchedSkills) * 1.6;

    const ageHours = Math.max(
      0,
      (now - Date.parse(String(post.createdAt))) / 3_600_000,
    );
    const timeDecay = Math.pow(1 + ageHours / 4, -1.25);
    const quality = evaluatePostQuality(post);

    const rawScore = affinity * engagementValue * timeDecay * quality * 18;
    return {
      ...post,
      _rawRankScore: rawScore,
    };
  });

  // Sort by raw score first, then apply Exponential Author Diversity Penalty (0.55^(k-1))
  prelim.sort((a, b) => b._rawRankScore - a._rawRankScore);
  const authorSeen = new Map<string, number>();
  const diversified = prelim.map((item) => {
    const k = (authorSeen.get(item.authorId) || 0) + 1;
    authorSeen.set(item.authorId, k);
    const diversityFactor = Math.pow(0.55, k - 1);
    const finalScore =
      Math.round(item._rawRankScore * diversityFactor * 100) / 100;
    const { _rawRankScore: _unused, ...clean } = item;
    return {
      ...clean,
      feedScore: finalScore,
    };
  });

  return diversified.sort((a, b) => b.feedScore - a.feedScore);
}

export interface AdAuctionCandidate {
  id: string;
  companyId: string;
  kind: "BOOST_JOB" | "SPONSORED_POST";
  targetJobId: string | null;
  targetPostId: string | null;
  bidCpcVnd: number;
  dailyBudgetVnd: number;
  totalBudgetVnd: number;
  spentTodayVnd: number;
  spentTotalVnd: number;
  targetSkills: string[];
  targetLocations: string[];
  impressions: number;
  clicks: number;
  deliveryMode?: "ALGO" | "MANUAL_HOT";
  manualHotScore?: number;
  pinnedPriority?: boolean;
  targetReachUsers?: number | null;
  startAt?: string | Date | null;
  endAt?: string | Date | null;
}

export interface AdAuctionWinner extends AdAuctionCandidate {
  ecpmScore: number;
  clearingCpcVnd: number;
  relevanceScore: number;
}

export function runGspAuction(
  campaigns: AdAuctionCandidate[],
  viewerSkills: Set<string>,
  viewerLocation = "",
  maxWinners = 3,
  nowMs = Date.now(),
): AdAuctionWinner[] {
  const locNorm = viewerLocation.trim().toLowerCase();
  const eligible = campaigns
    .filter((c) => {
      if (c.startAt && new Date(c.startAt).getTime() > nowMs) return false;
      if (c.endAt && new Date(c.endAt).getTime() < nowMs) return false;
      if (
        c.targetReachUsers != null &&
        c.targetReachUsers > 0 &&
        Number(c.impressions || 0) >= c.targetReachUsers
      ) {
        return false;
      }
      // MANUAL_HOT campaigns pinned/boosted by Admin can still deliver as long as total budget isn't exhausted
      if (c.deliveryMode === "MANUAL_HOT") {
        return c.totalBudgetVnd <= 0 || c.spentTotalVnd < c.totalBudgetVnd;
      }
      return (
        c.bidCpcVnd >= 1000 &&
        c.spentTodayVnd + c.bidCpcVnd <= c.dailyBudgetVnd &&
        c.spentTotalVnd + c.bidCpcVnd <= c.totalBudgetVnd
      );
    })
    .map((c) => {
      const targetSkillSet = new Set(
        (c.targetSkills || []).map((s) => String(s).toLowerCase()),
      );
      let skillOverlap = 0.65; // baseline broad targeting
      if (targetSkillSet.size > 0) {
        let hits = 0;
        for (const s of targetSkillSet) {
          if (viewerSkills.has(s)) hits += 1;
        }
        skillOverlap =
          viewerSkills.size > 0
            ? 0.45 + 0.95 * (hits / Math.max(1, Math.min(3, targetSkillSet.size)))
            : 0.7;
      }
      let locFactor = 1.0;
      if (Array.isArray(c.targetLocations) && c.targetLocations.length > 0 && locNorm) {
        const hitLoc = c.targetLocations.some((l) =>
          locNorm.includes(String(l).toLowerCase()),
        );
        locFactor = hitLoc ? 1.2 : 0.65;
      }
      const relevanceScore = Math.min(1.5, Math.max(0.35, skillOverlap * locFactor));
      // Bayesian smoothed pCTR (prior ~ 3.3% CTR)
      const pCtr = (Number(c.clicks || 0) + 2) / (Number(c.impressions || 0) + 60);
      const isManual = c.deliveryMode === "MANUAL_HOT";
      const hotScore = Math.max(0, Math.min(100, Number(c.manualHotScore || 0)));
      const pinnedBoost = c.pinnedPriority ? 1_000_000 : 0;
      const ecpmScore = isManual
        ? 100_000 + pinnedBoost + hotScore * 1_000
        : c.bidCpcVnd * pCtr * 1000 * relevanceScore;
      return {
        ...c,
        pCtr,
        relevanceScore: Math.round(relevanceScore * 100) / 100,
        ecpmScore: Math.round(ecpmScore * 100) / 100,
      };
    })
    .sort((a, b) => {
      const aPin = a.deliveryMode === "MANUAL_HOT" && a.pinnedPriority ? 1 : 0;
      const bPin = b.deliveryMode === "MANUAL_HOT" && b.pinnedPriority ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      const aMan = a.deliveryMode === "MANUAL_HOT" ? 1 : 0;
      const bMan = b.deliveryMode === "MANUAL_HOT" ? 1 : 0;
      if (aMan !== bMan) return bMan - aMan;
      if (aMan && bMan) {
        const hotDiff = Number(b.manualHotScore || 0) - Number(a.manualHotScore || 0);
        if (hotDiff !== 0) return hotDiff;
      }
      return b.ecpmScore - a.ecpmScore;
    });

  return eligible.slice(0, maxWinners).map((winner, index) => {
    const runnerUp = eligible[index + 1];
    let clearingCpcVnd = Math.max(1000, Math.round(winner.bidCpcVnd * 0.85));
    if (runnerUp && winner.ecpmScore > 0) {
      const secondPrice = Math.ceil(
        (runnerUp.ecpmScore / (winner.pCtr * 1000 * winner.relevanceScore)) + 100,
      );
      clearingCpcVnd = Math.min(winner.bidCpcVnd, Math.max(1000, secondPrice));
    }
    const { pCtr: _p, ...rest } = winner;
    return {
      ...rest,
      clearingCpcVnd,
    };
  });
}

export function blendSponsoredPosts(
  organicPosts: Row[],
  sponsoredPosts: Row[],
  interval = 5,
): Row[] {
  if (!sponsoredPosts.length) return organicPosts;
  const sponsoredIds = new Set(sponsoredPosts.map((a) => String(a.id)));
  const cleanOrganic = organicPosts.filter((p) => !sponsoredIds.has(String(p.id)));
  const vipAds = sponsoredPosts.filter((a) => a.isVipAd || a.adPinned);
  const regularAds = sponsoredPosts.filter((a) => !(a.isVipAd || a.adPinned));

  const result: Row[] = [];
  const seenIds = new Set<string>();
  const pushOnce = (item: Row) => {
    const id = String(item.id);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    result.push(item);
  };

  let vipIdx = 0;
  let regIdx = 0;

  // If feed has no organic posts, show VIP ads directly
  if (!cleanOrganic.length) {
    for (const ad of [...vipAds, ...regularAds]) {
      pushOnce({ ...ad, isSponsored: true });
    }
    return result;
  }

  for (let i = 0; i < cleanOrganic.length; i++) {
    pushOnce(cleanOrganic[i]);
    // Place top VIP Ad right at slot #2 (index 1) for immediate above-the-fold visibility
    if (i === 0 && vipIdx < vipAds.length) {
      pushOnce({ ...vipAds[vipIdx++], isSponsored: true });
    } else if ((i + 1) % interval === 0) {
      if (vipIdx < vipAds.length) {
        pushOnce({ ...vipAds[vipIdx++], isSponsored: true });
      } else if (regIdx < regularAds.length) {
        pushOnce({ ...regularAds[regIdx++], isSponsored: true });
      }
    }
  }

  while (vipIdx < vipAds.length) pushOnce({ ...vipAds[vipIdx++], isSponsored: true });
  while (regIdx < regularAds.length) pushOnce({ ...regularAds[regIdx++], isSponsored: true });
  return result;
}
