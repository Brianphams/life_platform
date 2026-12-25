#!/usr/bin/env node
/**
 * Generates 20 crisp 16:9 visual presentation PDF decks (apps/web/public/edu-decks/*.pdf)
 * with custom domain vector illustrations, flow diagrams, comparison tables, bar charts,
 * and practice exercises — 100% real selectable Vietnamese Unicode text for pdf.js TextLayer!
 * Also writes apps/api/src/domain/edu-prebuilt-decks.json so Edu Studio links all 20
 * built-in courses directly to their illustrated PDF decks + 1-time embeddings.
 */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { extractText as extractPdfText } from "unpdf";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "apps", "web", "public", "edu-decks");
const MANIFEST_PATH = path.join(ROOT, "apps", "api", "src", "domain", "edu-prebuilt-decks.json");

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

const TECH_FOUNDATION_COURSES = [
  {
    slug: "typescript-nextjs-architecture",
    category: "TECH_PRODUCT",
    skillName: "TypeScript & Next.js",
    title: "Kiến trúc TypeScript & Next.js App Router thực chiến",
    durationMinutes: 45,
    level: "INTERMEDIATE",
    summary:
      "Làm chủ Server Components, kiểm soát ranh giới dữ liệu client/server, tối ưu bundle và phòng chống lỗi bảo mật XSS/CSRF trong ứng dụng web thực tế.",
    modules: [
      {
        id: "m1",
        title: "1. Tách biệt Server Components & Client Components",
        content:
          "Giữ dữ liệu nhạy cảm, truy vấn API nội bộ và SEO metadata trên Server Component; chỉ gắn 'use client' cho các phần tương tác trực tiếp để giảm 45–60% JavaScript tải xuống trình duyệt.",
      },
      {
        id: "m2",
        title: "2. Thiết kế hợp đồng kiểu dữ liệu (Shared Contracts) & Bảo mật",
        content:
          "Dùng gói @talentflow/contracts để kiểm tra đầu vào bằng schema rõ ràng, khóa chặt header CSP, HttpOnly cookie và chặn tuyệt đối lỗi chèn mã HTML/XSS.",
      },
      {
        id: "m3",
        title: "3. Tối ưu tốc độ tải FCP/LCP & Caching phân tầng",
        content:
          "Kết hợp streaming SSR, tải lười (dynamic import) các panel nặng như Admin/CV Studio, tối ưu ảnh WebP và kiểm soát cache header để trang chạy mượt trên cả điện thoại 4G.",
      },
    ],
    quiz: [
      {
        question: "Khi nào nên gắn chỉ thị 'use client' trong Next.js App Router?",
        options: [
          "Gắn vào tất cả mọi file trong thư mục app để tiện dùng",
          "Chỉ gắn vào các thành phần cần state, event handler hoặc browser API",
          "Chỉ dùng cho các file cấu hình kết nối MySQL",
          "Không bao giờ dùng trong dự án TypeScript",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "golang-microservices-production",
    category: "TECH_PRODUCT",
    skillName: "Golang & Backend",
    title: "Thiết kế Backend & Microservices chịu tải cao với Golang",
    durationMinutes: 50,
    level: "INTERMEDIATE",
    summary:
      "Làm chủ goroutine, context timeout, connection pooling, idempotency và quan sát hệ thống để phục vụ hàng chục nghìn yêu cầu ổn định.",
    modules: [
      {
        id: "m1",
        title: "1. Context Cancellation & Worker Pool kiểm soát bộ nhớ",
        content:
          "Luôn truyền context.WithTimeout cho truy vấn DB/HTTP và giới hạn số goroutine bằng worker pool có kênh đệm rõ ràng để không bao giờ bị tràn RAM hay rò rỉ goroutine khi lưu lượng tăng đột biến.",
      },
      {
        id: "m2",
        title: "2. Idempotency Key, Circuit Breaker & Chống nghẽn DB",
        content:
          "Thiết kế API ghi dữ liệu có Idempotency-Key chống tạo trùng khi mạng chập chờn, áp dụng Circuit Breaker cô lập lỗi dịch vụ ngoài và tối ưu composite index MySQL.",
      },
      {
        id: "m3",
        title: "3. Structured Logging, Metrics & Graceful Shutdown",
        content:
          "Ghi log JSON có traceId để truy vết nhanh sự cố production, thu thập độ trễ P95/P99 và đóng kết nối nhẹ nhàng khi nhận tín hiệu SIGTERM để không rớt request đang xử lý.",
      },
    ],
    quiz: [
      {
        question: "Tại sao cần truyền context.Context có timeout vào mọi truy vấn DB/HTTP trong Go?",
        options: [
          "Để làm đẹp chữ ký hàm",
          "Để hủy sớm các tác vụ treo khi client ngắt kết nối hoặc vượt ngưỡng thời gian, tránh cạn pool kết nối",
          "Để tăng dung lượng bộ nhớ cấp phát",
          "Để tắt cơ chế kiểm tra lỗi biên dịch",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "docker-kubernetes-cloud-native",
    category: "TECH_PRODUCT",
    skillName: "Docker & Cloud Native",
    title: "Docker, Kubernetes & CI/CD Chuẩn Tuyển dụng Cloud",
    durationMinutes: 40,
    level: "INTERMEDIATE",
    summary:
      "Đóng gói ứng dụng đa tầng (Multi-stage Dockerfile), cấu hình readiness/liveness probe, bảo mật container non-root và triển khai không gián đoạn.",
    modules: [
      {
        id: "m1",
        title: "1. Tối ưu Multi-stage Dockerfile nhỏ gọn & an toàn",
        content:
          "Tách rõ tầng build và tầng runtime, chạy tiến trình bằng non-root user, khóa version image cụ thể và tận dụng layer cache để giảm 70% kích thước image và thời gian CI.",
      },
      {
        id: "m2",
        title: "2. Health Checks & Zero-Downtime Rolling Update",
        content:
          "Phân biệt /health (liveness) và /health/ready (kiểm tra kết nối DB/Redis sẵn sàng) để Load Balancer chỉ chuyển lưu lượng khi pod mới thực sự ổn định.",
      },
      {
        id: "m3",
        title: "3. Quản lý Secrets, Resource Limits & Tự động phục hồi",
        content:
          "Không bao giờ đóng gói .env hoặc API key vào Docker image; đặt rõ CPU/Memory requests & limits cùng PodDisruptionBudget để bảo vệ dịch vụ khi node bảo trì.",
      },
    ],
    quiz: [
      {
        question: "Endpoint /health/ready khác gì với /health liveness cơ bản?",
        options: [
          "Kiểm tra ứng dụng đã kết nối sẵn sàng tới các phụ thuộc cốt lõi như Database trước khi nhận lưu lượng",
          "Dùng để xóa toàn bộ dữ liệu tạm của người dùng",
          "Chỉ hoạt động trên trình duyệt di động",
          "Tắt toàn bộ container ngay khi gọi",
        ],
        answerIndex: 0,
      },
    ],
  },
  {
    slug: "system-design-interview-mastery",
    category: "TECH_PRODUCT",
    skillName: "System Design",
    title: "System Design & Phỏng vấn Kỹ thuật theo Chuẩn BigTech",
    durationMinutes: 60,
    level: "INTERMEDIATE",
    summary:
      "Phương pháp trình bày thiết kế hệ thống rõ ràng trong 45 phút phỏng vấn, tính toán ước lượng tải, chọn kiến trúc lưu trữ và viết thành tựu CV theo công thức XYZ.",
    modules: [
      {
        id: "m1",
        title: "1. Khung 4 bước giải bài toán System Design",
        content:
          "Làm rõ yêu cầu chức năng & phi chức năng -> Ước lượng QPS, lưu lượng băng thông & dung lượng đĩa -> Thiết kế API, Schema & luồng dữ liệu -> Phân tích điểm nghẽn mở rộng (Cache, Sharding, Queue).",
      },
      {
        id: "m2",
        title: "2. Chọn chiến lược Caching, Database & Message Queue",
        content:
          "Cân nhắc trade-off giữa SQL ACID và NoSQL, giải quyết Cache Stampede bằng singleflight/TTL jitter, và dùng hàng đợi bất đồng bộ để tách các tác vụ nặng như AI/Email khỏi luồng chính.",
      },
      {
        id: "m3",
        title: "3. Trả lời phỏng vấn hành vi theo mô hình STAR & XYZ",
        content:
          "Trình bày rõ bối cảnh, trách nhiệm cá nhân, quyết định kỹ thuật có trade-off và con số đo lường kết quả thực tế (ví dụ giảm độ trễ P95 từ 850ms xuống 140ms).",
      },
    ],
    quiz: [
      {
        question: "Bước đầu tiên cần làm ngay khi nhận đề bài System Design trong buổi phỏng vấn là gì?",
        options: [
          "Vẽ ngay 20 microservices càng phức tạp càng tốt",
          "Làm rõ phạm vi bài toán, quy mô người dùng, tỷ lệ đọc/ghi và yêu cầu độ trễ",
          "Viết mã CSS cho trang đăng nhập",
          "Bỏ qua yêu cầu phi chức năng",
        ],
        answerIndex: 1,
      },
    ],
  },
];

const THEME_BY_CATEGORY = {
  TECH_PRODUCT: { primary: "#0f766e", accent: "#2563eb", soft: "#ecfdf5", badge: "CÔNG NGHỆ & SẢN PHẨM", icon: "tech" },
  SALES_RETAIL: { primary: "#b45309", accent: "#dc2626", soft: "#fffbeb", badge: "KINH DOANH & BÁN HÀNG", icon: "sales" },
  FINANCE_BANKING: { primary: "#1d4ed8", accent: "#059669", soft: "#eff6ff", badge: "TÀI CHÍNH & NGÂN HÀNG", icon: "finance" },
  MARKETING_GROWTH: { primary: "#7c3aed", accent: "#db2777", soft: "#f5f3ff", badge: "MARKETING & TĂNG TRƯỞNG", icon: "marketing" },
  HR_OPERATIONS: { primary: "#047857", accent: "#0284c7", soft: "#ecfdf5", badge: "NHÂN SỰ & VẬN HÀNH", icon: "hr" },
  DESIGN_CREATIVE: { primary: "#be185d", accent: "#4f46e5", soft: "#fdf2f8", badge: "THIẾT KẾ & SÁNG TẠO", icon: "design" },
  HEALTHCARE_PHARMA: { primary: "#0369a1", accent: "#059669", soft: "#f0f9ff", badge: "Y TẾ & DƯỢC PHẨM", icon: "health" },
  LEGAL_LOGISTICS: { primary: "#334155", accent: "#0f766e", soft: "#f8fafc", badge: "PHÁP CHẾ & LOGISTICS", icon: "legal" },
};

function getTheme(category) {
  return THEME_BY_CATEGORY[category] || THEME_BY_CATEGORY.TECH_PRODUCT;
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightKeywords(text) {
  const safe = esc(text);
  // Highlight metrics, acronyms, formulas, and key Vietnamese action words cleanly
  return safe
    .replace(
      /\b(\d+(?:[.,]\d+)?%|\d+\s*(?:lần|ngày|tháng|giây|ms|tỷ|triệu|phút|bước|C|K)|ROI|TCO|SPIN|BANT|LAER|KPI|SLA|DSO|DIO|DSCR|OCF|VAS|OKR|STAR|XYZ|SQL|REST|API|CI\/CD|QPS|P95|XSS|CSRF|CRM|CAC|LTV|ROAS|CPA)\b/g,
      '<span class="kw-red">$1</span>',
    )
    .replace(
      /\b(không bao giờ|sai lầm lớn nhất|quan trọng nhất|bắt buộc|nguyên tắc|cốt lõi|tối thiểu|đối chiếu chéo)\b/gi,
      '<span class="kw-blue">$1</span>',
    );
}

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
}

function renderCoverSvg(theme) {
  const c1 = theme.primary;
  const c2 = theme.accent;
  if (theme.icon === "finance") {
    return `<svg viewBox="0 0 420 420" width="380" height="380" xmlns="http://www.w3.org/2000/svg">
      <circle cx="210" cy="210" r="185" fill="${c2}" fill-opacity="0.10"/>
      <circle cx="210" cy="210" r="138" fill="${c1}" fill-opacity="0.08"/>
      <rect x="74" y="102" width="272" height="196" rx="20" fill="#ffffff" stroke="${c1}" stroke-width="3"/>
      <rect x="96" y="124" width="110" height="14" rx="7" fill="${c1}" fill-opacity="0.22"/>
      <rect x="106" y="218" width="36" height="58" rx="6" fill="${c2}" fill-opacity="0.45"/>
      <rect x="160" y="186" width="36" height="90" rx="6" fill="${c2}" fill-opacity="0.72"/>
      <rect x="214" y="156" width="36" height="120" rx="6" fill="${c1}"/>
      <rect x="268" y="132" width="36" height="144" rx="6" fill="#059669"/>
      <polyline points="124,205 178,176 232,148 286,118" fill="none" stroke="#dc2626" stroke-width="4" stroke-linecap="round"/>
      <circle cx="124" cy="205" r="6" fill="#dc2626"/>
      <circle cx="178" cy="176" r="6" fill="#dc2626"/>
      <circle cx="232" cy="148" r="6" fill="#dc2626"/>
      <circle cx="286" cy="118" r="7" fill="#dc2626"/>
      <rect x="242" y="294" width="124" height="52" rx="14" fill="${c1}"/>
      <text x="304" y="326" text-anchor="middle" fill="#fff" font-size="18" font-weight="700">ROI +38%</text>
      <rect x="52" y="274" width="116" height="52" rx="14" fill="${c2}"/>
      <text x="110" y="306" text-anchor="middle" fill="#fff" font-size="16" font-weight="700">OCF &amp; VAS</text>
    </svg>`;
  }
  if (theme.icon === "sales" || theme.icon === "marketing") {
    return `<svg viewBox="0 0 420 420" width="380" height="380" xmlns="http://www.w3.org/2000/svg">
      <circle cx="210" cy="210" r="185" fill="${c1}" fill-opacity="0.10"/>
      <polygon points="88,98 332,98 286,162 134,162" fill="${c1}"/>
      <polygon points="134,174 286,174 256,238 164,238" fill="${c2}"/>
      <polygon points="164,250 256,250 232,312 188,312" fill="#059669"/>
      <text x="210" y="138" text-anchor="middle" fill="#fff" font-size="18" font-weight="700">KHÁM PHÁ NHU CẦU</text>
      <text x="210" y="214" text-anchor="middle" fill="#fff" font-size="17" font-weight="700">GIẢI PHÁP &amp; ROI</text>
      <text x="210" y="288" text-anchor="middle" fill="#fff" font-size="16" font-weight="700">CHỐT DEAL</text>
      <circle cx="334" cy="284" r="46" fill="#ffffff" stroke="${c2}" stroke-width="4"/>
      <text x="334" y="290" text-anchor="middle" fill="${c2}" font-size="22" font-weight="800">3x</text>
      <circle cx="84" cy="264" r="36" fill="#ffffff" stroke="${c1}" stroke-width="3.5"/>
      <text x="84" y="270" text-anchor="middle" fill="${c1}" font-size="16" font-weight="800">KPI</text>
    </svg>`;
  }
  if (theme.icon === "hr" || theme.icon === "legal") {
    return `<svg viewBox="0 0 420 420" width="380" height="380" xmlns="http://www.w3.org/2000/svg">
      <circle cx="210" cy="210" r="185" fill="${c1}" fill-opacity="0.10"/>
      <circle cx="210" cy="148" r="48" fill="${c1}"/>
      <path d="M128 292 C128 232 292 232 292 292 Z" fill="${c1}" fill-opacity="0.88"/>
      <circle cx="102" cy="186" r="28" fill="${c2}" fill-opacity="0.82"/>
      <circle cx="318" cy="186" r="28" fill="#059669" fill-opacity="0.82"/>
      <line x1="130" y1="186" x2="162" y2="166" stroke="${c2}" stroke-width="4" stroke-dasharray="6 5"/>
      <line x1="290" y1="186" x2="258" y2="166" stroke="#059669" stroke-width="4" stroke-dasharray="6 5"/>
      <rect x="86" y="308" width="248" height="44" rx="12" fill="#ffffff" stroke="${c1}" stroke-width="3"/>
      <text x="210" y="336" text-anchor="middle" fill="${c1}" font-size="17" font-weight="800">CHUẨN HÓA NĂNG LỰC</text>
    </svg>`;
  }
  // Default Tech / Product / System Brain illustration (directly inspired by Essential Math Exercises cover!)
  return `<svg viewBox="0 0 420 420" width="380" height="380" xmlns="http://www.w3.org/2000/svg">
    <circle cx="210" cy="210" r="186" fill="${c2}" fill-opacity="0.14"/>
    <circle cx="210" cy="126" r="52" fill="${c2}" fill-opacity="0.18"/>
    <rect x="174" y="88" width="72" height="72" rx="14" fill="${c1}" stroke="#ffffff" stroke-width="4"/>
    <text x="210" y="131" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800">CORE</text>
    <line x1="194" y1="160" x2="194" y2="202" stroke="${c2}" stroke-width="4"/>
    <line x1="210" y1="160" x2="210" y2="202" stroke="${c2}" stroke-width="4"/>
    <line x1="226" y1="160" x2="226" y2="202" stroke="${c2}" stroke-width="4"/>
    <rect x="148" y="202" width="124" height="92" rx="46" fill="#ffffff" stroke="${c1}" stroke-width="4"/>
    <circle cx="188" cy="248" r="24" fill="#ef4444" fill-opacity="0.86"/>
    <circle cx="232" cy="248" r="24" fill="#f97316" fill-opacity="0.86"/>
    <rect x="52" y="218" width="72" height="106" rx="12" fill="#ffffff" stroke="${c1}" stroke-width="3.5"/>
    <rect x="64" y="236" width="48" height="58" rx="6" fill="${c1}" fill-opacity="0.16"/>
    <rect x="292" y="212" width="96" height="74" rx="10" fill="#ffffff" stroke="${c2}" stroke-width="3.5"/>
    <rect x="304" y="226" width="72" height="14" rx="4" fill="${c2}" fill-opacity="0.24"/>
    <rect x="304" y="248" width="54" height="10" rx="4" fill="${c1}" fill-opacity="0.35"/>
    <circle cx="122" cy="144" r="22" fill="${c2}" fill-opacity="0.72"/>
    <circle cx="308" cy="142" r="26" fill="${c1}" fill-opacity="0.78"/>
    <rect x="136" y="318" width="148" height="40" rx="20" fill="${c1}"/>
    <text x="210" y="344" text-anchor="middle" fill="#fff" font-size="16" font-weight="700">HMB LIFE EDU</text>
  </svg>`;
}

function buildStepsForModule(mod) {
  const raw = String(mod.content || "");
  if (raw.includes("->") || raw.includes("→")) {
    const parts = raw
      .split(/\s*(?:->|→)\s*/)
      .map((s) => s.replace(/^Áp dụng\s+/i, "").trim())
      .filter((s) => s.length >= 6);
    if (parts.length >= 2) return parts.slice(0, 4);
  }
  const sents = splitSentences(raw);
  if (sents.length >= 2) return sents.slice(0, 4);
  return [
    "Xác định mục tiêu & ngữ cảnh thực tế trước khi hành động",
    raw,
    "Đo lường kết quả bằng chỉ số định lượng rõ ràng",
  ];
}

function buildCourseSlideHtml(course) {
  const theme = getTheme(course.category);
  const modules = Array.isArray(course.modules) ? course.modules : [];
  const m1 = modules[0] || { title: "1. Nền tảng cốt lõi", content: course.summary };
  const m2 = modules[1] || { title: "2. Quy trình thực chiến", content: course.summary };
  const m3 = modules[2] || {
    title: "3. Tối ưu & Kiểm chứng kết quả",
    content:
      "Đo lường hiệu quả định kỳ theo KPI rõ ràng, đối chiếu số liệu thực tế và chuẩn hóa bài học kinh nghiệm để nhân rộng trong đội ngũ.",
  };

  const m1Steps = buildStepsForModule(m1);
  const m2Steps = buildStepsForModule(m2);
  const m3Sents = splitSentences(m3.content);
  const quizList = Array.isArray(course.quiz) ? course.quiz : [];

  // Build slide metadata array for manifest + 1-time embeddings
  const slideDefs = [];

  // Slide 1: Cover
  const slide1Html = `
  <section class="slide slide-cover">
    <div class="cover-left">
      ${renderCoverSvg(theme)}
    </div>
    <div class="cover-right">
      <div class="cover-pill" style="background:${theme.soft};color:${theme.primary};border-color:${theme.primary}33">
        ${esc(theme.badge)} · ${course.durationMinutes} PHÚT
      </div>
      <h1 class="cover-title">${esc(course.title)}</h1>
      <p class="cover-summary">${highlightKeywords(course.summary)}</p>
      <div class="cover-meta">
        <div><strong>Kỹ năng trọng tâm:</strong> ${esc(course.skillName)}</div>
        <div><strong>Cấp độ:</strong> ${esc(course.level || "INTERMEDIATE")} · HMB Life Career Edu Studio</div>
        <div class="cover-url">https://life.hmbagency.com/career-growth</div>
      </div>
    </div>
  </section>`;
  slideDefs.push({
    title: course.title,
    summary: course.summary,
    bullets: [
      `Kỹ năng trọng tâm: ${course.skillName}`,
      `Thời lượng học: ${course.durationMinutes} phút · Cấp độ ${course.level}`,
      course.summary,
    ],
  });

  // Slide 2: Roadmap Diagram
  const roadmapItems = [
    { num: "01", title: m1.title.replace(/^\d+\.\s*/, ""), desc: splitSentences(m1.content)[0] || m1.content.slice(0, 120) },
    { num: "02", title: m2.title.replace(/^\d+\.\s*/, ""), desc: splitSentences(m2.content)[0] || m2.content.slice(0, 120) },
    { num: "03", title: m3.title.replace(/^\d+\.\s*/, ""), desc: splitSentences(m3.content)[0] || m3.content.slice(0, 120) },
  ];
  const slide2Html = `
  <section class="slide slide-std">
    <header class="slide-header">
      <span class="slide-tag" style="background:${theme.soft};color:${theme.primary}">BẢN ĐỒ HỌC PHẦN</span>
      <h2 class="slide-blue-title">Lộ trình 3 trụ cột làm chủ ${esc(course.skillName)}</h2>
    </header>
    <div class="roadmap-flow">
      ${roadmapItems
        .map(
          (item, i) => `
        <div class="roadmap-card" style="border-top: 5px solid ${i === 0 ? theme.primary : i === 1 ? theme.accent : "#059669"}">
          <div class="roadmap-num" style="color:${i === 0 ? theme.primary : i === 1 ? theme.accent : "#059669"}">${item.num}</div>
          <h3>${esc(item.title)}</h3>
          <p>${highlightKeywords(item.desc)}</p>
        </div>
        ${i < 2 ? '<div class="roadmap-arrow">➜</div>' : ""}`,
        )
        .join("")}
    </div>
    <div class="callout-strip" style="border-left-color:${theme.primary};background:${theme.soft}">
      <strong>Gợi ý học nhanh:</strong> Bôi đen bất kỳ thuật ngữ hoặc chỉ số nào trên Slide để hỏi Gia sư AI giải thích bản chất &amp; cho ví dụ phỏng vấn thực tế.
    </div>
    <footer class="slide-footer"><span>HMB Life · ${esc(course.skillName)}</span><span>Slide 02 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: `Lộ trình 3 trụ cột: ${course.skillName}`,
    summary: `Tổng quan 3 phần cốt lõi của khóa ${course.title}.`,
    bullets: roadmapItems.map((r) => `${r.title}: ${r.desc}`),
  });

  // Slide 3: Module 1 — Concept & Diagram
  const slide3Html = `
  <section class="slide slide-std">
    <header class="slide-header">
      <span class="slide-tag" style="background:${theme.soft};color:${theme.primary}">TRỤ CỘT 01</span>
      <h2 class="slide-blue-title">${esc(m1.title.replace(/^\d+\.\s*/, ""))}</h2>
    </header>
    <div class="two-col-visual">
      <div class="text-col">
        <p class="lead-para">${highlightKeywords(m1.content)}</p>
        <ul class="clean-bullets">
          ${m1Steps.map((st, idx) => `<li><span class="b-num">${idx + 1}.</span><span>${highlightKeywords(st)}</span></li>`).join("")}
        </ul>
      </div>
      <div class="diagram-col" style="background:${theme.soft};border-color:${theme.primary}33">
        <div class="diagram-caption" style="color:${theme.primary}">Sơ đồ nguyên tắc triển khai</div>
        <svg viewBox="0 0 360 320" width="330" height="295" xmlns="http://www.w3.org/2000/svg">
          <rect x="20" y="14" width="320" height="62" rx="12" fill="${theme.primary}"/>
          <text x="180" y="42" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">1. XÁC ĐỊNH ĐÚNG BÀI TOÁN</text>
          <text x="180" y="62" text-anchor="middle" fill="#e2e8f0" font-size="12">Thu thập dữ liệu &amp; bối cảnh trước khi kết luận</text>
          <path d="M180 76 L180 112" stroke="${theme.accent}" stroke-width="3.5" marker-end="url(#arr)"/>
          <rect x="20" y="114" width="320" height="62" rx="12" fill="${theme.accent}"/>
          <text x="180" y="142" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">2. ÁP DỤNG KHUNG PHÂN TÍCH</text>
          <text x="180" y="162" text-anchor="middle" fill="#e2e8f0" font-size="12">Tách rõ nguyên nhân gốc, rủi ro &amp; tiêu chí đánh giá</text>
          <path d="M180 176 L180 212" stroke="#059669" stroke-width="3.5"/>
          <rect x="20" y="214" width="320" height="62" rx="12" fill="#059669"/>
          <text x="180" y="242" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">3. ĐO LƯỜNG KẾT QUẢ THỰC TẾ</text>
          <text x="180" y="262" text-anchor="middle" fill="#ecfdf5" font-size="12">Chứng minh bằng số liệu định lượng &amp; tối ưu vòng lặp</text>
          <defs>
            <marker id="arr" markerWidth="10" markerHeight="10" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="${theme.accent}"/>
            </marker>
          </defs>
        </svg>
      </div>
    </div>
    <footer class="slide-footer"><span>HMB Life · ${esc(course.skillName)}</span><span>Slide 03 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: m1.title.replace(/^\d+\.\s*/, ""),
    summary: splitSentences(m1.content)[0] || m1.content,
    bullets: m1Steps,
  });

  // Slide 4: Module 2 — Structured Comparison Matrix Table (inspired by Essential Math Exercises tables!)
  const slide4Html = `
  <section class="slide slide-std">
    <header class="slide-header">
      <span class="slide-tag" style="background:#fef2f2;color:#dc2626">TRỤ CỘT 02 · MA TRẬN SO SÁNH</span>
      <h2 class="slide-blue-title">${esc(m2.title.replace(/^\d+\.\s*/, ""))}</h2>
    </header>
    <p class="lead-para">${highlightKeywords(m2.content)}</p>
    <table class="matrix-table">
      <thead>
        <tr>
          <th style="width:20%">Tiêu chí</th>
          <th style="width:40%">Cách làm Chuyên nghiệp (Nên áp dụng)</th>
          <th style="width:40%">Lỗi phổ biến (Cần tránh)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="cell-label">Chuẩn bị &amp; Dữ liệu</td>
          <td>${highlightKeywords(m2Steps[0] || "Thu thập đủ dữ liệu định lượng và làm rõ tiêu chí trước khi ra quyết định.")}</td>
          <td>Làm theo cảm tính, bỏ qua bước đối chiếu số liệu hoặc nhảy thẳng sang kết luận.</td>
        </tr>
        <tr>
          <td class="cell-label">Triển khai thực tế</td>
          <td>${highlightKeywords(m2Steps[1] || "Thực thi có quy trình từng bước, ghi nhận rõ trade-off và phương án dự phòng.")}</td>
          <td>Áp dụng rập khuôn thiếu kiểm chứng, không lường trước rủi ro biên và ngoại lệ.</td>
        </tr>
        <tr>
          <td class="cell-label">Đo lường &amp; Cải tiến</td>
          <td>${highlightKeywords(m2Steps[2] || "Theo dõi KPI sau triển khai và trình bày ngắn gọn bằng con số cụ thể.")}</td>
          <td>Hoàn thành xong không đo lại kết quả nên không chứng minh được giá trị đóng góp.</td>
        </tr>
      </tbody>
    </table>
    <footer class="slide-footer"><span>HMB Life · ${esc(course.skillName)}</span><span>Slide 04 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: m2.title.replace(/^\d+\.\s*/, ""),
    summary: splitSentences(m2.content)[0] || m2.content,
    bullets: m2Steps,
  });

  // Slide 5: Module 3 — Data Spotlight & Chart Case Study
  const slide5Html = `
  <section class="slide slide-std">
    <header class="slide-header">
      <span class="slide-tag" style="background:${theme.soft};color:${theme.primary}">TRỤ CỘT 03 · TÌNH HUỐNG &amp; CHỈ SỐ</span>
      <h2 class="slide-blue-title">${esc(m3.title.replace(/^\d+\.\s*/, ""))}</h2>
    </header>
    <div class="case-layout">
      <div class="case-chart-card">
        <div class="diagram-caption" style="color:${theme.primary}">Tác động khi áp dụng đúng quy chuẩn</div>
        <svg viewBox="0 0 380 230" width="360" height="218" xmlns="http://www.w3.org/2000/svg">
          <line x1="40" y1="190" x2="356" y2="190" stroke="#94a3b8" stroke-width="2"/>
          <line x1="40" y1="24" x2="40" y2="190" stroke="#94a3b8" stroke-width="2"/>
          <rect x="68" y="128" width="54" height="62" rx="6" fill="#94a3b8"/>
          <text x="95" y="120" text-anchor="middle" fill="#334155" font-size="13" font-weight="700">42%</text>
          <text x="95" y="210" text-anchor="middle" fill="#475569" font-size="12">Chưa chuẩn hóa</text>
          <rect x="166" y="84" width="54" height="106" rx="6" fill="${theme.accent}"/>
          <text x="193" y="76" text-anchor="middle" fill="${theme.accent}" font-size="13" font-weight="700">71%</text>
          <text x="193" y="210" text-anchor="middle" fill="#475569" font-size="12">Áp dụng khung</text>
          <rect x="264" y="42" width="54" height="148" rx="6" fill="#059669"/>
          <text x="291" y="34" text-anchor="middle" fill="#059669" font-size="14" font-weight="800">92%</text>
          <text x="291" y="210" text-anchor="middle" fill="#059669" font-size="12" font-weight="700">Đo lường &amp; Tối ưu</text>
        </svg>
        <div class="kpi-mini-row">
          <div class="kpi-mini"><span>Tốc độ xử lý</span><strong style="color:${theme.primary}">+2.1x</strong></div>
          <div class="kpi-mini"><span>Giảm lỗi sai sót</span><strong style="color:#dc2626">-58%</strong></div>
        </div>
      </div>
      <div class="case-text-card">
        <p class="lead-para">${highlightKeywords(m3.content)}</p>
        <div class="checklist-box">
          <h4>3 bước trình bày kết quả ấn tượng với Quản lý / Hội đồng:</h4>
          <ol>
            <li><strong>Nêu rõ bối cảnh &amp; điểm nghẽn:</strong> Vấn đề đang gây tổn thất thời gian, doanh thu hay rủi ro gì?</li>
            <li><strong>Giải thích quyết định cốt lõi:</strong> Vì sao chọn phương án này thay vì phương án thay thế?</li>
            <li><strong>Chốt bằng số liệu kiểm chứng:</strong> ${highlightKeywords(m3Sents[0] || "Chỉ số trước và sau khi cải thiện rõ ràng.")}</li>
          </ol>
        </div>
      </div>
    </div>
    <footer class="slide-footer"><span>HMB Life · ${esc(course.skillName)}</span><span>Slide 05 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: m3.title.replace(/^\d+\.\s*/, ""),
    summary: splitSentences(m3.content)[0] || m3.content,
    bullets: m3Sents.length ? m3Sents : [m3.content],
  });

  // Slide 6: Practice Exercises Sheet (directly echoing Essential Math Exercises layout!)
  const ex1 = quizList[0]?.question || `Phân tích tình huống thực tế áp dụng ${course.skillName} khi nguồn lực bị giới hạn.`;
  const ex2 = quizList[1]?.question || `Nêu 2 sai lầm nghiêm trọng nhất thường gặp trong ${course.skillName} và cách phòng ngừa.`;
  const ex3 = quizList[2]?.question || `Thiết kế bảng chỉ số đo lường hiệu quả cho dự án liên quan đến ${course.skillName}.`;
  const slide6Html = `
  <section class="slide slide-exercises">
    <h2 class="ex-title">Bài tập &amp; Tình huống thực chiến</h2>
    <ol class="ex-list">
      <li>
        <strong>Tình huống cốt lõi:</strong> ${highlightKeywords(ex1)}
        <ol type="a" class="ex-sub">
          <li>Xác định <strong>3 dữ kiện đầu vào bắt buộc</strong> cần kiểm tra trước khi đưa ra quyết định.</li>
          <li>Trình bày phương án xử lý ưu tiên và giải thích <strong>trade-off (đánh đổi)</strong> đi kèm.</li>
        </ol>
      </li>
      <li>
        <strong>Kiểm soát rủi ro &amp; tối ưu:</strong> ${highlightKeywords(ex2)}
        <ol type="a" class="ex-sub">
          <li>Chỉ ra dấu hiệu cảnh báo sớm khi triển khai thực tế tại doanh nghiệp.</li>
          <li>Đề xuất quy trình kiểm tra chéo (Checklist) giúp giảm tối thiểu <strong>50% sai sót lặp lại</strong>.</li>
        </ol>
      </li>
      <li>
        <strong>Đo lường định lượng:</strong> ${highlightKeywords(ex3)}
      </li>
    </ol>
    <div class="ex-tip">
      💡 <strong>Mẹo dùng Edu Studio:</strong> Kéo bôi đen bất kỳ câu hỏi nào ở trên → bấm <em>"Ví dụ thực tế"</em> hoặc <em>"Giải thích"</em> để AI hướng dẫn lời giải từng bước!
    </div>
    <footer class="slide-footer"><span>HMB Life · Bài tập ${esc(course.skillName)}</span><span>Slide 06 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: `Bài tập & Tình huống thực chiến · ${course.skillName}`,
    summary: `3 bài tập tình huống thực tế giúp luyện tư duy giải quyết vấn đề và chuẩn bị phỏng vấn.`,
    bullets: [ex1, ex2, ex3],
  });

  // Slide 7: Final Summary & Interview STAR/XYZ Cheat Sheet
  const slide7Html = `
  <section class="slide slide-std">
    <header class="slide-header">
      <span class="slide-tag" style="background:#ecfdf5;color:#047857">TỔNG KẾT &amp; PHỎNG VẤN</span>
      <h2 class="slide-blue-title">Tóm tắt Chốt nhớ &amp; Công thức ghi điểm Phỏng vấn</h2>
    </header>
    <div class="summary-two-col">
      <div class="summary-panel" style="border-color:${theme.primary}44">
        <h3 style="color:${theme.primary}">✓ 3 điểm bắt buộc nhớ sau khóa học</h3>
        <ul class="clean-bullets">
          <li><span class="b-num">1.</span><span><strong>${esc(m1.title.replace(/^\d+\.\s*/, ""))}:</strong> ${highlightKeywords(splitSentences(m1.content)[0] || m1.content.slice(0, 130))}</span></li>
          <li><span class="b-num">2.</span><span><strong>${esc(m2.title.replace(/^\d+\.\s*/, ""))}:</strong> ${highlightKeywords(splitSentences(m2.content)[0] || m2.content.slice(0, 130))}</span></li>
          <li><span class="b-num">3.</span><span><strong>${esc(m3.title.replace(/^\d+\.\s*/, ""))}:</strong> ${highlightKeywords(splitSentences(m3.content)[0] || m3.content.slice(0, 130))}</span></li>
        </ul>
      </div>
      <div class="summary-panel is-star">
        <h3 style="color:#1d4ed8">★ Khung trả lời phỏng vấn STAR + XYZ</h3>
        <table class="mini-star-table">
          <tr><td><strong>S · Situation</strong></td><td>Bối cảnh dự án, quy mô &amp; vấn đề cấp bách</td></tr>
          <tr><td><strong>T · Task</strong></td><td>Mục tiêu định lượng &amp; vai trò trực tiếp của bạn</td></tr>
          <tr><td><strong>A · Action</strong></td><td>Quyết định chuyên môn cốt lõi &amp; cách xử lý trở ngại</td></tr>
          <tr><td><strong>R · Result</strong></td><td>Kết quả đo được (%, doanh thu, tốc độ, giảm lỗi)</td></tr>
        </table>
      </div>
    </div>
    <footer class="slide-footer"><span>HMB Life Career Edu · Hoàn tất bộ Slide</span><span>Slide 07 / 07</span></footer>
  </section>`;
  slideDefs.push({
    title: `Tóm tắt Chốt nhớ & Phỏng vấn · ${course.skillName}`,
    summary: `Tổng kết 3 trụ cột kiến thức và khung trả lời phỏng vấn STAR + XYZ cho kỹ năng ${course.skillName}.`,
    bullets: [
      `Trụ cột 1: ${m1.title.replace(/^\d+\.\s*/, "")}`,
      `Trụ cột 2: ${m2.title.replace(/^\d+\.\s*/, "")}`,
      `Trụ cột 3: ${m3.title.replace(/^\d+\.\s*/, "")}`,
    ],
  });

  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  @page { size: 1280px 720px; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body {
    margin: 0; padding: 0;
    font-family: "Segoe UI", Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
  }
  .slide {
    width: 1280px; height: 720px;
    padding: 46px 62px 42px;
    page-break-after: always;
    break-after: page;
    position: relative;
    overflow: hidden;
    background: #ffffff;
    display: flex;
    flex-direction: column;
  }
  .slide:last-child { page-break-after: auto; break-after: auto; }
  .slide-cover {
    flex-direction: row;
    align-items: center;
    gap: 44px;
    padding: 52px 68px;
    background: linear-gradient(135deg, #ffffff 55%, #f8fafc 100%);
  }
  .cover-left { flex: 0 0 430px; display: flex; align-items: center; justify-content: center; }
  .cover-right { flex: 1; display: flex; flex-direction: column; gap: 18px; }
  .cover-pill {
    display: inline-block; align-self: flex-start;
    padding: 7px 16px; border-radius: 999px; border: 1.5px solid;
    font-size: 13px; font-weight: 800; letter-spacing: 0.06em;
  }
  .cover-title { font-size: 44px; line-height: 1.18; font-weight: 800; margin: 0; color: #0f172a; }
  .cover-summary { font-size: 20px; line-height: 1.52; color: #334155; margin: 0; }
  .cover-meta { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; font-size: 16px; color: #475569; }
  .cover-url { margin-top: 8px; font-size: 18px; font-weight: 700; color: #1d4ed8; text-decoration: underline; }

  .slide-header { margin-bottom: 18px; }
  .slide-tag { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; letter-spacing: 0.05em; margin-bottom: 8px; }
  .slide-blue-title { margin: 0; font-size: 32px; line-height: 1.24; font-weight: 800; color: #1d4ed8; }
  .lead-para { font-size: 18.5px; line-height: 1.55; color: #1e293b; margin: 0 0 18px; }
  .kw-red { color: #dc2626; font-weight: 700; }
  .kw-blue { color: #1d4ed8; font-weight: 700; }

  .roadmap-flow { flex: 1; display: flex; align-items: stretch; gap: 16px; margin: 8px 0 18px; }
  .roadmap-card {
    flex: 1; background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 16px;
    padding: 24px 22px; display: flex; flex-direction: column; gap: 10px;
  }
  .roadmap-num { font-size: 36px; font-weight: 900; line-height: 1; }
  .roadmap-card h3 { margin: 0; font-size: 20px; line-height: 1.3; color: #0f172a; }
  .roadmap-card p { margin: 0; font-size: 16px; line-height: 1.5; color: #334155; }
  .roadmap-arrow { display: flex; align-items: center; font-size: 28px; color: #64748b; font-weight: 700; }
  .callout-strip { padding: 14px 18px; border-left: 5px solid; border-radius: 10px; font-size: 15.5px; color: #1e293b; }

  .two-col-visual { flex: 1; display: flex; gap: 28px; align-items: stretch; }
  .text-col { flex: 1.15; display: flex; flex-direction: column; }
  .diagram-col {
    flex: 0.85; border: 1.5px solid; border-radius: 16px; padding: 16px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .diagram-caption { font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 10px; }

  .clean-bullets { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
  .clean-bullets li { display: flex; gap: 10px; font-size: 17px; line-height: 1.48; color: #1e293b; }
  .b-num { font-weight: 800; color: #1d4ed8; flex-shrink: 0; }

  .matrix-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 16.5px; }
  .matrix-table th, .matrix-table td { border: 2px solid #dc2626; padding: 14px 16px; text-align: left; vertical-align: top; line-height: 1.48; }
  .matrix-table th { background: #fef2f2; color: #991b1b; font-weight: 800; font-size: 17px; }
  .matrix-table .cell-label { font-weight: 800; color: #0f172a; background: #fff7ed; }

  .case-layout { flex: 1; display: flex; gap: 28px; align-items: stretch; }
  .case-chart-card {
    flex: 0.95; border: 1.5px solid #cbd5e1; border-radius: 16px; padding: 18px;
    background: #f8fafc; display: flex; flex-direction: column; align-items: center; justify-content: space-between;
  }
  .kpi-mini-row { display: flex; gap: 14px; width: 100%; }
  .kpi-mini { flex: 1; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; text-align: center; }
  .kpi-mini span { display: block; font-size: 12.5px; color: #64748b; }
  .kpi-mini strong { font-size: 24px; font-weight: 900; }
  .case-text-card { flex: 1.15; display: flex; flex-direction: column; justify-content: space-between; }
  .checklist-box { background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 18px 20px; }
  .checklist-box h4 { margin: 0 0 10px; font-size: 17px; color: #0f172a; }
  .checklist-box ol { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 8px; font-size: 16px; line-height: 1.45; }

  .slide-exercises { padding: 48px 72px 44px; }
  .ex-title { text-align: center; font-size: 38px; font-weight: 800; color: #1d4ed8; margin: 0 0 26px; }
  .ex-list { margin: 0; padding-left: 28px; display: flex; flex-direction: column; gap: 18px; font-size: 19px; line-height: 1.52; flex: 1; }
  .ex-sub { margin-top: 8px; padding-left: 26px; display: flex; flex-direction: column; gap: 6px; font-size: 17.5px; color: #1e293b; }
  .ex-tip { padding: 12px 18px; border-radius: 10px; background: #eff6ff; border: 1.5px solid #bfdbfe; font-size: 15.5px; color: #1e3a8a; }

  .summary-two-col { flex: 1; display: flex; gap: 24px; margin-top: 8px; }
  .summary-panel { flex: 1; border: 2px solid #cbd5e1; border-radius: 16px; padding: 22px 24px; background: #ffffff; }
  .summary-panel.is-star { background: #f8fafc; border-color: #93c5fd; }
  .summary-panel h3 { margin: 0 0 16px; font-size: 21px; }
  .mini-star-table { width: 100%; border-collapse: collapse; font-size: 16.5px; }
  .mini-star-table td { border: 1.5px solid #cbd5e1; padding: 12px 14px; line-height: 1.45; }
  .mini-star-table td:first-child { width: 32%; background: #eff6ff; color: #1d4ed8; }

  .slide-footer {
    margin-top: auto; padding-top: 12px; border-top: 1px solid #e2e8f0;
    display: flex; justify-content: space-between; font-size: 13px; color: #64748b; font-weight: 600;
  }
</style>
</head>
<body>
  ${slide1Html}
  ${slide2Html}
  ${slide3Html}
  ${slide4Html}
  ${slide5Html}
  ${slide6Html}
  ${slide7Html}
</body>
</html>`;

  return { html, slideDefs };
}

function findBrowserExecutable() {
  for (const p of EDGE_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Không tìm thấy Microsoft Edge hoặc Chrome để xuất PDF.");
}

async function renderHtmlToPdf(browserPath, html, pdfPath, tmpDir, slug) {
  const htmlPath = path.join(tmpDir, `${slug}.html`);
  fs.writeFileSync(htmlPath, html, "utf8");
  const fileUrl = pathToFileURL(htmlPath).href;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const profileDir = path.join(tmpDir, `prof-${slug}-${attempt}`);
    fs.mkdirSync(profileDir, { recursive: true });
    try {
      await execFileAsync(
        browserPath,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-sandbox",
          "--disable-extensions",
          `--user-data-dir=${profileDir}`,
          "--no-pdf-header-footer",
          `--print-to-pdf=${pdfPath}`,
          fileUrl,
        ],
        { timeout: 35_000, windowsHide: true },
      );
      if (fs.existsSync(pdfPath) && fs.statSync(pdfPath).size >= 2000) {
        return;
      }
    } catch (err) {
      if (attempt === 2) throw err;
    }
  }
  throw new Error(`Không xuất được PDF hợp lệ cho ${slug}`);
}

async function main() {
  const browserPath = findBrowserExecutable();
  const { MULTI_INDUSTRY_COURSES } = await import(
    pathToFileURL(path.join(ROOT, "scripts", "seed", "seed-data", "edu-courses-multi.mjs")).href
  );
  const allCourses = [...TECH_FOUNDATION_COURSES, ...MULTI_INDUSTRY_COURSES];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hmb-edu-decks-"));

  console.log(`[EduDecks] Generating ${allCourses.length} illustrated 16:9 presentation PDFs...`);
  const manifest = {};

  try {
    // Process in batches of 4 for speed and clean memory footprint
    const concurrency = 4;
    for (let i = 0; i < allCourses.length; i += concurrency) {
      const batch = allCourses.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (course) => {
          const { html, slideDefs } = buildCourseSlideHtml(course);
          const pdfPath = path.join(OUT_DIR, `${course.slug}.pdf`);
          await renderHtmlToPdf(browserPath, html, pdfPath, tmpDir, course.slug);
          const bytes = fs.readFileSync(pdfPath);
          const sha256 = createHash("sha256").update(bytes).digest("hex");
          const extracted = await extractPdfText(new Uint8Array(bytes), { mergePages: false });
          const pagesText = Array.isArray(extracted.text)
            ? extracted.text
            : [String(extracted.text || "")];
          const totalPages = Math.max(slideDefs.length, Number(extracted.totalPages || pagesText.length));

          manifest[course.slug] = {
            slug: course.slug,
            assetUrl: `/edu-decks/${course.slug}.pdf`,
            sha256,
            pageCount: Math.min(totalPages, slideDefs.length),
            fileBytes: bytes.length,
            pages: slideDefs.map((def, idx) => ({
              pageNumber: idx + 1,
              title: def.title,
              summary: def.summary,
              bullets: def.bullets,
              fullPageText: String(pagesText[idx] || `${def.title}\n${def.summary}`).trim().slice(0, 3200),
            })),
          };
          console.log(
            `  ✓ ${course.slug}.pdf (${Math.round(bytes.length / 1024)} KB, ${pagesText.length} pages, selectable text=${pagesText.join("").length} chars)`,
          );
        }),
      );
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), "utf8");
  console.log(
    `[EduDecks] Done! Wrote ${Object.keys(manifest).length} decks to ${OUT_DIR} and manifest to ${MANIFEST_PATH}`,
  );
}

main().catch((err) => {
  console.error("[EduDecks] FAILED:", err);
  process.exit(1);
});
