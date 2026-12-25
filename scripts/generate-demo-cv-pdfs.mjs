#!/usr/bin/env node
/**
 * Generates 22 crisp, selectable-text Vietnamese A4 PDF resumes in apps/web/public/demo/cv-<key>.pdf
 * matching every seeded candidate cv_files.file_url (/demo/cv-<key>.pdf) so HR & Candidates can preview
 * and download real PDFs immediately without HTTP 404.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "apps", "web", "public", "demo");

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

function findBrowser() {
  for (const p of EDGE_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Không tìm thấy Microsoft Edge hoặc Google Chrome để xuất PDF.");
}

const CANDIDATES = [
  {
    key: "khoi",
    fullName: "Trần Minh Khôi",
    email: "minhkhoi.dev@demo.hmblife.vn",
    phone: "0903 412 889",
    location: "TP. Hồ Chí Minh",
    headline: "Senior Full-Stack Engineer (TypeScript · Next.js · Distributed Systems)",
    about: "6+ năm xây dựng nền tảng SaaS & Fintech quy mô hàng triệu người dùng tại Việt Nam và Singapore. Chuyên sâu về kiến trúc Micro-Frontend, tối ưu hiệu năng Core Web Vitals và thiết kế hệ thống phân tán độ sẵn sàng cao.",
    skills: ["TypeScript", "React / Next.js", "Node.js / NestJS", "System Design", "MySQL / Redis", "Docker / CI-CD"],
    work: [
      { company: "VinaCloud Tech", pos: "Staff Frontend Architect", period: "03/2024 – Hiện tại", bullets: ["Dẫn dắt kiến trúc Micro-Frontend & Design System dùng chung cho 18 sản phẩm SaaS đám mây.", "Cắt giảm 46% thời gian tải LCP trên thiết bị di động 4G và tối ưu bundle giảm 38%."] },
      { company: "Sài Gòn FinPay", pos: "Senior Software Engineer", period: "06/2021 – 02/2024", bullets: ["Phát triển cổng thanh toán VietQR thời gian thực xử lý 400.000 giao dịch/ngày với SLA 99,98%.", "Thiết kế cơ chế idempotency và rate-limit giúp giảm 0 sự cố ghi trùng giao dịch."] },
    ],
    edu: { school: "Đại học Bách Khoa TP.HCM", degree: "Kỹ sư Khoa học Máy tính", period: "2016 – 2020", gpa: "3.72 / 4.0" },
  },
  {
    key: "vy",
    fullName: "Nguyễn Thảo Vy",
    email: "thaovy.pm@demo.hmblife.vn",
    phone: "0908 511 234",
    location: "TP. Hồ Chí Minh",
    headline: "Senior Product Manager · Fintech & Growth Products",
    about: "Chuyên xây dựng sản phẩm số lấy người dùng làm trung tâm, tối ưu chuyển đổi phễu thanh toán và triển khai OKR liên phòng ban cho sản phẩm Fintech B2B/B2C.",
    skills: ["Product Strategy", "Fintech & VietQR", "SQL & Analytics", "OKR / RICE", "UI/UX Discovery", "A/B Testing"],
    work: [
      { company: "Sài Gòn FinPay", pos: "Lead Product Manager", period: "01/2023 – Hiện tại", bullets: ["Phụ trách mảng Ví doanh nghiệp & đối soát VietQR đạt tăng trưởng GMV 240% YoY.", "Rút gọn luồng thanh toán từ 5 bước xuống 2 bước, nâng tỷ lệ hoàn tất giao dịch +37%."] },
    ],
    edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân Thương mại Điện tử", period: "2015 – 2019", gpa: "3.65 / 4.0" },
  },
  {
    key: "nam",
    fullName: "Lê Hoàng Nam",
    email: "hoangnam.design@demo.hmblife.vn",
    phone: "0912 645 310",
    location: "Hà Nội",
    headline: "Principal Product Designer · Design Systems & Mobile Experience",
    about: "6 năm thiết kế giao diện tinh gọn, giàu chiều sâu thị giác và dễ tiếp cận chuẩn WCAG trên cả Web lẫn Mobile cho sản phẩm y tế và tài chính.",
    skills: ["UI/UX Design", "Figma Design System", "Prototyping", "User Research", "Mobile UX", "HTML/CSS / React"],
    work: [
      { company: "MedCare Digital Vietnam", pos: "Lead Product Designer", period: "04/2023 – Hiện tại", bullets: ["Xây dựng Design System đa nền tảng phục vụ hơn 2 triệu bệnh nhân và 450 phòng khám.", "Chuẩn hóa trải nghiệm 1 chạm trên màn hình 390px giúp tăng 29% tỷ lệ đặt lịch thành công."] },
    ],
    edu: { school: "Đại học Mỹ thuật Công nghiệp Hà Nội", degree: "Cử nhân Thiết kế Đồ họa", period: "2016 – 2020", gpa: "3.55 / 4.0" },
  },
  {
    key: "linh",
    fullName: "Phạm Ngọc Linh",
    email: "ngoclinh.hr@demo.hmblife.vn",
    phone: "0909 712 458",
    location: "TP. Hồ Chí Minh",
    headline: "Head of Talent Acquisition · Tech & Product Hiring",
    about: "7 năm xây dựng đội ngũ công nghệ & sản phẩm, chuẩn hóa quy trình phỏng vấn năng lực theo khung STAR và tối ưu trải nghiệm ứng viên đạt SLA phản hồi dưới 48 giờ.",
    skills: ["Talent Acquisition", "Tech Recruiting", "Employer Branding", "ATS & HR Analytics", "C&B Advisory", "Interview Design"],
    work: [
      { company: "VinaCloud Tech", pos: "Head of Talent Acquisition", period: "08/2022 – Hiện tại", bullets: ["Tuyển dụng thành công 110+ kỹ sư Senior/Lead và Product Manager trong 24 tháng.", "Giảm 35% thời gian Time-to-Hire nhờ chuẩn hóa bảng chấm điểm phỏng vấn và quy trình SLA 48h."] },
    ],
    edu: { school: "Đại học Ngoại thương (FTU)", degree: "Cử nhân Quản trị Nhân lực", period: "2014 – 2018", gpa: "3.80 / 4.0" },
  },
  {
    key: "bao",
    fullName: "Đặng Quốc Bảo",
    email: "quocbao.ai@demo.hmblife.vn",
    phone: "0988 320 914",
    location: "Hà Nội",
    headline: "Applied AI & LLM Engineer · RAG, Vision & Speech Systems",
    about: "5 năm nghiên cứu và triển khai hệ thống AI ứng dụng trên production: RAG đa phương thức, trợ lý giọng nói tiếng Việt và tối ưu chi phí suy luận bằng semantic caching.",
    skills: ["Python & PyTorch", "LLM & RAG", "Vector Search", "Speech TTS/STT", "SQL & MariaDB", "Docker / Kubernetes"],
    work: [
      { company: "Nexus AI Labs", pos: "Senior AI Engineer", period: "07/2023 – Hiện tại", bullets: ["Phát triển trợ lý AI giọng nói tiếng Việt và hệ thống hybrid retrieval độ trễ < 80ms.", "Áp dụng semantic cache kết hợp singleflight giúp tiết kiệm > 60% chi phí token production."] },
    ],
    edu: { school: "Đại học Bách Khoa Hà Nội (HUST)", degree: "Kỹ sư Khoa học Dữ liệu & AI", period: "2017 – 2021", gpa: "3.84 / 4.0" },
  },
  {
    key: "huyen",
    fullName: "Vũ Khánh Huyền",
    email: "khanhhuyen.mkt@demo.hmblife.vn",
    phone: "0905 418 776",
    location: "Đà Nẵng",
    headline: "Growth Marketing Manager · B2B SaaS & Performance ROI",
    about: "Hơn 5 năm vận hành chiến dịch tăng trưởng đa kênh, tối ưu ROAS/CPA và đo lường chuyển đổi xuyên phễu cho doanh nghiệp công nghệ và bán lẻ.",
    skills: ["Performance Marketing", "Meta & Google Ads", "GA4 & Attribution", "CRO", "B2B Lead Generation", "CRM Automation"],
    work: [
      { company: "NovaRetail Commerce", pos: "Growth Marketing Manager", period: "02/2023 – Hiện tại", bullets: ["Quản lý ngân sách quảng cáo 2 tỷ VNĐ/quý với ROI trung bình đạt 340%.", "Xây dựng dashboard đo lường CPA thực tế theo từng nhóm sản phẩm, giảm 24% chi phí thu hút khách hàng."] },
    ],
    edu: { school: "Đại học Kinh tế Đà Nẵng", degree: "Cử nhân Marketing", period: "2016 – 2020", gpa: "3.60 / 4.0" },
  },
  {
    key: "anh",
    fullName: "Bùi Đức Anh",
    email: "ducanh.devops@demo.hmblife.vn",
    phone: "0977 834 512",
    location: "Hà Nội",
    headline: "DevOps & Site Reliability Engineer · Kubernetes · Terraform",
    about: "4 năm tự động hóa hạ tầng CI/CD, bảo mật Zero-Trust và giám sát hệ thống độ sẵn sàng cao 99,99% trên môi trường Multi-Cloud.",
    skills: ["Kubernetes", "Terraform", "Docker", "AWS / GCP", "CI/CD GitHub Actions", "Prometheus & Grafana"],
    work: [
      { company: "VinaCloud Tech", pos: "DevOps Engineer", period: "11/2022 – Hiện tại", bullets: ["Vận hành cụm Kubernetes đa vùng và tối ưu autoscaling giảm 32% chi phí hạ tầng đám mây.", "Thiết lập quy trình triển khai Zero-Downtime Rolling Update cho 25 microservice."] },
    ],
    edu: { school: "Đại học Công nghệ - ĐHQGHN (UET)", degree: "Kỹ sư Mạng máy tính & Truyền thông", period: "2017 – 2021", gpa: "3.48 / 4.0" },
  },
  {
    key: "phuong",
    fullName: "Hoàng Mai Phương",
    email: "maiphuong.fin@demo.hmblife.vn",
    phone: "0906 992 145",
    location: "TP. Hồ Chí Minh",
    headline: "Senior Financial Analyst (FP&A) · CFA Level II",
    about: "5 năm kinh nghiệm lập mô hình tài chính, dự báo dòng tiền 13 tuần, phân tích Unit Economics (CAC/LTV) và báo cáo quản trị Ban Giám đốc.",
    skills: ["FP&A", "Financial Modeling", "IFRS & VAS", "SQL & PowerBI", "Unit Economics", "Risk & Treasury"],
    work: [
      { company: "Sài Gòn FinPay", pos: "Senior FP&A Analyst", period: "05/2023 – Hiện tại", bullets: ["Xây dựng mô hình dự báo dòng tiền và biên lợi nhuận theo từng dòng sản phẩm thanh toán.", "Tự động hóa báo cáo quản trị tháng bằng SQL & PowerBI giúp rút ngắn 60% thời gian tổng hợp."] },
    ],
    edu: { school: "Đại học Ngân hàng TP.HCM", degree: "Cử nhân Tài chính – Ngân hàng", period: "2016 – 2020", gpa: "3.78 / 4.0" },
  },
  {
    key: "kiet",
    fullName: "Đỗ Tuấn Kiệt",
    email: "tuankiet.be@demo.hmblife.vn",
    phone: "0932 514 820",
    location: "TP. Hồ Chí Minh",
    headline: "Backend Software Engineer · NestJS · Go · MariaDB",
    about: "3+ năm phát triển REST/gRPC API an toàn, tối ưu truy vấn SQL/index MariaDB và vận hành hệ thống học trực tuyến quy mô lớn.",
    skills: ["Node.js / NestJS", "TypeScript", "Go", "MySQL / MariaDB", "Redis", "API Security"],
    work: [
      { company: "Khai Minh EdTech", pos: "Backend Developer", period: "08/2023 – Hiện tại", bullets: ["Xây dựng dịch vụ quản lý khóa học và chấm bài trắc nghiệm phục vụ 120.000 học viên.", "Tối ưu truy vấn SQL và thêm bộ nhớ đệm giúp giảm độ trễ p95 API từ 680ms xuống 42ms."] },
    ],
    edu: { school: "Đại học Khoa học Tự nhiên TP.HCM (HCMUS)", degree: "Cử nhân Kỹ thuật Phần mềm", period: "2019 – 2023", gpa: "3.52 / 4.0" },
  },
  {
    key: "tam",
    fullName: "Trịnh Thanh Tâm",
    email: "thanhtam.bd@demo.hmblife.vn",
    phone: "0913 845 602",
    location: "Hải Phòng",
    headline: "Enterprise Business Development Lead · B2B Partnerships",
    about: "6 năm phát triển đối tác doanh nghiệp trong lĩnh vực Logistics xanh, vận tải container và chuyển đổi số chuỗi cung ứng khu vực phía Bắc.",
    skills: ["B2B Enterprise Sales", "Key Account Management", "Logistics & Supply Chain", "Đàm phán Hợp đồng", "CRM"],
    work: [
      { company: "GreenLogix Supply Chain", pos: "Business Development Director", period: "01/2024 – Hiện tại", bullets: ["Mở rộng mạng lưới 45 khách hàng xuất nhập khẩu khu công nghiệp Hải Phòng – Quảng Ninh.", "Tăng doanh thu mảng vận tải container xanh thêm 165% trong năm tài chính đầu tiên."] },
    ],
    edu: { school: "Đại học Hàng hải Việt Nam", degree: "Cử nhân Kinh tế Vận tải biển", period: "2015 – 2019", gpa: "3.45 / 4.0" },
  },
  {
    key: "minhanh",
    fullName: "Nguyễn Minh Anh",
    email: "minhanh.sales@demo.hmblife.vn",
    phone: "0904 107 201",
    location: "TP. Hồ Chí Minh",
    headline: "Head of Sales & Talent · B2B SaaS Growth",
    about: "8 năm dẫn dắt đội ngũ kinh doanh B2B và tuyển dụng nhân sự chủ chốt cho các công ty công nghệ SaaS tại TP. Hồ Chí Minh.",
    skills: ["B2B SaaS Sales", "Sales Leadership", "CRM & Pipeline", "Talent Strategy", "Enterprise Negotiation"],
    work: [
      { company: "TechNova Vietnam", pos: "Head of Sales & Talent", period: "01/2023 – Hiện tại", bullets: ["Xây dựng đội ngũ 22 Account Executive tăng trưởng doanh thu ARR 190% trong 18 tháng.", "Chuẩn hóa quy trình bán hàng MEDDPICC giúp tăng tỷ lệ chốt hợp đồng doanh nghiệp từ 19% lên 31%."] },
    ],
    edu: { school: "Đại học Ngoại thương CS2 (FTU2)", degree: "Cử nhân Kinh doanh Quốc tế", period: "2014 – 2018", gpa: "3.74 / 4.0" },
  },
  {
    key: "duchoang",
    fullName: "Trần Đức Hoàng",
    email: "duchoang.pm@demo.hmblife.vn",
    phone: "0904 217 270",
    location: "Hà Nội",
    headline: "Senior Account Executive · Enterprise SaaS & Cloud",
    about: "4 năm chuyên khai thác khách hàng khối doanh nghiệp lớn (Enterprise), đạt 132% chỉ tiêu doanh số 4 quý liên tiếp với tỷ lệ gia hạn cao.",
    skills: ["B2B Sales", "SaaS Enterprise", "CRM HubSpot / Salesforce", "Đàm phán ROI", "Solution Selling"],
    work: [
      { company: "KienViet Cloud", pos: "Senior Account Executive", period: "06/2023 – Hiện tại", bullets: ["Ký kết thành công 18 hợp đồng SaaS doanh nghiệp quy mô > 500 triệu VNĐ/năm.", "Đạt danh hiệu Top Performer 4 quý liên tiếp với trung bình 132% chỉ tiêu doanh thu."] },
    ],
    edu: { school: "Đại học Kinh tế Quốc dân (NEU)", degree: "Cử nhân Quản trị Kinh doanh", period: "2016 – 2020", gpa: "3.62 / 4.0" },
  },
  {
    key: "phuonglinh",
    fullName: "Phạm Phương Linh",
    email: "phuonglinh.cs@demo.hmblife.vn",
    phone: "0904 327 340",
    location: "TP. Hồ Chí Minh",
    headline: "Customer Success Manager · SaaS Retention & Onboarding",
    about: "3+ năm đồng hành cùng hơn 150 khách hàng doanh nghiệp B2B tối ưu vận hành phần mềm, nâng tỷ lệ gia hạn hợp đồng (Net Dollar Retention) đạt 118%.",
    skills: ["Customer Success", "SaaS Onboarding", "CRM & Health Score", "Upsell / Cross-sell", "Product BA"],
    work: [
      { company: "NovaRetail Commerce", pos: "Customer Success Lead", period: "03/2023 – Hiện tại", bullets: ["Thiết kế quy trình onboarding chuẩn 30 ngày giúp giảm 42% tỷ lệ rời bỏ (churn) năm đầu.", "Mở rộng doanh thu upsell từ tệp khách hàng hiện hữu tăng thêm 4,8 tỷ VNĐ/năm."] },
    ],
    edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân Marketing", period: "2017 – 2021", gpa: "3.68 / 4.0" },
  },
  {
    key: "quoctuan",
    fullName: "Lê Quốc Tuấn",
    email: "quoctuan.lead@demo.hmblife.vn",
    phone: "0904 437 410",
    location: "Hà Nội",
    headline: "Growth & Business Director · Digital Agency & Performance",
    about: "6 năm điều hành chiến lược tăng trưởng thương hiệu, phát triển khách hàng doanh nghiệp và quản trị đội ngũ 25 nhân sự tại các Digital Agency hàng đầu.",
    skills: ["Business Development", "Digital Growth", "Agency Leadership", "Performance Strategy", "P&L Management"],
    work: [
      { company: "Khai Minh Digital", pos: "Business Director", period: "05/2022 – Hiện tại", bullets: ["Quản lý danh mục 30+ thương hiệu FMCG, Fintech và EdTech với doanh số 42 tỷ VNĐ/năm.", "Dẫn dắt đội ngũ 25 nhân sự đạt mức độ hài lòng khách hàng CSAT 94%."] },
    ],
    edu: { school: "Học viện Ngoại giao", degree: "Cử nhân Truyền thông Quốc tế", period: "2015 – 2019", gpa: "3.71 / 4.0" },
  },
  {
    key: "thuhang",
    fullName: "Võ Thu Hằng",
    email: "thuhang.legal@demo.hmblife.vn",
    phone: "0904 547 480",
    location: "TP. Hồ Chí Minh",
    headline: "Senior Legal Counsel · Fintech Compliance & Privacy (PDPA)",
    about: "6 năm tư vấn tuân thủ pháp lý Fintech, bảo vệ dữ liệu cá nhân theo Nghị định 13, pháp chế dự án năng lượng và thẩm định hợp đồng thương mại quốc tế.",
    skills: ["Pháp chế Doanh nghiệp", "Hợp đồng Thương mại & PPA", "Fintech Compliance", "Nghị định 13 / PDPA", "Quản trị Rủi ro"],
    work: [
      { company: "Sài Gòn FinPay", pos: "Legal & Compliance Manager", period: "09/2022 – Hiện tại", bullets: ["Xây dựng khung tuân thủ bảo vệ dữ liệu cá nhân và thẩm định pháp lý 15 đối tác ngân hàng.", "Rà soát và chuẩn hóa bộ mẫu hợp đồng thương mại B2B giúp giảm 50% thời gian ký kết."] },
    ],
    edu: { school: "Đại học Luật TP.HCM", degree: "Cử nhân Luật Thương mại Quốc tế", period: "2014 – 2018", gpa: "3.81 / 4.0" },
  },
  {
    key: "giahuy",
    fullName: "Ngô Gia Huy",
    email: "giahuy.sec@demo.hmblife.vn",
    phone: "0904 657 550",
    location: "Hà Nội",
    headline: "Application Security & DevSecOps Engineer · OWASP · CloudSec",
    about: "5 năm kinh nghiệm kiểm thử xâm nhập (Pentest), thiết kế kiến trúc bảo mật Zero-Trust, mã hóa dữ liệu AES-256-GCM và tự động hóa quét lỗ hổng trong CI/CD cho khối ngân hàng và SaaS.",
    skills: ["OWASP Top 10", "Penetration Testing", "DevSecOps & CI/CD", "Zero-Trust Architecture", "Burp Suite Pro", "Cloud Security (AWS/GCP)"],
    work: [
      { company: "CyberShield VN", pos: "Senior Security Engineer", period: "02/2023 – Hiện tại", bullets: ["Xây dựng tường lửa ứng dụng (WAF) và kiểm toán bảo mật chuyên sâu cho 12 hệ thống ngân hàng và Fintech.", "Tích hợp pipeline SAST/DAST tự động phát hiện sớm 100% lỗ hổng mức Cao/Nghiêm trọng trước khi release.", "Thiết kế kiến trúc xác thực OAuth 2.0 PKCE + mã hóa khóa bí mật chuẩn Zero-Trust."] },
      { company: "VietSec Solutions", pos: "Security Analyst / Pentester", period: "07/2021 – 01/2023", bullets: ["Thực hiện 35+ đợt đánh giá xâm nhập Web/API/Mobile và hướng dẫn đội ngũ dev vá triệt để lỗ hổng SQLi, SSRF, XSS."] },
    ],
    edu: { school: "Học viện Kỹ thuật Mật mã", degree: "Kỹ sư An toàn Thông tin", period: "2016 – 2021", gpa: "3.79 / 4.0" },
  },
  {
    key: "myduyen",
    fullName: "Phan Mỹ Duyên",
    email: "myduyen.qa@demo.hmblife.vn",
    phone: "0904 767 620",
    location: "Đà Nẵng",
    headline: "QA Automation Lead · Playwright · Performance & API Testing",
    about: "4 năm xây dựng kiến trúc kiểm thử tự động E2E, API và tải trọng (k6/Playwright), giúp rút ngắn 70% thời gian kiểm thử hồi quy trước mỗi đợt phát hành.",
    skills: ["Playwright", "TypeScript", "API Testing", "CI/CD Quality Gate", "Performance Testing", "Security QA"],
    work: [
      { company: "Danang TechHub", pos: "QA Automation Lead", period: "10/2022 – Hiện tại", bullets: ["Xây dựng bộ 120 kịch bản tự động cho nền tảng thương mại điện tử đa quốc gia, giảm 70% thời gian regression.", "Giảm 62% số lỗi thoát ra môi trường production trong 3 quý liên tiếp."] },
    ],
    edu: { school: "Đại học Bách khoa Đà Nẵng", degree: "Kỹ sư Công nghệ Thông tin", period: "2016 – 2020", gpa: "3.66 / 4.0" },
  },
  {
    key: "vanlong",
    fullName: "Đinh Văn Long",
    email: "vanlong.supply@demo.hmblife.vn",
    phone: "0904 877 690",
    location: "Hải Phòng",
    headline: "Supply Chain & Logistics Manager · Smart Warehousing",
    about: "7 năm quản trị chuỗi cung ứng, vận hành kho thông minh tích hợp WMS/IoT và tối ưu chi phí vận tải container đa phương thức.",
    skills: ["WMS & Inventory", "Supply Chain Management", "Lean Six Sigma", "Logistics Operations", "Data Forecasting"],
    work: [
      { company: "Pacific Smart Logistics", pos: "Operations Manager", period: "08/2021 – Hiện tại", bullets: ["Giảm 18% thời gian giao hàng chặng cuối tại 14 tỉnh phía Bắc và đạt độ chính xác tồn kho 99,6%.", "Triển khai hệ thống quản trị kho WMS giúp tăng 28% năng suất xử lý đơn mỗi ca."] },
    ],
    edu: { school: "Đại học Hàng hải Việt Nam", degree: "Kỹ sư Logistics & Quản lý Chuỗi cung ứng", period: "2014 – 2018", gpa: "3.58 / 4.0" },
  },
  {
    key: "thuha",
    fullName: "Nguyễn Thu Hà",
    email: "thuha.mkt@demo.hmblife.vn",
    phone: "0913 206 100",
    location: "Hà Nội",
    headline: "Senior Performance Marketing Lead · Digital Growth & CRM",
    about: "5+ năm tối ưu chiến dịch chuyển đổi đa kênh (Meta, Google, TikTok Ads) với ngân sách 1,2 tỷ/tháng và ROAS ổn định > 4.2x cho khối B2B & bán lẻ.",
    skills: ["Performance Ads", "Digital Growth", "CRM & HubSpot", "B2B Lead Gen", "GA4 & Looker Studio", "CRO"],
    work: [
      { company: "VietBrand Digital", pos: "Performance Marketing Lead", period: "06/2022 – Hiện tại", bullets: ["Tăng 185% lượng lead B2B đủ điều kiện (SQL) và giảm 31% chi phí CPA trên toàn phễu.", "Quản lý ngân sách truyền thông 14 tỷ VNĐ/năm với tỷ suất hoàn vốn ROAS trung bình 4,3x."] },
    ],
    edu: { school: "Đại học Ngoại thương (FTU)", degree: "Cử nhân Marketing Quốc tế", period: "2016 – 2020", gpa: "3.76 / 4.0" },
  },
  {
    key: "tuananh",
    fullName: "Phạm Tuấn Anh",
    email: "tuananh.fe@demo.hmblife.vn",
    phone: "0913 376 230",
    location: "TP. Hồ Chí Minh",
    headline: "Senior Frontend & Mobile Engineer · Next.js · React Native · TypeScript",
    about: "4+ năm phát triển giao diện web hiệu năng cao đạt Core Web Vitals 98+, tối ưu SEO kỹ thuật và trải nghiệm di động mượt mà trên nhiều phân khúc máy.",
    skills: ["Next.js", "React & React Native", "TypeScript", "Web Performance", "Design System", "MySQL / REST API"],
    work: [
      { company: "CloudNine Software", pos: "Senior Frontend Developer", period: "01/2023 – Hiện tại", bullets: ["Xây dựng cổng quản trị doanh nghiệp phục vụ 80.000 người dùng hoạt động hàng ngày.", "Tối ưu cơ chế thích ứng phần cứng (Adaptive Motion) giúp giảm 55% mức sử dụng CPU trên điện thoại phổ thông."] },
    ],
    edu: { school: "Đại học Công nghệ Thông tin (UIT)", degree: "Kỹ sư Kỹ thuật Phần mềm", period: "2017 – 2021", gpa: "3.69 / 4.0" },
  },
  {
    key: "lananh",
    fullName: "Hoàng Lan Anh",
    email: "lananh.hr@demo.hmblife.vn",
    phone: "0913 546 360",
    location: "TP. Hồ Chí Minh",
    headline: "Senior HR Business Partner (HRBP) · Talent & Compensation",
    about: "6 năm xây dựng hệ thống đánh giá năng lực OKR, khung lương thưởng 3P và chiến lược giữ chân nhân sự khối Công nghệ & Kinh doanh.",
    skills: ["HRBP", "OKR & Performance", "C&B / Khung lương 3P", "Talent Retention", "L&D & Onboarding", "Labor Law"],
    work: [
      { company: "VietFin Capital", pos: "HR Business Partner", period: "03/2022 – Hiện tại", bullets: ["Giảm tỷ lệ nghỉ việc tự nguyện khối công nghệ từ 22% xuống 9,5%/năm sau khi chuẩn hóa lộ trình thăng tiến.", "Thiết kế chương trình hội nhập 30-60-90 ngày cho 180 nhân sự mới đạt tỷ lệ vượt thử việc 94%."] },
    ],
    edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân Quản trị Nguồn nhân lực", period: "2015 – 2019", gpa: "3.73 / 4.0" },
  },
  {
    key: "minhduc",
    fullName: "Trịnh Minh Đức",
    email: "minhduc.data@demo.hmblife.vn",
    phone: "0913 716 490",
    location: "Hà Nội",
    headline: "Senior Data & Analytics Engineer · Python · SQL · Airflow · BigQuery",
    about: "4+ năm thiết kế kho dữ liệu Lakehouse xử lý 120 triệu bản ghi/ngày, xây dựng đường ống ETL ổn định và dashboard điều hành thời gian thực cho ban lãnh đạo.",
    skills: ["Python", "SQL & BigQuery", "Apache Airflow", "dbt & Lakehouse", "Dashboard BI", "Data Governance"],
    work: [
      { company: "VietFin Capital", pos: "Data Engineer", period: "11/2022 – Hiện tại", bullets: ["Thiết kế pipeline dữ liệu tự động hóa rút ngắn thời gian tổng hợp báo cáo tài chính từ 4 giờ xuống 8 phút.", "Tối ưu phân vùng truy vấn BigQuery giúp cắt giảm 44% chi phí lưu trữ và tính toán hàng tháng."] },
    ],
    edu: { school: "Đại học Bách Khoa Hà Nội (HUST)", degree: "Kỹ sư Khoa học Máy tính", period: "2017 – 2021", gpa: "3.82 / 4.0" },
  },
];

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderResumeHtml(c) {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>CV - ${esc(c.fullName)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm 15mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Segoe UI", "Inter", system-ui, -apple-system, Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 13px;
    line-height: 1.55;
  }
  .top-bar {
    height: 6px;
    background: linear-gradient(90deg, #047857 0%, #10b981 100%);
    border-radius: 3px;
    margin-bottom: 18px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 14px;
    border-bottom: 1.5px solid #e2e8f0;
    margin-bottom: 18px;
  }
  h1 {
    margin: 0;
    font-size: 25px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: #064e3b;
  }
  .headline {
    margin: 4px 0 0;
    font-size: 13.5px;
    font-weight: 600;
    color: #334155;
  }
  .contact {
    text-align: right;
    font-size: 12px;
    color: #475569;
    line-height: 1.65;
    flex-shrink: 0;
  }
  .section {
    margin-bottom: 18px;
  }
  .sec-title {
    margin: 0 0 8px;
    font-size: 11.5px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #047857;
    border-bottom: 1px solid #d1fae5;
    padding-bottom: 4px;
  }
  .summary {
    margin: 0;
    color: #1e293b;
  }
  .skills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .skill {
    padding: 4px 10px;
    border-radius: 999px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    color: #065f46;
    font-size: 11.5px;
    font-weight: 600;
  }
  .exp-item {
    margin-bottom: 12px;
  }
  .exp-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
  }
  .exp-role {
    font-size: 14px;
    font-weight: 700;
    color: #0f172a;
  }
  .exp-company {
    color: #047857;
    font-weight: 600;
  }
  .exp-period {
    font-size: 12px;
    color: #64748b;
    font-weight: 600;
    white-space: nowrap;
  }
  ul {
    margin: 5px 0 0;
    padding-left: 18px;
    color: #334155;
  }
  li {
    margin-bottom: 4px;
  }
  .edu-box {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  footer {
    margin-top: 26px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: #94a3b8;
  }
</style>
</head>
<body>
  <div class="top-bar"></div>
  <header>
    <div>
      <h1>${esc(c.fullName)}</h1>
      <p class="headline">${esc(c.headline)}</p>
    </div>
    <div class="contact">
      <div>${esc(c.location)}</div>
      <div>${esc(c.phone)}</div>
      <div>${esc(c.email)}</div>
    </div>
  </header>

  <section class="section">
    <h2 class="sec-title">Tóm tắt chuyên môn</h2>
    <p class="summary">${esc(c.about)}</p>
  </section>

  <section class="section">
    <h2 class="sec-title">Kỹ năng cốt lõi</h2>
    <div class="skills">
      ${c.skills.map((s) => `<span class="skill">${esc(s)}</span>`).join("")}
    </div>
  </section>

  <section class="section">
    <h2 class="sec-title">Kinh nghiệm làm việc</h2>
    ${c.work
      .map(
        (w) => `
      <div class="exp-item">
        <div class="exp-head">
          <div><span class="exp-role">${esc(w.pos)}</span> · <span class="exp-company">${esc(w.company)}</span></div>
          <span class="exp-period">${esc(w.period)}</span>
        </div>
        <ul>
          ${w.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}
        </ul>
      </div>`,
      )
      .join("")}
  </section>

  <section class="section">
    <h2 class="sec-title">Học vấn</h2>
    <div class="edu-box">
      <div>
        <strong>${esc(c.edu.school)}</strong> — ${esc(c.edu.degree)} (GPA: ${esc(c.edu.gpa)})
      </div>
      <span class="exp-period">${esc(c.edu.period)}</span>
    </div>
  </section>

  <footer>
    <span>Hồ sơ ứng viên chuẩn hóa ATS · HMB Life</span>
    <span>Cập nhật 2026</span>
  </footer>
</body>
</html>`;
}

async function main() {
  const browser = findBrowser();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hmb-demo-cvs-"));
  let totalBytes = 0;

  try {
    // Render in batches of 4 for fast completion without exhausting headless Edge
    const concurrency = 4;
    let cursor = 0;
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (cursor < CANDIDATES.length) {
          const c = CANDIDATES[cursor++];
          const htmlPath = path.join(tmpDir, `${c.key}.html`);
          const pdfPath = path.join(OUT_DIR, `cv-${c.key}.pdf`);
          fs.writeFileSync(htmlPath, renderResumeHtml(c), "utf8");
          await execFileAsync(
            browser,
            [
              "--headless=new",
              "--disable-gpu",
              "--no-sandbox",
              "--disable-extensions",
              "--no-pdf-header-footer",
              `--print-to-pdf=${pdfPath}`,
              pathToFileURL(htmlPath).href,
            ],
            { timeout: 30_000 },
          );
          const stat = fs.statSync(pdfPath);
          totalBytes += stat.size;
        }
      }),
    );
    console.log(
      `[HMB Life Demo CVs] Generated ${CANDIDATES.length} Vietnamese A4 PDF resumes in apps/web/public/demo/ (total ${(totalBytes / 1024).toFixed(1)} KB)`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
