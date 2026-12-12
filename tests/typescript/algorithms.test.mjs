import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidHandle,
  normalizeHandle,
  suggestHandlesFromName,
} from "../../packages/contracts/dist/index.js";
import {
  blendSponsoredPosts,
  computeAdamicAdar,
  runGspAuction,
  scoreFeedPosts,
  scorePymkCandidate,
} from "../../apps/api/dist/domain/ranking-engine.js";
import {
  jaroWinkler,
  retrieveHybridRrf,
} from "../../apps/api/dist/domain/intelligence-controller.js";

test("HANDLE-01: Instagram-style @handle normalization, reserved words and suggestions", () => {
  assert.equal(normalizeHandle("  @Bao.Phuc_26 "), "bao.phuc_26");
  assert.equal(isValidHandle("bao.phuc_26"), true);
  assert.equal(isValidHandle("ab"), false);
  assert.equal(isValidHandle("admin"), false);
  assert.equal(isValidHandle("double..dot"), false);
  const suggestions = suggestHandlesFromName("Nguyễn Bảo Phúc", "phuc@test.vn");
  assert.ok(suggestions.length >= 2);
  assert.ok(suggestions.every((h) => isValidHandle(h)));
});

test("PYMK-01: Adamic-Adar weights niche team mutuals higher than mega-hub mutuals", () => {
  const degreeMap = new Map([
    ["niche_lead", 8],
    ["mega_kol", 5000],
  ]);
  const nicheAA = computeAdamicAdar(
    new Set(["niche_lead"]),
    new Set(["niche_lead"]),
    degreeMap,
  );
  const kolAA = computeAdamicAdar(
    new Set(["mega_kol"]),
    new Set(["mega_kol"]),
    degreeMap,
  );
  assert.ok(
    nicheAA.adamicAdar > kolAA.adamicAdar * 2,
    "Niche colleague mutual must weigh significantly more than 5000-degree hub",
  );

  const colleague = scorePymkCandidate({
    candidateId: "c1",
    viewerNeighbors: new Set(["niche_lead"]),
    candidateNeighbors: new Set(["niche_lead"]),
    degreeMap,
    viewerCompanies: new Set(["VNG"]),
    candidateCompanies: new Set(["VNG"]),
    viewerSchools: new Set(),
    candidateSchools: new Set(),
    viewerSkills: new Set(["typescript", "go"]),
    candidateSkills: new Set(["typescript", "go", "docker"]),
    viewerTokens: new Set(["backend", "lead"]),
    candidateTokens: new Set(["backend", "engineer"]),
    sameLocation: true,
    isVerified: true,
    dismissedRecently: false,
  });
  assert.ok(colleague.score > 40);
  assert.match(colleague.reasonLabel, /VNG/);
});

test("FEED-01 & ADS-01: Feed ranking diversifies repeated authors and GSP auction computes second-price CPC", () => {
  const now = Date.now();
  const posts = [
    { id: "p1", authorId: "u_spam", content: "Bài chia sẻ kiến thức số 1 rất chi tiết về kiến trúc hệ thống phân tán và tối ưu cơ sở dữ liệu.", likeCount: 5, commentCount: 2, createdAt: new Date(now - 3600_000).toISOString() },
    { id: "p2", authorId: "u_spam", content: "Bài chia sẻ kiến thức số 2 rất chi tiết về kiến trúc hệ thống phân tán và tối ưu cơ sở dữ liệu.", likeCount: 5, commentCount: 2, createdAt: new Date(now - 3600_000).toISOString() },
    { id: "p3", authorId: "u_friend", content: "Kinh nghiệm thiết kế microservices với Golang và TypeScript trong thực tế.", likeCount: 4, commentCount: 2, createdAt: new Date(now - 3600_000).toISOString() },
  ];
  const ranked = scoreFeedPosts(posts, {
    viewerId: "viewer",
    connectedAuthorIds: new Set(["u_friend"]),
    followedAuthorIds: new Set(),
    interactedAuthorWeights: new Map([["u_friend", 0.5]]),
    viewerSkills: new Set(["golang", "typescript"]),
    postEngagementWeights: new Map(),
    nowMs: now,
  });
  assert.equal(ranked[0].id, "p3");
  const spamScores = ranked.filter((p) => p.authorId === "u_spam").map((p) => p.feedScore);
  assert.ok(spamScores[0] > spamScores[1], "Second post by same author gets diversity penalty");

  const winners = runGspAuction(
    [
      {
        id: "ad_high_relevance",
        companyId: "comp1",
        kind: "SPONSORED_POST",
        targetJobId: null,
        targetPostId: "sp1",
        bidCpcVnd: 8000,
        dailyBudgetVnd: 200000,
        totalBudgetVnd: 1000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: ["typescript", "golang"],
        targetLocations: ["Hồ Chí Minh"],
        impressions: 100,
        clicks: 6,
      },
      {
        id: "ad_irrelevant",
        companyId: "comp2",
        kind: "SPONSORED_POST",
        targetJobId: null,
        targetPostId: "sp2",
        bidCpcVnd: 9000,
        dailyBudgetVnd: 200000,
        totalBudgetVnd: 1000000,
        spentTodayVnd: 0,
        spentTotalVnd: 0,
        targetSkills: ["accounting"],
        targetLocations: ["Đà Nẵng"],
        impressions: 100,
        clicks: 1,
      },
    ],
    new Set(["typescript", "golang"]),
    "TP. Hồ Chí Minh",
    2,
  );
  assert.equal(winners[0].id, "ad_high_relevance");
  assert.ok(winners[0].clearingCpcVnd <= winners[0].bidCpcVnd);

  const blended = blendSponsoredPosts(
    [
      { id: "1" },
      { id: "2" },
      { id: "3" },
      { id: "4" },
      { id: "5" },
      { id: "6" },
    ],
    [{ id: "sp1", content: "Sponsored" }],
    5,
  );
  assert.equal(blended[5].id, "sp1");
  assert.equal(blended[5].isSponsored, true);
});

test("RAG-01: Entity resolution Jaro-Winkler and Hybrid BM25+RRF company retrieval", () => {
  assert.ok(jaroWinkler("vng corporation", "vng corp") > 0.85);
  const chunks = [
    { id: "c1", title: "Tổng quan", content: "Công ty chuyên phát triển nền tảng đám mây tại Hà Nội." },
    { id: "c2", title: "Tech Stack", content: "Hệ thống Backend sử dụng Golang, Kubernetes, Kafka và PostgreSQL." },
    { id: "c3", title: "Đãi ngộ", content: "Mức thu nhập từ 25 đến 45 triệu VNĐ, lương tháng 13 và bảo hiểm sức khỏe." },
  ];
  const techHits = retrieveHybridRrf("Công ty dùng ngôn ngữ backend và tech stack gì?", chunks, 2);
  assert.equal(techHits[0].id, "c2");
  const salaryHits = retrieveHybridRrf("Chế độ phúc lợi và mức lương thế nào?", chunks, 2);
  assert.equal(salaryHits[0].id, "c3");
});
