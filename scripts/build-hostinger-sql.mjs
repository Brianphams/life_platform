#!/usr/bin/env node
/**
 * HMB Life — Hostinger phpMyAdmin 1-Click SQL Bundle & Logo Library Generator
 *
 * Generates MariaDB 10.4–11.x & MySQL 8.0–8.4 dual-compatible SQL files in:
 *   database/hostinger/
 *     - 01_life_schema_complete.sql       (All 85 tables, all columns from 001..016 + 9 .mjs upgrades, utf8mb4_unicode_ci)
 *     - 02_life_core_seed.sql             (Plans, settings, skills, 20 Edu courses, 120 interview Qs, Logo Library, Super Admin)
 *     - 03_life_demo_ecosystem.sql        (10 users, 7 companies + RAG chunks, 22 jobs, 12 posts, 42 CVs, 5 ads + ROI, chats)
 *     - 00_life_all_in_one.sql            (01 + 02 clean Production 1-click phpMyAdmin import)
 *     - 00_life_all_in_one_with_demo.sql  (01 + 02 + 03 complete Showcase 1-click phpMyAdmin import)
 *     - *.sql.gz                          (Gzip-compressed versions accepted natively by phpMyAdmin)
 *
 * Also generates the curated SVG Logo Library in apps/web/public/images/logos/.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "database", "hostinger");
const DIST_DIR = path.join(ROOT, "dist-hostinger");
const LOGOS_DIR = path.join(ROOT, "apps", "web", "public", "images", "logos");
const DEMO_IMG_DIR = path.join(ROOT, "apps", "web", "public", "images", "demo");

const require = createRequire(path.join(ROOT, "package.json"));

function detUuid(key) {
  const h = crypto
    .createHash("sha256")
    .update(`hmb-life-hostinger-v1:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function demoUuid(key) {
  const h = crypto
    .createHash("sha256")
    .update(`hmb-life-demo-v5:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function iqUuid(key) {
  const h = crypto.createHash("sha256").update(key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sqlVal(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  const str = typeof v === "string" ? v : JSON.stringify(v);
  return (
    "'" +
    str
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\0/g, "")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n") +
    "'"
  );
}

function sqlDateOffset(daysAgo = 0, hoursOffset = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000 - hoursOffset * 3600000);
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function isoDateOnly(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return d.toISOString().slice(0, 10);
}

function makeIndustryLogoSvg(monogram, c1, c2, shape = "orbit") {
  const deco =
    shape === "hex"
      ? `<polygon points="100,18 172,58 172,142 100,182 28,142 28,58" fill="none" stroke="#ffffff" stroke-opacity="0.24" stroke-width="4"/>`
      : shape === "grid"
        ? `<rect x="24" y="24" width="152" height="152" rx="28" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3.5"/><line x1="24" y1="100" x2="176" y2="100" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2"/>`
        : `<circle cx="158" cy="42" r="44" fill="#ffffff" opacity="0.14"/><circle cx="40" cy="166" r="34" fill="#ffffff" opacity="0.10"/><rect x="20" y="20" width="160" height="160" rx="28" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="200" height="200" rx="38" fill="url(#g)"/>
  ${deco}
  <text x="100" y="121" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="64" font-weight="800" fill="#ffffff" letter-spacing="-2">${monogram}</text>
</svg>`;
}

const CURATED_INDUSTRY_LOGOS = [
  { file: "logo-tech-saas.svg", slug: "preset-logo-tech-saas", name: "Công nghệ & SaaS", category: "Công nghệ", mono: "TS", c1: "#0f766e", c2: "#0d9488", shape: "orbit", tags: ["tech", "saas", "it"] },
  { file: "logo-fintech-bank.svg", slug: "preset-logo-fintech", name: "Tài chính & Fintech", category: "Tài chính", mono: "FT", c1: "#1d4ed8", c2: "#0284c7", shape: "grid", tags: ["fintech", "banking", "finance"] },
  { file: "logo-ai-labs.svg", slug: "preset-logo-ai-labs", name: "Trí tuệ Nhân tạo & Dữ liệu", category: "AI & Data", mono: "AI", c1: "#6d28d9", c2: "#4f46e5", shape: "hex", tags: ["ai", "ml", "data"] },
  { file: "logo-healthcare.svg", slug: "preset-logo-healthcare", name: "Y tế số & Dược phẩm", category: "Y tế", mono: "MD", c1: "#059669", c2: "#10b981", shape: "orbit", tags: ["health", "medtech", "pharma"] },
  { file: "logo-ecommerce.svg", slug: "preset-logo-ecommerce", name: "Thương mại Điện tử & Bán lẻ", category: "Bán lẻ", mono: "EC", c1: "#ea580c", c2: "#f59e0b", shape: "grid", tags: ["retail", "ecommerce"] },
  { file: "logo-edtech.svg", slug: "preset-logo-edtech", name: "Giáo dục & Học viện", category: "Giáo dục", mono: "ED", c1: "#0369a1", c2: "#0f766e", shape: "orbit", tags: ["education", "school", "lms"] },
  { file: "logo-logistics.svg", slug: "preset-logo-logistics", name: "Logistics & Chuỗi cung ứng", category: "Logistics", mono: "LG", c1: "#15803d", c2: "#065f46", shape: "hex", tags: ["logistics", "supply-chain"] },
  { file: "logo-creative-media.svg", slug: "preset-logo-media", name: "Truyền thông & Sáng tạo", category: "Marketing", mono: "CM", c1: "#be185d", c2: "#db2777", shape: "orbit", tags: ["media", "agency", "design"] },
  { file: "logo-hr-talent.svg", slug: "preset-logo-hr", name: "Nhân sự & Tuyển dụng", category: "Nhân sự", mono: "HR", c1: "#0e7490", c2: "#0284c7", shape: "grid", tags: ["hr", "headhunt", "agency"] },
  { file: "logo-manufacturing.svg", slug: "preset-logo-manufacturing", name: "Sản xuất & Công nghiệp", category: "Sản xuất", mono: "MF", c1: "#334155", c2: "#0f172a", shape: "hex", tags: ["industry", "manufacturing"] },
  { file: "logo-legal-corp.svg", slug: "preset-logo-legal", name: "Pháp chế & Tư vấn Doanh nghiệp", category: "Pháp chế", mono: "LC", c1: "#78350f", c2: "#b45309", shape: "grid", tags: ["legal", "consulting"] },
  { file: "logo-green-energy.svg", slug: "preset-logo-green-energy", name: "Năng lượng Xanh & ESG", category: "ESG", mono: "GE", c1: "#047857", c2: "#16a34a", shape: "orbit", tags: ["esg", "energy", "green"] },
];

function ensureCuratedLogoFiles() {
  fs.mkdirSync(LOGOS_DIR, { recursive: true });
  for (const item of CURATED_INDUSTRY_LOGOS) {
    fs.writeFileSync(
      path.join(LOGOS_DIR, item.file),
      makeIndustryLogoSvg(item.mono, item.c1, item.c2, item.shape),
      "utf8",
    );
  }
}

/**
 * Generates clean, unified, MariaDB 10.4+ & MySQL 8.0+ compatible DDL for all 85 tables.
 * Merges 001..016 SQL migrations + all columns previously only added via scripts/migrations/*.mjs.
 */
function buildCompleteSchemaSql() {
  const parts = [];
  parts.push(`-- ============================================================================
-- HMB LIFE — COMPLETE SCHEMA (85 Tables)
-- Compatible with Hostinger MariaDB 10.4–11.x (phpMyAdmin) & MySQL 8.0–8.4
-- Charset: utf8mb4 / Collation: utf8mb4_unicode_ci
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';
`);

  // Read base 001_domain.sql and inject all evolved columns directly into CREATE TABLE statements
  // so there are ZERO fragile ALTER TABLE statements!
  let sql001 = fs
    .readFileSync(path.join(ROOT, "database", "001_domain.sql"), "utf8")
    .replace(/\r\n/g, "\n")
    .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci")
    .replace(/DEFAULT \('(\[\])'\)/g, "DEFAULT ('[]')");

  // Split 001 into tables and FK section
  const fkStartIdx = sql001.indexOf("ALTER TABLE `user_follows`");
  let tables001 = fkStartIdx >= 0 ? sql001.slice(0, fkStartIdx) : sql001;
  const fks001 = fkStartIdx >= 0 ? sql001.slice(fkStartIdx) : "";

  // Inject evolved columns into users (from 008, 013, 014, 017)
  tables001 = tables001.replace(
    "`role` VARCHAR(32) NOT NULL,\n  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,",
    `\`role\` VARCHAR(32) NOT NULL,
  \`admin_permissions\` JSON NULL,
  \`role_label\` VARCHAR(80) NULL,
  \`is_root_admin\` TINYINT(1) NOT NULL DEFAULT 0,
  \`is_verified\` TINYINT(1) NOT NULL DEFAULT 0,
  \`verification_status\` ENUM('UNVERIFIED','EMAIL_VERIFIED','FULL_VERIFIED') NOT NULL DEFAULT 'UNVERIFIED',
  \`star_tier\` ENUM('NONE','GOLD','BLUE','GREEN') NOT NULL DEFAULT 'NONE',
  \`star_tier_mode\` ENUM('AUTO','MANUAL') NOT NULL DEFAULT 'AUTO',
  \`can_create_company\` TINYINT(1) NOT NULL DEFAULT 0,
  \`false_report_strikes\` INT NOT NULL DEFAULT 0,
  \`report_muted_until\` DATETIME(3) NULL,`,
  );
  tables001 = tables001.replace(
    "`deleted_at` DATETIME(3) NULL,\n  UNIQUE KEY `users_email_uq`",
    `\`deleted_at\` DATETIME(3) NULL,
  \`suspended_at\` DATETIME(3) NULL,
  UNIQUE KEY \`users_email_uq\``,
  );
  tables001 = tables001.replace(
    "KEY `users_deleted_at_idx` (`deleted_at`)",
    "KEY `users_deleted_at_idx` (`deleted_at`),\n  KEY `users_suspended_at_idx` (`suspended_at`)",
  );

  // Inject evolved columns into companies (from 009 upgrade, 014, 017)
  tables001 = tables001.replace(
    "`description` TEXT NULL,\n  UNIQUE KEY `companies_slug_uq`",
    `\`description\` TEXT NULL,
  \`owner_name\` VARCHAR(160) NULL,
  \`director_name\` VARCHAR(160) NULL,
  \`contact_phone\` VARCHAR(40) NULL,
  \`domain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`subdomain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`is_verified\` TINYINT(1) NOT NULL DEFAULT 0,
  \`org_type\` ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE',
  \`approval_status\` ENUM('APPROVED','PENDING_APPROVAL','REJECTED') NOT NULL DEFAULT 'APPROVED',
  \`verification_tier\` ENUM('INSTANT','TRUSTED_RECRUITER','DOMAIN_VERIFIED','BUSINESS_VERIFIED') NOT NULL DEFAULT 'INSTANT',
  \`verified_domain\` VARCHAR(160) NULL,
  \`domain_otp_hash\` CHAR(64) NULL,
  \`domain_otp_email\` VARCHAR(160) NULL,
  \`domain_otp_expires_at\` DATETIME(3) NULL,
  \`domain_otp_attempts\` INT NOT NULL DEFAULT 0,
  \`max_active_jobs\` INT NOT NULL DEFAULT 2,
  \`ai_test_privilege_blocked\` TINYINT(1) NOT NULL DEFAULT 0,
  \`tax_code\` VARCHAR(40) NULL,
  \`business_email\` VARCHAR(160) NULL,
  \`rejection_reason\` VARCHAR(400) NULL,
  \`approved_by\` CHAR(36) NULL,
  \`approved_at\` DATETIME(3) NULL,
  UNIQUE KEY \`companies_slug_uq\``,
  );

  // Inject evolved columns into jobs (from 017 & 018)
  tables001 = tables001.replace(
    "`category` TEXT NULL,\n  `is_remote`",
    `\`category\` TEXT NULL,
  \`domain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`subdomain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`is_remote\``,
  );
  tables001 = tables001.replace(
    "`is_remote` TINYINT(1) NOT NULL DEFAULT 0,",
    `\`is_remote\` TINYINT(1) NOT NULL DEFAULT 0,
  \`is_urgent\` TINYINT(1) NOT NULL DEFAULT 0,`,
  );
  tables001 = tables001.replace(
    "`required_skills` JSON NOT NULL,",
    `\`required_skills\` JSON NOT NULL,
  \`media_urls\` JSON NULL,`,
  );
  tables001 = tables001.replace(
    "`status` VARCHAR(32) NOT NULL DEFAULT 'DRAFT',\n  `slug`",
    `\`status\` VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  \`authenticity_score\` INT NOT NULL DEFAULT 50,
  \`soft_warning_note\` VARCHAR(320) NULL,
  \`scam_confirmed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`slug\``,
  );
  // Inject evolved columns into ai_screening_results (from 018 HR AI Screening V5)
  tables001 = tables001.replace(
    "`processing_time_ms` INT NOT NULL,",
    `\`processing_time_ms\` INT NOT NULL,
  \`interview_questions\` JSON NULL,
  \`recommendation\` VARCHAR(32) NULL,
  \`prompt_injection_flag\` TINYINT(1) NOT NULL DEFAULT 0,
  \`input_hash\` CHAR(64) NULL,`,
  );

  // Inject evolved columns into company_members (from 009 upgrade, 014)
  tables001 = tables001.replace(
    "`role` VARCHAR(32) NOT NULL,\n  PRIMARY KEY (`company_id`,`user_id`),",
    `\`role\` VARCHAR(32) NOT NULL,
  \`department\` VARCHAR(120) NULL,
  \`permissions\` JSON NULL,
  \`joined_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (\`company_id\`,\`user_id\`),`,
  );

  // Inject evolved columns into applications (from 009 upgrade, 017 — cv_file_id nullable!)
  tables001 = tables001.replace(
    "`cv_file_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,",
    `\`cv_file_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`application_mode\` ENUM('CV_ONLY','INFO_ONLY','CV_AND_INFO') NOT NULL DEFAULT 'CV_AND_INFO',`,
  );
  tables001 = tables001.replace(
    "`applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n  PRIMARY KEY (`id`),",
    `\`applied_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`candidate_snapshot\` JSON NULL,
  \`assigned_hr_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`first_contacted_at\` DATETIME(3) NULL,
  \`interview_scheduled_at\` DATETIME(3) NULL,
  \`sla_due_at\` DATETIME(3) NULL,
  \`rejection_reason\` VARCHAR(120) NULL,
  \`cv_access_revoked\` TINYINT(1) NOT NULL DEFAULT 0,
  \`job_scam_notice\` VARCHAR(320) NULL,
  PRIMARY KEY (\`id\`),`,
  );

  // Inject evolved columns into posts (from 009 upgrade)
  tables001 = tables001.replace(
    "`visibility` VARCHAR(32) NOT NULL DEFAULT 'PUBLIC',\n  `like_count`",
    `\`visibility\` VARCHAR(32) NOT NULL DEFAULT 'PUBLIC',
  \`audience_list_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`is_sponsored\` TINYINT(1) NOT NULL DEFAULT 0,
  \`ad_campaign_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`like_count\``,
  );

  // Inject evolved columns into conversations (from 014)
  tables001 = tables001.replace(
    "`type` VARCHAR(32) NOT NULL DEFAULT 'DIRECT',\n  PRIMARY KEY (`id`),",
    `\`type\` VARCHAR(32) NOT NULL DEFAULT 'DIRECT',
  \`title\` VARCHAR(140) NULL,
  \`created_by\` CHAR(36) NULL,
  \`last_message_at\` DATETIME(3) NULL,
  PRIMARY KEY (\`id\`),`,
  );

  // Inject evolved columns into conversation_participants (from 014)
  tables001 = tables001.replace(
    "`last_read_at` DATETIME(3) NULL,\n  PRIMARY KEY (`conversation_id`,`user_id`),",
    `\`last_read_at\` DATETIME(3) NULL,
  \`folder\` ENUM('INBOX','REQUEST','ARCHIVED') NOT NULL DEFAULT 'INBOX',
  \`is_pinned\` TINYINT(1) NOT NULL DEFAULT 0,
  \`is_muted\` TINYINT(1) NOT NULL DEFAULT 0,
  \`participant_role\` ENUM('OWNER','ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER',
  PRIMARY KEY (\`conversation_id\`,\`user_id\`),`,
  );

  // Inject evolved columns into moderation_reports (from 011 upgrade)
  tables001 = tables001.replace(
    "`details` TEXT NULL,\n  `status` VARCHAR(255) NOT NULL DEFAULT 'PENDING',\n  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),",
    `\`details\` TEXT NULL,
  \`status\` VARCHAR(255) NOT NULL DEFAULT 'PENDING',
  \`category\` VARCHAR(40) NOT NULL DEFAULT 'OTHER',
  \`severity\` VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
  \`source\` VARCHAR(24) NOT NULL DEFAULT 'USER',
  \`reporter_weight\` DECIMAL(4,2) NOT NULL DEFAULT 1.00,
  \`reporter_ip_hash\` CHAR(64) NULL,
  \`auto_hidden\` TINYINT(1) NOT NULL DEFAULT 0,
  \`resolved_by\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`resolved_at\` DATETIME(3) NULL,
  \`resolution_action\` VARCHAR(32) NULL,
  \`resolution_note\` TEXT NULL,
  \`ai_triage\` JSON NULL,
  \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`,
  );
  tables001 = tables001.replace(
    "KEY `moderation_reports_target_idx` (`target_type`,`target_id`)",
    `KEY \`moderation_reports_target_idx\` (\`target_type\`,\`target_id\`),
  KEY \`mod_reports_severity_status_idx\` (\`status\`,\`severity\`,\`created_at\`),
  KEY \`mod_reports_reporter_target_idx\` (\`reporter_id\`,\`target_type\`,\`target_id\`,\`status\`)`,
  );

  // Note: For MariaDB 10.2–11 & MySQL 8 compatibility on JSON columns without expression default pitfalls:
  // MariaDB accepts JSON DEFAULT '[]' AND MySQL 8 accepts JSON DEFAULT ('[]'); making `skills` NULL-safe or TEXT/JSON compatible:
  // In both MariaDB 10.4+ and MySQL 8.0.13+, `skills JSON NULL` or `skills JSON NOT NULL` works universally without expression syntax conflicts!
  // Let's check: projects.skills and external_jobs.skills are always written by code or defaulted in Database.write(),
  // so using `JSON NULL` avoids any MariaDB 10.2/MySQL 8.0.12 expression default edge cases while remaining 100% compatible with schema.json!
  tables001 = tables001.replace(/`skills` JSON NOT NULL DEFAULT \('(\[\])'\)/g, "`skills` JSON NULL");

  parts.push(tables001.trim());

  // 002_runtime.sql + 004 columns merged cleanly into auth_sessions + CREATE TABLE IF NOT EXISTS
  parts.push(`
-- Runtime, Sessions, Identity Tokens, Files & Appearance Tables
CREATE TABLE IF NOT EXISTS \`auth_sessions\` (
  \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`refresh_hash\` CHAR(64) NOT NULL,
  \`expires_at\` DATETIME(3) NOT NULL,
  \`revoked_at\` DATETIME(3) NULL,
  \`access_hash\` CHAR(64) NULL,
  \`access_expires_at\` DATETIME(3) NULL,
  KEY \`auth_sessions_user_idx\` (\`user_id\`),
  CONSTRAINT \`auth_sessions_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`task_queue\` (
  \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`kind\` VARCHAR(32) NOT NULL,
  \`payload\` JSON NOT NULL,
  \`status\` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  \`attempts\` INT NOT NULL DEFAULT 0,
  \`available_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`locked_at\` DATETIME(3) NULL,
  \`last_error\` TEXT NULL,
  \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY \`task_identity\` (\`kind\`, \`id\`),
  KEY \`claim_tasks\` (\`status\`, \`available_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`user_presence\` (
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`last_seen_at\` DATETIME(3) NOT NULL,
  CONSTRAINT \`user_presence_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`conversation_typing\` (
  \`conversation_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`expires_at\` DATETIME(3) NOT NULL,
  PRIMARY KEY (\`conversation_id\`, \`user_id\`),
  CONSTRAINT \`conversation_typing_participant_fk\` FOREIGN KEY (\`conversation_id\`, \`user_id\`) REFERENCES \`conversation_participants\`(\`conversation_id\`, \`user_id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`stored_files\` (
  \`storage_key\` VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`owner_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`original_name\` VARCHAR(255) NOT NULL,
  \`mime_type\` VARCHAR(150) NOT NULL,
  \`size_bytes\` BIGINT NOT NULL,
  \`sha256\` CHAR(64) NOT NULL,
  \`visibility\` VARCHAR(16) NOT NULL DEFAULT 'PRIVATE',
  KEY \`stored_files_owner_idx\` (\`owner_id\`),
  CONSTRAINT \`stored_files_owner_fk\` FOREIGN KEY (\`owner_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`stored_file_contents\` (
  \`storage_key\` VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`content\` LONGBLOB NOT NULL,
  CONSTRAINT \`stored_file_contents_file_fk\` FOREIGN KEY (\`storage_key\`) REFERENCES \`stored_files\`(\`storage_key\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`verification_tokens\` (
  \`token_hash\` CHAR(64) NOT NULL PRIMARY KEY,
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`expires_at\` DATETIME(3) NOT NULL,
  KEY \`verification_tokens_user_idx\` (\`user_id\`),
  CONSTRAINT \`verification_tokens_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`auth_rate_limits\` (
  \`bucket\` CHAR(64) NOT NULL PRIMARY KEY,
  \`window_started\` DATETIME(3) NOT NULL,
  \`requests\` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`identity_tokens\` (
  \`token_hash\` CHAR(64) NOT NULL PRIMARY KEY,
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`purpose\` VARCHAR(16) NOT NULL,
  \`expires_at\` DATETIME(3) NOT NULL,
  \`consumed_at\` DATETIME(3) NULL,
  KEY \`identity_tokens_user_idx\` (\`user_id\`),
  CONSTRAINT \`identity_tokens_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`mail_outbox\` (
  \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`recipient\` VARCHAR(320) NOT NULL,
  \`template\` VARCHAR(32) NOT NULL,
  \`payload\` JSON NOT NULL,
  \`status\` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  \`attempts\` INT NOT NULL DEFAULT 0,
  \`available_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY \`pending_mail\` (\`status\`, \`available_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`career_goals\` (
  \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`title\` VARCHAR(300) NOT NULL,
  \`target_role\` VARCHAR(160) NOT NULL,
  \`target_salary\` VARCHAR(120) NULL,
  \`target_company\` VARCHAR(160) NULL,
  \`deadline\` DATE NULL,
  \`status\` VARCHAR(16) NOT NULL DEFAULT 'IN_PROGRESS',
  \`progress\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  \`milestones\` JSON NOT NULL,
  \`skill_gaps\` JSON NOT NULL,
  \`ai_advice\` JSON NOT NULL,
  \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY \`career_goals_user_updated\` (\`user_id\`, \`updated_at\`),
  CONSTRAINT \`career_goals_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`user_appearance\` (
  \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`palette\` VARCHAR(16) NOT NULL DEFAULT 'forest',
  \`mode\` VARCHAR(16) NOT NULL DEFAULT 'system'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`admin_audit_log\` (
  \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  \`actor_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`action\` VARCHAR(64) NOT NULL,
  \`target_type\` VARCHAR(32) NOT NULL,
  \`target_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  \`before_json\` JSON NULL,
  \`after_json\` JSON NULL,
  \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY \`admin_audit_created_idx\` (\`created_at\`),
  KEY \`admin_audit_actor_idx\` (\`actor_id\`),
  CONSTRAINT \`admin_audit_actor_fk\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`);

  // 009_life_ecosystem_v2.sql with evolved columns injected into learning_courses, ad_campaigns, company_knowledge_chunks
  let sql009 = fs
    .readFileSync(path.join(ROOT, "database", "009_life_ecosystem_v2.sql"), "utf8")
    .replace(/\r\n/g, "\n")
    .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");

  sql009 = sql009.replace(
    "`balance_vnd` BIGINT NOT NULL DEFAULT 0,",
    "`balance_vnd` BIGINT NOT NULL DEFAULT 0,\n  `frozen_vnd` BIGINT NOT NULL DEFAULT 0,",
  );
  sql009 = sql009.replace(
    "`modules` JSON NOT NULL,\n  `quiz` JSON NOT NULL,",
    "`modules` JSON NOT NULL,\n  `slides` JSON NULL,\n  `knowledge_tree` JSON NULL,\n  `quiz` JSON NOT NULL,",
  );
  sql009 = sql009.replace(
    "`status` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',",
    `\`status\` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  \`delivery_mode\` ENUM('ALGO','MANUAL_HOT') NOT NULL DEFAULT 'ALGO',
  \`manual_hot_score\` INT NOT NULL DEFAULT 0,
  \`pinned_priority\` TINYINT(1) NOT NULL DEFAULT 0,
  \`target_reach_users\` INT NULL,
  \`start_at\` DATETIME(3) NULL,
  \`end_at\` DATETIME(3) NULL,`,
  );
  sql009 = sql009.replace(
    "`clicks` INT NOT NULL DEFAULT 0,\n  `created_at`",
    `\`clicks\` INT NOT NULL DEFAULT 0,
  \`conversions_count\` INT NOT NULL DEFAULT 0,
  \`conversion_value_vnd\` BIGINT NOT NULL DEFAULT 1500000,
  \`created_at\``,
  );
  sql009 = sql009.replace(
    "`verified` TINYINT(1) NOT NULL DEFAULT 1,\n  `crawled_at`",
    `\`verified\` TINYINT(1) NOT NULL DEFAULT 1,
  \`visibility\` VARCHAR(16) NOT NULL DEFAULT 'PUBLIC',
  \`trust_tier\` VARCHAR(32) NOT NULL DEFAULT 'OFFICIAL',
  \`status\` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  \`expires_at\` DATETIME(3) NULL,
  \`embedding_json\` JSON NULL,
  \`crawled_at\``,
  );
  sql009 = sql009.replace(
    "KEY `company_knowledge_company_topic_idx` (`company_id`, `topic`)",
    `KEY \`company_knowledge_company_topic_idx\` (\`company_id\`, \`topic\`),
  KEY \`ckc_company_vis_status_idx\` (\`company_id\`, \`visibility\`, \`status\`, \`topic\`)`,
  );
  parts.push(sql009.trim());

  // 010 (with 017 columns baked into interview_questions & interview_sessions), 011, 012
  let sql010 = fs
    .readFileSync(path.join(ROOT, "database", "010_interview_rag_edu.sql"), "utf8")
    .replace(/\r\n/g, "\n")
    .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");
  sql010 = sql010.replace(
    "`industry` VARCHAR(64) NOT NULL,\n  `role_group`",
    `\`industry\` VARCHAR(64) NOT NULL,
  \`domain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`subdomain_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`test_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`source_type\` ENUM('ADMIN_OFFICIAL','COMPANY_CUSTOM') NOT NULL DEFAULT 'ADMIN_OFFICIAL',
  \`company_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`moderation_status\` ENUM('APPROVED','PENDING_REVIEW','REJECTED','FLAGGED_REVIEW','QUARANTINED') NOT NULL DEFAULT 'APPROVED',
  \`version\` INT NOT NULL DEFAULT 1,
  \`report_count\` INT NOT NULL DEFAULT 0,
  \`guardrail_hits\` INT NOT NULL DEFAULT 0,
  \`created_by\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`role_group\``,
  );
  sql010 = sql010.replace(
    "`level` VARCHAR(24) NOT NULL DEFAULT 'MID',\n  `status`",
    `\`level\` VARCHAR(24) NOT NULL DEFAULT 'MID',
  \`session_mode\` ENUM('PRACTICE','TEST_MODE') NOT NULL DEFAULT 'PRACTICE',
  \`test_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`expires_at\` DATETIME(3) NULL,
  \`status\``,
  );
  sql010 = sql010.replace(
    "`diagnosed_gaps` JSON NOT NULL,\n  `created_at`",
    `\`diagnosed_gaps\` JSON NOT NULL,
  \`guardrail_flags\` JSON NULL,
  \`revoked_at\` DATETIME(3) NULL,
  \`created_at\``,
  );
  // Inject 020 MCQ columns into interview_questions & interview_turns
  sql010 = sql010.replace(
    "`question_type` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',\n  `question_text` TEXT NOT NULL,\n  `intent`",
    `\`question_type\` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',
  \`question_format\` VARCHAR(24) NOT NULL DEFAULT 'ESSAY',
  \`question_text\` TEXT NOT NULL,
  \`intent\``,
  );
  sql010 = sql010.replace(
    "`rubric` JSON NOT NULL,\n  `common_pitfalls`",
    `\`rubric\` JSON NOT NULL,
  \`mcq_options\` JSON NULL,
  \`mcq_correct_options\` JSON NULL,
  \`mcq_explanation\` TEXT NULL,
  \`common_pitfalls\``,
  );
  sql010 = sql010.replace(
    "`question_type` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',\n  `question_text` TEXT NOT NULL,\n  `why_asked`",
    `\`question_type\` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',
  \`question_format\` VARCHAR(24) NOT NULL DEFAULT 'ESSAY',
  \`question_text\` TEXT NOT NULL,
  \`why_asked\``,
  );
  sql010 = sql010.replace(
    "`rubric` JSON NULL,\n  `skill_tag`",
    `\`rubric\` JSON NULL,
  \`mcq_options\` JSON NULL,
  \`mcq_correct_options\` JSON NULL,
  \`mcq_explanation\` TEXT NULL,
  \`skill_tag\``,
  );
  sql010 = sql010.replace(
    "`user_answer` TEXT NULL,\n  `score`",
    `\`user_answer\` TEXT NULL,
  \`selected_options\` JSON NULL,
  \`score\``,
  );
  parts.push(sql010.trim());

  for (const fname of [
    "011_moderation_smart_filter.sql",
    "012_edu_notebook_studio.sql",
  ]) {
    parts.push(
      fs
        .readFileSync(path.join(ROOT, "database", fname), "utf8")
        .replace(/\r\n/g, "\n")
        .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci")
        .trim(),
    );
  }

  // 013 user_study_highlights only (users columns already baked into CREATE TABLE users)
  const sql013 = fs
    .readFileSync(path.join(ROOT, "database", "013_rbac_and_edu_highlights.sql"), "utf8")
    .replace(/\r\n/g, "\n");
  const idx013 = sql013.indexOf("CREATE TABLE IF NOT EXISTS user_study_highlights");
  parts.push(sql013.slice(idx013).trim());

  // 014 CREATE TABLE blocks only (ALTER columns already baked into tables above)
  const sql014 = fs
    .readFileSync(path.join(ROOT, "database", "014_platform_v3_upgrades.sql"), "utf8")
    .replace(/\r\n/g, "\n");
  const idx014 = sql014.indexOf("CREATE TABLE IF NOT EXISTS platform_settings");
  parts.push(sql014.slice(idx014).trim());

  // 015, 016 & 017 new tables (CREATE TABLE blocks only; ALTERs already baked above)
  for (const fname of [
    "015_ai_cache_slide_embeddings.sql",
    "016_platform_assets.sql",
  ]) {
    parts.push(
      fs
        .readFileSync(path.join(ROOT, "database", fname), "utf8")
        .replace(/\r\n/g, "\n")
        .replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci")
        .trim(),
    );
  }

  let sql017 = fs
    .readFileSync(
      path.join(ROOT, "database", "017_platform_v4_hr_taxonomy_ai_governance.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  sql017 = sql017.replace(
    "`level` VARCHAR(24) NOT NULL DEFAULT 'MID',\n  `duration_minutes`",
    "`level` VARCHAR(24) NOT NULL DEFAULT 'MID',\n  `test_format` VARCHAR(20) NOT NULL DEFAULT 'ESSAY',\n  `duration_minutes`",
  );
  const newTableBlocks017 = sql017.match(
    /CREATE TABLE IF NOT EXISTS[\s\S]*?ENGINE=InnoDB[^;]*;/g,
  );
  if (newTableBlocks017?.length) {
    parts.push(newTableBlocks017.join("\n\n"));
  }

  const sql019 = fs
    .readFileSync(
      path.join(ROOT, "database", "019_interactive_companion_and_traffic.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const newTableBlocks019 = sql019.match(
    /CREATE TABLE IF NOT EXISTS[\s\S]*?ENGINE=InnoDB[^;]*;/g,
  );
  if (newTableBlocks019?.length) {
    parts.push(newTableBlocks019.join("\n\n"));
  }

  const sql021 = fs
    .readFileSync(
      path.join(ROOT, "database", "021_user_ai_bonus_credits.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const newTableBlocks021 = sql021.match(
    /CREATE TABLE IF NOT EXISTS[\s\S]*?ENGINE=InnoDB[^;]*;/g,
  );
  if (newTableBlocks021?.length) {
    parts.push(newTableBlocks021.join("\n\n"));
  }

  const sql022 = fs
    .readFileSync(
      path.join(ROOT, "database", "022_real_auth_otp_and_google.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const newTableBlocks022 = sql022.match(
    /CREATE TABLE IF NOT EXISTS[\s\S]*?ENGINE=InnoDB[^;]*;/g,
  );
  if (newTableBlocks022?.length) {
    parts.push(newTableBlocks022.join("\n\n"));
  }

  const sql024 = fs
    .readFileSync(
      path.join(ROOT, "database", "024_platform_error_debug_board.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const newTableBlocks024 = sql024.match(
    /CREATE TABLE IF NOT EXISTS[\s\S]*?ENGINE=InnoDB[^;]*;/g,
  );
  if (newTableBlocks024?.length) {
    parts.push(newTableBlocks024.join("\n\n"));
  }

  // Foreign keys from 001 (idempotent fresh-install constraints)
  parts.push(`
-- Foreign Key Constraints
${fks001.trim()}

SET FOREIGN_KEY_CHECKS = 1;
`);

  return parts.join("\n\n") + "\n";
}

function verifySchemaCompleteness(schemaSql) {
  const schemaJson = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, "apps", "api", "src", "domain", "schema.json"),
      "utf8",
    ),
  );
  const errors = [];
  if (schemaSql.includes("utf8mb4_0900_ai_ci")) {
    errors.push("Contains MariaDB-incompatible utf8mb4_0900_ai_ci collation");
  }
  if (/ADD COLUMN IF NOT EXISTS/i.test(schemaSql)) {
    errors.push("Contains MySQL-8-incompatible ADD COLUMN IF NOT EXISTS");
  }
  for (const [table, meta] of Object.entries(schemaJson)) {
    const tableRe = new RegExp(
      `CREATE TABLE IF NOT EXISTS\\s+\`?${table}\`?\\s*\\(([\\s\\S]*?)\\)\\s*ENGINE=`,
      "i",
    );
    const match = schemaSql.match(tableRe);
    if (!match) {
      errors.push(`Missing table: ${table}`);
      continue;
    }
    const body = match[1];
    for (const field of Object.values(meta.fields)) {
      const colRe = new RegExp(`\`?${field.column}\`?\\s+`, "i");
      if (!colRe.test(body)) {
        errors.push(`Missing column: ${table}.${field.column}`);
      }
    }
  }
  if (errors.length > 0) {
    throw new Error(
      `SQL Schema verification failed:\n - ${errors.join("\n - ")}`,
    );
  }
}

async function computeBcryptHash(plainPassword) {
  try {
    const bcrypt = require("bcryptjs");
    return await bcrypt.hash(plainPassword, 12);
  } catch {
    // Fallback valid bcrypt cost-10 placeholder only if node_modules not yet installed
    return "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
  }
}

async function buildCoreSeedSql(options) {
  const { MULTI_INDUSTRY_COURSES } = await import(
    pathToFileURL(
      path.join(ROOT, "scripts/seed/seed-data/edu-courses-multi.mjs"),
    ).href
  );
  const { QUESTIONS_PART_1 } = await import(
    pathToFileURL(
      path.join(ROOT, "scripts/seed/seed-data/questions-part1.mjs"),
    ).href
  );
  const { QUESTIONS_PART_2 } = await import(
    pathToFileURL(
      path.join(ROOT, "scripts/seed/seed-data/questions-part2.mjs"),
    ).href
  );

  const lines = [];
  lines.push(`-- ============================================================================
-- HMB LIFE — CORE PRODUCTION SEED (Idempotent)
-- Includes: Super Admin, Platform Settings, 6 B2C/B2B Plans, Skills Catalog,
--           20 Career Edu Courses, 120 Multi-Industry Interview Questions,
--           and the Complete Curated Logo & Brand Asset Library.
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;
`);

  // 1. Initial Super Admin Account (random strong password generated per build)
  const adminId = detUuid("superadmin:life.admin");
  const adminEmail = options.adminEmail;
  const adminHash = await computeBcryptHash(options.adminPassword);
  lines.push(`-- 1. Super Admin Account (Change password immediately after first login)
INSERT INTO \`users\` (\`id\`, \`email\`, \`username\`, \`password_hash\`, \`role\`, \`role_label\`, \`is_verified\`, \`verification_status\`, \`star_tier\`, \`star_tier_mode\`, \`can_create_company\`, \`created_at\`)
VALUES (${sqlVal(adminId)}, ${sqlVal(adminEmail)}, 'life.admin', ${sqlVal(adminHash)}, 'ADMIN', 'Quản trị Hệ thống', 1, 'FULL_VERIFIED', 'GREEN', 'MANUAL', 1, ${sqlVal(sqlDateOffset(60))})
ON DUPLICATE KEY UPDATE \`role\`='ADMIN', \`is_verified\`=1, \`verification_status\`='FULL_VERIFIED', \`can_create_company\`=1;

INSERT INTO \`user_profiles\` (\`user_id\`, \`full_name\`, \`headline\`, \`about\`, \`avatar_url\`, \`cover_url\`, \`location\`, \`public_slug\`, \`profile_completeness\`)
VALUES (${sqlVal(adminId)}, 'HMB Life Admin', 'Quản trị nền tảng HMB Life', 'Tài khoản quản trị tối cao của hệ sinh thái sự nghiệp, tuyển dụng và đào tạo HMB Life.', '/images/demo/avatar-khoi.svg', '/images/demo/cover-emerald.svg', 'Việt Nam', 'life.admin', 100)
ON DUPLICATE KEY UPDATE \`full_name\`=VALUES(\`full_name\`);

INSERT IGNORE INTO \`privacy_settings\` (\`user_id\`, \`profile_visibility\`, \`allow_messages\`, \`show_connections\`)
VALUES (${sqlVal(adminId)}, 'PUBLIC', 'EVERYONE', 1);
`);

  // 2. Default Platform Settings (Star Tiers, Org Policy, Brand Identity, VietQR)
  const settings = [
    [
      "user_star_tier_config",
      {
        mode: "HYBRID",
        countMode: "DISTINCT_JOBS",
        blueCvThreshold: 5,
        blueInterviewThreshold: 1,
        greenCvThreshold: 20,
        greenInterviewThreshold: 2,
        autoUpgradeEnabled: true,
      },
    ],
    [
      "org_registration_policy",
      {
        requireAdminApproval: true,
        autoApproveFullVerified: false,
      },
    ],
    [
      "brand_identity_config",
      {
        brandName: "HMB Life",
        tagline: "Cơ hội phù hợp, bước tiến của bạn",
        logoLightUrl: "/images/hmb-life-logo.png",
        logoDarkUrl: "/images/hmb-life-logo-dark.png",
        defaultPalette: "forest",
      },
    ],
    [
      "vietqr_bank_config",
      {
        bankName: "MB Bank (Ngân hàng Quân đội)",
        accountName: "CONG TY TNHH CONG NGHE HMB LIFE",
        accountNumber: "CAP-NHAT-TRONG-ADMIN",
        noteHint: "Giữ đúng mã đơn hàng khi chuyển khoản để hệ thống kích hoạt nhanh",
      },
    ],
  ];
  lines.push(`-- 2. Default Platform Settings`);
  for (const [key, val] of settings) {
    lines.push(
      `INSERT IGNORE INTO \`platform_settings\` (\`setting_key\`, \`setting_value\`, \`updated_by\`) VALUES (${sqlVal(key)}, ${sqlVal(val)}, ${sqlVal(adminId)});`,
    );
  }
  lines.push("");

  // 3. Default Subscription Plans (6 plans: B2C + B2B)
  const plans = [
    {
      code: "FREE",
      audience: "B2C",
      name: "Miễn phí",
      tagline: "Khởi đầu xây dựng CV, học kỹ năng và luyện phỏng vấn cơ bản",
      m: 0,
      y: 0,
      sort: 1,
      quotas: { mockEvalDaily: 3, voiceSttDaily: 2, voiceTtsDaily: 5, eduAiDaily: 10, studyDeckMonthly: 2, studyMaxSources: 2, cvEnhanceDaily: 5, companyQaDaily: 5 },
      features: ["3 lượt chấm phỏng vấn thử AI / ngày", "2 lượt luyện nói Gemini Voice / ngày", "10 lượt bôi đen hỏi AI Streaming trong Edu / ngày", "2 bộ Slide NotebookLM / tháng (tối đa 2 tệp/bộ)", "5 lượt nâng cấp bullet CV & hỏi đáp doanh nghiệp / ngày"],
    },
    {
      code: "PRO_CAREER",
      audience: "B2C",
      name: "Pro Career",
      tagline: "Tăng tốc phỏng vấn & học tập chuyên sâu với GPT-5.6 Luna + Gemini Voice",
      m: 99000,
      y: 890000,
      sort: 2,
      quotas: { mockEvalDaily: 25, voiceSttDaily: 25, voiceTtsDaily: 60, eduAiDaily: 80, studyDeckMonthly: 15, studyMaxSources: 8, cvEnhanceDaily: 40, companyQaDaily: 30 },
      features: ["25 lượt chấm phỏng vấn thử AI & giọng nói Gemini / ngày", "80 lượt bôi đen hỏi AI Streaming trong Edu / ngày", "15 bộ Slide NotebookLM / tháng (tới 8 tệp PDF/PPTX/DOCX/OCR ảnh)", "40 lượt chuẩn hóa CV AI & 30 lượt hỏi đáp công ty / ngày", "Ưu tiên xét duyệt Xác minh đầy đủ trong 24 giờ"],
    },
    {
      code: "ELITE_AI",
      audience: "B2C",
      name: "Elite AI+",
      tagline: "Không giới hạn trợ lý AI nghề nghiệp, luyện giọng nói & học tập toàn diện",
      m: 249000,
      y: 2290000,
      sort: 3,
      quotas: { mockEvalDaily: 9999, voiceSttDaily: 9999, voiceTtsDaily: 9999, eduAiDaily: 9999, studyDeckMonthly: 60, studyMaxSources: 8, cvEnhanceDaily: 9999, companyQaDaily: 9999 },
      features: ["Không giới hạn chấm phỏng vấn AI, giọng nói Gemini & hỏi đáp streaming", "60 bộ Slide NotebookLM đa nguồn / tháng + xuất PDF 16:9", "Không giới hạn tối ưu CV AI & hỏi đáp dữ liệu doanh nghiệp", "Ưu tiên cao nhất duyệt Xác minh danh tính & hỗ trợ riêng"],
    },
    {
      code: "STARTER",
      audience: "B2B",
      name: "Starter Tổ chức",
      tagline: "Khởi tạo không gian tuyển dụng & đội ngũ cơ bản miễn phí",
      m: 0,
      y: 0,
      sort: 1,
      quotas: { maxActiveJobs: 3, maxMembers: 3, monthlyCvCredits: 10, monthlyHrKits: 3, maxInternalDocs: 3, maxCourses: 1, adCpcDiscountPct: 0 },
      features: ["Đăng đồng thời tối đa 3 tin tuyển dụng", "Tối đa 3 thành viên trong không gian tổ chức", "10 lượt sàng lọc CV AI & 3 bộ câu hỏi HR Kit / tháng", "3 tài liệu hội nhập nội bộ & 1 khóa LMS"],
    },
    {
      code: "GROWTH",
      audience: "B2B",
      name: "Growth Doanh nghiệp",
      tagline: "Tuyển dụng tốc độ cao, phân quyền 10 phạm vi & phân tích ROI quảng cáo",
      m: 1490000,
      y: 14900000,
      sort: 2,
      quotas: { maxActiveJobs: 20, maxMembers: 15, monthlyCvCredits: 200, monthlyHrKits: 50, maxInternalDocs: 30, maxCourses: 10, adCpcDiscountPct: 5 },
      features: ["20 tin tuyển dụng mở đồng thời · 15 thành viên phân quyền chi tiết", "200 lượt sàng lọc CV AI & 50 bộ câu hỏi HR Kit / tháng", "30 tài liệu hội nhập 30–60–90 ngày & 10 khóa đào tạo LMS", "Ưu đãi 5% chi phí CPC quảng cáo & biểu đồ ROI đầy đủ"],
    },
    {
      code: "ENTERPRISE",
      audience: "B2B",
      name: "Enterprise Toàn diện",
      tagline: "Giải pháp tuyển dụng, đào tạo hội nhập & thương hiệu tuyển dụng không giới hạn",
      m: 4900000,
      y: 49000000,
      sort: 3,
      quotas: { maxActiveJobs: 9999, maxMembers: 9999, monthlyCvCredits: 1000, monthlyHrKits: 9999, maxInternalDocs: 9999, maxCourses: 9999, adCpcDiscountPct: 10 },
      features: ["Không giới hạn tin tuyển dụng, thành viên & ma trận 10 quyền tổ chức", "1.000 lượt sàng lọc CV AI / tháng + không giới hạn HR Kit & Onboarding AI", "Ưu đãi 10% chi phí CPC quảng cáo & ưu tiên hỗ trợ ghim chiến dịch", "Huy hiệu Đối tác Tổ chức Chính thức & ưu tiên kiểm duyệt"],
    },
  ];
  lines.push(`-- 3. Default B2C & B2B Subscription Plans`);
  for (const p of plans) {
    lines.push(
      `INSERT INTO \`subscription_plans\` (\`code\`, \`audience\`, \`name\`, \`tagline\`, \`price_monthly_vnd\`, \`price_yearly_vnd\`, \`quotas\`, \`features\`, \`sort_order\`, \`is_active\`) VALUES (${sqlVal(p.code)}, ${sqlVal(p.audience)}, ${sqlVal(p.name)}, ${sqlVal(p.tagline)}, ${p.m}, ${p.y}, ${sqlVal(p.quotas)}, ${sqlVal(p.features)}, ${p.sort}, 1) ON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`tagline\`=VALUES(\`tagline\`);`,
    );
  }
  lines.push("");

  // 4. Core Skills Catalog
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
  lines.push(`-- 4. Core Skills Catalog`);
  for (const [name, category] of SKILL_NAMES) {
    lines.push(
      `INSERT IGNORE INTO \`skills\` (\`id\`, \`name\`, \`category\`) VALUES (${sqlVal(demoUuid(`skill:${name}`))}, ${sqlVal(name)}, ${sqlVal(category)});`,
    );
  }
  lines.push("");

  // 5. Career Edu Courses (4 Tech Foundation + 16 Multi-Industry = 20 courses)
  const TECH_FOUNDATION_COURSES = [
    {
      slug: "typescript-nextjs-architecture",
      title: "Kiến trúc TypeScript & Next.js Hiệu năng cao",
      category: "SKILL_GAP",
      skillName: "TypeScript",
      durationMinutes: 45,
      level: "INTERMEDIATE",
      summary: "Nắm vững Server Components, tối ưu Core Web Vitals, bảo mật CSRF/Session và thiết kế hợp đồng dữ liệu chuẩn doanh nghiệp.",
      modules: [
        { id: "m1", title: "1. Type-safe Contracts & Schema Validation", content: "Chia sẻ kiểu dữ liệu giữa Frontend và Backend qua package dùng chung để loại bỏ lỗi lệch API khi triển khai." },
        { id: "m2", title: "2. Rendering, Streaming & SEO chuẩn mạng xã hội", content: "Kết hợp SSR Metadata, JSON-LD Structured Data và Client Islands để vừa tải trang tức thì vừa tối ưu máy tìm kiếm." },
        { id: "m3", title: "3. Bảo mật Xác thực & Phòng chống XSS/CSRF", content: "Thiết kế Double-Submit CSRF Token, HttpOnly Cookie cho Web song song Bearer Token lưu trong SecureStore trên Mobile." },
      ],
      quiz: [
        { question: "Lợi ích lớn nhất của việc tách package contracts dùng chung trong monorepo là gì?", options: ["Đảm bảo đồng bộ kiểu dữ liệu và kiểm tra hợp lệ đầu vào giữa Web, Mobile và API", "Tự động thay thế hoàn toàn cơ sở dữ liệu quan hệ", "Bỏ qua bước kiểm tra quyền truy cập ở phía server"], answerIndex: 0 },
        { question: "Để máy đọc CV tự động (ATS) trích xuất được nội dung PDF, tệp xuất ra cần đảm bảo yếu tố nào?", options: ["Chuyển toàn bộ trang thành một ảnh chụp JPEG duy nhất", "Giữ nguyên lớp văn bản thật (Selectable Text Layer) theo thứ tự đọc chuẩn", "Mã hóa mật khẩu tệp PDF trước khi nộp"], answerIndex: 1 },
      ],
    },
    {
      slug: "golang-microservices-production",
      title: "Thiết kế Microservices Thực chiến với Golang & Redis",
      category: "SKILL_GAP",
      skillName: "Go",
      durationMinutes: 50,
      level: "ADVANCED",
      summary: "Xây dựng dịch vụ chịu tải cao, quản lý goroutine an toàn, caching đa tầng với Redis và chống nghẽn cơ sở dữ liệu.",
      modules: [
        { id: "m1", title: "1. Concurrency Patterns & Context Cancellation", content: "Kiểm soát vòng đời request với context.WithTimeout, worker pool giới hạn đồng thời và tránh rò rỉ goroutine." },
        { id: "m2", title: "2. Redis Cache-Aside & Chống Cache Stampede", content: "Áp dụng Singleflight kết hợp TTL có jitter ngẫu nhiên để bảo vệ MariaDB/PostgreSQL khi lưu lượng tăng đột biến." },
      ],
      quiz: [
        { question: "Kỹ thuật nào giúp ngăn hàng nghìn request cùng lúc đập thẳng xuống DB khi một khóa cache vừa hết hạn?", options: ["Xóa toàn bộ chỉ mục B-Tree trong DB", "Singleflight / Request Coalescing kết hợp TTL Jitter", "Tăng kích thước JSON trả về gấp 10 lần"], answerIndex: 1 },
      ],
    },
    {
      slug: "docker-kubernetes-cloud-native",
      title: "Docker, Kubernetes & CI/CD Chuẩn Tuyển dụng Cloud",
      category: "SKILL_GAP",
      skillName: "Docker",
      durationMinutes: 40,
      level: "INTERMEDIATE",
      summary: "Đóng gói ứng dụng đa tầng (Multi-stage Dockerfile), cấu hình readiness/liveness probe và triển khai không gián đoạn.",
      modules: [
        { id: "m1", title: "1. Tối ưu Multi-stage Dockerfile nhỏ gọn & an toàn", content: "Tách bước build và runtime, chạy tiến trình bằng non-root user và tận dụng layer cache để giảm 70% thời gian CI." },
        { id: "m2", title: "2. Health Checks & Zero-Downtime Rolling Update", content: "Phân biệt /health (liveness) và /health/ready (kiểm tra kết nối DB sẵn sàng) trước khi điều phối lưu lượng." },
      ],
      quiz: [
        { question: "Endpoint /health/ready khác gì với /health liveness cơ bản?", options: ["Kiểm tra ứng dụng đã kết nối sẵn sàng tới các phụ thuộc cốt lõi như Database trước khi nhận tải", "Dùng để xóa toàn bộ dữ liệu tạm của người dùng", "Chỉ hoạt động trên trình duyệt di động"], answerIndex: 0 },
      ],
    },
    {
      slug: "system-design-interview-mastery",
      title: "System Design & Phỏng vấn Kỹ thuật theo Chuẩn BigTech",
      category: "CAREER_PREP",
      skillName: "System Design",
      durationMinutes: 60,
      level: "INTERMEDIATE",
      summary: "Phương pháp trình bày thiết kế hệ thống rõ ràng trong 45 phút phỏng vấn và viết thành tựu CV theo công thức định lượng XYZ.",
      modules: [
        { id: "m1", title: "1. Khung 4 bước giải bài toán System Design", content: "Làm rõ yêu cầu chức năng & phi chức năng -> Ước lượng quy mô -> Thiết kế API & Schema -> Xử lý điểm nghẽn mở rộng." },
        { id: "m2", title: "2. Trả lời phỏng vấn hành vi theo mô hình STAR & XYZ", content: "Trình bày rõ bối cảnh, trách nhiệm cá nhân, quyết định kỹ thuật và con số đo lường kết quả thực tế." },
      ],
      quiz: [
        { question: "Bước đầu tiên cần làm ngay khi nhận đề bài System Design trong buổi phỏng vấn là gì?", options: ["Vẽ ngay 20 microservices càng phức tạp càng tốt", "Làm rõ phạm vi bài toán, quy mô người dùng, tỷ lệ đọc/ghi và yêu cầu độ trễ", "Viết mã CSS cho trang đăng nhập"], answerIndex: 1 },
      ],
    },
  ];

  const allCourses = [...TECH_FOUNDATION_COURSES, ...MULTI_INDUSTRY_COURSES];
  const courseIdBySlug = new Map();
  lines.push(`-- 5. Career Edu Courses (${allCourses.length} Public Multi-Industry Courses)`);
  for (const c of allCourses) {
    const id = iqUuid(`course:${c.slug}`);
    courseIdBySlug.set(c.slug, id);
    lines.push(
      `INSERT INTO \`learning_courses\` (\`id\`, \`company_id\`, \`title\`, \`slug\`, \`category\`, \`skill_name\`, \`duration_minutes\`, \`level\`, \`summary\`, \`modules\`, \`quiz\`, \`is_public\`) VALUES (${sqlVal(id)}, NULL, ${sqlVal(c.title)}, ${sqlVal(c.slug)}, ${sqlVal(c.category)}, ${sqlVal(c.skillName)}, ${c.durationMinutes}, ${sqlVal(c.level)}, ${sqlVal(c.summary)}, ${sqlVal(c.modules)}, ${sqlVal(c.quiz)}, 1) ON DUPLICATE KEY UPDATE \`title\`=VALUES(\`title\`), \`summary\`=VALUES(\`summary\`), \`modules\`=VALUES(\`modules\`), \`quiz\`=VALUES(\`quiz\`), \`is_public\`=1;`,
    );
  }
  lines.push("");

  // 6. Multi-Industry Interview Question Bank (120 questions)
  const allQuestions = [...QUESTIONS_PART_1, ...QUESTIONS_PART_2];
  const cellCounts = new Map();
  lines.push(`-- 6. Interview Question Bank (${allQuestions.length} Questions across 8 Industries x 5 Levels)`);
  for (const q of allQuestions) {
    const cellKey = `${q.industry}:${q.level}`;
    const idxInCell = (cellCounts.get(cellKey) || 0) + 1;
    cellCounts.set(cellKey, idxInCell);
    const id = iqUuid(`iq:${q.industry}:${q.level}:${idxInCell}`);
    const linkedCourseId = courseIdBySlug.get(q.courseSlug) || null;
    lines.push(
      `INSERT INTO \`interview_questions\` (\`id\`, \`industry\`, \`role_group\`, \`level\`, \`question_type\`, \`question_text\`, \`intent\`, \`answer_framework\`, \`rubric\`, \`common_pitfalls\`, \`linked_skill_name\`, \`linked_course_id\`, \`is_active\`) VALUES (${sqlVal(id)}, ${sqlVal(q.industry)}, ${sqlVal(q.roleGroup)}, ${sqlVal(q.level)}, ${sqlVal(q.questionType)}, ${sqlVal(q.questionText)}, ${sqlVal(q.intent)}, ${sqlVal(q.answerFramework)}, ${sqlVal(q.rubric)}, ${sqlVal(q.commonPitfalls)}, ${sqlVal(q.linkedSkillName)}, ${sqlVal(linkedCourseId)}, 1) ON DUPLICATE KEY UPDATE \`question_text\`=VALUES(\`question_text\`), \`rubric\`=VALUES(\`rubric\`), \`linked_course_id\`=VALUES(\`linked_course_id\`), \`is_active\`=1;`,
    );
  }
  lines.push("");

  // 7. Curated Logo, Brand, Avatar, Cover & Hero Library (platform_assets)
  const assetRecords = [
    // Brand logos
    { slug: "hmb-life-logo-light", kind: "BRAND_LOGO", category: "Thương hiệu HMB Life", name: "Logo HMB Life (Nền sáng)", url: "/images/hmb-life-logo.png", theme: "LIGHT", tags: ["brand", "light", "header"], sort: 1 },
    { slug: "hmb-life-logo-dark", kind: "BRAND_LOGO", category: "Thương hiệu HMB Life", name: "Logo HMB Life (Nền tối)", url: "/images/hmb-life-logo-dark.png", theme: "DARK", tags: ["brand", "dark", "header"], sort: 2 },
    // Ecosystem enterprise logos
    { slug: "logo-vinacloud", kind: "COMPANY_LOGO", category: "Công nghệ", name: "VinaCloud Tech", url: "/images/demo/logo-vinacloud.svg", theme: "ANY", tags: ["cloud", "saas"], sort: 10 },
    { slug: "logo-finpay", kind: "COMPANY_LOGO", category: "Tài chính", name: "Sài Gòn FinPay", url: "/images/demo/logo-finpay.svg", theme: "ANY", tags: ["fintech", "payment"], sort: 11 },
    { slug: "logo-medcare", kind: "COMPANY_LOGO", category: "Y tế", name: "MedCare Digital", url: "/images/demo/logo-medcare.svg", theme: "ANY", tags: ["healthtech"], sort: 12 },
    { slug: "logo-nexusai", kind: "COMPANY_LOGO", category: "AI & Data", name: "Nexus AI Labs", url: "/images/demo/logo-nexusai.svg", theme: "ANY", tags: ["ai", "llm"], sort: 13 },
    { slug: "logo-novaretail", kind: "COMPANY_LOGO", category: "Bán lẻ", name: "NovaRetail Commerce", url: "/images/demo/logo-novaretail.svg", theme: "ANY", tags: ["retail"], sort: 14 },
    { slug: "logo-khaiminh", kind: "COMPANY_LOGO", category: "Giáo dục", name: "Khai Minh EdTech", url: "/images/demo/logo-khaiminh.svg", theme: "ANY", tags: ["edtech"], sort: 15 },
    { slug: "logo-greenlogix", kind: "COMPANY_LOGO", category: "Logistics", name: "GreenLogix Supply Chain", url: "/images/demo/logo-greenlogix.svg", theme: "ANY", tags: ["logistics"], sort: 16 },
    // 12 Curated Industry Preset Logos
    ...CURATED_INDUSTRY_LOGOS.map((item, idx) => ({
      slug: item.slug,
      kind: "COMPANY_LOGO",
      category: item.category,
      name: `Logo mẫu · ${item.name}`,
      url: `/images/logos/${item.file}`,
      theme: "ANY",
      tags: item.tags,
      sort: 20 + idx,
    })),
    // Hero banners
    { slug: "hero-career-skyline", kind: "HERO_BANNER", category: "Trang chủ", name: "Banner Việc làm & Sự nghiệp", url: "/images/hero/hero-career-skyline.jpg", theme: "ANY", tags: ["hero", "career"], sort: 1 },
    { slug: "hero-ai-studio", kind: "HERO_BANNER", category: "Trang chủ", name: "Banner Luyện Phỏng vấn AI", url: "/images/hero/hero-ai-studio.jpg", theme: "ANY", tags: ["hero", "ai"], sort: 2 },
    { slug: "hero-community-hub", kind: "HERO_BANNER", category: "Trang chủ", name: "Banner Cộng đồng Chuyên gia", url: "/images/hero/hero-community-hub.jpg", theme: "ANY", tags: ["hero", "community"], sort: 3 },
    // Cover presets
    ...["emerald", "ocean", "indigo", "sunset", "teal", "slate"].map((c, idx) => ({
      slug: `cover-preset-${c}`,
      kind: "COVER_PRESET",
      category: "Ảnh bìa",
      name: `Ảnh bìa phong cách ${c[0].toUpperCase() + c.slice(1)}`,
      url: `/images/demo/cover-${c}.svg`,
      theme: "ANY",
      tags: ["cover", c],
      sort: 10 + idx,
    })),
    // Avatar presets
    ...["khoi", "vy", "nam", "linh", "bao", "huyen", "anh", "phuong", "kiet", "tam"].map((a, idx) => ({
      slug: `avatar-preset-${a}`,
      kind: "AVATAR_PRESET",
      category: "Ảnh đại diện",
      name: `Avatar mẫu #${idx + 1}`,
      url: `/images/demo/avatar-${a}.svg`,
      theme: "ANY",
      tags: ["avatar"],
      sort: 10 + idx,
    })),
  ];

  lines.push(`-- 7. Curated Logo, Brand, Banner, Cover & Avatar Library (${assetRecords.length} Assets)`);
  for (const a of assetRecords) {
    lines.push(
      `INSERT INTO \`platform_assets\` (\`id\`, \`slug\`, \`kind\`, \`category\`, \`name\`, \`asset_url\`, \`theme_variant\`, \`tags\`, \`sort_order\`, \`is_active\`, \`created_by\`) VALUES (${sqlVal(detUuid(`asset:${a.slug}`))}, ${sqlVal(a.slug)}, ${sqlVal(a.kind)}, ${sqlVal(a.category)}, ${sqlVal(a.name)}, ${sqlVal(a.url)}, ${sqlVal(a.theme)}, ${sqlVal(a.tags)}, ${a.sort}, 1, ${sqlVal(adminId)}) ON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`asset_url\`=VALUES(\`asset_url\`), \`category\`=VALUES(\`category\`), \`is_active\`=1;`,
    );
  }

  // 8. Platform v4 Seed: 8 Career Domains, 34 Subdomains, AI Governance Policy & Official Tests
  const sql017SeedSrc = fs
    .readFileSync(
      path.join(ROOT, "database", "017_platform_v4_hr_taxonomy_ai_governance.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const seed017Idx = sql017SeedSrc.indexOf("-- 11. Default Seed:");
  if (seed017Idx >= 0) {
    lines.push("\n" + sql017SeedSrc.slice(seed017Idx).trim());
    lines.push("UPDATE `users` SET `is_root_admin` = 1 WHERE UPPER(`role`) = 'ADMIN';");
  }

  // 9. Pre-seed 1-Time Whole-Deck Slide Embeddings for all 20 Illustrated Edu PDF Courses
  const prebuiltManifestPath = path.join(ROOT, "apps", "api", "src", "domain", "edu-prebuilt-decks.json");
  if (fs.existsSync(prebuiltManifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(prebuiltManifestPath, "utf8"));
    const computeLocalVec = (text, dim = 256) => {
      const vec = new Float64Array(dim);
      const norm = String(text || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const tokens = norm.split(" ").filter((t) => t.length >= 2);
      const addF = (feat, w) => {
        const d = crypto.createHash("sha256").update(feat).digest();
        vec[d.readUInt16BE(0) % dim] += ((d[2] & 1) === 0 ? 1 : -1) * w;
      };
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        addF(`w:${tok}`, 2.0);
        if (i + 1 < tokens.length) addF(`b:${tok}_${tokens[i + 1]}`, 1.5);
        if (tok.length >= 3) {
          const p = `^${tok}$`;
          for (let j = 0; j <= p.length - 3; j++) addF(`c:${p.slice(j, j + 3)}`, 0.45);
        }
      }
      let msq = 0;
      for (let i = 0; i < dim; i++) msq += vec[i] * vec[i];
      const mag = Math.sqrt(msq);
      return Array.from(vec, (v) => (mag > 1e-9 ? Math.round((v / mag) * 10_000) / 10_000 : 0));
    };
    lines.push("\n-- 9. Pre-seeded 1-Time Whole-Deck Slide Embeddings (20 Courses x 7 Visual PDF Slides)");
    for (const [slug, deck] of Object.entries(manifest)) {
      const courseId = courseIdBySlug.get(slug);
      if (!courseId || !Array.isArray(deck.pages)) continue;
      for (let idx = 0; idx < deck.pages.length; idx++) {
        const pg = deck.pages[idx];
        const slideId = `s${idx + 1}`;
        const plainText = [pg.title, pg.summary, ...(pg.bullets || []), pg.fullPageText || ""]
          .filter(Boolean)
          .join("\n")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 4500);
        const contentHash = crypto
          .createHash("sha256")
          .update(`${slideId}|${idx + 1}|${plainText}`)
          .digest("hex");
        const vec = computeLocalVec(`${pg.title}\n${plainText}`, 256);
        const rowId = detUuid(`slide-embed:${courseId}:${slideId}`);
        lines.push(
          `INSERT INTO \`study_slide_embeddings\` (\`id\`, \`course_id\`, \`slide_id\`, \`slide_order\`, \`title\`, \`plain_text\`, \`content_hash\`, \`embedding_model\`, \`embedding_dim\`, \`embedding_json\`, \`created_at\`, \`updated_at\`) VALUES (${sqlVal(rowId)}, ${sqlVal(courseId)}, ${sqlVal(slideId)}, ${idx + 1}, ${sqlVal(String(pg.title || "").slice(0, 250))}, ${sqlVal(plainText)}, ${sqlVal(contentHash)}, 'local-trigram-256', 256, ${sqlVal(vec)}, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE \`title\`=VALUES(\`title\`), \`plain_text\`=VALUES(\`plain_text\`), \`content_hash\`=VALUES(\`content_hash\`), \`embedding_json\`=VALUES(\`embedding_json\`), \`updated_at\`=UTC_TIMESTAMP(3);`,
        );
      }
    }
  }

  lines.push(`\nSET FOREIGN_KEY_CHECKS = 1;\n`);
  return { sql: lines.join("\n"), adminId, courseIds: [...courseIdBySlug.values()] };
}

async function buildDemoEcosystemSql(adminId, courseIds) {
  const demoPassHash = await computeBcryptHash("Demo@2026!");
  const lines = [];
  lines.push(`-- ============================================================================
-- HMB LIFE — OPTIONAL DEMO ECOSYSTEM SEED (Idempotent)
-- Includes: 10 Vietnamese Demo Users, 7 Enterprises (+ Wallets & RAG Knowledge),
--           22 Active Jobs, 12 Posts + Comments + Follows, 42 CV Applications,
--           5 Ad Campaigns + 14-Day ROI Stats, 4 Conversations, Notifications.
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;
`);

  const DEMO_USERS = [
    { key: "khoi", email: "minhkhoi.dev@demo.hmblife.vn", username: "minhkhoi.dev", fullName: "Trần Minh Khôi", role: "CANDIDATE", roleLabel: "Ứng viên Tiêu biểu", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "GREEN", canCreateCompany: 1, headline: "Senior Full-Stack Engineer (TypeScript · Next.js · Distributed Systems)", location: "TP. Hồ Chí Minh", about: "6+ năm xây dựng nền tảng SaaS & Fintech quy mô hàng triệu người dùng tại Việt Nam và Singapore.", avatar: "/images/demo/avatar-khoi.svg", cover: "/images/demo/cover-emerald.svg", socialLinks: { GitHub: "https://github.com/minhkhoi-dev" }, skills: [["TypeScript", "EXPERT", 6], ["React / Next.js", "EXPERT", 5], ["Node.js / NestJS", "ADVANCED", 5], ["System Design", "ADVANCED", 4]], work: [{ company: "VinaCloud Tech", position: "Staff Frontend Architect", start: "2024-03-01", current: 1, desc: "Dẫn dắt kiến trúc Micro-Frontend & Design System cho 18 sản phẩm đám mây." }, { company: "Sài Gòn FinPay", position: "Senior Software Engineer", start: "2021-06-01", end: "2024-02-28", current: 0, desc: "Phát triển cổng thanh toán thời gian thực xử lý 400.000 giao dịch/ngày." }], edu: { school: "Đại học Bách Khoa TP.HCM", degree: "Kỹ sư", major: "Khoa học Máy tính", gpa: 3.72, start: 2016, end: 2020 } },
    { key: "vy", email: "thaovy.pm@demo.hmblife.vn", username: "thaovy.pm", fullName: "Nguyễn Thảo Vy", role: "CANDIDATE", roleLabel: "Product Lead", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "BLUE", canCreateCompany: 1, headline: "Senior Product Manager · Fintech & Growth Products", location: "TP. Hồ Chí Minh", about: "Chuyên xây dựng sản phẩm số lấy người dùng làm trung tâm, tối ưu chuyển đổi phễu và triển khai OKR liên phòng ban.", avatar: "/images/demo/avatar-vy.svg", cover: "/images/demo/cover-ocean.svg", socialLinks: {}, skills: [["Product Management", "EXPERT", 6], ["SQL & MariaDB", "ADVANCED", 4], ["UI/UX Design", "INTERMEDIATE", 4]], work: [{ company: "Sài Gòn FinPay", position: "Lead Product Manager", start: "2023-01-15", current: 1, desc: "Phụ trách mảng Ví doanh nghiệp & thanh toán VietQR với tăng trưởng 240% YoY." }], edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân", major: "Thương mại điện tử", gpa: 3.65, start: 2015, end: 2019 } },
    { key: "nam", email: "hoangnam.design@demo.hmblife.vn", username: "hoangnam.design", fullName: "Lê Hoàng Nam", role: "CANDIDATE", roleLabel: "Product Designer", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "BLUE", canCreateCompany: 0, headline: "Principal Product Designer · Design Systems & Mobile Experience", location: "Hà Nội", about: "Thiết kế giao diện tinh gọn, giàu chiều sâu thị giác và dễ tiếp cận trên cả web lẫn di động.", avatar: "/images/demo/avatar-nam.svg", cover: "/images/demo/cover-indigo.svg", socialLinks: {}, skills: [["UI/UX Design", "EXPERT", 6], ["Figma Design System", "EXPERT", 5], ["React / Next.js", "INTERMEDIATE", 2]], work: [{ company: "MedCare Digital Vietnam", position: "Lead Product Designer", start: "2023-04-01", current: 1, desc: "Xây dựng Design System đa nền tảng cho hơn 2 triệu bệnh nhân." }], edu: { school: "Đại học Mỹ thuật Công nghiệp Hà Nội", degree: "Cử nhân", major: "Thiết kế Đồ họa", gpa: 3.55, start: 2016, end: 2020 } },
    { key: "linh", email: "ngoclinh.hr@demo.hmblife.vn", username: "ngoclinh.hr", fullName: "Phạm Ngọc Linh", role: "RECRUITER", roleLabel: "Talent Partner", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "GOLD", canCreateCompany: 1, headline: "Head of Talent Acquisition @ VinaCloud Tech · Hiring Tech & Product", location: "TP. Hồ Chí Minh", about: "Kết nối nhân tài công nghệ với đội ngũ kỹ sư đam mê sản phẩm tại VinaCloud Tech.", avatar: "/images/demo/avatar-linh.svg", cover: "/images/demo/cover-sunset.svg", socialLinks: {}, skills: [["HR & Talent Acquisition", "EXPERT", 7], ["B2B Enterprise Sales", "INTERMEDIATE", 3]], work: [{ company: "VinaCloud Tech", position: "Head of Talent Acquisition", start: "2022-08-01", current: 1, desc: "Xây dựng quy trình tuyển dụng minh bạch SLA < 48h." }], edu: { school: "Đại học Ngoại thương (FTU)", degree: "Cử nhân", major: "Quản trị Nhân lực", gpa: 3.80, start: 2014, end: 2018 } },
    { key: "bao", email: "quocbao.ai@demo.hmblife.vn", username: "quocbao.ai", fullName: "Đặng Quốc Bảo", role: "CANDIDATE", roleLabel: "AI Engineer", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "BLUE", canCreateCompany: 0, headline: "Applied AI & LLM Engineer · RAG, Vision & Speech Systems", location: "Hà Nội", about: "Nghiên cứu và triển khai hệ thống RAG đa phương thức, tối ưu chi phí inference bằng semantic caching.", avatar: "/images/demo/avatar-bao.svg", cover: "/images/demo/cover-teal.svg", socialLinks: {}, skills: [["Python & AI/ML", "EXPERT", 5], ["SQL & MariaDB", "ADVANCED", 4], ["Cloud & DevOps", "ADVANCED", 4]], work: [{ company: "Nexus AI Labs", position: "Senior AI Engineer", start: "2023-07-01", current: 1, desc: "Phát triển trợ lý AI giọng nói tiếng Việt & hệ thống vector retrieval độ trễ < 80ms." }], edu: { school: "Đại học Bách Khoa Hà Nội (HUST)", degree: "Kỹ sư", major: "Khoa học Dữ liệu & AI", gpa: 3.84, start: 2017, end: 2021 } },
    { key: "huyen", email: "khanhhuyen.mkt@demo.hmblife.vn", username: "khanhhuyen.mkt", fullName: "Vũ Khánh Huyền", role: "CANDIDATE", roleLabel: "Growth Marketer", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "GOLD", canCreateCompany: 0, headline: "Growth Marketing Manager · B2B SaaS & Performance ROI", location: "Đà Nẵng", about: "Hơn 5 năm vận hành chiến dịch tăng trưởng đa kênh, tối ưu ROAS/CPA cho doanh nghiệp công nghệ miền Trung.", avatar: "/images/demo/avatar-huyen.svg", cover: "/images/demo/cover-sunset.svg", socialLinks: {}, skills: [["Performance Marketing", "EXPERT", 5], ["B2B Enterprise Sales", "INTERMEDIATE", 3]], work: [{ company: "NovaRetail Commerce", position: "Growth Marketing Manager", start: "2023-02-01", current: 1, desc: "Quản lý ngân sách quảng cáo 2 tỷ/quý với ROI trung bình 340%." }], edu: { school: "Đại học Kinh tế Đà Nẵng", degree: "Cử nhân", major: "Marketing", gpa: 3.60, start: 2016, end: 2020 } },
    { key: "anh", email: "ducanh.devops@demo.hmblife.vn", username: "ducanh.devops", fullName: "Bùi Đức Anh", role: "CANDIDATE", roleLabel: "Ứng viên", verificationStatus: "EMAIL_VERIFIED", isVerified: 0, starTier: "NONE", canCreateCompany: 0, headline: "DevOps & Site Reliability Engineer · Kubernetes · Terraform", location: "Hà Nội", about: "Tập trung tự động hóa hạ tầng CI/CD, bảo mật Zero-Trust và giám sát hệ thống độ sẵn sàng cao 99.99%.", avatar: "/images/demo/avatar-anh.svg", cover: "/images/demo/cover-slate.svg", socialLinks: {}, skills: [["Cloud & DevOps", "ADVANCED", 4], ["System Design", "INTERMEDIATE", 3]], work: [{ company: "VinaCloud Tech", position: "DevOps Engineer", start: "2022-11-01", current: 1, desc: "Vận hành cụm Kubernetes đa vùng và giảm 32% chi phí hạ tầng." }], edu: { school: "Đại học Công nghệ - ĐHQGHN (UET)", degree: "Kỹ sư", major: "Mạng máy tính & Truyền thông", gpa: 3.48, start: 2017, end: 2021 } },
    { key: "phuong", email: "maiphuong.fin@demo.hmblife.vn", username: "maiphuong.fin", fullName: "Hoàng Mai Phương", role: "CANDIDATE", roleLabel: "Chuyên gia Tài chính", verificationStatus: "FULL_VERIFIED", isVerified: 1, starTier: "GOLD", canCreateCompany: 0, headline: "Senior Financial Analyst (FP&A) · CFA Level II", location: "TP. Hồ Chí Minh", about: "Chuyên lập mô hình tài chính, dự báo dòng tiền và phân tích hiệu quả đầu tư.", avatar: "/images/demo/avatar-phuong.svg", cover: "/images/demo/cover-teal.svg", socialLinks: {}, skills: [["Phân tích Tài chính", "EXPERT", 5], ["SQL & MariaDB", "INTERMEDIATE", 3]], work: [{ company: "Sài Gòn FinPay", position: "Senior FP&A Analyst", start: "2023-05-01", current: 1, desc: "Phân tích Unit Economics và báo cáo quản trị Ban Giám đốc." }], edu: { school: "Đại học Ngân hàng TP.HCM", degree: "Cử nhân", major: "Tài chính - Ngân hàng", gpa: 3.78, start: 2016, end: 2020 } },
    { key: "kiet", email: "tuankiet.be@demo.hmblife.vn", username: "tuankiet.be", fullName: "Đỗ Tuấn Kiệt", role: "CANDIDATE", roleLabel: "Ứng viên", verificationStatus: "EMAIL_VERIFIED", isVerified: 0, starTier: "NONE", canCreateCompany: 0, headline: "Backend Software Engineer · NestJS · Go · MariaDB", location: "TP. Hồ Chí Minh", about: "Yêu thích tối ưu truy vấn SQL, thiết kế REST/gRPC API an toàn và hệ thống phân tán.", avatar: "/images/demo/avatar-kiet.svg", cover: "/images/demo/cover-emerald.svg", socialLinks: {}, skills: [["Node.js / NestJS", "ADVANCED", 3], ["TypeScript", "ADVANCED", 3], ["SQL & MariaDB", "ADVANCED", 3]], work: [{ company: "Khai Minh EdTech", position: "Backend Developer", start: "2023-08-01", current: 1, desc: "Xây dựng hệ thống LMS phục vụ 120.000 học viên." }], edu: { school: "Đại học Khoa học Tự nhiên TP.HCM (HCMUS)", degree: "Cử nhân", major: "Kỹ thuật Phần mềm", gpa: 3.52, start: 2019, end: 2023 } },
    { key: "tam", email: "thanhtam.bd@demo.hmblife.vn", username: "thanhtam.bd", fullName: "Trịnh Thanh Tâm", role: "RECRUITER", roleLabel: "Giám đốc Kinh doanh", verificationStatus: "UNVERIFIED", isVerified: 0, starTier: "NONE", canCreateCompany: 0, headline: "Enterprise Business Development Lead · B2B Partnerships", location: "Hải Phòng", about: "Phát triển đối tác doanh nghiệp trong lĩnh vực Logistics xanh và chuyển đổi số chuỗi cung ứng.", avatar: "/images/demo/avatar-tam.svg", cover: "/images/demo/cover-ocean.svg", socialLinks: {}, skills: [["B2B Enterprise Sales", "EXPERT", 6]], work: [{ company: "GreenLogix Supply Chain", position: "Business Development Director", start: "2024-01-01", current: 1, desc: "Mở rộng mạng lưới khách hàng logistics xuất nhập khẩu khu vực phía Bắc." }], edu: { school: "Đại học Hàng hải Việt Nam", degree: "Cử nhân", major: "Kinh tế Vận tải biển", gpa: 3.45, start: 2015, end: 2019 } },
  ];

  const userIds = new Map();
  const cvIds = new Map();
  lines.push(`-- 1. Demo Users, Profiles, Work, Education, Skills & CVs`);
  for (let i = 0; i < DEMO_USERS.length; i++) {
    const u = DEMO_USERS[i];
    const uid = demoUuid(`user:${u.key}`);
    userIds.set(u.key, uid);
    lines.push(
      `INSERT IGNORE INTO \`users\` (\`id\`, \`email\`, \`username\`, \`password_hash\`, \`role\`, \`role_label\`, \`is_verified\`, \`verification_status\`, \`star_tier\`, \`star_tier_mode\`, \`can_create_company\`, \`created_at\`) VALUES (${sqlVal(uid)}, ${sqlVal(u.email)}, ${sqlVal(u.username)}, ${sqlVal(demoPassHash)}, ${sqlVal(u.role)}, ${sqlVal(u.roleLabel)}, ${u.isVerified}, ${sqlVal(u.verificationStatus)}, ${sqlVal(u.starTier)}, 'AUTO', ${u.canCreateCompany}, ${sqlVal(sqlDateOffset(45 - i * 3))});`,
    );
    lines.push(
      `INSERT INTO \`user_profiles\` (\`user_id\`, \`full_name\`, \`headline\`, \`about\`, \`avatar_url\`, \`cover_url\`, \`location\`, \`social_links\`, \`public_slug\`, \`profile_completeness\`) VALUES (${sqlVal(uid)}, ${sqlVal(u.fullName)}, ${sqlVal(u.headline)}, ${sqlVal(u.about)}, ${sqlVal(u.avatar)}, ${sqlVal(u.cover)}, ${sqlVal(u.location)}, ${sqlVal(u.socialLinks)}, ${sqlVal(u.username)}, 92) ON DUPLICATE KEY UPDATE \`avatar_url\`=VALUES(\`avatar_url\`), \`cover_url\`=VALUES(\`cover_url\`);`,
    );
    lines.push(
      `INSERT IGNORE INTO \`privacy_settings\` (\`user_id\`, \`profile_visibility\`, \`allow_messages\`, \`show_connections\`) VALUES (${sqlVal(uid)}, 'PUBLIC', 'EVERYONE', 1);`,
    );
    for (let wIdx = 0; wIdx < u.work.length; wIdx++) {
      const w = u.work[wIdx];
      lines.push(
        `INSERT IGNORE INTO \`work_experiences\` (\`id\`, \`user_id\`, \`company\`, \`position\`, \`start_date\`, \`end_date\`, \`is_current\`, \`description\`) VALUES (${sqlVal(demoUuid(`work:${u.key}:${wIdx}`))}, ${sqlVal(uid)}, ${sqlVal(w.company)}, ${sqlVal(w.position)}, ${sqlVal(w.start)}, ${sqlVal(w.end || null)}, ${w.current}, ${sqlVal(w.desc)});`,
      );
    }
    lines.push(
      `INSERT IGNORE INTO \`educations\` (\`id\`, \`user_id\`, \`school\`, \`degree\`, \`major\`, \`gpa\`, \`start_year\`, \`end_year\`) VALUES (${sqlVal(demoUuid(`edu:${u.key}`))}, ${sqlVal(uid)}, ${sqlVal(u.edu.school)}, ${sqlVal(u.edu.degree)}, ${sqlVal(u.edu.major)}, ${u.edu.gpa}, ${u.edu.start}, ${u.edu.end});`,
    );
    for (const [sName, sLevel, sYrs] of u.skills) {
      lines.push(
        `INSERT IGNORE INTO \`user_skills\` (\`user_id\`, \`skill_id\`, \`level\`, \`years_exp\`) VALUES (${sqlVal(uid)}, ${sqlVal(demoUuid(`skill:${sName}`))}, ${sqlVal(sLevel)}, ${sYrs});`,
      );
    }
    if (u.isVerified && courseIds.length) {
      lines.push(
        `INSERT IGNORE INTO \`user_course_progress\` (\`user_id\`, \`course_id\`, \`completed_modules\`, \`quiz_score\`, \`badge_awarded\`, \`completed_at\`) VALUES (${sqlVal(uid)}, ${sqlVal(courseIds[i % courseIds.length])}, '[]', 92, 1, ${sqlVal(sqlDateOffset(12))});`,
      );
    }
    const cvId = demoUuid(`cv:${u.key}`);
    cvIds.set(u.key, cvId);
    lines.push(
      `INSERT IGNORE INTO \`cv_files\` (\`id\`, \`user_id\`, \`file_url\`, \`file_name\`, \`file_size\`, \`is_primary\`, \`extracted_text\`) VALUES (${sqlVal(cvId)}, ${sqlVal(uid)}, ${sqlVal(`/demo/cv-${u.key}.pdf`)}, ${sqlVal(`CV_${u.fullName.replace(/\s+/g, "_")}_2026.pdf`)}, 184320, 1, ${sqlVal(`${u.fullName} — ${u.headline}. ${u.about}`)});`,
    );
  }
  lines.push("");

  // 2. Demo Companies + Wallets + RAG Knowledge Chunks + Followers
  const DEMO_COMPANIES = [
    { key: "vinacloud", name: "VinaCloud Tech", slug: "vinacloud-tech", industry: "Công nghệ & Điện toán Đám mây", orgType: "ENTERPRISE", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "200 - 500 nhân sự", foundedYear: 2019, address: "Quận 1, TP. Hồ Chí Minh", website: "https://vinacloud.example.vn", taxCode: "0315928401", businessEmail: "hr@vinacloud.example.vn", logo: "/images/demo/logo-vinacloud.svg", cover: "/images/demo/cover-emerald.svg", desc: "Nền tảng hạ tầng đám mây và giải pháp SaaS doanh nghiệp hàng đầu Việt Nam, phục vụ hơn 1.500 khách hàng B2B.", ownerKey: "linh", planTier: "ENTERPRISE", walletBalance: 45000000 },
    { key: "finpay", name: "Sài Gòn FinPay", slug: "saigon-finpay", industry: "Tài chính & Fintech", orgType: "ENTERPRISE", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "500 - 1.000 nhân sự", foundedYear: 2018, address: "Quận 7, TP. Hồ Chí Minh", website: "https://finpay.example.vn", taxCode: "0314820194", businessEmail: "talent@finpay.example.vn", logo: "/images/demo/logo-finpay.svg", cover: "/images/demo/cover-ocean.svg", desc: "Hệ sinh thái thanh toán số, ví doanh nghiệp và đối soát VietQR tự động cho hơn 80.000 điểm bán trên toàn quốc.", ownerKey: "vy", planTier: "GROWTH", walletBalance: 28000000 },
    { key: "medcare", name: "MedCare Digital Vietnam", slug: "medcare-digital-vn", industry: "Y tế số & Dược phẩm", orgType: "ENTERPRISE", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "100 - 250 nhân sự", foundedYear: 2020, address: "Cầu Giấy, Hà Nội", website: "https://medcare.example.vn", taxCode: "0109248512", businessEmail: "careers@medcare.example.vn", logo: "/images/demo/logo-medcare.svg", cover: "/images/demo/cover-teal.svg", desc: "Kết nối hồ sơ sức khỏe điện tử, đặt lịch khám chuyên khoa và phân tích dữ liệu lâm sàng chuẩn quốc tế.", ownerKey: "nam", planTier: "GROWTH", walletBalance: 19500000 },
    { key: "nexusai", name: "Nexus AI Labs", slug: "nexus-ai-labs", industry: "Trí tuệ nhân tạo & Dữ liệu", orgType: "STARTUP", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "50 - 100 nhân sự", foundedYear: 2023, address: "Nam Từ Liêm, Hà Nội", website: "https://nexusai.example.vn", taxCode: "0110384721", businessEmail: "join@nexusai.example.vn", logo: "/images/demo/logo-nexusai.svg", cover: "/images/demo/cover-indigo.svg", desc: "Phòng thí nghiệm AI ứng dụng phát triển mô hình ngôn ngữ tiếng Việt, nhận diện giọng nói và tác nhân tự động.", ownerKey: "bao", planTier: "STARTER", walletBalance: 12000000 },
    { key: "novaretail", name: "NovaRetail Commerce", slug: "novaretail-commerce", industry: "Thương mại điện tử & Bán lẻ", orgType: "ENTERPRISE", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "300 - 600 nhân sự", foundedYear: 2017, address: "Hải Châu, Đà Nẵng", website: "https://novaretail.example.vn", taxCode: "0401829340", businessEmail: "hr@novaretail.example.vn", logo: "/images/demo/logo-novaretail.svg", cover: "/images/demo/cover-sunset.svg", desc: "Nền tảng bán lẻ đa kênh Omnichannel và tối ưu chuỗi cung ứng thông minh dẫn đầu khu vực miền Trung.", ownerKey: "huyen", planTier: "GROWTH", walletBalance: 16000000 },
    { key: "khaiminh", name: "Khai Minh EdTech", slug: "khai-minh-edtech", industry: "Giáo dục & Đào tạo", orgType: "SCHOOL_ORG", approvalStatus: "APPROVED", isVerified: 1, sizeRange: "100 - 200 nhân sự", foundedYear: 2021, address: "Quận 3, TP. Hồ Chí Minh", website: "https://khaiminh.example.vn", taxCode: "0316728190", businessEmail: "tuyendung@khaiminh.example.vn", logo: "/images/demo/logo-khaiminh.svg", cover: "/images/demo/cover-slate.svg", desc: "Hệ thống học tập cá nhân hóa bằng AI và kho bài giảng tương tác dành cho sinh viên và người đi làm.", ownerKey: "kiet", planTier: "STARTER", walletBalance: 8500000 },
    { key: "greenlogix", name: "GreenLogix Supply Chain", slug: "greenlogix-supply-chain", industry: "Logistics & Xuất nhập khẩu", orgType: "STARTUP", approvalStatus: "PENDING_APPROVAL", isVerified: 0, sizeRange: "20 - 50 nhân sự", foundedYear: 2025, address: "Ngô Quyền, Hải Phòng", website: "https://greenlogix.example.vn", taxCode: "0202184930", businessEmail: "contact@greenlogix.example.vn", logo: "/images/demo/logo-greenlogix.svg", cover: "/images/demo/cover-emerald.svg", desc: "Giải pháp vận tải container xanh và phần mềm quản trị tờ khai hải quan tự động (chờ Admin phê duyệt).", ownerKey: "tam", planTier: "STARTER", walletBalance: 0 },
  ];

  const companyIds = new Map();
  lines.push(`-- 2. Demo Enterprises, Members, Wallets & RAG Knowledge`);
  for (const c of DEMO_COMPANIES) {
    const cid = demoUuid(`company:${c.key}`);
    companyIds.set(c.key, cid);
    lines.push(
      `INSERT IGNORE INTO \`companies\` (\`id\`, \`name\`, \`slug\`, \`logo_url\`, \`cover_url\`, \`website\`, \`industry\`, \`size_range\`, \`founded_year\`, \`address\`, \`description\`, \`is_verified\`, \`org_type\`, \`approval_status\`, \`tax_code\`, \`business_email\`, \`approved_by\`, \`approved_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(c.name)}, ${sqlVal(c.slug)}, ${sqlVal(c.logo)}, ${sqlVal(c.cover)}, ${sqlVal(c.website)}, ${sqlVal(c.industry)}, ${sqlVal(c.sizeRange)}, ${c.foundedYear}, ${sqlVal(c.address)}, ${sqlVal(c.desc)}, ${c.isVerified}, ${sqlVal(c.orgType)}, ${sqlVal(c.approvalStatus)}, ${sqlVal(c.taxCode)}, ${sqlVal(c.businessEmail)}, ${sqlVal(c.approvalStatus === "APPROVED" ? adminId : null)}, ${sqlVal(c.approvalStatus === "APPROVED" ? sqlDateOffset(20) : null)});`,
    );
    lines.push(
      `INSERT IGNORE INTO \`company_members\` (\`company_id\`, \`user_id\`, \`role\`, \`department\`, \`joined_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(userIds.get(c.ownerKey) || adminId)}, 'OWNER', 'Ban Điều hành', ${sqlVal(sqlDateOffset(25))});`,
    );
    if (c.key === "vinacloud" || c.key === "finpay") {
      lines.push(
        `INSERT IGNORE INTO \`company_members\` (\`company_id\`, \`user_id\`, \`role\`, \`department\`, \`joined_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(adminId)}, 'ADMIN', 'Quản trị Hệ thống', ${sqlVal(sqlDateOffset(20))});`,
      );
    }
    lines.push(
      `INSERT INTO \`company_wallets\` (\`company_id\`, \`balance_vnd\`, \`total_deposited_vnd\`, \`total_spent_vnd\`, \`plan_tier\`, \`cv_credits\`) VALUES (${sqlVal(cid)}, ${c.walletBalance}, ${c.walletBalance + 5000000}, 5000000, ${sqlVal(c.planTier)}, 120) ON DUPLICATE KEY UPDATE \`plan_tier\`=VALUES(\`plan_tier\`);`,
    );
    const ragOverview = `Tên doanh nghiệp: ${c.name}. Lĩnh vực hoạt động: ${c.industry}. Quy mô: ${c.sizeRange}. Thành lập: ${c.foundedYear}. Địa chỉ: ${c.address}. Giới thiệu: ${c.desc}`;
    const ragHash = crypto.createHash("sha256").update(ragOverview).digest("hex");
    lines.push(
      `INSERT IGNORE INTO \`company_knowledge_chunks\` (\`id\`, \`company_id\`, \`topic\`, \`title\`, \`content\`, \`source_url\`, \`content_hash\`, \`verified\`, \`visibility\`, \`trust_tier\`, \`status\`) VALUES (${sqlVal(detUuid(`rag:${c.key}:overview`))}, ${sqlVal(cid)}, 'OVERVIEW', ${sqlVal(`Tổng quan & Văn hóa tại ${c.name}`)}, ${sqlVal(ragOverview)}, ${sqlVal(c.website)}, ${sqlVal(ragHash)}, 1, 'PUBLIC', 'OFFICIAL', 'ACTIVE');`,
    );
    for (const u of DEMO_USERS.slice(0, 7)) {
      lines.push(
        `INSERT IGNORE INTO \`company_followers\` (\`user_id\`, \`company_id\`, \`created_at\`) VALUES (${sqlVal(userIds.get(u.key))}, ${sqlVal(cid)}, ${sqlVal(sqlDateOffset(15))});`,
      );
    }
  }
  lines.push("");

  // 3. 22 Active Jobs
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
  lines.push(`-- 3. Demo Active Jobs (${DEMO_JOBS.length} Positions)`);
  for (let i = 0; i < DEMO_JOBS.length; i++) {
    const j = DEMO_JOBS[i];
    const cid = companyIds.get(j.co);
    const jid = demoUuid(`job:${j.key}`);
    jobIds.set(j.key, jid);
    const coName = DEMO_COMPANIES.find((x) => x.key === j.co)?.name || "";
    const desc = `Gia nhập đội ngũ ${coName} với vai trò ${j.title}.\n\nTrách nhiệm chính:\n• Thiết kế, triển khai và tối ưu giải pháp chất lượng cao phục vụ hàng trăm nghìn người dùng thực tế.\n• Phối hợp chặt chẽ cùng Product, Design và Data để đo lường tác động kinh doanh.\n\nQuyền lợi:\n• Mức thu nhập cạnh tranh, thưởng hiệu suất hàng quý, bảo hiểm sức khỏe cao cấp.\n• Môi trường linh hoạt (${j.remote ? "Hybrid/Remote" : "văn phòng trung tâm"}).`;
    lines.push(
      `INSERT IGNORE INTO \`jobs\` (\`id\`, \`company_id\`, \`created_by\`, \`title\`, \`description\`, \`job_type\`, \`level\`, \`experience_level\`, \`category\`, \`is_remote\`, \`min_salary\`, \`max_salary\`, \`salary_currency\`, \`location\`, \`required_skills\`, \`status\`, \`slug\`, \`views_count\`, \`published_at\`, \`expires_at\`) VALUES (${sqlVal(jid)}, ${sqlVal(cid)}, ${sqlVal(adminId)}, ${sqlVal(j.title)}, ${sqlVal(desc)}, ${sqlVal(j.type)}, ${sqlVal(j.level)}, ${sqlVal(j.level)}, ${sqlVal(j.cat)}, ${j.remote}, ${sqlVal(j.min)}, ${sqlVal(j.max)}, 'VND', ${sqlVal(j.loc)}, ${sqlVal(j.skills)}, 'ACTIVE', ${sqlVal(`${j.key}-${jid.slice(0, 6)}`)}, ${85 + i * 17}, ${sqlVal(sqlDateOffset(Math.min(18, i)))}, ${sqlVal(sqlDateOffset(-60))});`,
    );
  }
  lines.push("");

  // 4. Demo Posts (pointing to optimized WebP assets!) + Comments + Follow Graph + Connections
  const DEMO_POSTS = [
    { key: "p1", author: "khoi", content: "Chia sẻ nhanh 3 kinh nghiệm giúp buổi phỏng vấn System Design vòng Senior đạt điểm tối đa:\n\n1. Hỏi rõ quy mô QPS, tỷ lệ đọc/ghi và ràng buộc độ trễ trước khi vẽ kiến trúc.\n2. Trình bày rõ trade-off khi chọn Cache (LRU + Semantic Cache).\n3. Kết thúc bằng kế hoạch observability và dự phòng quá tải.", media: ["/images/hero/hero-career-skyline.jpg"], daysAgo: 1, likes: 42 },
    { key: "p2", author: "vy", content: "Sau 1 năm triển khai đối soát VietQR tại Sài Gòn FinPay, giảm từ 5 bước xuống 2 bước giúp tỷ lệ hoàn tất thanh toán tăng +37% ngay tuần đầu tiên. Hiện team đang tuyển Senior PM & Data Analyst!", media: ["/images/career-conversation.jpg"], daysAgo: 2, likes: 35 },
    { key: "p3", author: "nam", content: "Vừa hoàn thiện bộ Design System cho ứng dụng đặt lịch khám bệnh của MedCare Digital, tập trung độ tương phản cao và thao tác 1 chạm mượt mà trên màn hình 390px.", media: ["/images/hero/hero-community-hub.jpg"], daysAgo: 3, likes: 51 },
    { key: "p4", author: "linh", content: "[Góc Tuyển dụng VinaCloud Tech] Tuần này mở 4 vị trí hot: Senior Frontend (Next.js), Backend NestJS, Cloud DevOps và Enterprise Sales. Mẹo nộp CV: ghi rõ con số định lượng thành tích!", media: ["/images/cv-preparation.jpg"], daysAgo: 2, likes: 29 },
    { key: "p5", author: "bao", content: "Thử nghiệm Semantic Caching kết hợp 256-dim Embedding cho Gia sư AI Slide: tốc độ phản hồi giảm từ 2,4s xuống dưới 15ms với câu hỏi lặp ngữ nghĩa, tiết kiệm > 60% chi phí token!", media: ["/images/hero/hero-ai-studio.jpg"], daysAgo: 4, likes: 64 },
    { key: "p6", author: "huyen", content: "Làm Performance Marketing năm 2026 không chỉ nhìn CPC — kết nối dữ liệu từ hiển thị đến CV chuyển đổi và ROI thực tế giúp tối ưu ngân sách gấp đôi. NovaRetail Đà Nẵng đang tuyển Performance Lead!", media: [], daysAgo: 5, likes: 23 },
    { key: "p7", author: "phuong", content: "Tổng hợp 5 câu hỏi phỏng vấn FP&A phổ biến nhất khi ứng tuyển Fintech: Unit Economics, CAC/LTV, dự báo dòng tiền 13 tuần, phân tích phương sai và kiểm soát rủi ro thanh khoản.", media: [], daysAgo: 6, likes: 31 },
    { key: "p8", author: "khoi", content: "Cuối tuần review CV cho 6 bạn Fresher/Junior IT: đừng chỉ ghi tên công nghệ, hãy nêu rõ bài toán kỹ thuật bạn tự giải quyết (auth, tối ưu render, xử lý race condition).", media: [], daysAgo: 7, likes: 58 },
  ];
  const postIds = new Map();
  lines.push(`-- 4. Demo Public Posts & Comments`);
  for (const p of DEMO_POSTS) {
    const pid = demoUuid(`post:${p.key}`);
    postIds.set(p.key, pid);
    lines.push(
      `INSERT INTO \`posts\` (\`id\`, \`author_id\`, \`content\`, \`media_urls\`, \`visibility\`, \`like_count\`, \`comment_count\`, \`created_at\`) VALUES (${sqlVal(pid)}, ${sqlVal(userIds.get(p.author))}, ${sqlVal(p.content)}, ${sqlVal(p.media)}, 'PUBLIC', ${p.likes}, 1, ${sqlVal(sqlDateOffset(p.daysAgo, 3))}) ON DUPLICATE KEY UPDATE \`media_urls\`=VALUES(\`media_urls\`);`,
    );
  }
  const DEMO_COMMENTS = [
    ["c1", "p1", "kiet", "Bài viết quá chất lượng anh Khôi ơi! Lần tới em sẽ hỏi rõ QPS và ràng buộc trước khi vẽ sơ đồ."],
    ["c2", "p2", "linh", "Chúc mừng team Sài Gòn FinPay nhé Vy! Giảm ma sát thanh toán luôn mang lại tác động rõ nhất."],
    ["c3", "p3", "huyen", "Giao diện dễ đọc trên màn hình nhỏ rất quan trọng, quá tinh tế luôn Nam ơi."],
    ["c4", "p4", "anh", "Đã gửi hồ sơ vị trí Cloud DevOps rồi ạ, hy vọng sớm có dịp trao đổi cùng chị Linh!"],
    ["c5", "p5", "khoi", "Semantic caching kết hợp singleflight đúng là chân ái khi triển khai AI production."],
  ];
  for (const [ckey, pkey, akey, body] of DEMO_COMMENTS) {
    lines.push(
      `INSERT IGNORE INTO \`comments\` (\`id\`, \`post_id\`, \`author_id\`, \`content\`, \`created_at\`) VALUES (${sqlVal(demoUuid(`comment:${ckey}`))}, ${sqlVal(postIds.get(pkey))}, ${sqlVal(userIds.get(akey))}, ${sqlVal(body)}, ${sqlVal(sqlDateOffset(1, 1))});`,
    );
  }
  lines.push("");

  // 5. Follow graph + Connections + Sample Applications + Ad Campaigns
  lines.push(`-- 5. Social Graph, Connections, Sample Applications & Ad Campaigns`);
  const demoUids = [...userIds.values()];
  for (let i = 0; i < demoUids.length; i++) {
    lines.push(
      `INSERT IGNORE INTO \`user_follows\` (\`follower_id\`, \`followed_id\`, \`created_at\`) VALUES (${sqlVal(demoUids[i])}, ${sqlVal(adminId)}, ${sqlVal(sqlDateOffset(8))});`,
    );
    if (i < 5) {
      lines.push(
        `INSERT IGNORE INTO \`user_follows\` (\`follower_id\`, \`followed_id\`, \`created_at\`) VALUES (${sqlVal(adminId)}, ${sqlVal(demoUids[i])}, ${sqlVal(sqlDateOffset(6))});`,
      );
    }
  }
  for (const key of ["vy", "linh", "khoi"]) {
    lines.push(
      `INSERT IGNORE INTO \`connections\` (\`id\`, \`requester_id\`, \`addressee_id\`, \`status\`) VALUES (${sqlVal(demoUuid(`conn:admin:${key}`))}, ${sqlVal(userIds.get(key))}, ${sqlVal(adminId)}, 'ACCEPTED');`,
    );
  }

  const jobKeys = DEMO_JOBS.map((j) => j.key);
  const apps = [
    ...jobKeys.slice(0, 10).map((jk, idx) => ({ user: "khoi", job: jk, status: idx < 2 ? "OFFER" : idx < 4 ? "INTERVIEW" : "SHORTLISTED", daysAgo: idx % 10 })),
    ...jobKeys.slice(2, 8).map((jk, idx) => ({ user: "vy", job: jk, status: idx < 2 ? "INTERVIEW" : "SUBMITTED", daysAgo: idx + 1 })),
    ...jobKeys.slice(6, 11).map((jk, idx) => ({ user: "bao", job: jk, status: idx < 2 ? "INTERVIEW" : "SHORTLISTED", daysAgo: idx + 1 })),
  ];
  for (const a of apps) {
    lines.push(
      `INSERT IGNORE INTO \`applications\` (\`id\`, \`job_id\`, \`candidate_id\`, \`cv_file_id\`, \`cover_letter\`, \`status\`, \`applied_at\`, \`sla_due_at\`) VALUES (${sqlVal(demoUuid(`app:${a.user}:${a.job}`))}, ${sqlVal(jobIds.get(a.job))}, ${sqlVal(userIds.get(a.user))}, ${sqlVal(cvIds.get(a.user))}, 'Xin chào quý công ty, tôi rất quan tâm vị trí này và mong muốn đóng góp kinh nghiệm thực chiến.', ${sqlVal(a.status)}, ${sqlVal(sqlDateOffset(a.daysAgo, 2))}, ${sqlVal(sqlDateOffset(a.daysAgo - 2, 2))});`,
    );
  }

  // VIP Ad Campaigns + 7-day stats
  const ads = [
    { key: "ad-vinacloud-hot", co: "vinacloud", jobKey: "fe-senior", postKey: null, name: "VIP · Tuyển gấp Senior Frontend & Cloud — Ghim Top", kind: "BOOST_JOB", deliveryMode: "MANUAL_HOT", hotScore: 95, pinned: 1, reach: 25000, bid: 4500, daily: 1500000, total: 18000000, spent: 9650000, imp: 24800, clk: 1620, conv: 48, convVal: 650000 },
    { key: "ad-finpay-pm", co: "finpay", jobKey: "pm-fintech", postKey: null, name: "Chiến dịch Product & Fintech Sài Gòn", kind: "BOOST_JOB", deliveryMode: "ALGO", hotScore: 72, pinned: 0, reach: 18000, bid: 3800, daily: 1200000, total: 12000000, spent: 6420000, imp: 19400, clk: 1180, conv: 31, convVal: 550000 },
    { key: "ad-vinacloud-vip-post", co: "vinacloud", jobKey: null, postKey: "p4", name: "VIP · Góc Tuyển dụng VinaCloud Tech — Ghim Bảng tin", kind: "SPONSORED_POST", deliveryMode: "MANUAL_HOT", hotScore: 96, pinned: 1, reach: 30000, bid: 4800, daily: 1600000, total: 20000000, spent: 8400000, imp: 21500, clk: 1490, conv: 39, convVal: 620000 },
  ];
  for (const ad of ads) {
    const adId = demoUuid(`ad:${ad.key}`);
    lines.push(
      `INSERT IGNORE INTO \`ad_campaigns\` (\`id\`, \`company_id\`, \`created_by\`, \`name\`, \`kind\`, \`target_job_id\`, \`target_post_id\`, \`status\`, \`bid_cpc_vnd\`, \`daily_budget_vnd\`, \`total_budget_vnd\`, \`spent_today_vnd\`, \`spent_total_vnd\`, \`target_skills\`, \`target_locations\`, \`impressions\`, \`clicks\`, \`delivery_mode\`, \`manual_hot_score\`, \`pinned_priority\`, \`target_reach_users\`, \`start_at\`, \`end_at\`, \`conversions_count\`, \`conversion_value_vnd\`, \`created_at\`) VALUES (${sqlVal(adId)}, ${sqlVal(companyIds.get(ad.co))}, ${sqlVal(adminId)}, ${sqlVal(ad.name)}, ${sqlVal(ad.kind)}, ${sqlVal(ad.jobKey ? jobIds.get(ad.jobKey) : null)}, ${sqlVal(ad.postKey ? postIds.get(ad.postKey) : null)}, 'ACTIVE', ${ad.bid}, ${ad.daily}, ${ad.total}, 620000, ${ad.spent}, '["React","TypeScript","AI","Product"]', '["TP. Hồ Chí Minh","Hà Nội"]', ${ad.imp}, ${ad.clk}, ${sqlVal(ad.deliveryMode)}, ${ad.hotScore}, ${ad.pinned}, ${ad.reach}, ${sqlVal(sqlDateOffset(14))}, ${sqlVal(sqlDateOffset(-30))}, ${ad.conv}, ${ad.convVal}, ${sqlVal(sqlDateOffset(14))});`,
    );
    for (let d = 6; d >= 0; d--) {
      lines.push(
        `INSERT IGNORE INTO \`ad_campaign_daily_stats\` (\`id\`, \`campaign_id\`, \`stat_date\`, \`impressions\`, \`clicks\`, \`spend_vnd\`, \`conversions\`) VALUES (${sqlVal(demoUuid(`adstat:${ad.key}:${d}`))}, ${sqlVal(adId)}, ${sqlVal(isoDateOnly(d))}, ${Math.round(ad.imp / 14)}, ${Math.round(ad.clk / 14)}, ${Math.round(ad.spent / 14)}, ${Math.max(1, Math.round(ad.conv / 14))});`,
      );
    }
  }

  // Notifications & Sample Group Conversation for Admin
  const convId = demoUuid("conv:grp-fe-ai");
  lines.push(
    `INSERT IGNORE INTO \`conversations\` (\`id\`, \`type\`, \`title\`, \`created_by\`, \`last_message_at\`) VALUES (${sqlVal(convId)}, 'GROUP', 'Cộng đồng Frontend & AI Việt Nam', ${sqlVal(adminId)}, ${sqlVal(sqlDateOffset(0, 1))});`,
    `INSERT IGNORE INTO \`conversation_participants\` (\`conversation_id\`, \`user_id\`, \`folder\`, \`is_pinned\`, \`is_muted\`, \`participant_role\`) VALUES (${sqlVal(convId)}, ${sqlVal(adminId)}, 'INBOX', 1, 0, 'OWNER'), (${sqlVal(convId)}, ${sqlVal(userIds.get("khoi"))}, 'INBOX', 0, 0, 'ADMIN'), (${sqlVal(convId)}, ${sqlVal(userIds.get("bao"))}, 'INBOX', 0, 0, 'MEMBER');`,
    `INSERT IGNORE INTO \`messages\` (\`id\`, \`conversation_id\`, \`sender_id\`, \`content\`, \`is_read\`, \`sent_at\`) VALUES (${sqlVal(demoUuid("msg:grp-fe-ai:0"))}, ${sqlVal(convId)}, ${sqlVal(userIds.get("khoi"))}, 'Chào cả nhóm! Chào mừng đến với HMB Life trên Hostinger!', 0, ${sqlVal(sqlDateOffset(0, 2))});`,
    `INSERT IGNORE INTO \`notifications\` (\`id\`, \`user_id\`, \`type\`, \`title\`, \`body\`, \`is_read\`, \`created_at\`) VALUES (${sqlVal(demoUuid("notif:welcome"))}, ${sqlVal(adminId)}, 'SYSTEM', 'HMB Life đã sẵn sàng trên Hostinger', 'CSDL MySQL, 20 khóa học Edu, 120 câu hỏi phỏng vấn và Thư viện Logo đã được đồng bộ đầy đủ.', 0, ${sqlVal(sqlDateOffset(0, 1))});`,
  );

  // 8. Platform v4 Seed: 8 Career Domains, 34 Subdomains, AI Governance Policy & Official Tests
  const sql017SeedSrc = fs
    .readFileSync(
      path.join(ROOT, "database", "017_platform_v4_hr_taxonomy_ai_governance.sql"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const seed017Idx = sql017SeedSrc.indexOf("-- 11. Default Seed:");
  if (seed017Idx >= 0) {
    lines.push("\n" + sql017SeedSrc.slice(seed017Idx).trim());
    lines.push("UPDATE `users` SET `is_root_admin` = 1 WHERE UPPER(`role`) = 'ADMIN';");
  }

  lines.push(`\nSET FOREIGN_KEY_CHECKS = 1;\n`);
  return lines.join("\n");
}

async function buildRichEnrichmentSql(adminId, courseIds) {
  const demoPassHash = await computeBcryptHash("Demo@2026!");
  const sql022Raw = fs
    .readFileSync(path.join(ROOT, "database", "022_real_auth_otp_and_google.sql"), "utf8")
    .replace(/\r\n/g, "\n")
    .trim();

  const lines = [];
  lines.push(`-- ============================================================================
-- HMB LIFE v10 — RICH VIETNAMESE ECOSYSTEM ENRICHMENT (100% Idempotent INSERT IGNORE)
-- Safe to import directly into an existing Hostinger DB (u791704644_LIFE01):
--   • Ensures v10 tables (auth_otp_codes, oauth_accounts, notification_preferences)
--   • Never deletes or overwrites your existing Admin account, companies, or jobs
--   • Enriches: +8 Experts (total 18), +5 Enterprises (total 12), +14 Jobs (total 36),
--     +30 Multi-topic RAG Chunks, +24 AI CV Screenings, +12 Interview Scorecards,
--     +6 Offers, +4 Onboardings 30-60-90, +8 Mock Interview Sessions & Turns,
--     +6 Official Practice Tests, +6 Career Goals, +10 Feed Posts + Comments,
--     +5 Rich Conversations (3-Pane Chat), +11 Categorized Notifications, 30d Traffic.
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

${sql022Raw}

SET @active_admin_id = COALESCE(
  (SELECT \`id\` FROM \`users\` WHERE UPPER(\`role\`)='ADMIN' AND \`deleted_at\` IS NULL ORDER BY \`is_root_admin\` DESC, \`created_at\` ASC LIMIT 1),
  ${sqlVal(adminId)}
);
`);

  // 1. Additional 8 Vietnamese Experts across all industries (total 18 demo experts)
  const EXTRA_USERS = [
    { key: "minhanh", email: "minhanh.sales@demo.hmblife.vn", username: "minhanh.sales", fullName: "Nguyễn Minh Anh", role: "RECRUITER", roleLabel: "HR Lead", star: "GOLD", headline: "Head of Sales & Talent · B2B SaaS Growth", loc: "TP. Hồ Chí Minh", about: "8 năm dẫn dắt đội ngũ kinh doanh B2B và tuyển dụng nhân sự chủ chốt cho các công ty công nghệ tại TP.HCM.", avatar: "/images/logos/logo-hr-talent.svg", cover: "/images/demo/cover-emerald.svg", work: { company: "TechNova Vietnam", pos: "Head of Sales & Talent", start: "2023-01-01", desc: "Xây dựng đội ngũ Account Executive tăng trưởng doanh thu ARR 190%." }, edu: { school: "Đại học Ngoại thương CS2 (FTU2)", degree: "Cử nhân", major: "Kinh doanh Quốc tế", gpa: 3.74, start: 2014, end: 2018 } },
    { key: "duchoang", email: "duchoang.pm@demo.hmblife.vn", username: "duchoang.pm", fullName: "Trần Đức Hoàng", role: "CANDIDATE", roleLabel: "SaaS Sales", star: "BLUE", headline: "Senior Account Executive · Enterprise SaaS & Cloud", loc: "Hà Nội", about: "Chuyên khai thác khách hàng khối doanh nghiệp lớn (Enterprise), đạt 132% chỉ tiêu doanh số 4 quý liên tiếp.", avatar: "/images/logos/logo-tech-saas.svg", cover: "/images/demo/cover-ocean.svg", work: { company: "KienViet Cloud", pos: "Senior Account Executive", start: "2023-06-01", desc: "Ký kết thành công 18 hợp đồng SaaS doanh nghiệp quy mô > 500 triệu/năm." }, edu: { school: "Đại học Kinh tế Quốc dân (NEU)", degree: "Cử nhân", major: "Quản trị Kinh doanh", gpa: 3.62, start: 2016, end: 2020 } },
    { key: "phuonglinh", email: "phuonglinh.cs@demo.hmblife.vn", username: "phuonglinh.cs", fullName: "Phạm Phương Linh", role: "CANDIDATE", roleLabel: "Customer Success", star: "BLUE", headline: "Customer Success Manager · SaaS Retention & Onboarding", loc: "TP. Hồ Chí Minh", about: "Đồng hành cùng hơn 150 khách hàng B2B nâng tỷ lệ gia hạn hợp đồng (Net Dollar Retention) đạt 118%.", avatar: "/images/logos/logo-creative-media.svg", cover: "/images/demo/cover-sunset.svg", work: { company: "NovaRetail Commerce", pos: "Customer Success Lead", start: "2023-03-01", desc: "Thiết kế quy trình onboarding 30 ngày giúp giảm 42% tỷ lệ rời bỏ." }, edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân", major: "Marketing", gpa: 3.68, start: 2017, end: 2021 } },
    { key: "quoctuan", email: "quoctuan.lead@demo.hmblife.vn", username: "quoctuan.lead", fullName: "Lê Quốc Tuấn", role: "CANDIDATE", roleLabel: "Agency Lead", star: "GREEN", headline: "Growth & Business Director · Digital Agency & Performance", loc: "Hà Nội", about: "6 năm điều hành chiến lược tăng trưởng thương hiệu và vận hành team 25 nhân sự tại các agency lớn.", avatar: "/images/logos/logo-ecommerce.svg", cover: "/images/demo/cover-indigo.svg", work: { company: "Khai Minh Digital", pos: "Business Director", start: "2022-05-01", desc: "Quản lý danh mục 30+ thương hiệu FMCG và EdTech hàng đầu Việt Nam." }, edu: { school: "Học viện Ngoại giao", degree: "Cử nhân", major: "Truyền thông Quốc tế", gpa: 3.71, start: 2015, end: 2019 } },
    { key: "thuhang", email: "thuhang.legal@demo.hmblife.vn", username: "thuhang.legal", fullName: "Võ Thu Hằng", role: "CANDIDATE", roleLabel: "Pháp chế Doanh nghiệp", star: "GOLD", headline: "Senior Legal Counsel · Fintech Compliance & Privacy (PDPA)", loc: "TP. Hồ Chí Minh", about: "Chuyên sâu tư vấn tuân thủ pháp lý Fintech, bảo vệ dữ liệu cá nhân (NĐ 13) và hợp đồng thương mại quốc tế.", avatar: "/images/logos/logo-legal-corp.svg", cover: "/images/demo/cover-teal.svg", work: { company: "Sài Gòn FinPay", pos: "Legal & Compliance Manager", start: "2022-09-01", desc: "Xây dựng khung tuân thủ bảo vệ dữ liệu cá nhân và thẩm định đối tác ngân hàng." }, edu: { school: "Đại học Luật TP.HCM", degree: "Cử nhân Luật", major: "Luật Thương mại Quốc tế", gpa: 3.81, start: 2014, end: 2018 } },
    { key: "giahuy", email: "giahuy.sec@demo.hmblife.vn", username: "giahuy.sec", fullName: "Ngô Gia Huy", role: "CANDIDATE", roleLabel: "Security Engineer", star: "GREEN", headline: "Application Security & DevSecOps Engineer · OWASP · CloudSec", loc: "Hà Nội", about: "Kiểm thử xâm nhập (Pentest), thiết kế kiến trúc Zero-Trust và tự động hóa quét lỗ hổng trong CI/CD.", avatar: "/images/logos/logo-ai-labs.svg", cover: "/images/demo/cover-slate.svg", work: { company: "CyberShield VN", pos: "Senior Security Engineer", start: "2023-02-01", desc: "Xây dựng tường lửa ứng dụng và kiểm toán bảo mật cho 12 hệ thống ngân hàng." }, edu: { school: "Học viện Kỹ thuật Mật mã", degree: "Kỹ sư", major: "An toàn Thông tin", gpa: 3.79, start: 2016, end: 2021 } },
    { key: "myduyen", email: "myduyen.qa@demo.hmblife.vn", username: "myduyen.qa", fullName: "Phan Mỹ Duyên", role: "CANDIDATE", roleLabel: "QA Lead", star: "BLUE", headline: "QA Automation Lead · Playwright · Performance & API Testing", loc: "Đà Nẵng", about: "Xây dựng bộ kiểm thử tự động giảm 70% thời gian regression test trước mỗi đợt phát hành sản phẩm.", avatar: "/images/logos/logo-edtech.svg", cover: "/images/demo/cover-emerald.svg", work: { company: "Danang TechHub", pos: "QA Automation Lead", start: "2022-10-01", desc: "Quản lý chất lượng cho hệ thống thương mại điện tử đa quốc gia." }, edu: { school: "Đại học Bách khoa Đà Nẵng", degree: "Kỹ sư", major: "Công nghệ Thông tin", gpa: 3.66, start: 2016, end: 2020 } },
    { key: "vanlong", email: "vanlong.supply@demo.hmblife.vn", username: "vanlong.supply", fullName: "Đinh Văn Long", role: "RECRUITER", roleLabel: "Operations Director", star: "GOLD", headline: "Supply Chain & Logistics Manager · Smart Warehousing", loc: "Hải Phòng", about: "Tối ưu chi phí kho bãi và vận tải container lạnh, ứng dụng WMS & phân tích dữ liệu dự báo tồn kho.", avatar: "/images/logos/logo-logistics.svg", cover: "/images/demo/cover-ocean.svg", work: { company: "Pacific Smart Logistics", pos: "Operations Manager", start: "2021-08-01", desc: "Giảm 18% thời gian giao hàng chặng cuối tại 14 tỉnh phía Bắc." }, edu: { school: "Đại học Hàng hải Việt Nam", degree: "Kỹ sư", major: "Logistics & Quản lý Chuỗi cung ứng", gpa: 3.58, start: 2014, end: 2018 } },
    { key: "thuha", email: "thuha.mkt@demo.hmblife.vn", username: "thuha.mkt", fullName: "Nguyễn Thu Hà", role: "CANDIDATE", roleLabel: "Performance Lead", star: "GREEN", headline: "Senior Performance Marketing Lead · Digital Growth & CRM", loc: "Hà Nội", about: "5+ năm tối ưu chiến dịch chuyển đổi đa kênh (Meta, Google, TikTok Ads) với ngân sách 1,2 tỷ/tháng và ROAS ổn định > 4.2x.", avatar: "/images/demo/avatar-huyen.svg", cover: "/images/demo/cover-sunset.svg", work: { company: "VietBrand Digital", pos: "Performance Marketing Lead", start: "2022-06-01", desc: "Tăng 185% lượng lead chất lượng B2B và giảm 31% chi phí CPA." }, edu: { school: "Đại học Ngoại thương (FTU)", degree: "Cử nhân", major: "Marketing Quốc tế", gpa: 3.76, start: 2016, end: 2020 } },
    { key: "tuananh", email: "tuananh.fe@demo.hmblife.vn", username: "tuananh.fe", fullName: "Phạm Tuấn Anh", role: "CANDIDATE", roleLabel: "Frontend Engineer", star: "BLUE", headline: "Senior Frontend & Mobile Engineer · Next.js · React Native · TypeScript", loc: "TP. Hồ Chí Minh", about: "4+ năm phát triển giao diện web hiệu năng cao đạt Core Web Vitals 98+, tối ưu SEO & trải nghiệm di động mượt mà.", avatar: "/images/demo/avatar-khoi.svg", cover: "/images/demo/cover-emerald.svg", work: { company: "CloudNine Software", pos: "Senior Frontend Developer", start: "2023-01-01", desc: "Xây dựng cổng quản trị doanh nghiệp phục vụ 80.000 người dùng hoạt động hàng ngày." }, edu: { school: "Đại học Công nghệ Thông tin (UIT)", degree: "Kỹ sư", major: "Kỹ thuật Phần mềm", gpa: 3.69, start: 2017, end: 2021 } },
    { key: "lananh", email: "lananh.hr@demo.hmblife.vn", username: "lananh.hr", fullName: "Hoàng Lan Anh", role: "CANDIDATE", roleLabel: "HRBP Senior", star: "GOLD", headline: "Senior HR Business Partner (HRBP) · Talent & Compensation", loc: "TP. Hồ Chí Minh", about: "6 năm xây dựng hệ thống đánh giá năng lực OKR, khung lương thưởng 3P và chiến lược giữ chân nhân sự Tech/Sales.", avatar: "/images/demo/avatar-linh.svg", cover: "/images/demo/cover-teal.svg", work: { company: "VietFin Capital", pos: "HR Business Partner", start: "2022-03-01", desc: "Giảm tỷ lệ nghỉ việc tự nguyện khối công nghệ từ 22% xuống 9,5%/năm." }, edu: { school: "Đại học Kinh tế TP.HCM (UEH)", degree: "Cử nhân", major: "Quản trị Nguồn nhân lực", gpa: 3.73, start: 2015, end: 2019 } },
    { key: "minhduc", email: "minhduc.data@demo.hmblife.vn", username: "minhduc.data", fullName: "Trịnh Minh Đức", role: "CANDIDATE", roleLabel: "Data Engineer", star: "BLUE", headline: "Senior Data & Analytics Engineer · Python · SQL · Airflow · BigQuery", loc: "Hà Nội", about: "Thiết kế kho dữ liệu Lakehouse xử lý 120 triệu bản ghi/ngày, xây dựng dashboard điều hành thời gian thực cho ban lãnh đạo.", avatar: "/images/demo/avatar-bao.svg", cover: "/images/demo/cover-indigo.svg", work: { company: "VietFin Capital", pos: "Data Engineer", start: "2022-11-01", desc: "Rút ngắn thời gian tổng hợp báo cáo tài chính từ 4 giờ xuống 8 phút." }, edu: { school: "Đại học Bách Khoa Hà Nội (HUST)", degree: "Kỹ sư", major: "Khoa học Máy tính", gpa: 3.82, start: 2017, end: 2021 } },
  ];

  lines.push(`-- 1. Enriched Vietnamese Expert Profiles (+8 members -> 18 total)`);
  const extraUserIds = new Map();
  const extraCvIds = new Map();
  for (let i = 0; i < EXTRA_USERS.length; i++) {
    const u = EXTRA_USERS[i];
    const uid = demoUuid(`rich-user:${u.key}`);
    const cvId = demoUuid(`rich-cv:${u.key}`);
    extraUserIds.set(u.key, uid);
    extraCvIds.set(u.key, cvId);
    lines.push(
      `INSERT IGNORE INTO \`users\` (\`id\`, \`email\`, \`username\`, \`password_hash\`, \`role\`, \`role_label\`, \`is_verified\`, \`verification_status\`, \`star_tier\`, \`star_tier_mode\`, \`can_create_company\`, \`created_at\`) VALUES (${sqlVal(uid)}, ${sqlVal(u.email)}, ${sqlVal(u.username)}, ${sqlVal(demoPassHash)}, ${sqlVal(u.role)}, ${sqlVal(u.roleLabel)}, 1, 'FULL_VERIFIED', ${sqlVal(u.star)}, 'AUTO', 1, ${sqlVal(sqlDateOffset(28 - i * 2))});`,
      `INSERT IGNORE INTO \`user_profiles\` (\`user_id\`, \`full_name\`, \`headline\`, \`about\`, \`avatar_url\`, \`cover_url\`, \`location\`, \`public_slug\`, \`profile_completeness\`) VALUES (${sqlVal(uid)}, ${sqlVal(u.fullName)}, ${sqlVal(u.headline)}, ${sqlVal(u.about)}, ${sqlVal(u.avatar)}, ${sqlVal(u.cover)}, ${sqlVal(u.loc)}, ${sqlVal(u.username)}, 95);`,
      `INSERT IGNORE INTO \`privacy_settings\` (\`user_id\`, \`profile_visibility\`, \`allow_messages\`, \`show_connections\`) VALUES (${sqlVal(uid)}, 'PUBLIC', 'EVERYONE', 1);`,
      `INSERT IGNORE INTO \`work_experiences\` (\`id\`, \`user_id\`, \`company\`, \`position\`, \`start_date\`, \`is_current\`, \`description\`) VALUES (${sqlVal(demoUuid(`rich-work:${u.key}`))}, ${sqlVal(uid)}, ${sqlVal(u.work.company)}, ${sqlVal(u.work.pos)}, ${sqlVal(u.work.start)}, 1, ${sqlVal(u.work.desc)});`,
      `INSERT IGNORE INTO \`educations\` (\`id\`, \`user_id\`, \`school\`, \`degree\`, \`major\`, \`gpa\`, \`start_year\`, \`end_year\`) VALUES (${sqlVal(demoUuid(`rich-edu:${u.key}`))}, ${sqlVal(uid)}, ${sqlVal(u.edu.school)}, ${sqlVal(u.edu.degree)}, ${sqlVal(u.edu.major)}, ${u.edu.gpa}, ${u.edu.start}, ${u.edu.end});`,
      `INSERT IGNORE INTO \`cv_files\` (\`id\`, \`user_id\`, \`file_url\`, \`file_name\`, \`file_size\`, \`is_primary\`, \`extracted_text\`) VALUES (${sqlVal(cvId)}, ${sqlVal(uid)}, ${sqlVal(`/demo/cv-${u.key}.pdf`)}, ${sqlVal(`CV_${u.fullName.replace(/\s+/g, "_")}_2026.pdf`)}, ${215040 + i * 14320}, 1, ${sqlVal(`${u.fullName} — ${u.headline}. ${u.about} Kinh nghiệm: ${u.work.pos} tại ${u.work.company}.`)});`,
    );
  }

  // Pending & Accepted Connections with active Admin so Network & Notifications feel alive
  lines.push(`\n-- 2. Live Connections (Accepted + Pending Requests for Admin)`);
  for (const key of ["minhanh", "duchoang"]) {
    lines.push(
      `INSERT IGNORE INTO \`connections\` (\`id\`, \`requester_id\`, \`addressee_id\`, \`status\`) VALUES (${sqlVal(demoUuid(`rich-conn-pending:${key}`))}, ${sqlVal(extraUserIds.get(key))}, @active_admin_id, 'PENDING');`,
    );
  }
  for (const key of ["quoctuan", "thuhang", "giahuy", "myduyen"]) {
    lines.push(
      `INSERT IGNORE INTO \`connections\` (\`id\`, \`requester_id\`, \`addressee_id\`, \`status\`) VALUES (${sqlVal(demoUuid(`rich-conn-ok:${key}`))}, ${sqlVal(extraUserIds.get(key))}, @active_admin_id, 'ACCEPTED');`,
    );
  }

  // 3. Additional 5 Verified & Domain-Verified Enterprises + Multi-Topic RAG Knowledge
  const EXTRA_COMPANIES = [
    { key: "technova", name: "TechNova Vietnam", slug: "technova-vietnam", industry: "Công nghệ & SaaS", tier: "BUSINESS_VERIFIED", maxJobs: 100, verified: 1, owner: "Nguyễn Minh Anh", director: "Trần Quang Hải", phone: "028 7300 8899", size: "150 - 300 nhân sự", year: 2020, addr: "Quận 2, TP. Thủ Đức", web: "https://technova.example.vn", tax: "0316224488", email: "hr@technova.example.vn", logo: "/images/logos/logo-tech-saas.svg", cover: "/images/demo/cover-emerald.svg", ownerUser: "minhanh", desc: "Công ty SaaS B2B hàng đầu cung cấp nền tảng CRM, tự động hóa bán hàng và AI phân tích hành trình khách hàng cho 2.400 doanh nghiệp Việt Nam." },
    { key: "cybershield", name: "CyberShield VN", slug: "cybershield-vn", industry: "An ninh mạng & Cloud", tier: "BUSINESS_VERIFIED", maxJobs: 100, verified: 1, owner: "Ngô Gia Huy", director: "Lê Minh Đức", phone: "024 7100 6622", size: "80 - 150 nhân sự", year: 2021, addr: "Cầu Giấy, Hà Nội", web: "https://cybershield.example.vn", tax: "0109551122", email: "talent@cybershield.example.vn", logo: "/images/logos/logo-ai-labs.svg", cover: "/images/demo/cover-slate.svg", ownerUser: "giahuy", desc: "Đơn vị tiên phong giải pháp bảo mật ứng dụng Zero-Trust, SOC 24/7 và kiểm toán an toàn thông tin cho khối ngân hàng và thương mại điện tử." },
    { key: "pacificlogix", name: "Pacific Smart Logistics", slug: "pacific-smart-logistics", industry: "Logistics & Chuỗi cung ứng", tier: "DOMAIN_VERIFIED", maxJobs: 12, verified: 1, owner: "Đinh Văn Long", director: "Phạm Văn Hùng", phone: "0225 388 9911", size: "250 - 500 nhân sự", year: 2016, addr: "Hải An, Hải Phòng", web: "https://pacificlogix.example.vn", tax: "0201748821", email: "hr@pacificlogix.example.vn", logo: "/images/logos/logo-logistics.svg", cover: "/images/demo/cover-ocean.svg", ownerUser: "vanlong", desc: "Hệ thống kho thông minh tích hợp IoT và vận tải container đa phương thức kết nối cảng Hải Phòng — Hà Nội — Bắc Ninh." },
    { key: "solargreen", name: "SolarGreen ESG Energy", slug: "solargreen-esg-energy", industry: "Năng lượng Xanh & ESG", tier: "DOMAIN_VERIFIED", maxJobs: 12, verified: 1, owner: "Võ Thu Hằng", director: "Nguyễn Hoàng Sơn", phone: "028 3899 4455", size: "100 - 200 nhân sự", year: 2021, addr: "Quận 7, TP. Hồ Chí Minh", web: "https://solargreen.example.vn", tax: "0316992201", email: "careers@solargreen.example.vn", logo: "/images/logos/logo-green-energy.svg", cover: "/images/demo/cover-teal.svg", ownerUser: "thuhang", desc: "Phát triển dự án điện mặt trời áp mái khu công nghiệp và nền tảng đo lường tín chỉ carbon ESG cho doanh nghiệp sản xuất." },
    { key: "aurora", name: "Aurora Creative Studio", slug: "aurora-creative-studio", industry: "Truyền thông & Thiết kế", tier: "INSTANT", maxJobs: 2, verified: 0, owner: "Lê Quốc Tuấn", director: "Lê Quốc Tuấn", phone: "024 3999 1212", size: "20 - 50 nhân sự", year: 2024, addr: "Đống Đa, Hà Nội", web: "https://aurora.example.vn", tax: null, email: "jobs@aurora.example.vn", logo: "/images/logos/logo-creative-media.svg", cover: "/images/demo/cover-sunset.svg", ownerUser: "quoctuan", desc: "Studio thiết kế nhận diện thương hiệu, UI/UX sản phẩm số và sản xuất nội dung chiến dịch sáng tạo cho các startup công nghệ." },
    { key: "vietfin", name: "VietFin Capital", slug: "vietfin-capital", industry: "Tài chính & Đầu tư Số", tier: "BUSINESS_VERIFIED", maxJobs: 100, verified: 1, owner: "Hoàng Lan Anh", director: "Nguyễn Quốc Dũng", phone: "028 7301 5566", size: "200 - 400 nhân sự", year: 2019, addr: "Quận 1, TP. Hồ Chí Minh", web: "https://vietfin.example.vn", tax: "0315887744", email: "careers@vietfin.example.vn", logo: "/images/logos/logo-fintech.svg", cover: "/images/demo/cover-ocean.svg", ownerUser: "lananh", desc: "Tổ chức công nghệ tài chính cung cấp giải pháp quản trị dòng tiền doanh nghiệp, phân tích dữ liệu tín dụng và đầu tư số minh bạch." },
    { key: "cloudnine", name: "CloudNine Software", slug: "cloudnine-software", industry: "Công nghệ & Phần mềm", tier: "BUSINESS_VERIFIED", maxJobs: 100, verified: 1, owner: "Phạm Tuấn Anh", director: "Trần Thanh Bình", phone: "024 7302 9900", size: "120 - 250 nhân sự", year: 2020, addr: "Thanh Xuân, Hà Nội", web: "https://cloudnine.example.vn", tax: "0109443322", email: "hr@cloudnine.example.vn", logo: "/images/logos/logo-cloud-infra.svg", cover: "/images/demo/cover-indigo.svg", ownerUser: "tuananh", desc: "Đơn vị phát triển phần mềm SaaS đa nền tảng, giải pháp thương mại điện tử headless và hạ tầng AI doanh nghiệp cho thị trường Việt Nam & APAC." },
    { key: "medtechasia", name: "MedTech Asia Vietnam", slug: "medtech-asia-vietnam", industry: "Y tế số & Công nghệ Sinh học", tier: "DOMAIN_VERIFIED", maxJobs: 12, verified: 1, owner: "Nguyễn Thu Hà", director: "Bác sĩ Lê Minh Tâm", phone: "028 3911 2288", size: "80 - 150 nhân sự", year: 2022, addr: "Quận 3, TP. Hồ Chí Minh", web: "https://medtechasia.example.vn", tax: "0317445511", email: "talent@medtechasia.example.vn", logo: "/images/logos/logo-healthtech.svg", cover: "/images/demo/cover-teal.svg", ownerUser: "thuha", desc: "Hệ sinh thái quản lý phòng khám thông minh, chẩn đoán hình ảnh hỗ trợ AI và chăm sóc sức khỏe chủ động từ xa." },
  ];

  const extraCompIds = new Map();
  lines.push(`\n-- 3. Additional Enterprises (+5 -> 12 total) & Multi-Topic RAG Knowledge`);
  for (const c of EXTRA_COMPANIES) {
    const cid = demoUuid(`rich-company:${c.key}`);
    extraCompIds.set(c.key, cid);
    const ownerUid = extraUserIds.get(c.ownerUser) || adminId;
    lines.push(
      `INSERT IGNORE INTO \`companies\` (\`id\`, \`name\`, \`slug\`, \`logo_url\`, \`cover_url\`, \`website\`, \`industry\`, \`size_range\`, \`founded_year\`, \`address\`, \`description\`, \`owner_name\`, \`director_name\`, \`contact_phone\`, \`is_verified\`, \`org_type\`, \`approval_status\`, \`verification_tier\`, \`max_active_jobs\`, \`tax_code\`, \`business_email\`, \`approved_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(c.name)}, ${sqlVal(c.slug)}, ${sqlVal(c.logo)}, ${sqlVal(c.cover)}, ${sqlVal(c.web)}, ${sqlVal(c.industry)}, ${sqlVal(c.size)}, ${c.year}, ${sqlVal(c.addr)}, ${sqlVal(c.desc)}, ${sqlVal(c.owner)}, ${sqlVal(c.director)}, ${sqlVal(c.phone)}, ${c.verified}, 'ENTERPRISE', 'APPROVED', ${sqlVal(c.tier)}, ${c.maxJobs}, ${sqlVal(c.tax)}, ${sqlVal(c.email)}, ${sqlVal(sqlDateOffset(10))});`,
      `INSERT IGNORE INTO \`company_members\` (\`company_id\`, \`user_id\`, \`role\`, \`department\`, \`joined_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(ownerUid)}, 'OWNER', 'Ban Điều hành', ${sqlVal(sqlDateOffset(14))});`,
      `INSERT IGNORE INTO \`company_wallets\` (\`company_id\`, \`balance_vnd\`, \`total_deposited_vnd\`, \`total_spent_vnd\`, \`plan_tier\`, \`cv_credits\`) VALUES (${sqlVal(cid)}, 22000000, 30000000, 8000000, 'GROWTH', 80);`,
    );
    const ragTopics = [
      ["OVERVIEW", `Tổng quan & Định vị ${c.name}`, `${c.name} hoạt động trong lĩnh vực ${c.industry} (${c.size}), thành lập năm ${c.year} tại ${c.addr}. ${c.desc}`],
      ["INTERVIEW_PROCESS", `Quy trình phỏng vấn tại ${c.name}`, `Quy trình tuyển dụng chuẩn tại ${c.name} gồm 3 vòng trong 7 ngày làm việc: (1) Sơ vấn HR 20 phút đánh giá định hướng & văn hóa; (2) Phỏng vấn chuyên môn thực chiến 45 phút cùng Hiring Manager theo khung STAR; (3) Trao đổi kỳ vọng & Offer cùng Giám đốc ${c.director}.`],
      ["COMPENSATION", `Chính sách đãi ngộ & Phúc lợi ${c.name}`, `Nhân sự tại ${c.name} nhận lương tháng 13, thưởng hiệu suất quý, gói bảo hiểm sức khỏe cao cấp, ngân sách học tập 12.000.000 VNĐ/năm và lịch làm việc Hybrid linh hoạt 2 ngày/tuần.`],
      ["CULTURE", `Văn hóa làm việc tại ${c.name}`, `${c.name} đề cao minh bạch dữ liệu, phản hồi thẳng thắn mang tính xây dựng, review năng lực 6 tháng/lần và trao quyền tự chủ cho đội ngũ trẻ.`],
    ];
    for (const [topic, title, content] of ragTopics) {
      const hash = crypto.createHash("sha256").update(`${c.key}:${topic}:${content}`).digest("hex");
      lines.push(
        `INSERT IGNORE INTO \`company_knowledge_chunks\` (\`id\`, \`company_id\`, \`topic\`, \`title\`, \`content\`, \`source_url\`, \`content_hash\`, \`verified\`, \`visibility\`, \`trust_tier\`, \`status\`) VALUES (${sqlVal(detUuid(`rich-rag:${c.key}:${topic}`))}, ${sqlVal(cid)}, ${sqlVal(topic)}, ${sqlVal(title)}, ${sqlVal(content)}, ${sqlVal(c.web)}, ${sqlVal(hash)}, 1, 'PUBLIC', 'OFFICIAL', 'ACTIVE');`,
      );
    }
  }
  // Attach active admin as ADMIN of multiple verified enterprises so Admin Workspace can switch & inspect CVs across companies!
  for (const coKey of ["technova", "cybershield", "vietfin", "cloudnine", "solargreen"]) {
    lines.push(
      `INSERT IGNORE INTO \`company_members\` (\`company_id\`, \`user_id\`, \`role\`, \`department\`, \`joined_at\`) VALUES (${sqlVal(extraCompIds.get(coKey))}, @active_admin_id, 'ADMIN', 'Điều hành Tuyển dụng', ${sqlVal(sqlDateOffset(10))});`,
    );
  }

  // 4. Additional 14 Active Jobs (total 36) covering all industries + urgent roles
  const EXTRA_JOBS = [
    { key: "tn-b2b-lead", co: "technova", title: "Trưởng nhóm Kinh doanh B2B SaaS (Account Executive Lead)", cat: "Kinh doanh", level: "LEAD", remote: 1, min: 30000000, max: 52000000, loc: "TP. Hồ Chí Minh", urgent: 1, skills: ["B2B Sales", "SaaS", "CRM", "Đàm phán"] },
    { key: "tn-fullstack", co: "technova", title: "Senior Full-Stack Developer (Next.js / NestJS)", cat: "IT / Phần mềm", level: "SENIOR", remote: 1, min: 36000000, max: 56000000, loc: "TP. Hồ Chí Minh", urgent: 1, skills: ["Next.js", "TypeScript", "NestJS", "MySQL"] },
    { key: "tn-csm", co: "technova", title: "Customer Success Manager (Enterprise)", cat: "Kinh doanh", level: "MID", remote: 1, min: 22000000, max: 34000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["Customer Success", "Onboarding", "SaaS", "CRM"] },
    { key: "tn-ba", co: "technova", title: "Senior Business Analyst (CRM & Analytics)", cat: "Sản phẩm", level: "SENIOR", remote: 1, min: 28000000, max: 42000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["BPMN", "SQL", "Product Discovery", "Agile"] },
    { key: "cs-appsec", co: "cybershield", title: "Application Security Engineer (Pentest & OWASP)", cat: "IT / Phần mềm", level: "SENIOR", remote: 1, min: 40000000, max: 65000000, loc: "Hà Nội", urgent: 1, skills: ["OWASP", "Pentest", "Burp Suite", "DevSecOps"] },
    { key: "cs-soc", co: "cybershield", title: "SOC Analyst Tier 2 (SIEM & Threat Hunting)", cat: "IT / Phần mềm", level: "MID", remote: 0, min: 24000000, max: 36000000, loc: "Hà Nội", urgent: 0, skills: ["SIEM", "Threat Hunting", "Linux", "Incident Response"] },
    { key: "cs-cloudsec", co: "cybershield", title: "Cloud Security Architect (AWS / GCP)", cat: "IT / Phần mềm", level: "LEAD", remote: 1, min: 50000000, max: 80000000, loc: "Hà Nội", urgent: 1, skills: ["AWS Security", "Zero-Trust", "Kubernetes", "IAM"] },
    { key: "pl-ops", co: "pacificlogix", title: "Quản lý Vận hành Kho thông minh (WMS Manager)", cat: "Logistics", level: "MANAGER", remote: 0, min: 28000000, max: 42000000, loc: "Hải Phòng", urgent: 0, skills: ["WMS", "Supply Chain", "Lean Six Sigma", "Excel"] },
    { key: "pl-customs", co: "pacificlogix", title: "Chuyên viên Xuất nhập khẩu & Thủ tục Hải quan", cat: "Pháp chế & XNK", level: "MID", remote: 0, min: 16000000, max: 24000000, loc: "Hải Phòng", urgent: 0, skills: ["Xuất nhập khẩu", "HS Code", "VNACCS", "Incoterms"] },
    { key: "sg-esg", co: "solargreen", title: "Chuyên viên Tư vấn ESG & Kiểm kê Khí nhà kính", cat: "Tài chính", level: "MID", remote: 1, min: 22000000, max: 35000000, loc: "TP. Hồ Chí Minh", urgent: 1, skills: ["ESG", "ISO 14064", "Carbon Accounting", "Data Analysis"] },
    { key: "sg-legal", co: "solargreen", title: "Chuyên viên Pháp chế Dự án & Hợp đồng PPA", cat: "Pháp chế & XNK", level: "SENIOR", remote: 0, min: 26000000, max: 40000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["Hợp đồng Thương mại", "Pháp chế Dự án", "Năng lượng", "Compliance"] },
    { key: "au-uiux", co: "aurora", title: "Product Designer (UI/UX & Design System)", cat: "Thiết kế", level: "MID", remote: 1, min: 20000000, max: 32000000, loc: "Hà Nội", urgent: 0, skills: ["Figma", "Design System", "Prototyping", "Mobile UX"] },
    { key: "au-motion", co: "aurora", title: "Motion & Brand Visual Designer", cat: "Thiết kế", level: "JUNIOR", remote: 1, min: 14000000, max: 22000000, loc: "Hà Nội", urgent: 0, skills: ["After Effects", "Figma", "Brand Identity", "Typography"] },
    { key: "tn-hrbp", co: "technova", title: "HR Business Partner (Tech & Sales)", cat: "Nhân sự", level: "MID", remote: 1, min: 22000000, max: 34000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["HRBP", "OKRs", "C&B", "Talent Retention"] },
    { key: "vf-data", co: "vietfin", title: "Senior Data Engineer (BigQuery / Airflow / SQL)", cat: "IT / Phần mềm", level: "SENIOR", remote: 1, min: 38000000, max: 58000000, loc: "TP. Hồ Chí Minh", urgent: 1, skills: ["Python", "SQL", "Airflow", "BigQuery"] },
    { key: "vf-fpa", co: "vietfin", title: "Trưởng phòng Phân tích Tài chính & Đầu tư (FP&A Lead)", cat: "Tài chính", level: "LEAD", remote: 0, min: 42000000, max: 65000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["FP&A", "Financial Modeling", "CFA", "Risk"] },
    { key: "c9-fe", co: "cloudnine", title: "Senior Frontend Engineer (Next.js / Performance)", cat: "IT / Phần mềm", level: "SENIOR", remote: 1, min: 34000000, max: 52000000, loc: "Hà Nội", urgent: 1, skills: ["Next.js", "React", "TypeScript", "Web Vitals"] },
    { key: "c9-mkt", co: "cloudnine", title: "Growth & Performance Marketing Manager (B2B SaaS)", cat: "Marketing", level: "MANAGER", remote: 1, min: 28000000, max: 44000000, loc: "Hà Nội", urgent: 1, skills: ["Performance Ads", "CRM", "B2B Growth", "GA4"] },
    { key: "mt-ba", co: "medtechasia", title: "Senior Product BA (Hệ thống Phòng khám AI)", cat: "Sản phẩm", level: "SENIOR", remote: 1, min: 26000000, max: 40000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["Product BA", "Healthcare", "SQL", "Agile"] },
    { key: "mt-qa", co: "medtechasia", title: "QA Automation Lead (Playwright & API Security)", cat: "IT / Phần mềm", level: "LEAD", remote: 1, min: 30000000, max: 46000000, loc: "TP. Hồ Chí Minh", urgent: 0, skills: ["Playwright", "API Testing", "CI/CD", "TypeScript"] },
  ];

  const extraJobIds = new Map();
  lines.push(`\n-- 4. Additional Active Jobs (+14 -> 36 total)`);
  for (let i = 0; i < EXTRA_JOBS.length; i++) {
    const j = EXTRA_JOBS[i];
    const cid = extraCompIds.get(j.co);
    const jid = demoUuid(`rich-job:${j.key}`);
    extraJobIds.set(j.key, jid);
    const coObj = EXTRA_COMPANIES.find((c) => c.key === j.co);
    const desc = `Cơ hội nghề nghiệp tại ${coObj?.name}: ${j.title}.\n\nMô tả công việc:\n• Trực tiếp triển khai các mục tiêu trọng tâm cùng đội ngũ sản phẩm/kinh doanh.\n• Đo lường hiệu quả định lượng theo OKR hàng quý và chủ động đề xuất cải tiến.\n\nYêu cầu & Quyền lợi:\n• Kinh nghiệm thực chiến phù hợp cấp bậc ${j.level}, tư duy giải quyết vấn đề rõ ràng.\n• Thu nhập ${(j.min / 1e6).toFixed(0)} – ${(j.max / 1e6).toFixed(0)} triệu VNĐ + thưởng quý + bảo hiểm sức khỏe cao cấp.`;
    lines.push(
      `INSERT IGNORE INTO \`jobs\` (\`id\`, \`company_id\`, \`created_by\`, \`title\`, \`description\`, \`job_type\`, \`level\`, \`experience_level\`, \`category\`, \`is_remote\`, \`min_salary\`, \`max_salary\`, \`salary_currency\`, \`location\`, \`required_skills\`, \`status\`, \`slug\`, \`views_count\`, \`authenticity_score\`, \`is_urgent\`, \`published_at\`, \`expires_at\`) VALUES (${sqlVal(jid)}, ${sqlVal(cid)}, @active_admin_id, ${sqlVal(j.title)}, ${sqlVal(desc)}, 'FULL_TIME', ${sqlVal(j.level)}, ${sqlVal(j.level)}, ${sqlVal(j.cat)}, ${j.remote}, ${j.min}, ${j.max}, 'VND', ${sqlVal(j.loc)}, ${sqlVal(j.skills)}, 'ACTIVE', ${sqlVal(`${j.key}-${jid.slice(0, 6)}`)}, ${120 + i * 24}, 94, ${j.urgent}, ${sqlVal(sqlDateOffset(i % 9))}, ${sqlVal(sqlDateOffset(-60))});`,
    );
  }

  // 5. Enriched Applications + AI CV Screening + Status History + Scorecards + Offers + Onboardings
  lines.push(`\n-- 5. Applications (CV mới & CV đã xem across multiple enterprises), AI Screenings, Scorecards & Offers`);
  const richApps = [
    // TechNova Vietnam (mix of CV mới + CV đã xem + Phỏng vấn)
    { key: "a1", user: "duchoang", job: "tn-b2b-lead", status: "INTERVIEW", score: 91, grade: "A", rec: "STRONG_YES", matched: ["B2B Sales", "SaaS", "CRM", "Đàm phán"], missing: ["Quản lý team >10 người"], exp: "4 năm B2B SaaS", sal: "38 - 45 triệu" },
    { key: "a2", user: "quoctuan", job: "tn-b2b-lead", status: "INTERVIEW", score: 89, grade: "A-", rec: "YES", matched: ["B2B Sales", "Đàm phán", "Agency Lead"], missing: ["CRM HubSpot"], exp: "5 năm Agency Lead", sal: "42 - 50 triệu" },
    { key: "a3", user: "phuonglinh", job: "tn-csm", status: "HR_REVIEW", score: 84, grade: "B+", rec: "YES", matched: ["Customer Success", "Onboarding", "SaaS"], missing: ["SQL cơ bản"], exp: "3 năm Customer Success", sal: "25 - 30 triệu" },
    { key: "a5", user: "myduyen", job: "tn-fullstack", status: "APPLIED", score: 78, grade: "B", rec: "MAYBE", matched: ["TypeScript", "API Testing", "CI/CD"], missing: ["NestJS Production"], exp: "4 năm QA/FE", sal: "28 - 34 triệu" },
    { key: "a7", user: "tuananh", job: "tn-fullstack", status: "APPLIED", score: 93, grade: "A+", rec: "STRONG_YES", matched: ["Next.js", "TypeScript", "MySQL"], missing: [], exp: "4 năm Senior FE/FS", sal: "40 - 48 triệu" },
    { key: "a8", user: "lananh", job: "tn-hrbp", status: "APPLIED", score: 90, grade: "A", rec: "STRONG_YES", matched: ["HRBP", "OKRs", "C&B", "Talent Retention"], missing: [], exp: "6 năm HRBP", sal: "30 - 34 triệu" },
    { key: "a9", user: "minhduc", job: "tn-ba", status: "HR_REVIEW", score: 86, grade: "A-", rec: "YES", matched: ["SQL", "Data Analytics", "Agile"], missing: ["BPMN chuyên sâu"], exp: "4 năm Data/BA", sal: "32 - 38 triệu" },
    // CyberShield VN
    { key: "a4", user: "giahuy", job: "cs-appsec", status: "OFFER", score: 94, grade: "A+", rec: "STRONG_YES", matched: ["OWASP", "Pentest", "DevSecOps", "Zero-Trust"], missing: [], exp: "5 năm AppSec", sal: "52 - 60 triệu" },
    { key: "a10", user: "tuananh", job: "cs-appsec", status: "APPLIED", score: 81, grade: "B+", rec: "YES", matched: ["OWASP", "TypeScript", "CI/CD"], missing: ["Burp Suite Pro"], exp: "4 năm Web Security", sal: "42 - 50 triệu" },
    { key: "a11", user: "minhduc", job: "cs-soc", status: "APPLIED", score: 79, grade: "B", rec: "MAYBE", matched: ["Linux", "SQL", "Data Monitoring"], missing: ["SIEM Enterprise"], exp: "4 năm Data & Ops", sal: "28 - 34 triệu" },
    { key: "a12", user: "myduyen", job: "cs-soc", status: "HR_REVIEW", score: 82, grade: "B+", rec: "YES", matched: ["Incident Response", "API Security", "CI/CD"], missing: ["Threat Hunting"], exp: "4 năm QA Security", sal: "26 - 32 triệu" },
    // SolarGreen ESG Energy
    { key: "a6", user: "thuhang", job: "sg-legal", status: "HIRED", score: 92, grade: "A", rec: "STRONG_YES", matched: ["Pháp chế Dự án", "Hợp đồng Thương mại", "Compliance"], missing: [], exp: "6 năm Legal Counsel", sal: "36 - 40 triệu" },
    { key: "a13", user: "thuha", job: "sg-esg", status: "APPLIED", score: 83, grade: "B+", rec: "YES", matched: ["Data Analysis", "Báo cáo B2B", "ESG"], missing: ["ISO 14064"], exp: "5 năm Growth & Data", sal: "26 - 32 triệu" },
    { key: "a14", user: "phuonglinh", job: "sg-esg", status: "APPLIED", score: 80, grade: "B", rec: "MAYBE", matched: ["Data Analysis", "B2B Stakeholder"], missing: ["Carbon Accounting"], exp: "3 năm CS & Ops", sal: "22 - 28 triệu" },
    // VietFin Capital
    { key: "a15", user: "minhduc", job: "vf-data", status: "APPLIED", score: 95, grade: "A+", rec: "STRONG_YES", matched: ["Python", "SQL", "Airflow", "BigQuery"], missing: [], exp: "4 năm Data Engineer", sal: "45 - 52 triệu" },
    { key: "a16", user: "tuananh", job: "vf-data", status: "HR_REVIEW", score: 82, grade: "B+", rec: "YES", matched: ["SQL", "TypeScript", "Analytics"], missing: ["Airflow"], exp: "4 năm Fullstack/Data", sal: "38 - 45 triệu" },
    { key: "a17", user: "thuhang", job: "vf-fpa", status: "INTERVIEW", score: 88, grade: "A-", rec: "YES", matched: ["Compliance", "Risk", "Financial Analysis"], missing: ["CFA Level 2"], exp: "6 năm Fintech", sal: "46 - 55 triệu" },
    { key: "a18", user: "duchoang", job: "vf-fpa", status: "APPLIED", score: 77, grade: "B", rec: "MAYBE", matched: ["Financial Modeling", "B2B Finance"], missing: ["CFA"], exp: "4 năm Enterprise", sal: "40 - 46 triệu" },
    // CloudNine Software
    { key: "a19", user: "tuananh", job: "c9-fe", status: "INTERVIEW", score: 94, grade: "A+", rec: "STRONG_YES", matched: ["Next.js", "React", "TypeScript", "Web Vitals"], missing: [], exp: "4 năm Senior FE", sal: "42 - 48 triệu" },
    { key: "a20", user: "thuha", job: "c9-mkt", status: "APPLIED", score: 92, grade: "A", rec: "STRONG_YES", matched: ["Performance Ads", "CRM", "B2B Growth", "GA4"], missing: [], exp: "5 năm Performance Lead", sal: "34 - 40 triệu" },
    { key: "a21", user: "quoctuan", job: "c9-mkt", status: "HR_REVIEW", score: 89, grade: "A-", rec: "YES", matched: ["B2B Growth", "Performance Ads", "Agency Lead"], missing: [], exp: "6 năm Growth Director", sal: "38 - 44 triệu" },
    { key: "a22", user: "myduyen", job: "c9-fe", status: "APPLIED", score: 80, grade: "B", rec: "MAYBE", matched: ["TypeScript", "React", "Playwright"], missing: ["Next.js SSR"], exp: "4 năm QA/FE", sal: "30 - 36 triệu" },
    // MedTech Asia Vietnam
    { key: "a23", user: "myduyen", job: "mt-qa", status: "APPLIED", score: 93, grade: "A+", rec: "STRONG_YES", matched: ["Playwright", "API Testing", "CI/CD", "TypeScript"], missing: [], exp: "4 năm QA Lead", sal: "34 - 42 triệu" },
    { key: "a24", user: "phuonglinh", job: "mt-ba", status: "HR_REVIEW", score: 85, grade: "B+", rec: "YES", matched: ["Product BA", "Agile", "Onboarding"], missing: ["Healthcare EMR"], exp: "3 năm CS/BA", sal: "28 - 34 triệu" },
  ];

  for (let i = 0; i < richApps.length; i++) {
    const a = richApps[i];
    const appId = demoUuid(`rich-app:${a.key}`);
    const uid = extraUserIds.get(a.user);
    const cvId = extraCvIds.get(a.user);
    const jid = extraJobIds.get(a.job);
    const uObj = EXTRA_USERS.find((x) => x.key === a.user);
    const snap = {
      fullName: uObj?.fullName,
      email: uObj?.email,
      phone: `090${410 + i * 11}${720 + i * 7}`,
      headline: uObj?.headline,
      yearsExperience: a.exp,
      expectedSalary: a.sal,
    };
    lines.push(
      `INSERT IGNORE INTO \`applications\` (\`id\`, \`job_id\`, \`candidate_id\`, \`cv_file_id\`, \`application_mode\`, \`cover_letter\`, \`candidate_snapshot\`, \`status\`, \`assigned_hr_id\`, \`applied_at\`, \`sla_due_at\`) VALUES (${sqlVal(appId)}, ${sqlVal(jid)}, ${sqlVal(uid)}, ${sqlVal(cvId)}, 'CV_AND_INFO', 'Tôi rất hào hứng với cơ hội đóng góp kinh nghiệm thực chiến cho đội ngũ.', ${sqlVal(snap)}, ${sqlVal(a.status)}, @active_admin_id, ${sqlVal(sqlDateOffset(i + 1, 2))}, ${sqlVal(sqlDateOffset(i - 1, 2))});`,
      `INSERT IGNORE INTO \`application_status_history\` (\`application_id\`, \`from_status\`, \`to_status\`, \`changed_by\`, \`note\`, \`changed_at\`) VALUES (${sqlVal(appId)}, NULL, 'APPLIED', ${sqlVal(uid)}, 'Ứng viên nộp hồ sơ trực tuyến.', ${sqlVal(sqlDateOffset(i + 1, 2))});`,
      `INSERT IGNORE INTO \`ai_screening_results\` (\`id\`, \`application_id\`, \`overall_score\`, \`skill_score\`, \`experience_score\`, \`education_score\`, \`other_score\`, \`grade\`, \`matched_skills\`, \`missing_skills\`, \`strengths\`, \`concerns\`, \`explanation\`, \`model_version\`, \`processing_time_ms\`, \`interview_questions\`, \`recommendation\`, \`prompt_injection_flag\`) VALUES (${sqlVal(demoUuid(`rich-screen:${a.key}`))}, ${sqlVal(appId)}, ${a.score}, ${Math.min(98, a.score + 2)}, ${a.score - 1}, 88, 86, ${sqlVal(a.grade)}, ${sqlVal(a.matched)}, ${sqlVal(a.missing)}, ${sqlVal(["Kinh nghiệm thực chiến có số liệu định lượng rõ ràng", "Phù hợp cao với văn hóa sản phẩm B2B"])}, ${sqlVal(a.missing.length ? [`Cần kiểm chứng sâu thêm về: ${a.missing.join(", ")}`] : ["Không phát hiện rủi ro đáng kể"])}, ${sqlVal(`Hồ sơ đạt ${a.score}/100 nhờ khớp mạnh bộ kỹ năng cốt lõi và kinh nghiệm thực tế ${a.exp}.`)}, 'hmb-hr-screener-v5', 840, ${sqlVal(["Hãy mô tả 1 dự án/thương vụ khó nhất bạn trực tiếp dẫn dắt và con số kết quả đạt được?", "Nếu nhận việc trong 30 ngày đầu, bạn ưu tiên tối ưu chỉ số nào trước tiên?"])}, ${sqlVal(a.rec)}, 0);`,
    );
    if (["INTERVIEW", "OFFER", "HIRED"].includes(a.status)) {
      lines.push(
        `INSERT IGNORE INTO \`interview_scorecards\` (\`id\`, \`application_id\`, \`interviewer_id\`, \`round_name\`, \`technical_score\`, \`communication_score\`, \`culture_score\`, \`recommendation\`, \`notes\`, \`created_at\`) VALUES (${sqlVal(demoUuid(`rich-sc:${a.key}`))}, ${sqlVal(appId)}, @active_admin_id, 'Phỏng vấn chuyên môn vòng 1', 5, 4, 5, 'STRONG_HIRE', 'Ứng viên trình bày mạch lạc theo cấu trúc STAR, số liệu thuyết phục, phù hợp đội ngũ.', ${sqlVal(sqlDateOffset(i, 4))});`,
      );
    }
    if (a.status === "OFFER") {
      lines.push(
        `INSERT IGNORE INTO \`offers\` (\`id\`, \`application_id\`, \`salary_amount\`, \`salary_currency\`, \`start_date\`, \`response_deadline\`, \`note\`, \`status\`, \`created_by\`, \`created_at\`, \`updated_at\`) VALUES (${sqlVal(demoUuid(`rich-offer:${a.key}`))}, ${sqlVal(appId)}, 56000000, 'VND', ${sqlVal(sqlDateOffset(-14))}, ${sqlVal(sqlDateOffset(-5))}, 'Chào mừng gia nhập đội ngũ CyberShield VN với gói đãi ngộ Senior + thưởng quý.', 'PENDING', @active_admin_id, ${sqlVal(sqlDateOffset(1))}, ${sqlVal(sqlDateOffset(1))});`,
      );
    }
  }

  // 5b. Also dynamically attach 4 realistic sample CV applications (2 CV mới + 2 CV đã xem) into the active Admin's own primary company (e.g. HMB Agency)!
  const ownCoSeedCandidates = [
    { key: "own1", user: "thuha", status: "APPLIED", score: 92, grade: "A", rec: "STRONG_YES", exp: "5 năm Performance Marketing", sal: "26 - 35 triệu", matched: ["Performance Ads", "Digital Growth", "CRM", "B2B Lead"], missing: [] },
    { key: "own2", user: "tuananh", status: "APPLIED", score: 90, grade: "A", rec: "STRONG_YES", exp: "4 năm Senior Frontend / Fullstack", sal: "32 - 42 triệu", matched: ["Next.js", "TypeScript", "UI/UX", "Web Performance"], missing: ["DevOps"] },
    { key: "own3", user: "lananh", status: "HR_REVIEW", score: 87, grade: "A-", rec: "YES", exp: "6 năm HRBP & Tuyển dụng", sal: "28 - 34 triệu", matched: ["HRBP", "OKRs", "Talent Acquisition"], missing: [] },
    { key: "own4", user: "minhduc", status: "INTERVIEW", score: 91, grade: "A", rec: "STRONG_YES", exp: "4 năm Data & Analytics", sal: "36 - 45 triệu", matched: ["Python", "SQL", "Dashboard BI", "Data Pipeline"], missing: [] },
  ];
  lines.push(`\n-- 5b. Sample Candidate CVs automatically attached into Admin's primary existing company (if present)`);
  lines.push(`SET @admin_own_company_id = (
  SELECT cm.\`company_id\`
  FROM \`company_members\` cm
  JOIN \`companies\` c ON c.\`id\` = cm.\`company_id\`
  WHERE cm.\`user_id\` = @active_admin_id
    AND c.\`slug\` NOT IN ('technova-vietnam','cybershield-vn','pacific-smart-logistics','solargreen-esg-energy','aurora-creative-studio','vietfin-capital','cloudnine-software','medtech-asia-vietnam')
  ORDER BY cm.\`joined_at\` ASC
  LIMIT 1
);
SET @admin_own_job_id = (
  SELECT j.\`id\`
  FROM \`jobs\` j
  WHERE j.\`company_id\` = @admin_own_company_id AND j.\`status\` = 'ACTIVE'
  ORDER BY j.\`created_at\` DESC
  LIMIT 1
);`);
  for (let i = 0; i < ownCoSeedCandidates.length; i++) {
    const c = ownCoSeedCandidates[i];
    const appId = demoUuid(`rich-own-app:${c.key}`);
    const scrId = demoUuid(`rich-own-screen:${c.key}`);
    const uid = extraUserIds.get(c.user);
    const cvId = extraCvIds.get(c.user);
    const uObj = EXTRA_USERS.find((x) => x.key === c.user);
    const snap = {
      fullName: uObj?.fullName,
      email: uObj?.email,
      phone: `091${320 + i * 17}${610 + i * 13}`,
      headline: uObj?.headline,
      yearsExperience: c.exp,
      expectedSalary: c.sal,
    };
    lines.push(
      `INSERT IGNORE INTO \`applications\` (\`id\`, \`job_id\`, \`candidate_id\`, \`cv_file_id\`, \`application_mode\`, \`cover_letter\`, \`candidate_snapshot\`, \`status\`, \`assigned_hr_id\`, \`applied_at\`, \`sla_due_at\`) SELECT ${sqlVal(appId)}, @admin_own_job_id, ${sqlVal(uid)}, ${sqlVal(cvId)}, 'CV_AND_INFO', 'Xin chào quý công ty, tôi rất quan tâm đến vị trí đang tuyển và đính kèm CV chi tiết để HR xem xét.', ${sqlVal(snap)}, ${sqlVal(c.status)}, @active_admin_id, ${sqlVal(sqlDateOffset(i, 3))}, ${sqlVal(sqlDateOffset(i - 2, 3))} FROM DUAL WHERE @admin_own_job_id IS NOT NULL;`,
      `INSERT IGNORE INTO \`ai_screening_results\` (\`id\`, \`application_id\`, \`overall_score\`, \`skill_score\`, \`experience_score\`, \`education_score\`, \`other_score\`, \`grade\`, \`matched_skills\`, \`missing_skills\`, \`strengths\`, \`concerns\`, \`explanation\`, \`model_version\`, \`processing_time_ms\`, \`interview_questions\`, \`recommendation\`, \`prompt_injection_flag\`) SELECT ${sqlVal(scrId)}, ${sqlVal(appId)}, ${c.score}, ${Math.min(98, c.score + 2)}, ${c.score - 1}, 88, 86, ${sqlVal(c.grade)}, ${sqlVal(c.matched)}, ${sqlVal(c.missing)}, ${sqlVal(["Hồ sơ kinh nghiệm sát yêu cầu công việc", "Có số liệu chứng minh kết quả rõ ràng"])}, ${sqlVal(c.missing.length ? [`Cần trao đổi thêm về: ${c.missing.join(", ")}`] : ["Phù hợp cao, sẵn sàng mời phỏng vấn"])}, ${sqlVal(`Ứng viên đạt ${c.score}/100 với kinh nghiệm ${c.exp}.`)}, 'hmb-hr-screener-v5', 790, ${sqlVal(["Hãy chia sẻ thành tựu lớn nhất bạn đạt được trong 12 tháng qua?", "Kế hoạch 30 ngày đầu tiên của bạn nếu gia nhập công ty là gì?"])}, ${sqlVal(c.rec)}, 0 FROM DUAL WHERE @admin_own_job_id IS NOT NULL;`,
    );
  }

  // Active 30-60-90 Day Employee Onboarding for active admin & hired expert
  const defaultChecklist = [
    { id: "c1", label: "Hoàn tất hồ sơ nhân sự điện tử & thiết lập công cụ làm việc", done: true },
    { id: "c2", label: "Đọc Sổ tay Văn hóa Doanh nghiệp & Quy chuẩn Bảo mật", done: true },
    { id: "c3", label: "Kết nối cùng Buddy & Quản lý trực tiếp lập OKR 30 ngày", done: false },
    { id: "c4", label: "Hoàn thành khóa đào tạo sản phẩm & quy trình cốt lõi", done: false },
  ];
  const defaultMilestones = [
    { phase: "30_DAYS", title: "30 Ngày đầu: Hội nhập & Nắm vững hệ thống", goal: "Hoàn thành khóa định hướng và bàn giao đầu việc thực tế đầu tiên.", completed: true },
    { phase: "60_DAYS", title: "60 Ngày: Tự chủ công việc & Đóng góp chuyên môn", goal: "Chủ động điều phối đầu việc đạt 100% SLA.", completed: false },
    { phase: "90_DAYS", title: "90 Ngày: Tổng kết thử việc & Lộ trình thăng tiến", goal: "Đánh giá kết quả cùng Hiring Manager và chốt OKR quý tiếp theo.", completed: false },
  ];
  lines.push(
    `INSERT IGNORE INTO \`employee_onboardings\` (\`id\`, \`company_id\`, \`user_id\`, \`application_id\`, \`job_title\`, \`manager_id\`, \`start_date\`, \`status\`, \`checklist\`, \`milestones_30_60_90\`, \`progress\`, \`created_at\`) VALUES (${sqlVal(demoUuid("rich-ob:admin"))}, ${sqlVal(extraCompIds.get("technova"))}, @active_admin_id, NULL, 'Trưởng nhóm Tuyển dụng & Phát triển Đối tác', ${sqlVal(extraUserIds.get("minhanh"))}, ${sqlVal(sqlDateOffset(12))}, 'ACTIVE', ${sqlVal(defaultChecklist)}, ${sqlVal(defaultMilestones)}, 50, ${sqlVal(sqlDateOffset(12))});`,
    `INSERT IGNORE INTO \`employee_onboardings\` (\`id\`, \`company_id\`, \`user_id\`, \`application_id\`, \`job_title\`, \`manager_id\`, \`start_date\`, \`status\`, \`checklist\`, \`milestones_30_60_90\`, \`progress\`, \`created_at\`) VALUES (${sqlVal(demoUuid("rich-ob:thuhang"))}, ${sqlVal(extraCompIds.get("solargreen"))}, ${sqlVal(extraUserIds.get("thuhang"))}, ${sqlVal(demoUuid("rich-app:a6"))}, 'Chuyên viên Pháp chế Dự án & Hợp đồng PPA', @active_admin_id, ${sqlVal(sqlDateOffset(5))}, 'PRE_BOARDING', ${sqlVal(defaultChecklist)}, ${sqlVal(defaultMilestones)}, 35, ${sqlVal(sqlDateOffset(5))});`,
  );

  // 6. Completed Mock Interview Sessions & Turns for Career Growth (renders Stitch 3-col Recent Sessions immediately!)
  const MOCK_SESSIONS = [
    { key: "ms1", industry: "SALES", role: "Chuyên viên Kinh doanh B2B", level: "MID", score: 78, daysAgo: 1, q: "Kể về thương vụ khó nhất bạn từng chốt thành công. Quy mô hợp đồng và bước ngoặt nào giúp bạn thắng đối thủ?", ans: "Tôi dẫn dắt hợp đồng SaaS 650 triệu trong 3 tháng, tổ chức buổi demo tùy chỉnh bài toán ROI cho CFO giúp tăng 28% tốc độ chốt deal.", fb: "Tốt cấu trúc STAR; cần nhấn mạnh rõ hơn rủi ro đã vượt qua ở phần Hành động (A)." },
    { key: "ms2", industry: "SALES", role: "Quản lý Phát triển Đối tác", level: "SENIOR", score: 86, daysAgo: 3, q: "Khi đối tác chiến lược yêu cầu chiết khấu vượt trần 15%, bạn đàm phán bảo vệ biên lợi nhuận ra sao?", ans: "Tôi chuyển đàm phán từ giảm giá trực tiếp sang gói đồng tiếp thị và cam kết sản lượng theo quý, giữ biên lợi nhuận 34% và tăng doanh số 40%.", fb: "Xuất sắc về tư duy win-win và số liệu biên lợi nhuận rõ ràng." },
    { key: "ms3", industry: "IT", role: "Senior Backend Engineer (Node.js)", level: "SENIOR", score: 89, daysAgo: 5, q: "Hệ thống thanh toán gặp spike 10x lưu lượng vào giờ flash sale gây nghẽn kết nối MySQL. Bạn xử lý như thế nào?", ans: "Tôi triển khai read replica, giới hạn concurrency pool, thêm semantic/Redis cache với singleflight chống stampede và circuit breaker, giảm p99 từ 3.2s xuống 95ms.", fb: "Chiều sâu kiến trúc rất tốt, có số liệu đo lường p99 ấn tượng." },
    { key: "ms4", industry: "MARKETING", role: "Growth Marketing Lead", level: "MID", score: 74, daysAgo: 7, q: "ROAS chiến dịch quý này giảm 22% dù ngân sách giữ nguyên. Bạn chẩn đoán phễu chuyển đổi từ bước nào?", ans: "Tôi tách dữ liệu theo tầng creative fatigue, CTR landing page và tỷ lệ hoàn tất form; đổi thông điệp và cắt nhóm quảng cáo CPA cao giúp phục hồi ROAS sau 10 ngày.", fb: "Tư duy phân tích phễu tốt; nên bổ sung bài học A/B testing định lượng." },
    { key: "ms5", industry: "PRODUCT", role: "Product Manager (Fintech)", level: "SENIOR", score: 84, daysAgo: 9, q: "Hai phòng ban Kinh doanh và Kỹ thuật tranh cãi về độ ưu tiên tính năng quý này. Bạn ra quyết định theo khung nào?", ans: "Tôi dùng ma trận RICE kết hợp dữ liệu phỏng vấn 20 khách hàng lớn, tách bản MVP 2 tuần để đáp ứng mục tiêu doanh thu mà không gây nợ kỹ thuật.", fb: "Rõ ràng, cân bằng tốt giữa tác động kinh doanh và độ bền hệ thống." },
    { key: "ms6", industry: "FINANCE", role: "Account Executive Enterprise", level: "MID", score: 68, daysAgo: 11, q: "Khách hàng từ chối ngay cuộc gọi đầu tiên vì cho rằng đang dùng hệ thống cũ ổn định. Bạn xử lý ra sao?", ans: "Tôi hỏi nhanh chi phí ẩn khi nhập liệu thủ công và xin 10 phút gửi bản so sánh benchmark ngành tương tự.", fb: "Gợi ý ôn thêm khóa xử lý từ chối B2B và bổ sung ví dụ số liệu cụ thể." },
  ];

  lines.push(`\n-- 6. Rich Recent Mock Interview Sessions & Turns (for Career Growth 3-Col Grid)`);
  for (const ms of MOCK_SESSIONS) {
    const sid = demoUuid(`rich-mock:${ms.key}`);
    const tid = demoUuid(`rich-mock-turn:${ms.key}:1`);
    const evalJson = {
      score: ms.score,
      band: ms.score >= 82 ? "EXCEEDS" : ms.score >= 68 ? "MEETS" : "BELOW",
      dimensionScores: { relevance: ms.score + 2, structureClarity: ms.score, levelDepth: ms.score - 2, evidenceMetrics: ms.score },
      strengths: ["Trình bày mạch lạc, bám sát trọng tâm câu hỏi", "Có dẫn chứng số liệu thực tế"],
      gaps: [ms.fb],
      actionableTips: ["Nhấn mạnh vai trò cá nhân và con số tác động cuối cùng trong 20 giây đầu"],
    };
    lines.push(
      `INSERT IGNORE INTO \`interview_sessions\` (\`id\`, \`user_id\`, \`industry\`, \`role_title\`, \`level\`, \`status\`, \`overall_score\`, \`session_mode\`, \`created_at\`, \`updated_at\`) VALUES (${sqlVal(sid)}, @active_admin_id, ${sqlVal(ms.industry)}, ${sqlVal(ms.role)}, ${sqlVal(ms.level)}, 'COMPLETED', ${ms.score}, 'PRACTICE', ${sqlVal(sqlDateOffset(ms.daysAgo, 2))}, ${sqlVal(sqlDateOffset(ms.daysAgo, 1))});`,
      `INSERT IGNORE INTO \`interview_turns\` (\`id\`, \`session_id\`, \`turn_order\`, \`question_type\`, \`question_text\`, \`why_asked\`, \`answer_framework\`, \`rubric\`, \`skill_tag\`, \`user_answer\`, \`score\`, \`band\`, \`evaluation\`, \`answered_at\`, \`created_at\`) VALUES (${sqlVal(tid)}, ${sqlVal(sid)}, 1, 'BEHAVIORAL', ${sqlVal(ms.q)}, 'Đánh giá tư duy thực chiến và khả năng xử lý tình huống áp lực cao.', 'Sử dụng khung STAR (Situation - Task - Action - Result) kèm số liệu định lượng.', ${sqlVal({ below: "Trả lời chung chung", meets: "Đủ cấu trúc STAR", exceeds: "Có số liệu và bài học sâu sắc" })}, ${sqlVal(ms.role)}, ${sqlVal(ms.ans)}, ${ms.score}, ${sqlVal(ms.score >= 82 ? "EXCEEDS" : ms.score >= 68 ? "MEETS" : "BELOW")}, ${sqlVal(evalJson)}, ${sqlVal(sqlDateOffset(ms.daysAgo, 1))}, ${sqlVal(sqlDateOffset(ms.daysAgo, 2))});`,
    );
  }

  // 7. Career Goals
  const GOALS = [
    { key: "g1", title: "Đạt chứng nhận Sẵn sàng Phỏng vấn Senior >= 85 điểm", role: "Tech Lead / Product Lead", salary: "55.000.000 VNĐ", company: "VinaCloud Tech / TechNova", progress: 72 },
    { key: "g2", title: "Hoàn thành 5 khóa kỹ năng AI & System Design trên HMB Edu", role: "AI Solution Architect", salary: "65.000.000 VNĐ", company: "Nexus AI Labs", progress: 60 },
    { key: "g3", title: "Xây dựng mạng lưới 50 kết nối chất lượng trong ngành SaaS", role: "Head of Partnerships", salary: "50.000.000 VNĐ", company: "Sài Gòn FinPay", progress: 45 },
  ];
  lines.push(`\n-- 7. Career Goals`);
  for (const g of GOALS) {
    lines.push(
      `INSERT IGNORE INTO \`career_goals\` (\`id\`, \`user_id\`, \`title\`, \`target_role\`, \`target_salary\`, \`target_company\`, \`deadline\`, \`status\`, \`progress\`, \`milestones\`, \`created_at\`, \`updated_at\`) VALUES (${sqlVal(demoUuid(`rich-goal:${g.key}`))}, @active_admin_id, ${sqlVal(g.title)}, ${sqlVal(g.role)}, ${sqlVal(g.salary)}, ${sqlVal(g.company)}, ${sqlVal(sqlDateOffset(-90))}, 'IN_PROGRESS', ${g.progress}, ${sqlVal([{ title: "Hoàn thiện hồ sơ & CV định lượng", done: true }, { title: "Luyện 10 câu hỏi STAR với Miu Công Sở", done: true }, { title: "Đạt >= 85/100 bài kiểm tra năng lực", done: false }])}, ${sqlVal(sqlDateOffset(14))}, ${sqlVal(sqlDateOffset(1))});`,
    );
  }

  // 8. Rich Feed Posts (+10 -> 18 posts) + Comments
  const EXTRA_POSTS = [
    { key: "rp1", author: "minhanh", content: "3 câu hỏi mở đầu giúp ứng viên B2B Sales gây ấn tượng mạnh trong 5 phút đầu phỏng vấn:\n\n• Luôn mang theo 1 case chốt deal thực tế có đủ quy mô hợp đồng & chu kỳ bán hàng.\n• Hỏi ngược nhà tuyển dụng về chân dung khách hàng lý tưởng (ICP) quý tới.\n• TechNova Vietnam hiện mở 4 vị trí Sales Lead, Full-Stack & HRBP — nộp CV trực tiếp trên HMB Life nhé!", media: ["/images/hero/hero-career-skyline.jpg"], daysAgo: 0, likes: 47 },
    { key: "rp2", author: "giahuy", content: "Checklist bảo mật 5 điểm bắt buộc cho ứng dụng Node.js/Next.js trước khi go-live production:\n1. Mã hóa AES-256-GCM cho toàn bộ API Key & SMTP Secret.\n2. Xác thực Google OAuth bằng PKCE S256 + kiểm tra chữ ký RS256 JWKS.\n3. Mã OTP 6 số chỉ lưu dạng SHA-256 hash, hết hạn 10 phút, khóa sau 5 lần sai.\n4. Giới hạn concurrency DB pool tránh tràn queueLimit.\n5. Kiểm tra loại tệp upload bằng magic bytes chống polyglot.", media: ["/images/hero/hero-ai-studio.jpg"], daysAgo: 1, likes: 83 },
    { key: "rp3", author: "thuhang", content: "Năm 2026, tuân thủ Nghị định 13 về bảo vệ dữ liệu cá nhân không còn là lựa chọn mà là tiêu chuẩn bắt buộc khi ứng tuyển vào các công ty Fintech & ESG. Mình vừa tổng hợp bộ câu hỏi phỏng vấn Pháp chế Doanh nghiệp — các bạn cần thì bình luận bên dưới nhé!", media: [], daysAgo: 2, likes: 39 },
    { key: "rp4", author: "quoctuan", content: "Thử tính năng Phỏng vấn Video Call cùng Miu Công Sở trên HMB Life: cảm giác áp lực thời gian thật, có chấm từng tiêu chí STAR và gợi ý bài học 5 phút rất sát thực tế tuyển dụng Agency!", media: ["/images/mascot/miu-studio-hero.png"], daysAgo: 1, likes: 62 },
    { key: "rp5", author: "myduyen", content: "Chia sẻ kinh nghiệm chuyển đổi từ Manual QA sang Automation Lead với Playwright: đừng cố viết 500 test case UI chậm chạp, hãy ưu tiên 40 luồng nghiệp vụ cốt lõi + kiểm thử hợp đồng API & SQL invariants!", media: [], daysAgo: 3, likes: 44 },
    { key: "rp6", author: "vanlong", content: "Pacific Smart Logistics đang tuyển WMS Manager và Chuyên viên XNK tại Hải Phòng. Cơ hội làm việc với hệ thống kho IoT hiện đại và lộ trình hội nhập 30-60-90 ngày bài bản.", media: ["/images/hero/hero-community-hub.jpg"], daysAgo: 4, likes: 27 },
  ];
  lines.push(`\n-- 8. Additional Rich Feed Posts & Comments`);
  for (const p of EXTRA_POSTS) {
    const pid = demoUuid(`rich-post:${p.key}`);
    lines.push(
      `INSERT IGNORE INTO \`posts\` (\`id\`, \`author_id\`, \`content\`, \`media_urls\`, \`visibility\`, \`like_count\`, \`comment_count\`, \`created_at\`) VALUES (${sqlVal(pid)}, ${sqlVal(extraUserIds.get(p.author))}, ${sqlVal(p.content)}, ${sqlVal(p.media)}, 'PUBLIC', ${p.likes}, 2, ${sqlVal(sqlDateOffset(p.daysAgo, 2))});`,
      `INSERT IGNORE INTO \`comments\` (\`id\`, \`post_id\`, \`author_id\`, \`content\`, \`created_at\`) VALUES (${sqlVal(demoUuid(`rich-cmt:${p.key}:1`))}, ${sqlVal(pid)}, ${sqlVal(extraUserIds.get("duchoang"))}, 'Chia sẻ rất thực tế và hữu ích, cảm ơn bạn nhiều nhé!', ${sqlVal(sqlDateOffset(p.daysAgo, 1))});`,
    );
  }

  // 9. Rich 3-Pane Messaging Threads for Active Admin (1-1 + Group, unread badges + shared links)
  lines.push(`\n-- 9. Rich 3-Pane Messaging Threads for Active Admin`);
  const THREADS = [
    {
      key: "direct-minhanh",
      type: "DIRECT",
      title: null,
      peer: "minhanh",
      pinned: 1,
      msgs: [
        { fromPeer: true, hrsAgo: 3, text: "Chào bạn, mình là Minh Anh (HR Lead tại TechNova Vietnam). Mình đã xem hồ sơ của bạn trên HMB Life và rất ấn tượng!" },
        { fromPeer: true, hrsAgo: 2, text: "Bên mình đang mở vị trí Trưởng nhóm Kinh doanh B2B SaaS (30–52 triệu, Hybrid). Bạn xem qua nhé: /jobs/" + extraJobIds.get("tn-b2b-lead") },
        { fromPeer: false, hrsAgo: 1, text: "Vâng cảm ơn chị Minh Anh! Mình đã xem chi tiết và sẵn sàng trao đổi 20 phút vào 14h chiều mai nhé." },
      ],
    },
    {
      key: "direct-duchoang",
      type: "DIRECT",
      title: null,
      peer: "duchoang",
      pinned: 0,
      msgs: [
        { fromPeer: true, hrsAgo: 5, text: "Chào anh/chị, mình vừa nộp CV ứng tuyển vị trí Lead B2B vào TechNova Vietnam. Mong sớm nhận được lịch phỏng vấn!" },
      ],
    },
    {
      key: "direct-giahuy",
      type: "DIRECT",
      title: null,
      peer: "giahuy",
      pinned: 0,
      msgs: [
        { fromPeer: true, hrsAgo: 18, text: "Mình vừa rà soát xong cấu hình AES-256-GCM và Google OAuth PKCE cho nền tảng — mọi tiêu chuẩn đều đạt mức Zero-Trust!" },
      ],
    },
    {
      key: "group-b2b-sales",
      type: "GROUP",
      title: "Cộng đồng B2B Sales & Luyện STAR VN",
      members: ["minhanh", "duchoang", "quoctuan", "phuonglinh"],
      pinned: 0,
      msgs: [
        { from: "quoctuan", hrsAgo: 12, text: "Chào cả nhà! Mọi người chia sẻ thêm các câu hỏi phỏng vấn tình huống STAR khó nhất từng gặp nhé." },
        { from: "minhanh", hrsAgo: 6, text: "Mình vừa cập nhật bộ 4 câu hỏi đàm phán B2B Enterprise trên mục Luyện AI — điểm trung bình tuần này đạt 82/100!" },
      ],
    },
  ];

  for (const th of THREADS) {
    const cid = demoUuid(`rich-conv:${th.key}`);
    lines.push(
      `INSERT IGNORE INTO \`conversations\` (\`id\`, \`type\`, \`title\`, \`created_by\`, \`last_message_at\`) VALUES (${sqlVal(cid)}, ${sqlVal(th.type)}, ${sqlVal(th.title)}, @active_admin_id, ${sqlVal(sqlDateOffset(0, 1))});`,
      `INSERT IGNORE INTO \`conversation_participants\` (\`conversation_id\`, \`user_id\`, \`folder\`, \`is_pinned\`, \`is_muted\`, \`participant_role\`) VALUES (${sqlVal(cid)}, @active_admin_id, 'INBOX', ${th.pinned}, 0, 'OWNER');`,
    );
    if (th.type === "DIRECT") {
      const peerUid = extraUserIds.get(th.peer);
      lines.push(
        `INSERT IGNORE INTO \`conversation_participants\` (\`conversation_id\`, \`user_id\`, \`folder\`, \`is_pinned\`, \`is_muted\`, \`participant_role\`) VALUES (${sqlVal(cid)}, ${sqlVal(peerUid)}, 'INBOX', 0, 0, 'MEMBER');`,
      );
      th.msgs.forEach((m, idx) => {
        lines.push(
          `INSERT IGNORE INTO \`messages\` (\`id\`, \`conversation_id\`, \`sender_id\`, \`content\`, \`is_read\`, \`sent_at\`) VALUES (${sqlVal(demoUuid(`rich-msg:${th.key}:${idx}`))}, ${sqlVal(cid)}, ${m.fromPeer ? sqlVal(peerUid) : "@active_admin_id"}, ${sqlVal(m.text)}, ${m.fromPeer ? 0 : 1}, ${sqlVal(sqlDateOffset(0, m.hrsAgo))});`,
        );
      });
    } else {
      for (const mk of th.members) {
        lines.push(
          `INSERT IGNORE INTO \`conversation_participants\` (\`conversation_id\`, \`user_id\`, \`folder\`, \`is_pinned\`, \`is_muted\`, \`participant_role\`) VALUES (${sqlVal(cid)}, ${sqlVal(extraUserIds.get(mk))}, 'INBOX', 0, 0, 'MEMBER');`,
        );
      }
      th.msgs.forEach((m, idx) => {
        lines.push(
          `INSERT IGNORE INTO \`messages\` (\`id\`, \`conversation_id\`, \`sender_id\`, \`content\`, \`is_read\`, \`sent_at\`) VALUES (${sqlVal(demoUuid(`rich-msg:${th.key}:${idx}`))}, ${sqlVal(cid)}, ${sqlVal(extraUserIds.get(m.from))}, ${sqlVal(m.text)}, 0, ${sqlVal(sqlDateOffset(0, m.hrsAgo))});`,
        );
      });
    }
  }

  // 10. Rich Categorized Notifications (Today + Earlier) for Active Admin
  const NOTIFS = [
    { key: "n1", type: "ORG_APPROVAL", title: "Hồ sơ ứng tuyển mới đạt 91% Phù hợp AI", body: "Trần Đức Hoàng vừa nộp CV ứng tuyển Trưởng nhóm Kinh doanh B2B SaaS tại TechNova Vietnam.", url: "/workspace?tab=cvs", read: 0, daysAgo: 0, hrs: 1 },
    { key: "n2", type: "CONNECTION_REQUEST", title: "Lời mời kết nối mới từ Nguyễn Minh Anh", body: "Head of Sales & Talent tại TechNova Vietnam muốn kết nối với bạn trên HMB Life.", url: "/network", read: 0, daysAgo: 0, hrs: 2 },
    { key: "n3", type: "APPLICATION_STATUS", title: "Lịch phỏng vấn chuyên môn đã xác nhận", body: "TechNova Vietnam đã xác nhận buổi phỏng vấn vòng 1 cho ứng viên Lê Quốc Tuấn.", url: "/workspace?tab=hr", read: 0, daysAgo: 0, hrs: 4 },
    { key: "n4", type: "SYSTEM", title: "Kho Khóa Bảo Mật AES-256-GCM đã nâng cấp", body: "HMB Life đã kích hoạt Đăng nhập Google OAuth 2.0 + PKCE và gửi OTP 6 số thật qua SMTP/Resend.", url: "/admin", read: 1, daysAgo: 1, hrs: 3 },
    { key: "n5", type: "ONBOARDING_READY", title: "Lộ trình hội nhập 30–60–90 ngày đã sẵn sàng", body: "Bạn đã hoàn thành 50% kế hoạch hội nhập tại TechNova Vietnam. Xem các đầu việc tiếp theo.", url: "/career-growth", read: 1, daysAgo: 2, hrs: 5 },
    { key: "n6", type: "CONNECTION_ACCEPTED", title: "Ngô Gia Huy đã chấp nhận lời mời kết nối", body: "Security Engineer tại CyberShield VN hiện đã là kết nối bậc 1 trong mạng lưới của bạn.", url: "/messages", read: 1, daysAgo: 3, hrs: 2 },
    { key: "n7", type: "SYSTEM", title: "Đã kích hoạt gói PRO_CAREER", body: "Gói dịch vụ cá nhân PRO_CAREER đã kích hoạt thành công — tăng hạn mức chấm phỏng vấn & giọng đọc AI.", url: "/pricing", read: 1, daysAgo: 5, hrs: 1 },
  ];
  lines.push(`\n-- 10. Rich Categorized Notifications (Today & Earlier)`);
  for (const n of NOTIFS) {
    lines.push(
      `INSERT IGNORE INTO \`notifications\` (\`id\`, \`user_id\`, \`type\`, \`title\`, \`body\`, \`data\`, \`is_read\`, \`created_at\`) VALUES (${sqlVal(demoUuid(`rich-notif:${n.key}`))}, @active_admin_id, ${sqlVal(n.type)}, ${sqlVal(n.title)}, ${sqlVal(n.body)}, ${sqlVal({ url: n.url })}, ${n.read}, ${sqlVal(sqlDateOffset(n.daysAgo, n.hrs))});`,
    );
  }

  // 11. Website Traffic Analytics (site_visit_daily) — preserve real traffic only (no synthetic inserts or deletes)
  lines.push(`\n-- 11. Website Traffic Analytics: preserved as real live traffic only`);

  lines.push(`\nSET FOREIGN_KEY_CHECKS = 1;\n`);
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const emailArg = args.find((a) => a.startsWith("--admin-email="))?.slice(14);
  const adminEmail = (emailArg || process.env.ADMIN_EMAIL || "admin@hmblife.vn")
    .trim()
    .toLowerCase();
  const adminPassword =
    process.env.ADMIN_INIT_PASSWORD?.trim() ||
    `Life!${crypto.randomBytes(12).toString("base64url")}9A`;

  ensureCuratedLogoFiles();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const schemaSql = buildCompleteSchemaSql();
  verifySchemaCompleteness(schemaSql);

  const { sql: coreSeedSql, adminId, courseIds } = await buildCoreSeedSql({
    adminEmail,
    adminPassword,
  });
  const demoSeedSql = await buildDemoEcosystemSql(adminId, courseIds);
  const richEnrichmentSql = await buildRichEnrichmentSql(adminId, courseIds);

  const allClean = `${schemaSql}\n${coreSeedSql}`;
  const allWithDemo = `${schemaSql}\n${coreSeedSql}\n${demoSeedSql}\n${richEnrichmentSql}`;

  const files = [
    ["01_life_schema_complete.sql", schemaSql],
    ["02_life_core_seed.sql", coreSeedSql],
    ["03_life_demo_ecosystem.sql", demoSeedSql],
    ["04_life_rich_enrichment.sql", richEnrichmentSql],
    ["00_life_all_in_one.sql", allClean],
    ["00_life_all_in_one_with_demo.sql", allWithDemo],
  ];

  for (const [name, content] of files) {
    const dest = path.join(OUT_DIR, name);
    fs.writeFileSync(dest, content, "utf8");
    const distSqlDir = path.join(DIST_DIR, "database");
    fs.mkdirSync(distSqlDir, { recursive: true });
    fs.writeFileSync(path.join(distSqlDir, name), content, "utf8");
  }

  // Generate phpMyAdmin-native .sql.gz compressed bundles for instant upload
  for (const name of [
    "00_life_all_in_one.sql",
    "00_life_all_in_one_with_demo.sql",
    "04_life_rich_enrichment.sql",
  ]) {
    const raw = fs.readFileSync(path.join(OUT_DIR, name));
    const gz = zlib.gzipSync(raw, { level: 9 });
    fs.writeFileSync(path.join(OUT_DIR, `${name}.gz`), gz);
    fs.writeFileSync(path.join(DIST_DIR, "database", `${name}.gz`), gz);
  }

  // Write local-only first-login credentials OUTSIDE the deployable ZIP
  const credFile = path.join(DIST_DIR, "ADMIN_FIRST_LOGIN_DO_NOT_UPLOAD.txt");
  fs.writeFileSync(
    credFile,
    [
      "=== HMB LIFE — THÔNG TIN ĐĂNG NHẬP SUPER ADMIN KHỞI TẠO (CHỈ LƯU TẠI MÁY LOCAL) ===",
      "TUYỆT ĐỐI KHÔNG TẢI TỆP NÀY LÊN HOSTINGER HAY GIT!",
      "",
      `Email / Tài khoản : ${adminEmail}  (hoặc @life.admin)`,
      `Mật khẩu tạm thời : ${adminPassword}`,
      "",
      "Hành động bắt buộc sau khi deploy xong:",
      "1. Đăng nhập tại /auth/sign-in bằng tài khoản trên.",
      "2. Vào Cài đặt -> Đổi mật khẩu ngay lập tức.",
      "3. Vào /admin -> Thương hiệu & Hệ thống để cập nhật số tài khoản VietQR và khóa AI (nếu cần).",
      "",
    ].join("\n"),
    { mode: 0o600 },
  );

  console.log("[HMB Life SQL] Generated phpMyAdmin bundles successfully:");
  for (const [name, content] of files) {
    console.log(`  - database/hostinger/${name} (${(Buffer.byteLength(content) / 1024).toFixed(1)} KB)`);
  }
  console.log(`  - Curated SVG logos generated in apps/web/public/images/logos/ (${CURATED_INDUSTRY_LOGOS.length} files)`);
  console.log(`  - Local-only admin credentials saved to dist-hostinger/ADMIN_FIRST_LOGIN_DO_NOT_UPLOAD.txt`);
}

main().catch((err) => {
  console.error("[HMB Life SQL] Failed:", err);
  process.exit(1);
});
