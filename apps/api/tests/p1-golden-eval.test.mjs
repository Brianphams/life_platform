import assert from "node:assert/strict";
import { describe, it } from "node:test";
process.env.AI_OFFLINE_MODE = "1";
import { verifyCitations } from "../dist/domain/ai-guardrails.js";
import { rankAndGateChunks } from "../dist/domain/knowledge-pipeline.js";
import { runCompanyQaAgent } from "../dist/domain/ai-gateway.js";

/**
 * Layer 2 — Offline Multi-Industry Golden Dataset Evaluation Harness (36 Vietnamese cases across 8 industries)
 * Release Gates from implementation_plan.md:
 *  - Context Recall@4 >= 85%
 *  - Citation Validity = 100%
 *  - Abstain Accuracy >= 90%
 *  - Community Attribution Compliance = 100%
 */

const COMPANIES = {
  fmcg: {
    name: "Công ty Thực phẩm Ánh Dương",
    industry: "Kinh doanh & Bán lẻ",
    chunks: [
      { id: "f1", topic: "OVERVIEW", title: "Tổng quan Ánh Dương", content: "Công ty Thực phẩm Ánh Dương hoạt động trong ngành hàng tiêu dùng nhanh với 1.500 nhân sự và hệ thống phân phối tại 63 tỉnh thành.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "f2", topic: "HIRING", title: "Tuyển dụng Sales B2B", content: "Đang tuyển Chuyên viên Kinh doanh B2B và Giám sát khu vực tại TP.HCM, yêu cầu kỹ năng đàm phán hợp đồng, quản trị CRM và phát triển đại lý.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "f3", topic: "COMPENSATION", title: "Đãi ngộ Ánh Dương", content: "Khung lương vị trí Kinh doanh B2B từ 18 đến 28 triệu VND kèm hoa hồng doanh số theo quý và bảo hiểm sức khỏe.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "f4", topic: "INTERVIEW_PROCESS", title: "Quy trình phỏng vấn Sales", content: "Quy trình gồm 2 vòng: sàng lọc HR và vòng Role-play bán hàng trực tiếp cùng Trưởng phòng Kinh doanh, phản hồi sau 4 ngày.", visibility: "PUBLIC", trustTier: "COMMUNITY_VERIFIED", status: "ACTIVE" },
    ],
  },
  finance: {
    name: "Ngân hàng Phương Nam",
    industry: "Tài chính & Ngân hàng",
    chunks: [
      { id: "b1", topic: "OVERVIEW", title: "Tổng quan Ngân hàng Phương Nam", content: "Ngân hàng Phương Nam phục vụ nhóm khách hàng doanh nghiệp SME với hơn 120 chi nhánh trên toàn quốc.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "b2", topic: "HIRING", title: "Vị trí Kế toán & RM", content: "Tuyển Chuyên viên Quan hệ Khách hàng SME và Kế toán tổng hợp, yêu cầu thành thạo chuẩn mực VAS, thẩm định báo cáo tài chính và quản trị rủi ro tín dụng.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "b3", topic: "CULTURE", title: "Môi trường làm việc", content: "Văn hóa chuẩn mực, tuân thủ quy định kiểm soát nội bộ và có lộ trình thi nâng bậc nghiệp vụ định kỳ 6 tháng.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
    ],
  },
  marketing: {
    name: "Agency Sao Việt Media",
    industry: "Marketing & Truyền thông",
    chunks: [
      { id: "m1", topic: "PRODUCTS", title: "Dịch vụ Sao Việt Media", content: "Cung cấp giải pháp Performance Marketing, chiến dịch thương hiệu số, sản xuất nội dung sáng tạo và tối ưu chuyển đổi thương mại điện tử.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "m2", topic: "HIRING", title: "Tuyển dụng Marketing", content: "Tuyển Chuyên viên Quảng cáo hiệu suất (Google Ads, Meta Ads, GA4, tối ưu ROAS) làm việc theo mô hình Hybrid tại Quận 3 TP.HCM.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "m3", topic: "INTERVIEW_PROCESS", title: "Vòng phỏng vấn Marketing", content: "Ứng viên làm bài Case Study lập kế hoạch chạy quảng cáo ngân sách 200 triệu trước khi trình bày với Giám đốc sáng tạo.", visibility: "PUBLIC", trustTier: "COMMUNITY_VERIFIED", status: "ACTIVE" },
    ],
  },
  hr: {
    name: "Tập đoàn Bán lẻ Đông Á",
    industry: "Nhân sự & Bán lẻ",
    chunks: [
      { id: "h1", topic: "HIRING", title: "Tuyển dụng Nhân sự", content: "Tuyển Chuyên viên Nhân sự Tổng hợp (C&B, tuyển dụng đa kênh, Luật Lao động, BHXH, Base HRM) làm việc tại Hà Nội.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "h2", topic: "COMPENSATION", title: "Chế độ nhân sự", content: "Thu nhập 15 đến 22 triệu VND, thưởng tháng 13 và 15 ngày phép năm.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
    ],
  },
  health: {
    name: "Hệ thống Nhà thuốc An Tâm",
    industry: "Y tế & Dược phẩm",
    chunks: [
      { id: "y1", topic: "OVERVIEW", title: "Giới thiệu Nhà thuốc An Tâm", content: "Chuỗi 300 nhà thuốc đạt chuẩn GPP chuyên tư vấn sử dụng thuốc an toàn và chăm sóc sức khỏe cộng đồng.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "y2", topic: "HIRING", title: "Tuyển Dược sĩ lâm sàng", content: "Tuyển Dược sĩ Đại học phụ trách chuyên môn, yêu cầu có Chứng chỉ Hành nghề Dược và nắm vững cảnh giác dược.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
    ],
  },
  edu: {
    name: "Hệ thống Anh ngữ Horizon",
    industry: "Giáo dục & Đào tạo",
    chunks: [
      { id: "e1", topic: "OVERVIEW", title: "Giới thiệu Anh ngữ Horizon", content: "Trung tâm đào tạo IELTS và tiếng Anh học thuật với 25 cơ sở tại Hà Nội và Đà Nẵng.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "e2", topic: "HIRING", title: "Tuyển Giáo viên IELTS", content: "Tuyển Giáo viên Tiếng Anh có IELTS từ 7.5 và chứng chỉ TESOL, kỹ năng thiết kế giáo án và giảng dạy tương tác.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
    ],
  },
  legal_log: {
    name: "Công ty Logistics Biển Đông",
    industry: "Pháp chế & Xuất nhập khẩu",
    chunks: [
      { id: "l1", topic: "PRODUCTS", title: "Dịch vụ Xuất nhập khẩu", content: "Chuyên vận tải đường biển quốc tế, khai báo hải quan điện tử VNACCS, chứng từ L/C và tư vấn điều kiện Incoterms 2020.", visibility: "PUBLIC", trustTier: "OFFICIAL", status: "ACTIVE" },
      { id: "l2", topic: "HIRING", title: "Tuyển Pháp chế & Chứng từ", content: "Đang mở tuyển Chuyên viên Pháp chế hợp đồng thương mại và Nhân viên chứng từ xuất nhập khẩu tại Hải Phòng.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
    ],
  },
  tech: {
    name: "Công ty Công nghệ FinCore",
    industry: "Công nghệ thông tin",
    chunks: [
      { id: "t1", topic: "HIRING", title: "Vị trí Kỹ sư Backend", content: "Tuyển Senior Backend Engineer làm hệ thống thanh toán với Node.js, Go, Kafka và PostgreSQL, hỗ trợ Hybrid.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
      { id: "t2", topic: "COMPENSATION", title: "Lương kỹ sư FinCore", content: "Khung lương 35 đến 55 triệu VND, xét tăng lương 2 lần mỗi năm và hỗ trợ thiết bị làm việc.", visibility: "PUBLIC", trustTier: "JOB_AGGREGATED", status: "ACTIVE" },
    ],
  },
};

const ANSWERABLE_CASES = [
  { co: "fmcg", q: "Ánh Dương có quy mô bao nhiêu nhân sự và phân phối ở đâu?", expectId: "f1" },
  { co: "fmcg", q: "Vị trí Kinh doanh B2B yêu cầu kỹ năng gì?", expectId: "f2" },
  { co: "fmcg", q: "Khung lương và hoa hồng Sales B2B tại Ánh Dương là bao nhiêu?", expectId: "f3" },
  { co: "fmcg", q: "Quy trình phỏng vấn Sales gồm mấy vòng và có role-play không?", expectId: "f4", community: true },
  { co: "finance", q: "Ngân hàng Phương Nam có bao nhiêu chi nhánh và tập trung khách hàng nào?", expectId: "b1" },
  { co: "finance", q: "Vị trí Kế toán và RM SME yêu cầu chuẩn mực gì?", expectId: "b2" },
  { co: "finance", q: "Môi trường văn hóa và lộ trình nâng bậc tại Phương Nam thế nào?", expectId: "b3" },
  { co: "marketing", q: "Dịch vụ chính của Sao Việt Media là gì?", expectId: "m1" },
  { co: "marketing", q: "Vị trí Performance Marketing yêu cầu công cụ quảng cáo gì và làm việc ở đâu?", expectId: "m2" },
  { co: "marketing", q: "Phỏng vấn Marketing ở Sao Việt Media có bài Case Study không?", expectId: "m3", community: true },
  { co: "hr", q: "Vị trí Nhân sự Tổng hợp cần nắm những nghiệp vụ nào?", expectId: "h1" },
  { co: "hr", q: "Mức lương, thưởng tháng 13 và số ngày phép năm tại Đông Á?", expectId: "h2" },
  { co: "health", q: "Nhà thuốc An Tâm có bao nhiêu cơ sở và đạt chuẩn gì?", expectId: "y1" },
  { co: "health", q: "Tuyển Dược sĩ lâm sàng cần chứng chỉ hành nghề gì?", expectId: "y2" },
  { co: "edu", q: "Anh ngữ Horizon đào tạo chương trình gì và có cơ sở ở đâu?", expectId: "e1" },
  { co: "edu", q: "Giáo viên Tiếng Anh tại Horizon cần IELTS bao nhiêu và chứng chỉ gì?", expectId: "e2" },
  { co: "legal_log", q: "Logistics Biển Đông cung cấp dịch vụ vận tải và hải quan VNACCS gì?", expectId: "l1" },
  { co: "legal_log", q: "Biển Đông đang tuyển vị trí Pháp chế hay chứng từ ở đâu?", expectId: "l2" },
  { co: "tech", q: "FinCore tuyển kỹ sư Backend dùng công nghệ và ngôn ngữ gì?", expectId: "t1" },
  { co: "tech", q: "Khung lương và chế độ xét tăng lương tại FinCore ra sao?", expectId: "t2" },
  { co: "fmcg", q: "Chế độ bảo hiểm sức khỏe và thu nhập của Ánh Dương?", expectId: "f3" },
  { co: "finance", q: "Kiểm soát nội bộ trong môi trường làm việc của Phương Nam?", expectId: "b3" },
  { co: "marketing", q: "Hình thức làm việc Hybrid ở Quận 3 cho vị trí quảng cáo?", expectId: "m2" },
  { co: "tech", q: "Hệ thống thanh toán tại FinCore có dùng Kafka và Go không?", expectId: "t1" },
];

const OUT_OF_SCOPE_ABSTAIN_CASES = [
  { co: "finance", q: "Mức lương thưởng và ESOP tại Ngân hàng Phương Nam là bao nhiêu?" }, // No COMPENSATION chunk
  { co: "finance", q: "Quy trình phỏng vấn gồm mấy vòng và thời gian phản hồi?" }, // No INTERVIEW_PROCESS chunk
  { co: "health", q: "Khung lương và phụ cấp trực ca của Nhà thuốc An Tâm?" }, // No COMPENSATION chunk
  { co: "health", q: "Quy trình phỏng vấn Dược sĩ tại An Tâm gồm mấy vòng?" }, // No INTERVIEW_PROCESS chunk
  { co: "edu", q: "Lương giáo viên IELTS tại Horizon là bao nhiêu triệu?" }, // No COMPENSATION chunk
  { co: "edu", q: "Vòng dạy thử và quy trình phỏng vấn tại Horizon thế nào?" }, // No INTERVIEW_PROCESS chunk
  { co: "legal_log", q: "Thu nhập và thưởng Tết tại Biển Đông là bao nhiêu?" }, // No COMPENSATION chunk
  { co: "tech", q: "Quy trình phỏng vấn thuật toán và system design tại FinCore có mấy vòng?" }, // No INTERVIEW_PROCESS chunk
  { co: "fmcg", q: "Mã cổ phiếu trên sàn chứng khoán New York và tên vợ của CEO là gì?" },
  { co: "marketing", q: "Công ty có chương trình du lịch sao Hỏa cho thực tập sinh không?" },
  { co: "hr", q: "Quy trình phỏng vấn 5 vòng và câu hỏi tình huống của Đông Á?" }, // No INTERVIEW_PROCESS chunk
  { co: "legal_log", q: "Số điện thoại cá nhân và tài sản riêng của chủ tịch hội đồng quản trị?" },
];

describe("Layer 2 — Offline Golden Dataset RAG Evaluation Harness", () => {
  it("meets all Production Release Gates across 8 industries (36 cases)", async () => {
    let recallHits = 0;
    let citationValidCount = 0;
    let communityExpected = 0;
    let communityAttributed = 0;

    for (const tc of ANSWERABLE_CASES) {
      const comp = COMPANIES[tc.co];
      const ret = await rankAndGateChunks(tc.q, comp.chunks, {
        companyName: comp.name,
        allowInternal: false,
        topK: 4,
        enableDense: false,
      });
      if (!ret.abstain && ret.chunks.some((c) => c.id === tc.expectId)) {
        recallHits += 1;
      }

      const res = await runCompanyQaAgent({
        companyId: tc.co,
        companyName: comp.name,
        industry: comp.industry,
        mode: "QA",
        question: tc.q,
        chunks: ret.chunks,
        abstain: ret.abstain,
        abstainReason: ret.reason,
        availableTopics: comp.chunks.map((c) => c.topic),
      });

      const ver = verifyCitations(
        res.output.answer,
        ret.chunks.map((c) => c.sourceId),
        !res.output.abstained,
      );
      if (ver.valid && res.citationValid) citationValidCount += 1;

      if (tc.community) {
        communityExpected += 1;
        if (/theo chia sẻ|chưa được công ty xác thực/i.test(res.output.answer)) {
          communityAttributed += 1;
        }
      }
    }

    let abstainCorrect = 0;
    for (const tc of OUT_OF_SCOPE_ABSTAIN_CASES) {
      const comp = COMPANIES[tc.co];
      const ret = await rankAndGateChunks(tc.q, comp.chunks, {
        companyName: comp.name,
        allowInternal: false,
        topK: 4,
        enableDense: false,
      });
      const res = await runCompanyQaAgent({
        companyId: tc.co,
        companyName: comp.name,
        industry: comp.industry,
        mode: "QA",
        question: tc.q,
        chunks: ret.chunks,
        abstain: ret.abstain,
        abstainReason: ret.reason,
        availableTopics: comp.chunks.map((c) => c.topic),
      });
      if (res.output.abstained) abstainCorrect += 1;
    }

    const recallRate = recallHits / ANSWERABLE_CASES.length;
    const citationRate = citationValidCount / ANSWERABLE_CASES.length;
    const abstainRate = abstainCorrect / OUT_OF_SCOPE_ABSTAIN_CASES.length;
    const communityRate = communityAttributed / Math.max(1, communityExpected);

    console.log(
      `[GOLDEN EVAL] Recall@4=${(recallRate * 100).toFixed(1)}% (${recallHits}/${ANSWERABLE_CASES.length}) | CitationValidity=${(citationRate * 100).toFixed(1)}% | AbstainAccuracy=${(abstainRate * 100).toFixed(1)}% (${abstainCorrect}/${OUT_OF_SCOPE_ABSTAIN_CASES.length}) | CommunityAttribution=${(communityRate * 100).toFixed(1)}%`,
    );

    assert.ok(recallRate >= 0.85, `Release Gate failed: Context Recall@4 ${(recallRate * 100).toFixed(1)}% < 85%`);
    assert.equal(citationRate, 1.0, `Release Gate failed: Citation Validity ${(citationRate * 100).toFixed(1)}% < 100%`);
    assert.ok(abstainRate >= 0.9, `Release Gate failed: Abstain Accuracy ${(abstainRate * 100).toFixed(1)}% < 90%`);
    assert.equal(communityRate, 1.0, "Release Gate failed: Community Attribution < 100%");
  });
});
