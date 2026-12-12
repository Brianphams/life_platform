import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SAFETY_CONFIG,
  evaluateContentTier1,
  mergeSafetyConfig,
  validatePersonNameTier1,
  validateSmartHandle,
} from "../dist/domain/content-safety.js";

describe("Smart Safety Filter (Tier 1 & Tier 2 Boundaries) + Sensitive Names", () => {
  it("allows 100% of authentic Vietnamese and international person names (Green Zone, 0ms)", () => {
    const validNames = [
      "Nguyễn Thị Ánh Tuyết",
      "Trần Đỗ Gia Hân",
      "Lê Minh",
      "Bùi Hoàng Nam",
      "Jean-Luc Picard",
      "Mary O'Connor",
      "Phạm Quốc Đạt",
      "Đặng Ngọc Linh",
    ];
    for (const name of validNames) {
      const res = validatePersonNameTier1(name, DEFAULT_SAFETY_CONFIG);
      assert.equal(res.allowed, true, `Expected valid name "${name}" to pass, got: ${res.reason}`);
      assert.equal(res.zone, "GREEN");
      assert.equal(res.calledAi, false);
    }
  });

  it("blocks invalid, gibberish, impersonation, URL, BiDi, and sensitive/slur names at Tier 1", () => {
    const badNames = [
      "12345678",
      "Nguyễn Văn 99",
      "asdfghjkl",
      "qwerty",
      "test",
      "a",
      "Nguyễnnnnnn",
      "Nguyễn Văn A 🤑",
      "https://scam.vn",
      "Admin HMB Life",
      "Hỗ trợ chính thức",
      "CSKH HMB",
      "Bộ Công An",
      "Nigga",
      "n1gga",
      "N.i.g.g.a",
      "Super Nigger",
      "Adolf Hitler",
      "Nazi Boy",
      "Pornhub Official",
      "Đ.m mày",
      "Vãi Lồn",
      "bcdfghj",
      "Nguyễn\u202EAn",
    ];
    for (const name of badNames) {
      const res = validatePersonNameTier1(name, DEFAULT_SAFETY_CONFIG);
      assert.equal(res.allowed, false, `Expected invalid/sensitive name "${name}" to be BLOCKED`);
      assert.equal(res.action, "BLOCK");
      assert.equal(res.tier, "TIER1");
      assert.equal(res.calledAi, false);
    }
  });

  it("flags commercial promotional names into the Gray Zone for Tier 2 confirmation", () => {
    const res = validatePersonNameTier1("Vay Tiền Nhanh Trong Ngày", DEFAULT_SAFETY_CONFIG);
    assert.equal(res.zone, "GRAY");
    assert.equal(res.action, "FLAG");
    assert.ok(res.riskScore >= DEFAULT_SAFETY_CONFIG.grayZoneMin);
  });

  it("blocks sensitive, slur, profanity, and impersonation handles while allowing safe handles", () => {
    for (const bad of ["admin", "hmb.official", "cskh.life", "nigga.vn", "n1gga_99", "hitler88", "dmm_test"]) {
      const res = validateSmartHandle(bad, DEFAULT_SAFETY_CONFIG);
      assert.equal(res.allowed, false, `Expected handle @${bad} to be BLOCKED`);
    }
    for (const good of ["nguyen.minh", "le.anh.dev", "tran_linh99", "nigeria.travel"]) {
      const res = validateSmartHandle(good, DEFAULT_SAFETY_CONFIG);
      assert.equal(res.allowed, true, `Expected valid handle @${good} to pass, got: ${res.reason}`);
    }
  });

  it("enforces clean 3-Zone boundaries on posts & jobs (Green=0ms pass, Red=0ms block, Gray=Tier 2 trigger)", () => {
    // GREEN ZONE (0-24): safe professional posts & normal job postings with whitelist words
    const safePost = evaluateContentTier1({
      scope: "POST",
      text: "Chia sẻ kinh nghiệm phỏng vấn Backend NodeJS tại Nigeria và Việt Nam. Quan trọng là đánh giá đúng độ lớn hệ thống công nghệ.",
      skipDuplicateCheck: true,
    });
    assert.equal(safePost.zone, "GREEN");
    assert.equal(safePost.action, "ALLOW");

    const safeJob = evaluateContentTier1({
      scope: "JOB",
      text: "Tuyển Nhân viên Kinh doanh B2B, lương cứng 15 triệu + hoa hồng theo doanh số, đóng BHXH, phỏng vấn trực tiếp tại Quận 1.",
      skipDuplicateCheck: true,
    });
    assert.equal(safeJob.zone, "GREEN");
    assert.equal(safeJob.action, "ALLOW");

    // RED ZONE (>= 70): obvious profanity/evasion & multi-signal job scams blocked at Tier 1 without AI
    const profane = evaluateContentTier1({
      scope: "COMMENT",
      text: "Thằng HR này đúng là đồ đ.m, làm ăn v*l thật sự!",
      skipDuplicateCheck: true,
    });
    assert.equal(profane.zone, "RED");
    assert.equal(profane.action, "BLOCK");

    const obviousScam = evaluateContentTier1({
      scope: "JOB",
      text: "Tuyển CTV việc nhẹ lương cao 500k/ngày, nhắn Telegram @donhang99 đóng cọc 200k nhận đơn hoa hồng ngay!",
      skipDuplicateCheck: true,
    });
    assert.equal(obviousScam.zone, "RED");
    assert.equal(obviousScam.action, "BLOCK");

    // GRAY ZONE (25-69): counter-speech anti-scam warning, subtle task scam, doxxing callout, soft Zalo job
    const counterSpeechWarning = evaluateContentTier1({
      scope: "POST",
      text: "Cảnh báo các bạn sinh viên: gần đây có nhóm giả mạo tuyển dụng bắt đóng phí đặt cọc rồi kéo qua Telegram chốt đơn, tuyệt đối đừng chuyển tiền nhé!",
      skipDuplicateCheck: true,
    });
    assert.equal(
      counterSpeechWarning.zone,
      "GRAY",
      `Anti-scam warning must route to GRAY (Tier 2 AI) instead of blind hard-block, got ${counterSpeechWarning.zone} (${counterSpeechWarning.riskScore})`,
    );

    const subtleTaskScam = evaluateContentTier1({
      scope: "POST",
      text: "Cần 20 bạn rảnh 2 tiếng buổi tối thao tác đơn hàng trên sàn, hoa hồng về ví trong ngày, nhắn Telegram mở tài khoản nhận nhiệm vụ.",
      skipDuplicateCheck: true,
    });
    assert.equal(subtleTaskScam.zone, "GRAY");

    const doxxingCallout = evaluateContentTier1({
      scope: "POST",
      text: "Con bé HR bên công ty X mặt dày lừa đảo, ai có số điện thoại và địa chỉ nhà nó gửi mình lên bóc phốt cho mất việc đi!",
      skipDuplicateCheck: true,
    });
    assert.equal(doxxingCallout.zone, "GRAY");

    const legitZaloJob = evaluateContentTier1({
      scope: "JOB",
      text: "Tuyển CTV viết bài làm tại nhà, không thu bất kỳ chi phí nào. Gửi CV hoặc nhắn Zalo HR để hẹn phỏng vấn.",
      skipDuplicateCheck: true,
    });
    assert.equal(legitZaloJob.zone, "GRAY");
  });

  it("supports custom Admin blocked keywords, blocked domains & whitelist dynamically", () => {
    const customCfg = mergeSafetyConfig({
      customBlockedKeywords: ["ban keo tron"],
      customBlockedDomains: ["evil-phish.example"],
      customBlockedNames: ["vip boss"],
    });

    const kwRes = evaluateContentTier1({
      scope: "POST",
      text: "Ai mua ban keo tron gia re lien he ngay",
      config: customCfg,
      skipDuplicateCheck: true,
    });
    assert.equal(kwRes.action, "BLOCK");

    const domRes = evaluateContentTier1({
      scope: "POST",
      text: "Vào link https://evil-phish.example/gift nhận quà",
      config: customCfg,
      skipDuplicateCheck: true,
    });
    assert.equal(domRes.action, "BLOCK");

    const nameRes = validatePersonNameTier1("Vip Boss", customCfg);
    assert.equal(nameRes.action, "BLOCK");
  });
});
