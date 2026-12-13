import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const require = createRequire(resolve(root, "package.json"));
const mysql = require("mysql2/promise");

process.loadEnvFile(resolve(root, ".local/db-admin.env"));

const db = await mysql.createConnection({
  uri: process.env.LOCAL_DB_ADMIN_URL,
  multipleStatements: true,
});

async function ensureColumns(table, specs) {
  const names = specs.map((s) => s.name);
  const [rows] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = 'talentflow' AND TABLE_NAME = ? AND COLUMN_NAME IN (?)`,
    [table, names],
  );
  const have = new Set(rows.map((r) => r.COLUMN_NAME));
  for (const s of specs) {
    if (!have.has(s.name)) {
      await db.query(`ALTER TABLE \`${table}\` ADD COLUMN ${s.ddl}`);
      console.log(`Added ${table}.${s.name}`);
    }
  }
}

try {
  await db.query("USE talentflow");

  await ensureColumns("users", [
    {
      name: "verification_status",
      ddl: "verification_status ENUM('UNVERIFIED','EMAIL_VERIFIED','FULL_VERIFIED') NOT NULL DEFAULT 'UNVERIFIED' AFTER is_verified",
    },
    {
      name: "star_tier",
      ddl: "star_tier ENUM('NONE','GOLD','BLUE','GREEN') NOT NULL DEFAULT 'NONE' AFTER verification_status",
    },
    {
      name: "star_tier_mode",
      ddl: "star_tier_mode ENUM('AUTO','MANUAL') NOT NULL DEFAULT 'AUTO' AFTER star_tier",
    },
    {
      name: "can_create_company",
      ddl: "can_create_company TINYINT(1) NOT NULL DEFAULT 0 AFTER star_tier_mode",
    },
  ]);

  // Backfill users cleanly
  await db.query(
    "UPDATE users SET verification_status='FULL_VERIFIED' WHERE is_verified=1 AND verification_status='UNVERIFIED'",
  );
  await db.query(
    "UPDATE users SET star_tier='GOLD' WHERE verification_status='FULL_VERIFIED' AND star_tier='NONE' AND star_tier_mode='AUTO'",
  );
  await db.query(
    "UPDATE users SET can_create_company=1 WHERE role='ADMIN' OR id IN (SELECT DISTINCT user_id FROM company_members WHERE role='OWNER')",
  );

  await ensureColumns("companies", [
    {
      name: "org_type",
      ddl: "org_type ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE' AFTER industry",
    },
    {
      name: "approval_status",
      ddl: "approval_status ENUM('APPROVED','PENDING_APPROVAL','REJECTED') NOT NULL DEFAULT 'APPROVED' AFTER is_verified",
    },
    {
      name: "tax_code",
      ddl: "tax_code VARCHAR(40) NULL AFTER approval_status",
    },
    {
      name: "business_email",
      ddl: "business_email VARCHAR(160) NULL AFTER tax_code",
    },
    {
      name: "rejection_reason",
      ddl: "rejection_reason VARCHAR(400) NULL AFTER business_email",
    },
    {
      name: "approved_by",
      ddl: "approved_by CHAR(36) NULL AFTER rejection_reason",
    },
    {
      name: "approved_at",
      ddl: "approved_at DATETIME(3) NULL AFTER approved_by",
    },
  ]);

  await ensureColumns("company_members", [
    {
      name: "permissions",
      ddl: "permissions JSON NULL AFTER department",
    },
  ]);

  await ensureColumns("ad_campaigns", [
    {
      name: "delivery_mode",
      ddl: "delivery_mode ENUM('ALGO','MANUAL_HOT') NOT NULL DEFAULT 'ALGO' AFTER status",
    },
    {
      name: "manual_hot_score",
      ddl: "manual_hot_score INT NOT NULL DEFAULT 0 AFTER delivery_mode",
    },
    {
      name: "pinned_priority",
      ddl: "pinned_priority TINYINT(1) NOT NULL DEFAULT 0 AFTER manual_hot_score",
    },
    {
      name: "target_reach_users",
      ddl: "target_reach_users INT NULL AFTER pinned_priority",
    },
    {
      name: "start_at",
      ddl: "start_at DATETIME(3) NULL AFTER target_reach_users",
    },
    {
      name: "end_at",
      ddl: "end_at DATETIME(3) NULL AFTER start_at",
    },
    {
      name: "conversions_count",
      ddl: "conversions_count INT NOT NULL DEFAULT 0 AFTER clicks",
    },
    {
      name: "conversion_value_vnd",
      ddl: "conversion_value_vnd BIGINT NOT NULL DEFAULT 1500000 AFTER conversions_count",
    },
  ]);

  await ensureColumns("conversations", [
    { name: "title", ddl: "title VARCHAR(140) NULL AFTER type" },
    { name: "created_by", ddl: "created_by CHAR(36) NULL AFTER title" },
    {
      name: "last_message_at",
      ddl: "last_message_at DATETIME(3) NULL AFTER created_by",
    },
  ]);

  await db.query(
    `UPDATE conversations c
     SET c.last_message_at = (
       SELECT MAX(m.sent_at) FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
     )
     WHERE c.last_message_at IS NULL`,
  );

  await ensureColumns("conversation_participants", [
    {
      name: "folder",
      ddl: "folder ENUM('INBOX','REQUEST','ARCHIVED') NOT NULL DEFAULT 'INBOX' AFTER last_read_at",
    },
    {
      name: "is_pinned",
      ddl: "is_pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER folder",
    },
    {
      name: "is_muted",
      ddl: "is_muted TINYINT(1) NOT NULL DEFAULT 0 AFTER is_pinned",
    },
    {
      name: "participant_role",
      ddl: "participant_role ENUM('OWNER','ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER' AFTER is_muted",
    },
  ]);

  // Create new tables cleanly with utf8mb4_unicode_ci
  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
      setting_value JSON NOT NULL,
      updated_by CHAR(36) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS ad_campaign_daily_stats (
      id CHAR(36) NOT NULL PRIMARY KEY,
      campaign_id CHAR(36) NOT NULL,
      stat_date DATE NOT NULL,
      impressions INT NOT NULL DEFAULT 0,
      clicks INT NOT NULL DEFAULT 0,
      spend_vnd BIGINT NOT NULL DEFAULT 0,
      conversions INT NOT NULL DEFAULT 0,
      UNIQUE KEY uq_ad_daily_campaign_date (campaign_id, stat_date),
      KEY idx_ad_daily_date (stat_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS subscription_plans (
      code VARCHAR(40) NOT NULL PRIMARY KEY,
      audience ENUM('B2C','B2B') NOT NULL,
      name VARCHAR(100) NOT NULL,
      tagline VARCHAR(220) NULL,
      price_monthly_vnd BIGINT NOT NULL DEFAULT 0,
      price_yearly_vnd BIGINT NOT NULL DEFAULT 0,
      quotas JSON NOT NULL,
      features JSON NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_subscriptions (
      id CHAR(36) NOT NULL PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      plan_code VARCHAR(40) NOT NULL,
      billing_cycle ENUM('MONTHLY','YEARLY','LIFETIME') NOT NULL DEFAULT 'MONTHLY',
      status ENUM('ACTIVE','EXPIRED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
      started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      expires_at DATETIME(3) NULL,
      granted_by CHAR(36) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_user_subscription_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS billing_orders (
      id CHAR(36) NOT NULL PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      company_id CHAR(36) NULL,
      audience ENUM('B2C','B2B') NOT NULL,
      plan_code VARCHAR(40) NOT NULL,
      billing_cycle ENUM('MONTHLY','YEARLY') NOT NULL DEFAULT 'MONTHLY',
      amount_vnd BIGINT NOT NULL DEFAULT 0,
      payment_method ENUM('VIETQR','COMPANY_WALLET','ADMIN_GRANT') NOT NULL DEFAULT 'VIETQR',
      reference_code VARCHAR(64) NOT NULL,
      status ENUM('PENDING','PAID','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING',
      note VARCHAR(300) NULL,
      approved_by CHAR(36) NULL,
      paid_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_billing_order_ref (reference_code),
      KEY idx_billing_orders_user (user_id, created_at),
      KEY idx_billing_orders_status (status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_daily_usage (
      user_id CHAR(36) NOT NULL,
      usage_date DATE NOT NULL,
      feature VARCHAR(40) NOT NULL,
      used_count INT NOT NULL DEFAULT 0,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id, usage_date, feature),
      KEY idx_ai_usage_date_feature (usage_date, feature)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Seed default platform settings idempotently
  await db.query(
    `INSERT IGNORE INTO platform_settings (setting_key, setting_value) VALUES
     ('user_star_tier_config', ?),
     ('org_registration_policy', ?)`,
    [
      JSON.stringify({
        mode: "HYBRID",
        countMode: "DISTINCT_JOBS",
        blueCvThreshold: 5,
        blueInterviewThreshold: 1,
        greenCvThreshold: 20,
        greenInterviewThreshold: 2,
        autoUpgradeEnabled: true,
      }),
      JSON.stringify({
        requireAdminApproval: true,
        autoApproveFullVerified: false,
      }),
    ],
  );

  // Seed default subscription plans (B2C + B2B) idempotently
  const defaultPlans = [
    {
      code: "FREE",
      audience: "B2C",
      name: "Miễn phí",
      tagline: "Khởi đầu xây dựng CV, học kỹ năng và luyện phỏng vấn cơ bản",
      priceMonthlyVnd: 0,
      priceYearlyVnd: 0,
      sortOrder: 1,
      quotas: {
        mockEvalDaily: 3,
        voiceSttDaily: 2,
        voiceTtsDaily: 5,
        eduAiDaily: 10,
        studyDeckMonthly: 2,
        studyMaxSources: 2,
        cvEnhanceDaily: 5,
        companyQaDaily: 5,
      },
      features: [
        "3 lượt chấm phỏng vấn thử AI / ngày",
        "2 lượt luyện nói Gemini Voice / ngày",
        "10 lượt bôi đen hỏi AI Streaming trong Edu / ngày",
        "2 bộ Slide NotebookLM / tháng (tối đa 2 tệp/bộ)",
        "5 lượt nâng cấp bullet CV & hỏi đáp doanh nghiệp / ngày",
      ],
    },
    {
      code: "PRO_CAREER",
      audience: "B2C",
      name: "Pro Career",
      tagline: "Tăng tốc phỏng vấn & học tập chuyên sâu với GPT-5.6 Luna + Gemini Voice",
      priceMonthlyVnd: 99000,
      priceYearlyVnd: 890000,
      sortOrder: 2,
      quotas: {
        mockEvalDaily: 25,
        voiceSttDaily: 25,
        voiceTtsDaily: 60,
        eduAiDaily: 80,
        studyDeckMonthly: 15,
        studyMaxSources: 8,
        cvEnhanceDaily: 40,
        companyQaDaily: 30,
      },
      features: [
        "25 lượt chấm phỏng vấn thử AI & giọng nói Gemini / ngày",
        "80 lượt bôi đen hỏi AI Streaming trong Edu / ngày",
        "15 bộ Slide NotebookLM / tháng (tới 8 tệp PDF/PPTX/DOCX/OCR ảnh)",
        "40 lượt chuẩn hóa CV AI & 30 lượt hỏi đáp công ty / ngày",
        "Ưu tiên xét duyệt Xác minh đầy đủ trong 24 giờ",
      ],
    },
    {
      code: "ELITE_AI",
      audience: "B2C",
      name: "Elite AI+",
      tagline: "Không giới hạn trợ lý AI nghề nghiệp, luyện giọng nói & học tập toàn diện",
      priceMonthlyVnd: 249000,
      priceYearlyVnd: 2290000,
      sortOrder: 3,
      quotas: {
        mockEvalDaily: 9999,
        voiceSttDaily: 9999,
        voiceTtsDaily: 9999,
        eduAiDaily: 9999,
        studyDeckMonthly: 60,
        studyMaxSources: 8,
        cvEnhanceDaily: 9999,
        companyQaDaily: 9999,
      },
      features: [
        "Không giới hạn chấm phỏng vấn AI, giọng nói Gemini & hỏi đáp streaming",
        "60 bộ Slide NotebookLM đa nguồn / tháng + xuất PDF 16:9",
        "Không giới hạn tối ưu CV AI & hỏi đáp dữ liệu doanh nghiệp",
        "Ưu tiên cao nhất duyệt Xác minh danh tính & hỗ trợ riêng",
      ],
    },
    {
      code: "STARTER",
      audience: "B2B",
      name: "Starter Tổ chức",
      tagline: "Khởi tạo không gian tuyển dụng & đội ngũ cơ bản miễn phí",
      priceMonthlyVnd: 0,
      priceYearlyVnd: 0,
      sortOrder: 1,
      quotas: {
        maxActiveJobs: 3,
        maxMembers: 3,
        monthlyCvCredits: 10,
        monthlyHrKits: 3,
        maxInternalDocs: 3,
        maxCourses: 1,
        adCpcDiscountPct: 0,
      },
      features: [
        "Đăng đồng thời tối đa 3 tin tuyển dụng",
        "Tối đa 3 thành viên trong không gian tổ chức",
        "10 lượt sàng lọc CV AI & 3 bộ câu hỏi HR Kit / tháng",
        "3 tài liệu hội nhập nội bộ & 1 khóa LMS",
      ],
    },
    {
      code: "GROWTH",
      audience: "B2B",
      name: "Growth Doanh nghiệp",
      tagline: "Tuyển dụng tốc độ cao, phân quyền 10 phạm vi & phân tích ROI quảng cáo",
      priceMonthlyVnd: 1490000,
      priceYearlyVnd: 14900000,
      sortOrder: 2,
      quotas: {
        maxActiveJobs: 20,
        maxMembers: 15,
        monthlyCvCredits: 200,
        monthlyHrKits: 50,
        maxInternalDocs: 30,
        maxCourses: 10,
        adCpcDiscountPct: 5,
      },
      features: [
        "20 tin tuyển dụng mở đồng thời · 15 thành viên phân quyền chi tiết",
        "200 lượt sàng lọc CV AI & 50 bộ câu hỏi HR Kit / tháng",
        "30 tài liệu hội nhập 30–60–90 ngày & 10 khóa đào tạo LMS",
        "Ưu đãi 5% chi phí CPC quảng cáo & biểu đồ ROI đầy đủ",
      ],
    },
    {
      code: "ENTERPRISE",
      audience: "B2B",
      name: "Enterprise Toàn diện",
      tagline: "Giải pháp tuyển dụng, đào tạo hội nhập & thương hiệu tuyển dụng không giới hạn",
      priceMonthlyVnd: 4900000,
      priceYearlyVnd: 49000000,
      sortOrder: 3,
      quotas: {
        maxActiveJobs: 9999,
        maxMembers: 9999,
        monthlyCvCredits: 1000,
        monthlyHrKits: 9999,
        maxInternalDocs: 9999,
        maxCourses: 9999,
        adCpcDiscountPct: 10,
      },
      features: [
        "Không giới hạn tin tuyển dụng, thành viên & ma trận 10 quyền tổ chức",
        "1.000 lượt sàng lọc CV AI / tháng + không giới hạn HR Kit & Onboarding AI",
        "Ưu đãi 10% chi phí CPC quảng cáo & ưu tiên hỗ trợ ghim chiến dịch",
        "Huy hiệu Đối tác Tổ chức Chính thức & ưu tiên kiểm duyệt",
      ],
    },
  ];

  for (const p of defaultPlans) {
    await db.query(
      `INSERT IGNORE INTO subscription_plans
       (code, audience, name, tagline, price_monthly_vnd, price_yearly_vnd, quotas, features, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        p.code,
        p.audience,
        p.name,
        p.tagline,
        p.priceMonthlyVnd,
        p.priceYearlyVnd,
        JSON.stringify(p.quotas),
        JSON.stringify(p.features),
        p.sortOrder,
      ],
    );
  }

  // Ensure index for fast message text search
  const [msgIdx] = await db.query(
    `SHOW INDEX FROM messages WHERE Key_name = 'idx_messages_conv_sent'`,
  );
  if (!msgIdx.length) {
    await db.query(
      "CREATE INDEX idx_messages_conv_sent ON messages (conversation_id, sent_at)",
    );
    console.log("Created idx_messages_conv_sent");
  }

  console.log("Migration 014_platform_v3_upgrades completed cleanly!");
} finally {
  await db.end();
}
