import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

process.loadEnvFile(new URL("../../.local/db-admin.env", import.meta.url));
const uri = process.env.LOCAL_DB_ADMIN_URL;
if (!uri || !["127.0.0.1", "localhost"].includes(new URL(uri).hostname)) {
  throw new Error("This migration runs only against the local database");
}

function slugifyHandle(raw) {
  const cleaned = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._]+|[._]+$/g, "");
  return cleaned.length >= 3 ? cleaned.slice(0, 26) : "member";
}

async function hasColumn(db, table, column) {
  const [[row]] = await db.query(
    "SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?",
    [table, column],
  );
  return Number(row.count) > 0;
}

async function ensureColumn(db, table, column, definition) {
  if (!(await hasColumn(db, table, column))) {
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Added column ${table}.${column}`);
  }
}

const db = await mysql.createConnection(uri);
try {
  await db.query("USE talentflow");

  const sql = (
    await readFile(
      new URL("../../database/009_life_ecosystem_v2.sql", import.meta.url),
      "utf8",
    )
  ).replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");

  for (const statement of sql.split(/;\s*\r?\n/).filter((part) => part.trim())) {
    await db.query(statement);
  }

  await ensureColumn(
    db,
    "posts",
    "audience_list_id",
    "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL",
  );
  await ensureColumn(db, "posts", "is_sponsored", "TINYINT(1) NOT NULL DEFAULT 0");
  await ensureColumn(
    db,
    "posts",
    "ad_campaign_id",
    "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL",
  );
  await ensureColumn(db, "companies", "is_verified", "TINYINT(1) NOT NULL DEFAULT 0");
  await ensureColumn(db, "company_members", "department", "VARCHAR(120) NULL");
  await ensureColumn(
    db,
    "company_members",
    "joined_at",
    "DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)",
  );
  await ensureColumn(
    db,
    "applications",
    "assigned_hr_id",
    "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL",
  );
  await ensureColumn(db, "applications", "first_contacted_at", "DATETIME(3) NULL");
  await ensureColumn(
    db,
    "applications",
    "interview_scheduled_at",
    "DATETIME(3) NULL",
  );
  await ensureColumn(db, "applications", "sla_due_at", "DATETIME(3) NULL");
  await ensureColumn(db, "applications", "rejection_reason", "VARCHAR(120) NULL");

  // Backfill SLA due date (48h after applied_at) for existing applications
  await db.query(
    "UPDATE applications SET sla_due_at = DATE_ADD(applied_at, INTERVAL 48 HOUR) WHERE sla_due_at IS NULL",
  );

  // Backfill unique Instagram-style @handle (username + public_slug) for existing users
  const [users] = await db.query(
    "SELECT u.id, u.email, u.username, p.full_name, p.public_slug FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id ORDER BY u.created_at ASC",
  );
  const taken = new Set();
  for (const u of users) {
    if (u.username && /^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/.test(u.username)) {
      taken.add(u.username);
    }
  }
  for (const u of users) {
    let handle = u.username ? slugifyHandle(u.username) : "";
    if (!handle || !/^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/.test(handle)) {
      const base = slugifyHandle(u.full_name || String(u.email).split("@")[0]);
      handle = base;
      let suffix = 1;
      while (
        taken.has(handle) ||
        ["admin", "explore", "jobs", "feed", "network", "settings", "workspace", "api"].includes(handle)
      ) {
        suffix += 1;
        handle = `${base.slice(0, 24)}.${suffix}`;
      }
    }
    taken.add(handle);
    if (u.username !== handle) {
      await db.query("UPDATE users SET username = ? WHERE id = ?", [handle, u.id]);
    }
    if (u.public_slug !== handle) {
      // Ensure no collision on public_slug before updating
      await db.query(
        "UPDATE user_profiles SET public_slug = NULL WHERE public_slug = ? AND user_id <> ?",
        [handle, u.id],
      );
      await db.query("UPDATE user_profiles SET public_slug = ? WHERE user_id = ?", [
        handle,
        u.id,
      ]);
    }
  }

  // Seed Career Edu Skill-Gap Courses (if not present)
  const seedCourses = [
    {
      slug: "typescript-nextjs-architecture",
      title: "Kiến trúc TypeScript & Next.js Hiệu năng cao",
      category: "SKILL_GAP",
      skillName: "TypeScript",
      durationMinutes: 45,
      level: "INTERMEDIATE",
      summary:
        "Nắm vững Server Components, tối ưu Core Web Vitals, bảo mật CSRF/Session và thiết kế hợp đồng dữ liệu chuẩn doanh nghiệp.",
      modules: [
        {
          id: "m1",
          title: "1. Type-safe Contracts & Schema Validation",
          content:
            "Chia sẻ kiểu dữ liệu giữa Frontend và Backend qua package dùng chung để loại bỏ lỗi lệch API khi triển khai.",
        },
        {
          id: "m2",
          title: "2. Rendering, Streaming & SEO chuẩn mạng xã hội",
          content:
            "Kết hợp SSR Metadata, JSON-LD Structured Data và Client Islands để vừa tải trang tức thì vừa tối ưu máy tìm kiếm.",
        },
        {
          id: "m3",
          title: "3. Bảo mật Xác thực & Phòng chống XSS/CSRF",
          content:
            "Thiết kế Double-Submit CSRF Token, HttpOnly Cookie cho Web song song Bearer Token lưu trong SecureStore trên Mobile.",
        },
      ],
      quiz: [
        {
          question: "Lợi ích lớn nhất của việc tách package contracts dùng chung trong monorepo là gì?",
          options: [
            "Đảm bảo đồng bộ kiểu dữ liệu và kiểm tra hợp lệ đầu vào giữa Web, Mobile và API",
            "Tự động thay thế hoàn toàn cơ sở dữ liệu quan hệ",
            "Bỏ qua bước kiểm tra quyền truy cập ở phía server",
          ],
          answerIndex: 0,
        },
        {
          question: "Để máy đọc CV tự động (ATS) trích xuất được nội dung PDF, tệp xuất ra cần đảm bảo yếu tố nào?",
          options: [
            "Chuyển toàn bộ trang thành một ảnh chụp JPEG duy nhất",
            "Giữ nguyên lớp văn bản thật (Selectable Text Layer) theo thứ tự đọc chuẩn",
            "Mã hóa mật khẩu tệp PDF trước khi nộp",
          ],
          answerIndex: 1,
        },
      ],
    },
    {
      slug: "golang-microservices-production",
      title: "Thiết kế Microservices Thực chiến với Golang & Redis",
      category: "SKILL_GAP",
      skillName: "Go",
      durationMinutes: 50,
      level: "ADVANCED",
      summary:
        "Xây dựng dịch vụ chịu tải cao, quản lý goroutine an toàn, caching đa tầng với Redis và chống nghẽn cơ sở dữ liệu.",
      modules: [
        {
          id: "m1",
          title: "1. Concurrency Patterns & Context Cancellation",
          content:
            "Kiểm soát vòng đời request với context.WithTimeout, worker pool giới hạn đồng thời và tránh rò rỉ goroutine.",
        },
        {
          id: "m2",
          title: "2. Redis Cache-Aside & Chống Cache Stampede",
          content:
            "Áp dụng Singleflight kết hợp TTL có jitter ngẫu nhiên để bảo vệ MariaDB/PostgreSQL khi lưu lượng tăng đột biến.",
        },
      ],
      quiz: [
        {
          question: "Kỹ thuật nào giúp ngăn hàng nghìn request cùng lúc đập thẳng xuống DB khi một khóa cache vừa hết hạn?",
          options: [
            "Xóa toàn bộ chỉ mục B-Tree trong DB",
            "Singleflight / Request Coalescing kết hợp TTL Jitter",
            "Tăng kích thước JSON trả về gấp 10 lần",
          ],
          answerIndex: 1,
        },
      ],
    },
    {
      slug: "docker-kubernetes-cloud-native",
      title: "Docker, Kubernetes & CI/CD Chuẩn Tuyển dụng Cloud",
      category: "SKILL_GAP",
      skillName: "Docker",
      durationMinutes: 40,
      level: "INTERMEDIATE",
      summary:
        "Đóng gói ứng dụng đa tầng (Multi-stage Dockerfile), cấu hình readiness/liveness probe và triển khai không gián đoạn.",
      modules: [
        {
          id: "m1",
          title: "1. Tối ưu Multi-stage Dockerfile nhỏ gọn & an toàn",
          content:
            "Tách bước build và runtime, chạy tiến trình bằng non-root user và tận dụng layer cache để giảm 70% thời gian CI.",
        },
        {
          id: "m2",
          title: "2. Health Checks & Zero-Downtime Rolling Update",
          content:
            "Phân biệt /health (liveness) và /health/ready (kiểm tra kết nối DB sẵn sàng) trước khi điều phối lưu lượng.",
        },
      ],
      quiz: [
        {
          question: "Endpoint /health/ready khác gì với /health liveness cơ bản?",
          options: [
            "Kiểm tra ứng dụng đã kết nối sẵn sàng tới các phụ thuộc cốt lõi như Database trước khi nhận tải",
            "Dùng để xóa toàn bộ dữ liệu tạm của người dùng",
            "Chỉ hoạt động trên trình duyệt di động",
          ],
          answerIndex: 0,
        },
      ],
    },
    {
      slug: "system-design-interview-mastery",
      title: "System Design & Phỏng vấn Kỹ thuật theo Chuẩn BigTech",
      category: "CAREER_PREP",
      skillName: "System Design",
      durationMinutes: 60,
      level: "INTERMEDIATE",
      summary:
        "Phương pháp trình bày thiết kế hệ thống rõ ràng trong 45 phút phỏng vấn và viết thành tựu CV theo công thức định lượng XYZ.",
      modules: [
        {
          id: "m1",
          title: "1. Khung 4 bước giải bài toán System Design",
          content:
            "Làm rõ yêu cầu chức năng & phi chức năng -> Ước lượng quy mô -> Thiết kế API & Schema -> Xử lý điểm nghẽn mở rộng.",
        },
        {
          id: "m2",
          title: "2. Trả lời phỏng vấn hành vi theo mô hình STAR & XYZ",
          content:
            "Trình bày rõ bối cảnh, trách nhiệm cá nhân, quyết định kỹ thuật và con số đo lường kết quả thực tế.",
        },
      ],
      quiz: [
        {
          question: "Bước đầu tiên cần làm ngay khi nhận đề bài System Design trong buổi phỏng vấn là gì?",
          options: [
            "Vẽ ngay 20 microservices càng phức tạp càng tốt",
            "Làm rõ phạm vi bài toán, quy mô người dùng, tỷ lệ đọc/ghi và yêu cầu độ trễ",
            "Viết mã CSS cho trang đăng nhập",
          ],
          answerIndex: 1,
        },
      ],
    },
  ];

  for (const c of seedCourses) {
    await db.query(
      `INSERT INTO learning_courses (id, company_id, title, slug, category, skill_name, duration_minutes, level, summary, modules, quiz, is_public)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE title = VALUES(title), summary = VALUES(summary), modules = VALUES(modules), quiz = VALUES(quiz)`,
      [
        randomUUID(),
        c.title,
        c.slug,
        c.category,
        c.skillName,
        c.durationMinutes,
        c.level,
        c.summary,
        JSON.stringify(c.modules),
        JSON.stringify(c.quiz),
      ],
    );
  }

  // Synthesize initial Company Knowledge Chunks from existing companies + active jobs
  const [companies] = await db.query("SELECT * FROM companies");
  for (const comp of companies) {
    const [jobs] = await db.query(
      "SELECT title, location, job_type, level, is_remote, min_salary, max_salary, salary_currency, required_skills, description FROM jobs WHERE company_id = ? AND status = 'ACTIVE'",
      [comp.id],
    );
    const overviewText = [
      `Tên doanh nghiệp: ${comp.name}.`,
      comp.industry ? `Lĩnh vực hoạt động: ${comp.industry}.` : "",
      comp.size_range ? `Quy mô nhân sự: ${comp.size_range}.` : "",
      comp.founded_year ? `Năm thành lập: ${comp.founded_year}.` : "",
      comp.address ? `Địa chỉ văn phòng: ${comp.address}.` : "",
      comp.website ? `Website chính thức: ${comp.website}.` : "",
      comp.description ? `Giới thiệu chi tiết: ${comp.description}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const chunks = [
      {
        topic: "OVERVIEW",
        title: `Tổng quan & Văn hóa tại ${comp.name}`,
        content: overviewText,
        sourceUrl: comp.website || `/company/${comp.id}`,
      },
    ];

    if (jobs.length > 0) {
      const skillFreq = new Map();
      const salaries = [];
      const locations = new Set();
      let remoteCount = 0;
      for (const j of jobs) {
        if (j.location) locations.add(j.location);
        if (j.is_remote) remoteCount += 1;
        if (j.min_salary || j.max_salary) {
          salaries.push(
            `${j.title}: ${j.min_salary || "?"} - ${j.max_salary || "?"} ${j.salary_currency || "VND"}`,
          );
        }
        let skills = j.required_skills;
        if (typeof skills === "string") {
          try {
            skills = JSON.parse(skills);
          } catch {
            skills = [];
          }
        }
        if (Array.isArray(skills)) {
          for (const s of skills) {
            skillFreq.set(s, (skillFreq.get(s) || 0) + 1);
          }
        }
      }
      const topSkills = [...skillFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k, count]) => `${k} (${count} vị trí)`)
        .join(", ");

      chunks.push({
        topic: "TECH_STACK",
        title: `Công nghệ sử dụng & Nhu cầu Tuyển dụng tại ${comp.name}`,
        content: `Hiện tại ${comp.name} đang mở tuyển ${jobs.length} vị trí trên HMB Life (${jobs
          .slice(0, 6)
          .map((j) => j.title)
          .join(", ")}). Công nghệ và kỹ năng trọng tâm được tìm kiếm nhiều nhất gồm: ${
          topSkills || "Đa dạng kỹ năng chuyên môn"
        }. Địa điểm làm việc: ${[...locations].join(", ") || comp.address || "Linh hoạt"} (${
          remoteCount > 0
            ? `Có ${remoteCount} vị trí hỗ trợ làm việc từ xa / Hybrid`
            : "Làm việc trực tiếp tại văn phòng"
        }).`,
        sourceUrl: `/company/${comp.id}`,
      });

      if (salaries.length > 0) {
        chunks.push({
          topic: "SALARY_BENEFITS",
          title: `Khung lương công bố & Đãi ngộ tại ${comp.name}`,
          content: `Thống kê khung lương từ các tin tuyển dụng chính thức của ${comp.name}: ${salaries
            .slice(0, 5)
            .join("; ")}. Ứng viên được đánh giá hồ sơ minh bạch và theo dõi trạng thái trực tiếp qua hệ thống HMB Life.`,
          sourceUrl: `/company/${comp.id}`,
        });
      }
    }

    for (const ch of chunks) {
      const hash = createHash("sha256").update(ch.content).digest("hex");
      await db.query(
        `INSERT INTO company_knowledge_chunks (id, company_id, topic, title, content, source_url, content_hash, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE title = VALUES(title), source_url = VALUES(source_url)`,
        [randomUUID(), comp.id, ch.topic, ch.title, ch.content, ch.sourceUrl, hash],
      );
    }

    // Ensure every company has a wallet initialized
    await db.query(
      "INSERT IGNORE INTO company_wallets (company_id, balance_vnd, plan_tier, cv_credits) VALUES (?, 500000, 'GROWTH', 20)",
      [comp.id],
    );
  }

  console.log(
    `Applied HMB Life Ecosystem v2 migration: ${users.length} user handles synced, ${companies.length} companies indexed.`,
  );
} finally {
  await db.end();
}
