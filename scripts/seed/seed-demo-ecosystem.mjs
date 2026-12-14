#!/usr/bin/env node
/**
 * Idempotent Vietnamese Demo Ecosystem Seeder for HMB Life
 * - Generates local crisp SVG avatars, company logos & covers in apps/web/public/images/demo/
 * - Seeds 10 realistic users (all Star tiers & verification levels), 7 organizations (6 approved + 1 pending),
 *   22 jobs, 14 posts + comments + reactions, follows, connections, 38 CV applications across 14 days,
 *   3 ad campaigns + 14-day ROI stats, 4 conversations (1-1, Request, 2 Group chats), notifications & reports.
 * - Preserves all existing accounts (life.admin, pbnj, etc.) untouched.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mysql = require("../../node_modules/mysql2/promise");
const bcrypt = require("../../node_modules/bcryptjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENV_PATH = path.join(ROOT, "apps", "api", ".env");
const DEMO_IMG_DIR = path.join(ROOT, "apps", "web", "public", "images", "demo");

function detUuid(key) {
  const h = crypto.createHash("sha256").update(`hmb-life-demo-v5:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sqlDate(daysAgo = 0, hoursOffset = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000 - hoursOffset * 3600000);
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function isoDateOnly(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return d.toISOString().slice(0, 10);
}

function makeAvatarSvg(initials, c1, c2, accent) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" fill="url(#g)"/>
  <circle cx="195" cy="45" r="68" fill="${accent}" opacity="0.22"/>
  <circle cx="42" cy="205" r="56" fill="#ffffff" opacity="0.1"/>
  <circle cx="120" cy="86" r="36" fill="#ffffff" opacity="0.24"/>
  <path d="M52 214c10-44 38-64 68-64s58 20 68 64" fill="#ffffff" opacity="0.2"/>
  <text x="120" y="136" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="74" font-weight="700" fill="#ffffff" letter-spacing="-2">${initials}</text>
</svg>`;
}

function makeLogoSvg(monogram, c1, c2) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <linearGradient id="lg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="200" height="200" rx="36" fill="url(#lg)"/>
  <circle cx="164" cy="36" r="46" fill="#ffffff" opacity="0.14"/>
  <rect x="20" y="20" width="160" height="160" rx="26" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3"/>
  <text x="100" y="122" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="68" font-weight="800" fill="#ffffff" letter-spacing="-2">${monogram}</text>
</svg>`;
}

function makeCoverSvg(c1, c2, c3) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 380" width="1200" height="380">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="380" fill="url(#bg)"/>
  <circle cx="980" cy="70" r="240" fill="#ffffff" opacity="0.08"/>
  <circle cx="180" cy="340" r="210" fill="#ffffff" opacity="0.06"/>
  <path d="M0 310 Q320 220 650 285 T1200 230 L1200 380 L0 380 Z" fill="#000000" opacity="0.12"/>
  <path d="M0 340 Q420 270 790 320 T1200 280 L1200 380 L0 380 Z" fill="#ffffff" opacity="0.07"/>
</svg>`;
}

function ensureDemoAssets() {
  fs.mkdirSync(DEMO_IMG_DIR, { recursive: true });
  const avatars = [
    ["avatar-khoi.svg", "MK", "#0f766e", "#115e59", "#5eead4"],
    ["avatar-vy.svg", "TV", "#0284c7", "#1e40af", "#7dd3fc"],
    ["avatar-nam.svg", "HN", "#7c3aed", "#4c1d95", "#c4b5fd"],
    ["avatar-linh.svg", "NL", "#db2777", "#9d174d", "#fbcfe8"],
    ["avatar-bao.svg", "QB", "#059669", "#065f46", "#6ee7b7"],
    ["avatar-huyen.svg", "KH", "#ea580c", "#9a3412", "#fdba74"],
    ["avatar-anh.svg", "DA", "#2563eb", "#1d4ed8", "#93c5fd"],
    ["avatar-phuong.svg", "MP", "#0d9488", "#155e75", "#99f6e4"],
    ["avatar-kiet.svg", "TK", "#4f46e5", "#312e81", "#a5b4fc"],
    ["avatar-tam.svg", "TT", "#d97706", "#92400e", "#fde68a"],
  ];
  for (const [file, init, c1, c2, acc] of avatars) {
    fs.writeFileSync(path.join(DEMO_IMG_DIR, file), makeAvatarSvg(init, c1, c2, acc), "utf8");
  }

  const logos = [
    ["logo-vinacloud.svg", "VC", "#0f766e", "#0d9488"],
    ["logo-finpay.svg", "FP", "#1d4ed8", "#0284c7"],
    ["logo-medcare.svg", "MC", "#059669", "#10b981"],
    ["logo-nexusai.svg", "NX", "#6d28d9", "#4f46e5"],
    ["logo-novaretail.svg", "NR", "#ea580c", "#f59e0b"],
    ["logo-khaiminh.svg", "KM", "#0369a1", "#0f766e"],
    ["logo-greenlogix.svg", "GL", "#15803d", "#065f46"],
  ];
  for (const [file, mono, c1, c2] of logos) {
    fs.writeFileSync(path.join(DEMO_IMG_DIR, file), makeLogoSvg(mono, c1, c2), "utf8");
  }

  const covers = [
    ["cover-emerald.svg", "#09221e", "#0f5948", "#1f8a70"],
    ["cover-ocean.svg", "#0c2038", "#154b7e", "#2b82b8"],
    ["cover-indigo.svg", "#191538", "#3b2c7c", "#6347b8"],
    ["cover-sunset.svg", "#2d1414", "#8a2d1b", "#d97706"],
    ["cover-teal.svg", "#0b272c", "#145c63", "#23908f"],
    ["cover-slate.svg", "#111827", "#1f3a52", "#335d7a"],
  ];
  for (const [file, c1, c2, c3] of covers) {
    fs.writeFileSync(path.join(DEMO_IMG_DIR, file), makeCoverSvg(c1, c2, c3), "utf8");
  }
}

async function main() {
  ensureDemoAssets();
  const envRaw = fs.readFileSync(ENV_PATH, "utf8");
  const dbUrl = envRaw.match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim();
  if (!dbUrl) throw new Error("DATABASE_URL not found in apps/api/.env");

  const conn = await mysql.createConnection(dbUrl);
  const demoPassHash = await bcrypt.hash("Demo@2026!", 10);

  try {
    // Locate existing life.admin & pbnj if present
    const [[adminRow]] = await conn.query(
      "SELECT id, email, username FROM users WHERE username='life.admin' OR role='ADMIN' ORDER BY username='life.admin' DESC LIMIT 1",
    );
    const adminId = adminRow?.id;
    if (!adminId) throw new Error("Admin user not found");

    const [[pbnjRow]] = await conn.query(
      "SELECT id FROM users WHERE username='pbnj' LIMIT 1",
    );

    // 1. Seed Skills catalog
    const SKILL_NAMES = [
      ["TypeScript", "Engineering"],
      ["React / Next.js", "Engineering"],
      ["Node.js / NestJS", "Engineering"],
      ["Python & AI/ML", "Data & AI"],
      ["System Design", "Engineering"],
      ["Product Management", "Product"],
      ["UI/UX Design", "Design"],
      ["Figma Design System", "Design"],
      ["SQL & MariaDB", "Data & AI"],
      ["Cloud & DevOps", "Engineering"],
      ["Performance Marketing", "Marketing"],
      ["Phân tích Tài chính", "Finance"],
      ["B2B Enterprise Sales", "Business"],
      ["HR & Talent Acquisition", "People"],
    ];
    const skillIds = new Map();
    for (const [name, category] of SKILL_NAMES) {
      const [[existing]] = await conn.query("SELECT id FROM skills WHERE name=? LIMIT 1", [name]);
      if (existing) {
        skillIds.set(name, existing.id);
      } else {
        const id = detUuid(`skill:${name}`);
        await conn.query("INSERT IGNORE INTO skills (id, name, category) VALUES (?, ?, ?)", [id, name, category]);
        skillIds.set(name, id);
      }
    }

    // 2. Seed 10 Realistic Vietnamese Demo Users
    const DEMO_USERS = [
      {
        key: "khoi",
        email: "minhkhoi.dev@demo.hmblife.vn",
        username: "minhkhoi.dev",
        fullName: "Trần Minh Khôi",
        role: "CANDIDATE",
        roleLabel: "Ứng viên Tiêu biểu",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "GREEN",
        canCreateCompany: 1,
        headline: "Senior Full-Stack Engineer (TypeScript · Next.js · Distributed Systems)",
        location: "TP. Hồ Chí Minh",
        about: "6+ năm xây dựng nền tảng SaaS & Fintech quy mô hàng triệu người dùng tại Việt Nam và Singapore. Đam mê kiến trúc sạch, tối ưu hiệu năng web và chia sẻ kinh nghiệm phỏng vấn System Design cho các bạn trẻ.",
        avatar: "/images/demo/avatar-khoi.svg",
        cover: "/images/demo/cover-emerald.svg",
        socialLinks: { GitHub: "https://github.com/minhkhoi-dev", Portfolio: "https://minhkhoi.dev" },
        skills: [["TypeScript", "EXPERT", 6], ["React / Next.js", "EXPERT", 5], ["Node.js / NestJS", "ADVANCED", 5], ["System Design", "ADVANCED", 4]],
        work: [
          { company: "VinaCloud Tech", position: "Staff Frontend Architect", start: "2024-03-01", current: 1, desc: "Dẫn dắt kiến trúc Micro-Frontend & Design System cho 18 sản phẩm đám mây doanh nghiệp." },
          { company: "Sài Gòn FinPay", position: "Senior Software Engineer", start: "2021-06-01", end: "2024-02-28", current: 0, desc: "Phát triển cổng thanh toán thời gian thực xử lý 400.000 giao dịch/ngày." },
        ],
        edu: { school: "Đại học Bách Khoa TP.HCM", degree: "Kỹ sư", major: "Khoa học Máy tính", gpa: "3.72", start: 2016, end: 2020 },
      },
      {
        key: "vy",
        email: "thaovy.pm@demo.hmblife.vn",
        username: "thaovy.pm",
        fullName: "Nguyễn Thảo Vy",
        role: "CANDIDATE",
        roleLabel: "Product Lead",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "BLUE",
        canCreateCompany: 1,
        headline: "Senior Product Manager · Fintech & Growth Products",
        location: "TP. Hồ Chí Minh",
        about: "Chuyên xây dựng sản phẩm số lấy người dùng làm trung tâm, tối ưu chuyển đổi phễu và triển khai OKR liên phòng ban. Sẵn sàng kết nối và cố vấn CV cho các bạn chuyển ngành sang Product.",
        avatar: "/images/demo/avatar-vy.svg",
        cover: "/images/demo/cover-ocean.svg",
        socialLinks: { Blog: "https://productnotes.vn" },
        skills: [["Product Management", "EXPERT", 6], ["SQL & MariaDB", "ADVANCED", 4], ["UI/UX Design", "INTERMEDIATE", 4]],
        work: [
          { company: "Sài Gòn FinPay", position: "Lead Product Manager", start: "2023-01-15", current: 1, desc: "Phụ trách mảng Ví doanh nghiệp & thanh toán VietQR với tăng trưởng 240% YoY." },
          { company: "NovaRetail Commerce", position: "Product Manager", start: "2020-05-01", end: "2022-12-31", current: 0, desc: "Quản lý hành trình mua sắm & chương trình khách hàng thân thiết." },
        ],
        edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân", major: "Thương mại điện tử", gpa: "3.65", start: 2015, end: 2019 },
      },
      {
        key: "nam",
        email: "hoangnam.design@demo.hmblife.vn",
        username: "hoangnam.design",
        fullName: "Lê Hoàng Nam",
        role: "CANDIDATE",
        roleLabel: "Product Designer",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "BLUE",
        canCreateCompany: 0,
        headline: "Principal Product Designer · Design Systems & Mobile Experience",
        location: "Hà Nội",
        about: "Thiết kế giao diện tinh gọn, giàu chiều sâu thị giác và dễ tiếp cận trên cả web lẫn di động. Từng thiết kế lại hệ thống ứng dụng y tế số phục vụ hơn 2 triệu bệnh nhân.",
        avatar: "/images/demo/avatar-nam.svg",
        cover: "/images/demo/cover-indigo.svg",
        socialLinks: { Dribbble: "https://dribbble.com/hoangnam" },
        skills: [["UI/UX Design", "EXPERT", 6], ["Figma Design System", "EXPERT", 5], ["React / Next.js", "INTERMEDIATE", 2]],
        work: [
          { company: "MedCare Digital Vietnam", position: "Lead Product Designer", start: "2023-04-01", current: 1, desc: "Xây dựng Design System đa nền tảng và chuẩn hóa trải nghiệm đặt lịch khám trực tuyến." },
        ],
        edu: { school: "Đại học Mỹ thuật Công nghiệp Hà Nội", degree: "Cử nhân", major: "Thiết kế Đồ họa", gpa: "3.55", start: 2016, end: 2020 },
      },
      {
        key: "linh",
        email: "ngoclinh.hr@demo.hmblife.vn",
        username: "ngoclinh.hr",
        fullName: "Phạm Ngọc Linh",
        role: "RECRUITER",
        roleLabel: "Talent Partner",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "GOLD",
        canCreateCompany: 1,
        headline: "Head of Talent Acquisition @ VinaCloud Tech · Hiring Tech & Product",
        location: "TP. Hồ Chí Minh",
        about: "Kết nối nhân tài công nghệ với đội ngũ kỹ sư đam mê sản phẩm tại VinaCloud Tech. Thường xuyên chia sẻ bí kíp viết CV nổi bật và cách trả lời phỏng vấn STAR thuyết phục nhà tuyển dụng.",
        avatar: "/images/demo/avatar-linh.svg",
        cover: "/images/demo/cover-sunset.svg",
        socialLinks: {},
        skills: [["HR & Talent Acquisition", "EXPERT", 7], ["B2B Enterprise Sales", "INTERMEDIATE", 3]],
        work: [
          { company: "VinaCloud Tech", position: "Head of Talent Acquisition", start: "2022-08-01", current: 1, desc: "Xây dựng quy trình tuyển dụng minh bạch SLA < 48h và nâng tỷ lệ chấp nhận Offer lên 84%." },
        ],
        edu: { school: "Đại học Ngoại thương (FTU)", degree: "Cử nhân", major: "Quản trị Nhân lực", gpa: "3.80", start: 2014, end: 2018 },
      },
      {
        key: "bao",
        email: "quocbao.ai@demo.hmblife.vn",
        username: "quocbao.ai",
        fullName: "Đặng Quốc Bảo",
        role: "CANDIDATE",
        roleLabel: "AI Engineer",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "BLUE",
        canCreateCompany: 0,
        headline: "Applied AI & LLM Engineer · RAG, Vision & Speech Systems",
        location: "Hà Nội",
        about: "Nghiên cứu và triển khai hệ thống RAG đa phương thức, tối ưu chi phí inference bằng semantic caching và đánh giá độ trung thực (groundedness) của mô hình ngôn ngữ tiếng Việt.",
        avatar: "/images/demo/avatar-bao.svg",
        cover: "/images/demo/cover-teal.svg",
        socialLinks: { GitHub: "https://github.com/quocbao-ai" },
        skills: [["Python & AI/ML", "EXPERT", 5], ["SQL & MariaDB", "ADVANCED", 4], ["Cloud & DevOps", "ADVANCED", 4]],
        work: [
          { company: "Nexus AI Labs", position: "Senior AI Engineer", start: "2023-07-01", current: 1, desc: "Phát triển trợ lý AI giọng nói tiếng Việt và hệ thống vector retrieval độ trễ dưới 80ms." },
        ],
        edu: { school: "Đại học Bách Khoa Hà Nội (HUST)", degree: "Kỹ sư", major: "Khoa học Dữ liệu & AI", gpa: "3.84", start: 2017, end: 2021 },
      },
      {
        key: "huyen",
        email: "khanhhuyen.mkt@demo.hmblife.vn",
        username: "khanhhuyen.mkt",
        fullName: "Vũ Khánh Huyền",
        role: "CANDIDATE",
        roleLabel: "Growth Marketer",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "GOLD",
        canCreateCompany: 0,
        headline: "Growth Marketing Manager · B2B SaaS & Performance ROI",
        location: "Đà Nẵng",
        about: "Hơn 5 năm vận hành chiến dịch tăng trưởng đa kênh, tối ưu ROAS/CPA và xây dựng nội dung thương hiệu tuyển dụng cho các doanh nghiệp công nghệ miền Trung.",
        avatar: "/images/demo/avatar-huyen.svg",
        cover: "/images/demo/cover-sunset.svg",
        socialLinks: {},
        skills: [["Performance Marketing", "EXPERT", 5], ["B2B Enterprise Sales", "INTERMEDIATE", 3]],
        work: [
          { company: "NovaRetail Commerce", position: "Growth Marketing Manager", start: "2023-02-01", current: 1, desc: "Quản lý ngân sách quảng cáo 2 tỷ/quý với ROI trung bình 340%." },
        ],
        edu: { school: "Đại học Kinh tế Đà Nẵng", degree: "Cử nhân", major: "Marketing", gpa: "3.60", start: 2016, end: 2020 },
      },
      {
        key: "anh",
        email: "ducanh.devops@demo.hmblife.vn",
        username: "ducanh.devops",
        fullName: "Bùi Đức Anh",
        role: "CANDIDATE",
        roleLabel: "Ứng viên",
        verificationStatus: "EMAIL_VERIFIED",
        isVerified: 0,
        starTier: "NONE",
        canCreateCompany: 0,
        headline: "DevOps & Site Reliability Engineer · Kubernetes · Terraform",
        location: "Hà Nội",
        about: "Tập trung tự động hóa hạ tầng CI/CD, bảo mật Zero-Trust và giám sát hệ thống độ sẵn sàng cao 99.99%.",
        avatar: "/images/demo/avatar-anh.svg",
        cover: "/images/demo/cover-slate.svg",
        socialLinks: {},
        skills: [["Cloud & DevOps", "ADVANCED", 4], ["System Design", "INTERMEDIATE", 3]],
        work: [
          { company: "VinaCloud Tech", position: "DevOps Engineer", start: "2022-11-01", current: 1, desc: "Vận hành cụm Kubernetes đa vùng và giảm 32% chi phí hạ tầng đám mây." },
        ],
        edu: { school: "Đại học Công nghệ - ĐHQGHN (UET)", degree: "Kỹ sư", major: "Mạng máy tính & Truyền thông", gpa: "3.48", start: 2017, end: 2021 },
      },
      {
        key: "phuong",
        email: "maiphuong.fin@demo.hmblife.vn",
        username: "maiphuong.fin",
        fullName: "Hoàng Mai Phương",
        role: "CANDIDATE",
        roleLabel: "Chuyên gia Tài chính",
        verificationStatus: "FULL_VERIFIED",
        isVerified: 1,
        starTier: "GOLD",
        canCreateCompany: 0,
        headline: "Senior Financial Analyst (FP&A) · CFA Level II",
        location: "TP. Hồ Chí Minh",
        about: "Chuyên lập mô hình tài chính, dự báo dòng tiền và phân tích hiệu quả đầu tư cho doanh nghiệp công nghệ & y tế.",
        avatar: "/images/demo/avatar-phuong.svg",
        cover: "/images/demo/cover-teal.svg",
        socialLinks: {},
        skills: [["Phân tích Tài chính", "EXPERT", 5], ["SQL & MariaDB", "INTERMEDIATE", 3]],
        work: [
          { company: "Sài Gòn FinPay", position: "Senior FP&A Analyst", start: "2023-05-01", current: 1, desc: "Phân tích biên lợi nhuận đơn vị (Unit Economics) và báo cáo quản trị Ban Giám đốc." },
        ],
        edu: { school: "Đại học Ngân hàng TP.HCM", degree: "Cử nhân", major: "Tài chính - Ngân hàng", gpa: "3.78", start: 2016, end: 2020 },
      },
      {
        key: "kiet",
        email: "tuankiet.be@demo.hmblife.vn",
        username: "tuankiet.be",
        fullName: "Đỗ Tuấn Kiệt",
        role: "CANDIDATE",
        roleLabel: "Ứng viên",
        verificationStatus: "EMAIL_VERIFIED",
        isVerified: 0,
        starTier: "NONE",
        canCreateCompany: 0,
        headline: "Backend Software Engineer · NestJS · Go · MariaDB",
        location: "TP. Hồ Chí Minh",
        about: "Yêu thích tối ưu truy vấn SQL, thiết kế REST/gRPC API an toàn và tìm hiểu sâu về kiến trúc hệ thống phân tán.",
        avatar: "/images/demo/avatar-kiet.svg",
        cover: "/images/demo/cover-emerald.svg",
        socialLinks: {},
        skills: [["Node.js / NestJS", "ADVANCED", 3], ["TypeScript", "ADVANCED", 3], ["SQL & MariaDB", "ADVANCED", 3]],
        work: [
          { company: "Khai Minh EdTech", position: "Backend Developer", start: "2023-08-01", current: 1, desc: "Xây dựng hệ thống LMS & chấm thi trực tuyến phục vụ 120.000 học viên." },
        ],
        edu: { school: "Đại học Khoa học Tự nhiên TP.HCM (HCMUS)", degree: "Cử nhân", major: "Kỹ thuật Phần mềm", gpa: "3.52", start: 2019, end: 2023 },
      },
      {
        key: "tam",
        email: "thanhtam.bd@demo.hmblife.vn",
        username: "thanhtam.bd",
        fullName: "Trịnh Thanh Tâm",
        role: "RECRUITER",
        roleLabel: "Giám đốc Kinh doanh",
        verificationStatus: "UNVERIFIED",
        isVerified: 0,
        starTier: "NONE",
        canCreateCompany: 0,
        headline: "Enterprise Business Development Lead · B2B Partnerships",
        location: "Hải Phòng",
        about: "Phát triển đối tác doanh nghiệp trong lĩnh vực Logistics xanh và chuyển đổi số chuỗi cung ứng khu vực phía Bắc.",
        avatar: "/images/demo/avatar-tam.svg",
        cover: "/images/demo/cover-ocean.svg",
        socialLinks: {},
        skills: [["B2B Enterprise Sales", "EXPERT", 6]],
        work: [
          { company: "GreenLogix Supply Chain", position: "Business Development Director", start: "2024-01-01", current: 1, desc: "Mở rộng mạng lưới khách hàng logistics xuất nhập khẩu tại Hải Phòng và Quảng Ninh." },
        ],
        edu: { school: "Đại học Hàng hải Việt Nam", degree: "Cử nhân", major: "Kinh tế Vận tải biển", gpa: "3.45", start: 2015, end: 2019 },
      },
    ];

    const userIds = new Map();
    const cvIds = new Map();

    // Fetch 4 public learning courses to award real skill badges to demo users
    const [publicCourses] = await conn.query(
      "SELECT id, skill_name FROM learning_courses WHERE is_public=1 ORDER BY created_at ASC LIMIT 8",
    );

    for (let i = 0; i < DEMO_USERS.length; i++) {
      const u = DEMO_USERS[i];
      const [[existing]] = await conn.query(
        "SELECT id FROM users WHERE email=? OR username=? LIMIT 1",
        [u.email, u.username],
      );
      const uid = existing ? existing.id : detUuid(`user:${u.key}`);
      userIds.set(u.key, uid);

      if (!existing) {
        await conn.query(
          `INSERT INTO users (id, email, username, password_hash, role, role_label, is_verified, verification_status, star_tier, star_tier_mode, can_create_company, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'AUTO', ?, ?)`,
          [
            uid,
            u.email,
            u.username,
            demoPassHash,
            u.role,
            u.roleLabel,
            u.isVerified,
            u.verificationStatus,
            u.starTier,
            u.canCreateCompany,
            sqlDate(45 - i * 3),
          ],
        );
      } else {
        await conn.query(
          `UPDATE users SET role_label=?, is_verified=?, verification_status=?, star_tier=?, can_create_company=? WHERE id=?`,
          [u.roleLabel, u.isVerified, u.verificationStatus, u.starTier, u.canCreateCompany, uid],
        );
      }

      await conn.query(
        `INSERT INTO user_profiles (user_id, full_name, headline, about, avatar_url, cover_url, location, social_links, public_slug, profile_completeness)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 92)
         ON DUPLICATE KEY UPDATE
           full_name=VALUES(full_name), headline=VALUES(headline), about=VALUES(about),
           avatar_url=VALUES(avatar_url), cover_url=VALUES(cover_url), location=VALUES(location),
           social_links=VALUES(social_links), public_slug=VALUES(public_slug), profile_completeness=92`,
        [
          uid,
          u.fullName,
          u.headline,
          u.about,
          u.avatar,
          u.cover,
          u.location,
          JSON.stringify(u.socialLinks || {}),
          u.username,
        ],
      );

      await conn.query(
        `INSERT IGNORE INTO privacy_settings (user_id, profile_visibility, allow_messages, show_connections)
         VALUES (?, 'PUBLIC', 'EVERYONE', 1)`,
        [uid],
      );

      for (let wIdx = 0; wIdx < u.work.length; wIdx++) {
        const w = u.work[wIdx];
        const wid = detUuid(`work:${u.key}:${wIdx}`);
        await conn.query(
          `INSERT IGNORE INTO work_experiences (id, user_id, company, position, start_date, end_date, is_current, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [wid, uid, w.company, w.position, w.start, w.end || null, w.current, w.desc],
        );
      }

      const eduId = detUuid(`edu:${u.key}`);
      await conn.query(
        `INSERT IGNORE INTO educations (id, user_id, school, degree, major, gpa, start_year, end_year)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [eduId, uid, u.edu.school, u.edu.degree, u.edu.major, u.edu.gpa, u.edu.start, u.edu.end],
      );

      for (const [skillName, level, yrs] of u.skills) {
        const sid = skillIds.get(skillName);
        if (sid) {
          await conn.query(
            `INSERT IGNORE INTO user_skills (user_id, skill_id, level, years_exp) VALUES (?, ?, ?, ?)`,
            [uid, sid, level, yrs],
          );
        }
      }

      // Award 1-2 verified Edu skill badges to verified users
      if (u.isVerified && publicCourses.length) {
        const c1 = publicCourses[i % publicCourses.length];
        await conn.query(
          `INSERT IGNORE INTO user_course_progress (user_id, course_id, completed_modules, quiz_score, badge_awarded, completed_at)
           VALUES (?, ?, '[]', 92, 1, ?)`,
          [uid, c1.id, sqlDate(12)],
        );
      }

      // Seed 1 primary CV record for each demo candidate
      const cvId = detUuid(`cv:${u.key}`);
      cvIds.set(u.key, cvId);
      await conn.query(
        `INSERT IGNORE INTO cv_files (id, user_id, file_url, file_name, file_size, is_primary, extracted_text)
         VALUES (?, ?, ?, ?, 184320, 1, ?)`,
        [
          cvId,
          uid,
          `/demo/cv-${u.key}.pdf`,
          `CV_${u.fullName.replace(/\s+/g, "_")}_2026.pdf`,
          `${u.fullName} — ${u.headline}. ${u.about}`,
        ],
      );
    }

    // 3. Seed 7 Realistic Vietnamese Companies (6 Approved + 1 Pending Approval)
    const DEMO_COMPANIES = [
      {
        key: "vinacloud",
        name: "VinaCloud Tech",
        slug: "vinacloud-tech",
        industry: "Công nghệ & Điện toán Đám mây",
        orgType: "ENTERPRISE",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "200 - 500 nhân sự",
        foundedYear: 2019,
        address: "Quận 1, TP. Hồ Chí Minh",
        website: "https://vinacloud.example.vn",
        taxCode: "0315928401",
        businessEmail: "hr@vinacloud.example.vn",
        logo: "/images/demo/logo-vinacloud.svg",
        cover: "/images/demo/cover-emerald.svg",
        desc: "Nền tảng hạ tầng đám mây và giải pháp SaaS doanh nghiệp hàng đầu Việt Nam, phục vụ hơn 1.500 khách hàng B2B trong nước và khu vực Đông Nam Á.",
        ownerKey: "linh",
        planTier: "ENTERPRISE",
        walletBalance: 45000000,
      },
      {
        key: "finpay",
        name: "Sài Gòn FinPay",
        slug: "saigon-finpay",
        industry: "Tài chính & Fintech",
        orgType: "ENTERPRISE",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "500 - 1.000 nhân sự",
        foundedYear: 2018,
        address: "Quận 7, TP. Hồ Chí Minh",
        website: "https://finpay.example.vn",
        taxCode: "0314820194",
        businessEmail: "talent@finpay.example.vn",
        logo: "/images/demo/logo-finpay.svg",
        cover: "/images/demo/cover-ocean.svg",
        desc: "Hệ sinh thái thanh toán số, ví doanh nghiệp và đối soát VietQR tự động cho hơn 80.000 điểm bán trên toàn quốc.",
        ownerKey: "vy",
        planTier: "GROWTH",
        walletBalance: 28000000,
      },
      {
        key: "medcare",
        name: "MedCare Digital Vietnam",
        slug: "medcare-digital-vn",
        industry: "Y tế số & Dược phẩm",
        orgType: "ENTERPRISE",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "100 - 250 nhân sự",
        foundedYear: 2020,
        address: "Cầu Giấy, Hà Nội",
        website: "https://medcare.example.vn",
        taxCode: "0109248512",
        businessEmail: "careers@medcare.example.vn",
        logo: "/images/demo/logo-medcare.svg",
        cover: "/images/demo/cover-teal.svg",
        desc: "Kết nối hồ sơ sức khỏe điện tử, đặt lịch khám chuyên khoa và hệ thống phân tích dữ liệu lâm sàng chuẩn quốc tế.",
        ownerKey: "nam",
        planTier: "GROWTH",
        walletBalance: 19500000,
      },
      {
        key: "nexusai",
        name: "Nexus AI Labs",
        slug: "nexus-ai-labs",
        industry: "Trí tuệ nhân tạo & Dữ liệu",
        orgType: "STARTUP",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "50 - 100 nhân sự",
        foundedYear: 2023,
        address: "Nam Từ Liêm, Hà Nội",
        website: "https://nexusai.example.vn",
        taxCode: "0110384721",
        businessEmail: "join@nexusai.example.vn",
        logo: "/images/demo/logo-nexusai.svg",
        cover: "/images/demo/cover-indigo.svg",
        desc: "Phòng thí nghiệm AI ứng dụng phát triển mô hình ngôn ngữ tiếng Việt, nhận diện giọng nói và tác nhân tự động cho doanh nghiệp.",
        ownerKey: "bao",
        planTier: "STARTER",
        walletBalance: 12000000,
      },
      {
        key: "novaretail",
        name: "NovaRetail Commerce",
        slug: "novaretail-commerce",
        industry: "Thương mại điện tử & Bán lẻ",
        orgType: "ENTERPRISE",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "300 - 600 nhân sự",
        foundedYear: 2017,
        address: "Hải Châu, Đà Nẵng",
        website: "https://novaretail.example.vn",
        taxCode: "0401829340",
        businessEmail: "hr@novaretail.example.vn",
        logo: "/images/demo/logo-novaretail.svg",
        cover: "/images/demo/cover-sunset.svg",
        desc: "Nền tảng bán lẻ đa kênh Omnichannel và tối ưu chuỗi cung ứng thông minh dẫn đầu khu vực miền Trung.",
        ownerKey: "huyen",
        planTier: "GROWTH",
        walletBalance: 16000000,
      },
      {
        key: "khaiminh",
        name: "Khai Minh EdTech",
        slug: "khai-minh-edtech",
        industry: "Giáo dục & Đào tạo",
        orgType: "SCHOOL_ORG",
        approvalStatus: "APPROVED",
        isVerified: 1,
        sizeRange: "100 - 200 nhân sự",
        foundedYear: 2021,
        address: "Quận 3, TP. Hồ Chí Minh",
        website: "https://khaiminh.example.vn",
        taxCode: "0316728190",
        businessEmail: "tuyendung@khaiminh.example.vn",
        logo: "/images/demo/logo-khaiminh.svg",
        cover: "/images/demo/cover-slate.svg",
        desc: "Hệ thống học tập cá nhân hóa bằng AI và kho bài giảng tương tác dành cho sinh viên, người đi làm trên khắp Việt Nam.",
        ownerKey: "kiet",
        planTier: "STARTER",
        walletBalance: 8500000,
      },
      {
        key: "greenlogix",
        name: "GreenLogix Supply Chain",
        slug: "greenlogix-supply-chain",
        industry: "Logistics & Xuất nhập khẩu",
        orgType: "STARTUP",
        approvalStatus: "PENDING_APPROVAL",
        isVerified: 0,
        sizeRange: "20 - 50 nhân sự",
        foundedYear: 2025,
        address: "Ngô Quyền, Hải Phòng",
        website: "https://greenlogix.example.vn",
        taxCode: "0202184930",
        businessEmail: "contact@greenlogix.example.vn",
        logo: "/images/demo/logo-greenlogix.svg",
        cover: "/images/demo/cover-emerald.svg",
        desc: "Giải pháp vận tải container xanh và phần mềm quản trị tờ khai hải quan tự động (đang chờ Admin phê duyệt hồ sơ đăng ký).",
        ownerKey: "tam",
        planTier: "STARTER",
        walletBalance: 0,
      },
    ];

    const companyIds = new Map();
    for (const c of DEMO_COMPANIES) {
      const [[existing]] = await conn.query("SELECT id FROM companies WHERE slug=? LIMIT 1", [c.slug]);
      const cid = existing ? existing.id : detUuid(`company:${c.key}`);
      companyIds.set(c.key, cid);

      if (!existing) {
        await conn.query(
          `INSERT INTO companies (id, name, slug, logo_url, cover_url, website, industry, size_range, founded_year, address, description, is_verified, org_type, approval_status, tax_code, business_email, approved_by, approved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cid,
            c.name,
            c.slug,
            c.logo,
            c.cover,
            c.website,
            c.industry,
            c.sizeRange,
            c.foundedYear,
            c.address,
            c.desc,
            c.isVerified,
            c.orgType,
            c.approvalStatus,
            c.taxCode,
            c.businessEmail,
            c.approvalStatus === "APPROVED" ? adminId : null,
            c.approvalStatus === "APPROVED" ? sqlDate(20) : null,
          ],
        );
      } else {
        await conn.query(
          `UPDATE companies SET logo_url=?, cover_url=?, is_verified=?, industry=?, address=?, description=? WHERE id=?`,
          [c.logo, c.cover, c.isVerified, c.industry, c.address, c.desc, cid],
        );
      }

      const ownerId = userIds.get(c.ownerKey) || adminId;
      await conn.query(
        `INSERT IGNORE INTO company_members (company_id, user_id, role, department, joined_at)
         VALUES (?, ?, 'OWNER', 'Ban Điều hành', ?)`,
        [cid, ownerId, sqlDate(25)],
      );

      // Give life.admin ADMIN access on VinaCloud Tech so testing /workspace & ads is instant!
      if (c.key === "vinacloud" || c.key === "finpay") {
        await conn.query(
          `INSERT IGNORE INTO company_members (company_id, user_id, role, department, joined_at)
           VALUES (?, ?, 'ADMIN', 'Quản trị Hệ thống', ?)`,
          [cid, adminId, sqlDate(20)],
        );
      }

      await conn.query(
        `INSERT INTO company_wallets (company_id, balance_vnd, total_deposited_vnd, total_spent_vnd, plan_tier, cv_credits)
         VALUES (?, ?, ?, ?, ?, 120)
         ON DUPLICATE KEY UPDATE balance_vnd=GREATEST(balance_vnd, VALUES(balance_vnd)), plan_tier=VALUES(plan_tier)`,
        [cid, c.walletBalance, c.walletBalance + 5000000, 5000000, c.planTier],
      );

      // Seed company followers
      for (const u of DEMO_USERS.slice(0, 7)) {
        const uid = userIds.get(u.key);
        if (uid) {
          await conn.query(
            `INSERT IGNORE INTO company_followers (user_id, company_id, created_at) VALUES (?, ?, ?)`,
            [uid, cid, sqlDate(15)],
          );
        }
      }
    }

    // Seed 2 pending invitations on VinaCloud Tech for testing /workspace invitation management
    const vinaId = companyIds.get("vinacloud");
    const INVITE_TARGETS = [
      { key: "inv1", email: "quocbao.ai@demo.hmblife.vn", userKey: "bao", role: "INTERVIEWER", dept: "Kỹ thuật AI" },
      { key: "inv2", email: "hoangnam.design@demo.hmblife.vn", userKey: "nam", role: "RECRUITER", dept: "Thiết kế Sản phẩm" },
    ];
    for (const inv of INVITE_TARGETS) {
      const invId = detUuid(`invite:${inv.key}`);
      const tokenHash = crypto.createHash("sha256").update(`demo-invite-token-${inv.key}`).digest("hex");
      await conn.query(
        `INSERT IGNORE INTO company_invitations (id, company_id, inviter_id, invitee_email, invitee_user_id, role, department, token_hash, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        [
          invId,
          vinaId,
          adminId,
          inv.email,
          userIds.get(inv.userKey),
          inv.role,
          inv.dept,
          tokenHash,
          sqlDate(-14), // expires 14 days in future
          sqlDate(2),
        ],
      );
    }

    // 4. Seed 22 Realistic Active Jobs (distinct jobs so Green Star candidate can have 21 distinct CV applications!)
    const DEMO_JOBS = [
      { key: "fe-senior", co: "vinacloud", title: "Senior Frontend Engineer (React / Next.js)", cat: "IT / Phần mềm", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 35000000, max: 55000000, loc: "TP. Hồ Chí Minh", skills: ["React", "Next.js", "TypeScript", "System Design"] },
      { key: "be-nestjs", co: "vinacloud", title: "Backend Engineer (Node.js / NestJS)", cat: "IT / Phần mềm", level: "MID", type: "FULL_TIME", remote: 1, min: null, max: null, loc: "TP. Hồ Chí Minh", skills: ["NestJS", "TypeScript", "MariaDB", "Redis"] },
      { key: "devops-sre", co: "vinacloud", title: "Cloud DevOps & SRE Engineer", cat: "IT / Phần mềm", level: "SENIOR", type: "FULL_TIME", remote: 0, min: 38000000, max: 58000000, loc: "TP. Hồ Chí Minh", skills: ["Kubernetes", "Terraform", "AWS", "Linux"] },
      { key: "tech-lead", co: "vinacloud", title: "Engineering Manager — Cloud Platform", cat: "IT / Phần mềm", level: "LEAD", type: "FULL_TIME", remote: 0, min: null, max: null, loc: "TP. Hồ Chí Minh", skills: ["Architecture", "Leadership", "Cloud", "Go"] },
      { key: "pm-fintech", co: "finpay", title: "Senior Product Manager (Payment & VietQR)", cat: "Sản phẩm", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 40000000, max: 65000000, loc: "TP. Hồ Chí Minh", skills: ["Product Strategy", "Fintech", "SQL", "OKRs"] },
      { key: "data-analyst", co: "finpay", title: "Senior Data & Risk Analyst", cat: "Tài chính", level: "MID", type: "FULL_TIME", remote: 0, min: 26000000, max: 38000000, loc: "TP. Hồ Chí Minh", skills: ["SQL", "Python", "Looker", "Risk Modeling"] },
      { key: "fpa-lead", co: "finpay", title: "Chuyên viên Phân tích Tài chính (FP&A)", cat: "Tài chính", level: "MID", type: "FULL_TIME", remote: 0, min: 24000000, max: 36000000, loc: "TP. Hồ Chí Minh", skills: ["FP&A", "Excel Modeling", "IFRS", "PowerBI"] },
      { key: "mobile-flutter", co: "finpay", title: "Senior Mobile Engineer (Flutter / iOS)", cat: "IT / Phần mềm", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 32000000, max: 50000000, loc: "TP. Hồ Chí Minh", skills: ["Flutter", "Dart", "Swift", "CI/CD"] },
      { key: "uiux-med", co: "medcare", title: "Senior UI/UX Product Designer", cat: "Thiết kế", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 28000000, max: 45000000, loc: "Hà Nội", skills: ["Figma", "Design System", "User Research", "Prototyping"] },
      { key: "qa-auto", co: "medcare", title: "QA Automation Engineer (Playwright / API)", cat: "IT / Phần mềm", level: "MID", type: "FULL_TIME", remote: 1, min: 20000000, max: 32000000, loc: "Hà Nội", skills: ["Playwright", "TypeScript", "API Testing", "CI/CD"] },
      { key: "health-ba", co: "medcare", title: "Business Analyst — Hệ thống Y tế số", cat: "Sản phẩm", level: "MID", type: "FULL_TIME", remote: 0, min: null, max: null, loc: "Hà Nội", skills: ["BPMN", "SQL", "HIS/EMR", "Requirement Analysis"] },
      { key: "ai-llm", co: "nexusai", title: "Applied AI / LLM Engineer (Python & RAG)", cat: "IT / Phần mềm", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 45000000, max: 75000000, loc: "Hà Nội", skills: ["Python", "PyTorch", "RAG", "Vector DB"] },
      { key: "cv-ml", co: "nexusai", title: "Computer Vision Research Engineer", cat: "IT / Phần mềm", level: "MID", type: "FULL_TIME", remote: 1, min: 30000000, max: 48000000, loc: "Hà Nội", skills: ["Python", "OpenCV", "Deep Learning", "ONNX"] },
      { key: "mlops", co: "nexusai", title: "MLOps & GPU Infrastructure Engineer", cat: "IT / Phần mềm", level: "SENIOR", type: "FULL_TIME", remote: 1, min: 40000000, max: 62000000, loc: "Hà Nội", skills: ["Docker", "Kubernetes", "CUDA", "vLLM"] },
      { key: "growth-mkt", co: "novaretail", title: "Performance Marketing Lead (ROAS & Growth)", cat: "Marketing", level: "SENIOR", type: "FULL_TIME", remote: 0, min: 25000000, max: 40000000, loc: "Đà Nẵng", skills: ["Meta Ads", "Google Ads", "GA4", "CRO"] },
      { key: "brand-content", co: "novaretail", title: "Content & Brand Marketing Specialist", cat: "Marketing", level: "JUNIOR", type: "FULL_TIME", remote: 1, min: 14000000, max: 22000000, loc: "Đà Nẵng", skills: ["Content Strategy", "SEO", "Copywriting", "Social Media"] },
      { key: "ecom-ops", co: "novaretail", title: "Trưởng nhóm Vận hành Sàn Thương mại Điện tử", cat: "Kinh doanh", level: "MID", type: "FULL_TIME", remote: 0, min: 20000000, max: 32000000, loc: "Đà Nẵng", skills: ["E-commerce", "Supply Chain", "Excel", "KPI"] },
      { key: "b2b-sales", co: "vinacloud", title: "Enterprise Account Executive (B2B SaaS)", cat: "Kinh doanh", level: "SENIOR", type: "FULL_TIME", remote: 0, min: null, max: null, loc: "TP. Hồ Chí Minh", skills: ["B2B Sales", "SaaS", "Negotiation", "CRM"] },
      { key: "edu-fe", co: "khaiminh", title: "Frontend Developer (React / Canvas Interactive)", cat: "IT / Phần mềm", level: "JUNIOR", type: "FULL_TIME", remote: 1, min: 16000000, max: 26000000, loc: "TP. Hồ Chí Minh", skills: ["React", "TypeScript", "HTML5 Canvas", "CSS"] },
      { key: "edu-design", co: "khaiminh", title: "Instructional & UI Designer (EdTech)", cat: "Thiết kế", level: "MID", type: "FULL_TIME", remote: 1, min: 18000000, max: 28000000, loc: "TP. Hồ Chí Minh", skills: ["Figma", "EdTech", "UX Writing", "Motion"] },
      { key: "hr-ta", co: "vinacloud", title: "Technical Recruiter (IT & Product)", cat: "Nhân sự", level: "MID", type: "FULL_TIME", remote: 1, min: null, max: null, loc: "TP. Hồ Chí Minh", skills: ["Tech Hiring", "Sourcing", "Employer Branding", "ATS"] },
      { key: "php-fullstack", co: "khaiminh", title: "Full-Stack Developer (PHP Laravel / React)", cat: "IT / Phần mềm", level: "MID", type: "FULL_TIME", remote: 1, min: 22000000, max: 35000000, loc: "TP. Hồ Chí Minh", skills: ["PHP", "Laravel", "React", "MySQL"] },
    ];

    const jobIds = new Map();
    for (let i = 0; i < DEMO_JOBS.length; i++) {
      const j = DEMO_JOBS[i];
      const cid = companyIds.get(j.co);
      const jid = detUuid(`job:${j.key}`);
      jobIds.set(j.key, jid);
      const desc = `Gia nhập đội ngũ ${DEMO_COMPANIES.find((x) => x.key === j.co)?.name} với vai trò ${j.title}.\n\nTrách nhiệm chính:\n• Thiết kế, triển khai và tối ưu giải pháp chất lượng cao phục vụ hàng trăm nghìn người dùng thực tế.\n• Phối hợp chặt chẽ cùng Product, Design và Data để đo lường tác động kinh doanh.\n• Đóng góp vào văn hóa kỹ thuật minh bạch, review bài bản và chia sẻ kiến thức nội bộ.\n\nQuyền lợi:\n• Mức thu nhập cạnh tranh, thưởng hiệu suất hàng quý và đánh giá năng lực 2 lần/năm.\n• Bảo hiểm sức khỏe cao cấp, ngân sách học tập & chứng chỉ chuyên môn.\n• Môi trường làm việc linh hoạt (${j.remote ? "hỗ trợ Hybrid/Remote" : "văn phòng trung tâm hiện đại"}).`;

      await conn.query(
        `INSERT INTO jobs (id, company_id, created_by, title, description, job_type, level, experience_level, category, is_remote, min_salary, max_salary, salary_currency, location, required_skills, status, slug, views_count, published_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VND', ?, ?, 'ACTIVE', ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title=VALUES(title), min_salary=VALUES(min_salary), max_salary=VALUES(max_salary), status='ACTIVE', expires_at=VALUES(expires_at)`,
        [
          jid,
          cid,
          adminId,
          j.title,
          desc,
          j.type,
          j.level,
          j.level,
          j.cat,
          j.remote,
          j.min,
          j.max,
          j.loc,
          JSON.stringify(j.skills),
          `${j.key}-${jid.slice(0, 6)}`,
          85 + i * 17,
          sqlDate(Math.min(18, i)),
          sqlDate(-45),
        ],
      );
    }

    // 5. Seed 14 Engaging Public Posts + Comments + Reactions
    const DEMO_POSTS = [
      {
        key: "p1",
        author: "khoi",
        content: "Chia sẻ nhanh 3 kinh nghiệm giúp buổi phỏng vấn System Design vòng Senior đạt điểm tối đa:\n\n1. Đừng vẽ kiến trúc ngay — hãy dành 5 phút đầu hỏi rõ quy mô QPS, tỷ lệ đọc/ghi và ràng buộc độ trễ.\n2. Luôn trình bày trade-off khi chọn Cache (LRU + Semantic Cache) thay vì chỉ nói tên công nghệ.\n3. Kết thúc bằng kế hoạch quan sát (observability) và phương án dự phòng khi dịch vụ quá tải.\n\nBạn nào đang chuẩn bị phỏng vấn React / Backend có thể nhắn mình góp ý CV nhé!",
        media: ["/images/hero/hero-career-skyline.jpg"],
        daysAgo: 1,
        likes: 42,
      },
      {
        key: "p2",
        author: "vy",
        content: "Sau 1 năm triển khai tính năng đối soát VietQR tại Sài Gòn FinPay, bài học lớn nhất của team Product là: giảm từ 5 bước xuống 2 bước giúp tỷ lệ hoàn tất thanh toán tăng +37% ngay trong tuần đầu tiên.\n\nHiện team đang tuyển thêm Senior Product Manager và Data Analyst — chế độ Hybrid cực linh hoạt!",
        media: ["/images/career-conversation.jpg"],
        daysAgo: 2,
        likes: 35,
      },
      {
        key: "p3",
        author: "nam",
        content: "Vừa hoàn thiện bộ Design System cho ứng dụng đặt lịch khám bệnh của MedCare Digital. Tập trung mạnh vào độ tương phản chữ cho người lớn tuổi và thao tác 1 chạm trên màn hình 390px.\n\nCảm giác tuyệt nhất của người làm thiết kế là thấy sản phẩm thực sự giúp giảm thời gian xếp hàng ở bệnh viện.",
        media: ["/images/hero/hero-community-hub.jpg"],
        daysAgo: 3,
        likes: 51,
      },
      {
        key: "p4",
        author: "linh",
        content: "[Góc Tuyển dụng VinaCloud Tech] Tuần này bên mình mở 4 vị trí cực hot: Senior Frontend (Next.js), Backend NestJS, Cloud DevOps và Enterprise Sales.\n\nMẹo nhỏ cho các bạn nộp CV trên HMB Life: hãy ghi rõ con số định lượng thành tích (ví dụ: giảm 30% thời gian tải trang, tăng 20% chuyển đổi) thay vì chỉ liệt kê đầu việc!",
        media: ["/images/cv-preparation.jpg"],
        daysAgo: 2,
        likes: 29,
      },
      {
        key: "p5",
        author: "bao",
        content: "Thử nghiệm Semantic Caching kết hợp 256-dim Embedding cho hệ thống Gia sư AI trả lời tài liệu Slide: tốc độ phản hồi giảm từ 2.4 giây xuống còn dưới 15ms với các câu hỏi lặp ngữ nghĩa, đồng thời tiết kiệm hơn 60% chi phí token!\n\nNexus AI Labs đang tìm thêm các bạn mê RAG & Speech AI cùng xây dựng sản phẩm tiếng Việt chất lượng.",
        media: ["/images/hero/hero-ai-studio.jpg"],
        daysAgo: 4,
        likes: 64,
      },
      {
        key: "p6",
        author: "huyen",
        content: "Làm Performance Marketing năm 2026 không chỉ nhìn mỗi CPC nữa — việc kết nối dữ liệu từ lượt hiển thị đến CV chuyển đổi và ROI thực tế giúp tối ưu ngân sách hiệu quả hơn gấp đôi. Team NovaRetail Đà Nẵng đang tuyển Performance Lead nhé cả nhà!",
        media: [],
        daysAgo: 5,
        likes: 23,
      },
      {
        key: "p7",
        author: "phuong",
        content: "Tổng hợp 5 câu hỏi phỏng vấn FP&A phổ biến nhất khi ứng tuyển Fintech: Unit Economics, CAC/LTV, dự báo dòng tiền 13 tuần, phân tích phương sai ngân sách và kiểm soát rủi ro thanh khoản. Mình vừa luyện thử trên Luyện AI giọng nói — chấm điểm rubric cực kỳ sát thực tế!",
        media: [],
        daysAgo: 6,
        likes: 31,
      },
      {
        key: "p8",
        author: "khoi",
        content: "Cuối tuần ngồi review CV cho 6 bạn Fresher/Junior IT. Lỗi phổ biến nhất là viết dự án theo kiểu 'Làm web bán hàng bằng React' mà không nêu rõ bạn tự giải quyết bài toán kỹ thuật nào (auth, phân trang, tối ưu render, xử lý race condition).",
        media: [],
        daysAgo: 7,
        likes: 58,
      },
      {
        key: "p9",
        author: "kiet",
        content: "Lần đầu thử tối ưu truy vấn MariaDB cho hệ thống thi trực tuyến 120K học viên tại Khai Minh EdTech: thêm đúng 1 composite index trên `(course_id, user_id, created_at)` đã kéo p95 latency từ 840ms xuống còn 11ms!",
        media: [],
        daysAgo: 8,
        likes: 37,
      },
      {
        key: "p10",
        author: "anh",
        content: "Checklist Zero-Downtime Deployment cho anh em DevOps mới vào nghề: luôn tách migration DB tương thích ngược (expand-contract), bật healthcheck `/health/ready`, và chuẩn bị sẵn phương án rollback tự động trong dưới 60 giây.",
        media: [],
        daysAgo: 9,
        likes: 27,
      },
      {
        key: "p11",
        author: "vy",
        content: "Hôm nay phỏng vấn một bạn ứng viên Junior Product cực ấn tượng: bạn mang theo hẳn bản phân tích luồng onboarding thực tế của sản phẩm và đề xuất 3 cải tiến nhỏ nhưng đo lường được ngay. Chủ động luôn là lợi thế lớn nhất!",
        media: [],
        daysAgo: 10,
        likes: 46,
      },
      {
        key: "p12",
        author: "nam",
        content: "Một nguyên tắc nhỏ khi thiết kế trang Hồ sơ và Tìm kiếm giống Facebook / Instagram: đặt số người theo dõi ngay dưới tên, nhóm nút hành động phụ như Báo cáo vào menu ba chấm để giao diện thoáng mắt và tập trung đúng mục tiêu kết nối.",
        media: [],
        daysAgo: 4,
        likes: 39,
      },
    ];

    const postIds = new Map();
    for (const p of DEMO_POSTS) {
      const pid = detUuid(`post:${p.key}`);
      postIds.set(p.key, pid);
      const authorId = userIds.get(p.author);
      await conn.query(
        `INSERT INTO posts (id, author_id, content, media_urls, visibility, like_count, comment_count, created_at)
         VALUES (?, ?, ?, ?, 'PUBLIC', ?, 0, ?)
         ON DUPLICATE KEY UPDATE content=VALUES(content), media_urls=VALUES(media_urls), like_count=GREATEST(like_count, VALUES(like_count))`,
        [pid, authorId, p.content, JSON.stringify(p.media), p.likes, sqlDate(p.daysAgo, 3)],
      );
    }

    // Seed realistic comments
    const DEMO_COMMENTS = [
      ["c1", "p1", "kiet", "Bài viết quá chất lượng anh Khôi ơi! Em hay bị nhảy thẳng vào vẽ sơ đồ ngay đầu buổi, lần tới sẽ hỏi rõ QPS và ràng buộc trước."],
      ["c2", "p1", "vy", "Góc nhìn Product cũng cực kỳ đánh giá cao các bạn kỹ sư biết đặt câu hỏi làm rõ bài toán trước khi code!"],
      ["c3", "p2", "linh", "Chúc mừng team Sài Gòn FinPay nhé Vy! Giảm ma sát thanh toán luôn mang lại tác động rõ nhất."],
      ["c4", "p3", "huyen", "Giao diện dễ đọc trên màn hình nhỏ rất quan trọng với nhóm người dùng lớn tuổi, quá tinh tế luôn Nam ơi."],
      ["c5", "p4", "anh", "Đã gửi hồ sơ vị trí Cloud DevOps rồi ạ, hy vọng sớm có dịp trao đổi cùng chị Linh!"],
      ["c6", "p5", "khoi", "Semantic caching kết hợp singleflight đúng là chân ái khi triển khai AI ở quy mô sản xuất."],
      ["c7", "p5", "kiet", "Quá ấn tượng Bảo ơi, cho mình kết nối học hỏi thêm về vector retrieval nhé!"],
      ["c8", "p8", "nam", "Chuẩn luôn, kể cả Portfolio Design cũng vậy — nhà tuyển dụng muốn thấy tư duy giải quyết vấn đề hơn là chỉ ảnh đẹp."],
    ];
    for (const [ckey, pkey, akey, body] of DEMO_COMMENTS) {
      const cid = detUuid(`comment:${ckey}`);
      const pid = postIds.get(pkey);
      const aid = userIds.get(akey);
      await conn.query(
        `INSERT IGNORE INTO comments (id, post_id, author_id, content, created_at) VALUES (?, ?, ?, ?, ?)`,
        [cid, pid, aid, body, sqlDate(1, 1)],
      );
    }
    // Sync comment counts
    for (const pid of postIds.values()) {
      await conn.query(
        "UPDATE posts SET comment_count=(SELECT COUNT(*) FROM comments WHERE post_id=? AND deleted_at IS NULL) WHERE id=?",
        [pid, pid],
      );
    }

    // 6. Seed Follow Graph & Connections (giving rich follower counts across profiles)
    const demoUids = [...userIds.values()];
    for (let i = 0; i < demoUids.length; i++) {
      for (let j = 0; j < demoUids.length; j++) {
        if (i === j) continue;
        if ((i + j) % 2 === 0 || j < 4) {
          await conn.query(
            `INSERT IGNORE INTO user_follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)`,
            [demoUids[i], demoUids[j], sqlDate(10 - (i % 7))],
          );
        }
      }
      // Demo users follow life.admin & life.admin follows first 5 demo users
      await conn.query(
        `INSERT IGNORE INTO user_follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)`,
        [demoUids[i], adminId, sqlDate(8)],
      );
      if (i < 5) {
        await conn.query(
          `INSERT IGNORE INTO user_follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)`,
          [adminId, demoUids[i], sqlDate(6)],
        );
      }
      // Also give PBNJ 3 followers so PBNJ's profile looks nice when tested!
      if (pbnjRow && i < 3) {
        await conn.query(
          `INSERT IGNORE INTO user_follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)`,
          [demoUids[i], pbnjRow.id, sqlDate(5)],
        );
      }
    }

    // Accepted connections for life.admin with Vy & Linh
    for (const key of ["vy", "linh", "khoi"]) {
      const uid = userIds.get(key);
      const cid = detUuid(`conn:admin:${key}`);
      await conn.query(
        `INSERT IGNORE INTO connections (id, requester_id, addressee_id, status) VALUES (?, ?, ?, 'ACCEPTED')`,
        [cid, uid, adminId],
      );
    }

    // 7. Seed 42 CV Applications across the last 14 days (powering Admin Star Tiers & Daily CV Charts!)
    const jobKeyList = DEMO_JOBS.map((j) => j.key);
    const APPLICATION_PLAN = [
      // Minh Khôi -> 21 distinct jobs (5 interviews -> ★ GREEN!)
      ...jobKeyList.slice(0, 21).map((jk, idx) => ({
        user: "khoi",
        job: jk,
        status: idx < 2 ? "OFFER" : idx < 5 ? "INTERVIEW" : idx < 11 ? "SHORTLISTED" : "SUBMITTED",
        daysAgo: idx % 14,
      })),
      // Thảo Vy -> 8 distinct jobs (3 interviews -> ★ BLUE!)
      ...jobKeyList.slice(2, 10).map((jk, idx) => ({
        user: "vy",
        job: jk,
        status: idx < 3 ? "INTERVIEW" : idx < 5 ? "SHORTLISTED" : "SUBMITTED",
        daysAgo: (idx * 2) % 13,
      })),
      // Hoàng Nam -> 6 distinct jobs (2 interviews -> ★ BLUE!)
      ...jobKeyList.slice(6, 12).map((jk, idx) => ({
        user: "nam",
        job: jk,
        status: idx < 2 ? "INTERVIEW" : "SUBMITTED",
        daysAgo: (idx * 2 + 1) % 12,
      })),
      // Quốc Bảo -> 6 distinct jobs (2 interviews -> ★ BLUE!)
      ...jobKeyList.slice(10, 16).map((jk, idx) => ({
        user: "bao",
        job: jk,
        status: idx < 2 ? "INTERVIEW" : "SHORTLISTED",
        daysAgo: (idx * 2) % 11,
      })),
      // Khánh Huyền -> 3 jobs (★ GOLD)
      ...jobKeyList.slice(14, 17).map((jk, idx) => ({
        user: "huyen",
        job: jk,
        status: idx === 0 ? "INTERVIEW" : "SUBMITTED",
        daysAgo: idx + 1,
      })),
      // Mai Phương -> 3 jobs (★ GOLD)
      ...jobKeyList.slice(5, 8).map((jk, idx) => ({
        user: "phuong",
        job: jk,
        status: "SUBMITTED",
        daysAgo: idx + 2,
      })),
      // Tuấn Kiệt -> 2 jobs
      ...jobKeyList.slice(0, 2).map((jk, idx) => ({
        user: "kiet",
        job: jk,
        status: "SHORTLISTED",
        daysAgo: idx,
      })),
    ];

    for (const app of APPLICATION_PLAN) {
      const aid = detUuid(`app:${app.user}:${app.job}`);
      const candId = userIds.get(app.user);
      const jid = jobIds.get(app.job);
      const cvId = cvIds.get(app.user);
      const appliedAt = sqlDate(app.daysAgo, 2);
      const interviewAt =
        app.status === "INTERVIEW" || app.status === "OFFER"
          ? sqlDate(Math.max(0, app.daysAgo - 1), 1)
          : null;
      await conn.query(
        `INSERT IGNORE INTO applications (id, job_id, candidate_id, cv_file_id, cover_letter, status, applied_at, interview_scheduled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          aid,
          jid,
          candId,
          cvId,
          "Xin chào quý công ty, tôi rất quan tâm vị trí này và mong muốn đóng góp kinh nghiệm thực chiến cho đội ngũ.",
          app.status,
          appliedAt,
          interviewAt,
        ],
      );
    }

    // 8. Seed 5 Ad Campaigns (3 BOOST_JOB + 2 SPONSORED_POST, incl. VIP MANUAL_HOT) + 14-day Daily Stats
    const AD_CAMPAIGNS = [
      {
        key: "ad-vinacloud-hot",
        co: "vinacloud",
        jobKey: "fe-senior",
        postKey: null,
        name: "VIP · Tuyển gấp Senior Frontend & Cloud — Ghim Top",
        kind: "BOOST_JOB",
        deliveryMode: "MANUAL_HOT",
        hotScore: 95,
        pinnedPriority: 1,
        targetReach: 25000,
        bidCpc: 4500,
        dailyBudget: 1500000,
        totalBudget: 18000000,
        spentTotal: 9650000,
        impressions: 24800,
        clicks: 1620,
        conversions: 48,
        convValue: 650000,
      },
      {
        key: "ad-finpay-pm",
        co: "finpay",
        jobKey: "pm-fintech",
        postKey: null,
        name: "Chiến dịch Product & Fintech Sài Gòn Q4",
        kind: "BOOST_JOB",
        deliveryMode: "ALGO",
        hotScore: 72,
        pinnedPriority: 0,
        targetReach: 18000,
        bidCpc: 3800,
        dailyBudget: 1200000,
        totalBudget: 12000000,
        spentTotal: 6420000,
        impressions: 19400,
        clicks: 1180,
        conversions: 31,
        convValue: 550000,
      },
      {
        key: "ad-nexus-ai",
        co: "nexusai",
        jobKey: "ai-llm",
        postKey: null,
        name: "Thu hút Kỹ sư AI / LLM Hà Nội",
        kind: "BOOST_JOB",
        deliveryMode: "ALGO",
        hotScore: 76,
        pinnedPriority: 0,
        targetReach: 12000,
        bidCpc: 5200,
        dailyBudget: 900000,
        totalBudget: 10000000,
        spentTotal: 4890000,
        impressions: 13200,
        clicks: 840,
        conversions: 24,
        convValue: 700000,
      },
      {
        key: "ad-vinacloud-vip-post",
        co: "vinacloud",
        jobKey: null,
        postKey: "p4",
        name: "VIP · Góc Tuyển dụng VinaCloud Tech — Ghim Bảng tin",
        kind: "SPONSORED_POST",
        deliveryMode: "MANUAL_HOT",
        hotScore: 96,
        pinnedPriority: 1,
        targetReach: 30000,
        bidCpc: 4800,
        dailyBudget: 1600000,
        totalBudget: 20000000,
        spentTotal: 8400000,
        impressions: 21500,
        clicks: 1490,
        conversions: 39,
        convValue: 620000,
      },
      {
        key: "ad-finpay-post",
        co: "finpay",
        jobKey: null,
        postKey: "p2",
        name: "Bài tài trợ · Sài Gòn FinPay mở tuyển Product & Data",
        kind: "SPONSORED_POST",
        deliveryMode: "ALGO",
        hotScore: 70,
        pinnedPriority: 0,
        targetReach: 15000,
        bidCpc: 3500,
        dailyBudget: 950000,
        totalBudget: 10000000,
        spentTotal: 4120000,
        impressions: 12800,
        clicks: 790,
        conversions: 22,
        convValue: 540000,
      },
    ];

    for (const ad of AD_CAMPAIGNS) {
      const adId = detUuid(`ad:${ad.key}`);
      const cid = companyIds.get(ad.co);
      const jid = ad.jobKey ? jobIds.get(ad.jobKey) : null;
      const pid = ad.postKey ? postIds.get(ad.postKey) : null;
      await conn.query(
        `INSERT INTO ad_campaigns (id, company_id, created_by, name, kind, target_job_id, target_post_id, status, bid_cpc_vnd, daily_budget_vnd, total_budget_vnd, spent_today_vnd, spent_total_vnd, target_skills, target_locations, impressions, clicks, delivery_mode, manual_hot_score, pinned_priority, target_reach_users, start_at, end_at, conversions_count, conversion_value_vnd, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, 620000, ?, '["React","TypeScript","AI","Product"]', '["TP. Hồ Chí Minh","Hà Nội"]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name=VALUES(name), kind=VALUES(kind), target_job_id=VALUES(target_job_id), target_post_id=VALUES(target_post_id),
           delivery_mode=VALUES(delivery_mode), manual_hot_score=VALUES(manual_hot_score), pinned_priority=VALUES(pinned_priority),
           impressions=GREATEST(impressions, VALUES(impressions)), clicks=GREATEST(clicks, VALUES(clicks)),
           spent_total_vnd=GREATEST(spent_total_vnd, VALUES(spent_total_vnd)), conversions_count=GREATEST(conversions_count, VALUES(conversions_count))`,
        [
          adId,
          cid,
          adminId,
          ad.name,
          ad.kind,
          jid,
          pid,
          ad.bidCpc,
          ad.dailyBudget,
          ad.totalBudget,
          ad.spentTotal,
          ad.impressions,
          ad.clicks,
          ad.deliveryMode,
          ad.hotScore,
          ad.pinnedPriority,
          ad.targetReach,
          sqlDate(14),
          sqlDate(-16),
          ad.conversions,
          ad.convValue,
          sqlDate(14),
        ],
      );

      for (let d = 13; d >= 0; d--) {
        const statId = detUuid(`adstat:${ad.key}:${d}`);
        const dayImp = Math.round((ad.impressions / 14) * (0.78 + ((d * 7) % 5) * 0.11));
        const dayClk = Math.round((ad.clicks / 14) * (0.75 + ((d * 5) % 5) * 0.12));
        const daySpend = Math.round((ad.spentTotal / 14) * (0.8 + ((d * 3) % 4) * 0.1));
        const dayConv = Math.max(1, Math.round((ad.conversions / 14) * (0.7 + ((d * 11) % 5) * 0.14)));
        await conn.query(
          `INSERT INTO ad_campaign_daily_stats (id, campaign_id, stat_date, impressions, clicks, spend_vnd, conversions)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE impressions=VALUES(impressions), clicks=VALUES(clicks), spend_vnd=VALUES(spend_vnd), conversions=VALUES(conversions)`,
          [statId, adId, isoDateOnly(d), dayImp, dayClk, daySpend, dayConv],
        );
      }
    }

    // 9. Seed 4 Conversations for life.admin (1 Direct, 1 Message Request, 2 Searchable Group Chats!)
    const CONVS = [
      {
        key: "dm-vy",
        type: "DIRECT",
        title: null,
        folderForAdmin: "INBOX",
        pinnedForAdmin: 1,
        members: [
          { id: adminId, role: "MEMBER" },
          { id: userIds.get("vy"), role: "MEMBER" },
        ],
        messages: [
          { from: userIds.get("vy"), text: "Chào anh Admin! Bên Sài Gòn FinPay vừa mở thêm 4 vị trí Fintech mới trên HMB Life, anh xem giúp em giao diện trang công ty đã chuẩn chưa nhé.", minsAgo: 180 },
          { from: adminId, text: "Chào Vy, trang Sài Gòn FinPay đã xác thực và hiển thị rất nổi bật rồi nhé. Chúc team sớm tìm được ứng viên ưng ý!", minsAgo: 140 },
        ],
      },
      {
        key: "req-bao",
        type: "DIRECT",
        title: null,
        folderForAdmin: "REQUEST",
        pinnedForAdmin: 0,
        members: [
          { id: adminId, role: "MEMBER" },
          { id: userIds.get("bao"), role: "MEMBER" },
        ],
        messages: [
          { from: userIds.get("bao"), text: "Xin chào anh, mình là Bảo từ Nexus AI Labs. Mình muốn trao đổi thêm về gói Doanh nghiệp AI cho đội ngũ kỹ sư bên mình.", minsAgo: 95 },
        ],
      },
      {
        key: "grp-fe-ai",
        type: "GROUP",
        title: "Cộng đồng Frontend & AI Việt Nam",
        folderForAdmin: "INBOX",
        pinnedForAdmin: 1,
        members: [
          { id: adminId, role: "OWNER" },
          { id: userIds.get("khoi"), role: "ADMIN" },
          { id: userIds.get("bao"), role: "MEMBER" },
          { id: userIds.get("nam"), role: "MEMBER" },
          { id: userIds.get("kiet"), role: "MEMBER" },
        ],
        messages: [
          { from: userIds.get("khoi"), text: "Chào cả nhóm! Tối thứ 6 tuần này tụi mình tổ chức buổi chia sẻ về Next.js 16 & Semantic Caching AI nhé.", minsAgo: 320 },
          { from: userIds.get("bao"), text: "Tuyệt vời anh Khôi, em sẽ chuẩn bị phần demo Slide gốc giữ nguyên hình ảnh và bôi đen hỏi Gia sư AI luôn!", minsAgo: 260 },
          { from: userIds.get("nam"), text: "Mình xin 1 slot góp ý về UI/UX Mobile cho ứng dụng sự nghiệp nha mọi người 🙌", minsAgo: 110 },
        ],
      },
      {
        key: "grp-cv-review",
        type: "GROUP",
        title: "Nhóm Review CV & Phỏng vấn 2026",
        folderForAdmin: "INBOX",
        pinnedForAdmin: 0,
        members: [
          { id: adminId, role: "OWNER" },
          { id: userIds.get("linh"), role: "ADMIN" },
          { id: userIds.get("vy"), role: "MEMBER" },
          { id: userIds.get("phuong"), role: "MEMBER" },
        ],
        messages: [
          { from: userIds.get("linh"), text: "Các bạn ứng viên gửi CV lên đây để HR VinaCloud & Product Lead góp ý chi tiết trước vòng phỏng vấn nha!", minsAgo: 420 },
          { from: userIds.get("phuong"), text: "Cảm ơn chị Linh nhiều ạ, nhóm này thực sự rất hữu ích cho các bạn chuẩn bị chuyển việc đầu năm.", minsAgo: 210 },
        ],
      },
    ];

    for (const cv of CONVS) {
      const convId = detUuid(`conv:${cv.key}`);
      const lastSent = sqlDate(0, 1);
      await conn.query(
        `INSERT INTO conversations (id, type, title, created_by, last_message_at)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE title=VALUES(title), last_message_at=VALUES(last_message_at)`,
        [convId, cv.type, cv.title, adminId, lastSent],
      );

      for (const m of cv.members) {
        const isAdmin = m.id === adminId;
        await conn.query(
          `INSERT INTO conversation_participants (conversation_id, user_id, folder, is_pinned, is_muted, participant_role)
           VALUES (?, ?, ?, ?, 0, ?)
           ON DUPLICATE KEY UPDATE folder=VALUES(folder), is_pinned=VALUES(is_pinned)`,
          [
            convId,
            m.id,
            isAdmin ? cv.folderForAdmin : "INBOX",
            isAdmin ? cv.pinnedForAdmin : 0,
            m.role,
          ],
        );
      }

      for (let mIdx = 0; mIdx < cv.messages.length; mIdx++) {
        const msg = cv.messages[mIdx];
        const mid = detUuid(`msg:${cv.key}:${mIdx}`);
        const sentAt = new Date(Date.now() - msg.minsAgo * 60000).toISOString().slice(0, 23).replace("T", " ");
        await conn.query(
          `INSERT IGNORE INTO messages (id, conversation_id, sender_id, content, is_read, sent_at)
           VALUES (?, ?, ?, ?, 0, ?)`,
          [mid, convId, msg.from, msg.text, sentAt],
        );
      }
    }

    // 10. Seed Mix of Unread & Read Notifications for life.admin
    const DEMO_NOTIFS = [
      { key: "n1", type: "FOLLOW", title: "Trần Minh Khôi đã bắt đầu theo dõi bạn", body: "Ứng viên ★ Sao Xanh lá vừa theo dõi hồ sơ HMB Life của bạn.", read: 0, daysAgo: 0 },
      { key: "n2", type: "COMPANY_APPROVAL", title: "Hồ sơ đăng ký tổ chức mới chờ duyệt", body: "GreenLogix Supply Chain (Logistics & XNK) vừa gửi yêu cầu phê duyệt doanh nghiệp.", read: 0, daysAgo: 0 },
      { key: "n3", type: "APPLICATION", title: "12 hồ sơ CV mới trong tuần này", body: "VinaCloud Tech và Sài Gòn FinPay vừa nhận thêm các ứng viên đạt chuẩn phỏng vấn.", read: 0, daysAgo: 1 },
      { key: "n4", type: "SYSTEM", title: "Báo cáo ROI Quảng cáo đã cập nhật", body: "Chiến dịch Ghim Hot Thủ công của VinaCloud Tech đạt CTR 6,5% và 48 lượt ứng tuyển.", read: 1, daysAgo: 2 },
      { key: "n5", type: "MESSAGE", title: "Nguyễn Thảo Vy đã gửi tin nhắn mới", body: "“Chào anh Admin! Bên Sài Gòn FinPay vừa mở thêm 4 vị trí Fintech mới...”", read: 1, daysAgo: 3 },
    ];
    for (const n of DEMO_NOTIFS) {
      const nid = detUuid(`notif:${n.key}`);
      await conn.query(
        `INSERT IGNORE INTO notifications (id, user_id, type, title, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [nid, adminId, n.type, n.title, n.body, n.read, sqlDate(n.daysAgo, 2)],
      );
    }

    // 11. Seed 1 Sample Pending Moderation Report (post stays visible until Admin acts!)
    const sampleReportId = detUuid("report:demo-p6");
    await conn.query(
      `INSERT IGNORE INTO moderation_reports (id, reporter_id, target_type, target_id, reason, details, status, category, severity, source, auto_hidden, created_at)
       VALUES (?, ?, 'POST', ?, 'Quảng cáo tuyển dụng lặp lại', 'Kiểm tra giúp xem bài chia sẻ này có đúng chuyên mục không (dữ liệu mẫu kiểm thử hàng đợi Admin).', 'PENDING', 'SPAM', 'LOW', 'USER', 0, ?)`,
      [sampleReportId, userIds.get("kiet"), postIds.get("p6"), sqlDate(1)],
    );

    // Summary counts
    const summary = {};
    for (const t of ["users", "companies", "jobs", "posts", "comments", "applications", "ad_campaigns", "conversations", "notifications", "moderation_reports"]) {
      const [[r]] = await conn.query(`SELECT COUNT(*) AS n FROM ${t}`);
      summary[t] = r.n;
    }
    console.log("SEED DEMO ECOSYSTEM COMPLETE:", JSON.stringify(summary, null, 2));
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("SEED FAILED:", err);
  process.exit(1);
});
