import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeAutoStarTier,
  DEFAULT_STAR_TIER_CONFIG,
  normalizeStarTierConfig,
} from "../dist/domain/user-tiers.js";
import {
  ALL_ORG_PERMISSION_CODES,
  normalizeOrgPermissions,
  ORG_PERMISSIONS,
  ORG_ROLE_PRESETS,
  resolveOrgPermissions,
} from "../dist/domain/org-rbac.js";
import { runGspAuction } from "../dist/domain/ranking-engine.js";

describe("Platform v3 Upgrades — Star Tiers, Org RBAC & Manual Hot Ad Auction", () => {
  it("computes HYBRID, CV_ONLY, and INTERVIEW_ONLY star tiers accurately and gates on FULL_VERIFIED", () => {
    // Unverified or Email-only never unlocks colored star automatically
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "UNVERIFIED",
        cvCount: 25,
        interviewCount: 5,
      }),
      "NONE",
    );
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "EMAIL_VERIFIED",
        cvCount: 25,
        interviewCount: 5,
      }),
      "NONE",
    );

    // HYBRID mode (default: blue >=5 CV OR >=1 IV; green >=20 CV AND >=2 IV)
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "FULL_VERIFIED",
        cvCount: 2,
        interviewCount: 0,
      }),
      "GOLD",
    );
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "FULL_VERIFIED",
        cvCount: 5,
        interviewCount: 0,
      }),
      "BLUE",
    );
    // High-quality candidate with 1 interview gets BLUE immediately even with 1 CV!
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "FULL_VERIFIED",
        cvCount: 1,
        interviewCount: 1,
      }),
      "BLUE",
    );
    // Spamming 25 CVs with 0 interviews stays BLUE in HYBRID mode (blocks CV spam!)
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "FULL_VERIFIED",
        cvCount: 25,
        interviewCount: 0,
      }),
      "BLUE",
    );
    // Qualified candidate: >=20 CVs AND >=2 interviews -> GREEN!
    assert.equal(
      computeAutoStarTier({
        verificationStatus: "FULL_VERIFIED",
        cvCount: 20,
        interviewCount: 2,
      }),
      "GREEN",
    );

    // CV_ONLY mode with Admin custom thresholds (3 / 12)
    const cvOnlyCfg = normalizeStarTierConfig({
      mode: "CV_ONLY",
      blueCvThreshold: 3,
      greenCvThreshold: 12,
    });
    assert.equal(
      computeAutoStarTier(
        { verificationStatus: "FULL_VERIFIED", cvCount: 3, interviewCount: 0 },
        cvOnlyCfg,
      ),
      "BLUE",
    );
    assert.equal(
      computeAutoStarTier(
        { verificationStatus: "FULL_VERIFIED", cvCount: 12, interviewCount: 0 },
        cvOnlyCfg,
      ),
      "GREEN",
    );

    // INTERVIEW_ONLY mode
    const ivCfg = normalizeStarTierConfig({
      mode: "INTERVIEW_ONLY",
      blueInterviewThreshold: 1,
      greenInterviewThreshold: 4,
    });
    assert.equal(
      computeAutoStarTier(
        { verificationStatus: "FULL_VERIFIED", cvCount: 1, interviewCount: 4 },
        ivCfg,
      ),
      "GREEN",
    );
    assert.equal(DEFAULT_STAR_TIER_CONFIG.mode, "HYBRID");
  });

  it("validates all 10 granular organization permissions and 6 role presets cleanly", () => {
    assert.equal(ORG_PERMISSIONS.length, 10);
    assert.equal(ALL_ORG_PERMISSION_CODES.length, 10);
    assert.equal(Object.keys(ORG_ROLE_PRESETS).length, 6);

    // OWNER always receives all 10 scopes regardless of stored JSON
    const ownerPerms = resolveOrgPermissions({ role: "OWNER", permissions: [] });
    assert.equal(ownerPerms.length, 10);

    // Custom subset strips spoofed/unknown permission codes
    const cleaned = normalizeOrgPermissions([
      "ORG_JOBS_MANAGE",
      "FAKE_PERM",
      "ORG_ADS_MANAGE",
      "ORG_JOBS_MANAGE",
    ]);
    assert.deepEqual(cleaned, ["ORG_JOBS_MANAGE", "ORG_ADS_MANAGE"]);

    const customMember = resolveOrgPermissions({
      role: "RECRUITER",
      permissions: JSON.stringify(["ORG_JOBS_MANAGE", "ORG_INTERVIEW_SCORE"]),
    });
    assert.deepEqual(customMember, ["ORG_JOBS_MANAGE", "ORG_INTERVIEW_SCORE"]);
  });

  it("prioritizes MANUAL_HOT & pinned campaigns over ALGO eCPM and enforces schedule/reach limits", () => {
    const now = Date.now();
    const campaigns = [
      {
        id: "algo-high-bid",
        companyId: "c1",
        kind: "BOOST_JOB",
        targetJobId: "j1",
        targetPostId: null,
        bidCpcVnd: 50000,
        dailyBudgetVnd: 1000000,
        totalBudgetVnd: 5000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: ["typescript"],
        targetLocations: [],
        impressions: 100,
        clicks: 20,
        deliveryMode: "ALGO",
      },
      {
        id: "manual-hot-campaign",
        companyId: "c2",
        kind: "BOOST_JOB",
        targetJobId: "j2",
        targetPostId: null,
        bidCpcVnd: 2000,
        dailyBudgetVnd: 200000,
        totalBudgetVnd: 1000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: [],
        targetLocations: [],
        impressions: 10,
        clicks: 0,
        deliveryMode: "MANUAL_HOT",
        manualHotScore: 85,
        pinnedPriority: true,
        targetReachUsers: 1000,
        startAt: new Date(now - 3600_000).toISOString(),
        endAt: new Date(now + 3600_000).toISOString(),
      },
      {
        id: "expired-campaign",
        companyId: "c3",
        kind: "BOOST_JOB",
        targetJobId: "j3",
        targetPostId: null,
        bidCpcVnd: 90000,
        dailyBudgetVnd: 1000000,
        totalBudgetVnd: 5000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: [],
        targetLocations: [],
        impressions: 0,
        clicks: 0,
        deliveryMode: "MANUAL_HOT",
        manualHotScore: 100,
        pinnedPriority: true,
        endAt: new Date(now - 60_000).toISOString(),
      },
      {
        id: "reach-capped-campaign",
        companyId: "c4",
        kind: "BOOST_JOB",
        targetJobId: "j4",
        targetPostId: null,
        bidCpcVnd: 50000,
        dailyBudgetVnd: 1000000,
        totalBudgetVnd: 5000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: [],
        targetLocations: [],
        impressions: 500,
        clicks: 10,
        deliveryMode: "MANUAL_HOT",
        manualHotScore: 99,
        targetReachUsers: 500,
      },
    ];

    const winners = runGspAuction(campaigns, new Set(["typescript"]), "", 3, now);
    assert.equal(winners.length, 2, "Expired and reach-capped campaigns must be excluded");
    assert.equal(winners[0].id, "manual-hot-campaign", "MANUAL_HOT pinned campaign must rank #1 over ALGO");
    assert.equal(winners[1].id, "algo-high-bid");
  });
});
