import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MULTI_INDUSTRY_COURSES } from "../../../scripts/seed-data/edu-courses-multi.mjs";
import {
  createFollowupStreamSplitter,
  explainHighlightedSnippet,
  streamHighlightedSnippet,
  synthesizeCourseStudio,
} from "../dist/domain/edu-studio.js";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PRESETS,
  ALL_ADMIN_PERMISSION_CODES,
  hasAdminPermission,
  hasAnyAdminPermission,
  isSuperAdmin,
  normalizeAdminPermissions,
  requireAdminPermission,
  resolveUserPermissions,
} from "../dist/domain/rbac.js";

describe("Admin Granular RBAC & Edu Highlight-to-Ask-AI", () => {
  it("resolves legacy ADMIN as full Super Admin while restricting regular USER to zero admin scopes", () => {
    const legacyAdmin = { id: "u1", role: "ADMIN", adminPermissions: null };
    const perms = resolveUserPermissions(legacyAdmin);
    assert.equal(perms.length, ALL_ADMIN_PERMISSION_CODES.length);
    assert.equal(isSuperAdmin(legacyAdmin), true);
    assert.equal(hasAdminPermission(legacyAdmin, "ROLE_GRANT"), true);
    assert.equal(hasAdminPermission(legacyAdmin, "AI_CONFIG"), true);

    const normalUser = { id: "u2", role: "CANDIDATE", adminPermissions: null };
    assert.deepEqual(resolveUserPermissions(normalUser), []);
    assert.equal(isSuperAdmin(normalUser), false);
    assert.equal(hasAnyAdminPermission(normalUser), false);
    assert.throws(() => requireAdminPermission(normalUser, "OVERVIEW_VIEW"), /chưa được cấp quyền/i);
  });

  it("enforces fine-grained delegated permissions strictly for sub-admins (e.g. Community Moderator)", () => {
    const modPreset = ADMIN_ROLE_PRESETS.find((p) => p.id === "COMMUNITY_MODERATOR");
    assert.ok(modPreset, "Expected COMMUNITY_MODERATOR preset");

    const moderator = {
      id: "u3",
      role: "USER",
      roleLabel: modPreset.roleLabel,
      adminPermissions: JSON.stringify(modPreset.permissions),
    };

    assert.equal(hasAnyAdminPermission(moderator), true);
    assert.equal(isSuperAdmin(moderator), false);
    assert.equal(hasAdminPermission(moderator, "MODERATION_REPORTS"), true);
    assert.equal(hasAdminPermission(moderator, "SAFETY_FILTER"), true);
    assert.equal(hasAdminPermission(moderator, "CONTENT_MANAGE"), true);

    // Must be denied privileged scopes outside their grant
    assert.equal(hasAdminPermission(moderator, "ROLE_GRANT"), false);
    assert.equal(hasAdminPermission(moderator, "AI_CONFIG"), false);
    assert.equal(hasAdminPermission(moderator, "MONETIZATION"), false);
    assert.throws(() => requireAdminPermission(moderator, "ROLE_GRANT"), /Phân quyền quản trị/);
    assert.throws(() => requireAdminPermission(moderator, "AI_CONFIG"), /Cấu hình AI/);
  });

  it("strips spoofed/unknown permission codes and validates all 10 scopes & 6 presets", () => {
    assert.equal(ADMIN_PERMISSIONS.length, 10);
    assert.equal(ADMIN_ROLE_PRESETS.length, 6);

    const cleaned = normalizeAdminPermissions([
      "moderation_reports",
      "FAKE_GOD_MODE",
      "DROP_TABLE",
      "SAFETY_FILTER",
      "MODERATION_REPORTS",
    ]);
    assert.deepEqual(cleaned, ["MODERATION_REPORTS", "SAFETY_FILTER"]);
  });

  it("explains highlighted snippets across all 5 actions with follow-up chips and slide citations", async () => {
    const sample = MULTI_INDUSTRY_COURSES[0];
    const studio = synthesizeCourseStudio({
      id: sample.slug,
      title: sample.title,
      skillName: sample.skillName,
      summary: sample.summary,
      modules: sample.modules,
      quiz: sample.quiz,
    });

    const prevOffline = process.env.AI_OFFLINE_MODE;
    process.env.AI_OFFLINE_MODE = "1";
    try {
      const actions = ["EXPLAIN", "EXAMPLE", "SIMPLIFY", "ASK", "QUIZ_CHECK"];
      for (const action of actions) {
        const res = await explainHighlightedSnippet(studio, {
          selectedText: "tổng chi phí sở hữu TCO",
          action,
          userQuestion: action === "ASK" ? "Giải thích khác gì giá mua ban đầu?" : "",
          slideId: studio.slides[1].id,
        });
        assert.equal(res.action, action);
        assert.equal(res.citedSlideId, studio.slides[1].id);
        assert.ok(res.explanation.length >= 20, `Action ${action} missing explanation`);
        assert.ok(res.example.length >= 15, `Action ${action} missing example`);
        assert.ok(res.keyTakeaway.length >= 10, `Action ${action} missing keyTakeaway`);
        assert.equal(res.followUpSuggestions.length, 3, `Action ${action} should return 3 follow-ups`);
      }
    } finally {
      if (prevOffline === undefined) delete process.env.AI_OFFLINE_MODE;
      else process.env.AI_OFFLINE_MODE = prevOffline;
    }
  });

  it("splits <<<FOLLOWUPS>>> across arbitrary 1-char stream chunks without leaking delimiter", () => {
    const raw =
      "**Giải thích bản chất**\nServer Components chạy trên server.\n<<<FOLLOWUPS>>>\n- Khi nào nên dùng Client Component?\n- Ảnh hưởng SEO ra sao?\n- Có gửi JS xuống trình duyệt không?";
    const emitted = [];
    const splitter = createFollowupStreamSplitter((chunk) => emitted.push(chunk));
    for (const ch of raw) {
      splitter.push(ch);
    }
    const { body, followUps } = splitter.finish();
    const combined = emitted.join("");
    assert.equal(combined.includes("<<<"), false, "Marker must never leak into streamed delta");
    assert.equal(body.includes("Server Components chạy trên server."), true);
    assert.equal(followUps.length, 3);
    assert.equal(followUps[0], "Khi nào nên dùng Client Component?");
  });

  it("streams grounded incremental deltas for highlighted snippets and slide questions", async () => {
    const sample = MULTI_INDUSTRY_COURSES[0];
    const studio = synthesizeCourseStudio({
      id: "stream-course-1",
      title: sample.title,
      skillName: sample.skillName,
      summary: sample.summary,
      modules: sample.modules,
      quiz: sample.quiz,
    });
    const prevOffline = process.env.AI_OFFLINE_MODE;
    process.env.AI_OFFLINE_MODE = "1";
    try {
      const deltas = [];
      const done = await streamHighlightedSnippet(
        studio,
        {
          selectedText: "tổng chi phí sở hữu TCO",
          action: "EXPLAIN",
          slideId: studio.slides[0].id,
        },
        { onDelta: (chunk) => deltas.push(chunk) },
      );
      assert.ok(deltas.length >= 4, `Expected multiple streaming chunks, got ${deltas.length}`);
      assert.ok(deltas.join("").includes("tổng chi phí sở hữu TCO"));
      assert.equal(done.citedSlideId, studio.slides[0].id);
      assert.equal(done.followUpSuggestions.length, 3);
    } finally {
      if (prevOffline === undefined) delete process.env.AI_OFFLINE_MODE;
      else process.env.AI_OFFLINE_MODE = prevOffline;
    }
  });
});
