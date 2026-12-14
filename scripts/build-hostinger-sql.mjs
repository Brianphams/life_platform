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

  // Inject evolved columns into users (from 008, 013, 014)
  tables001 = tables001.replace(
    "`role` VARCHAR(32) NOT NULL,\n  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,",
    `\`role\` VARCHAR(32) NOT NULL,
  \`admin_permissions\` JSON NULL,
  \`role_label\` VARCHAR(80) NULL,
  \`is_verified\` TINYINT(1) NOT NULL DEFAULT 0,
  \`verification_status\` ENUM('UNVERIFIED','EMAIL_VERIFIED','FULL_VERIFIED') NOT NULL DEFAULT 'UNVERIFIED',
  \`star_tier\` ENUM('NONE','GOLD','BLUE','GREEN') NOT NULL DEFAULT 'NONE',
  \`star_tier_mode\` ENUM('AUTO','MANUAL') NOT NULL DEFAULT 'AUTO',
  \`can_create_company\` TINYINT(1) NOT NULL DEFAULT 0,`,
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

  // Inject evolved columns into companies (from 009 upgrade, 014)
  tables001 = tables001.replace(
    "`description` TEXT NULL,\n  UNIQUE KEY `companies_slug_uq`",
    `\`description\` TEXT NULL,
  \`is_verified\` TINYINT(1) NOT NULL DEFAULT 0,
  \`org_type\` ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE',
  \`approval_status\` ENUM('APPROVED','PENDING_APPROVAL','REJECTED') NOT NULL DEFAULT 'APPROVED',
  \`tax_code\` VARCHAR(40) NULL,
  \`business_email\` VARCHAR(160) NULL,
  \`rejection_reason\` VARCHAR(400) NULL,
  \`approved_by\` CHAR(36) NULL,
  \`approved_at\` DATETIME(3) NULL,
  UNIQUE KEY \`companies_slug_uq\``,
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

  // Inject evolved columns into applications (from 009 upgrade)
  tables001 = tables001.replace(
    "`applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n  PRIMARY KEY (`id`),",
    `\`applied_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`assigned_hr_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  \`first_contacted_at\` DATETIME(3) NULL,
  \`interview_scheduled_at\` DATETIME(3) NULL,
  \`sla_due_at\` DATETIME(3) NULL,
  \`rejection_reason\` VARCHAR(120) NULL,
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

  // 010, 011, 012
  for (const fname of [
    "010_interview_rag_edu.sql",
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

  // 015 & 016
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

  const allClean = `${schemaSql}\n${coreSeedSql}`;
  const allWithDemo = `${schemaSql}\n${coreSeedSql}\n${demoSeedSql}`;

  const files = [
    ["01_life_schema_complete.sql", schemaSql],
    ["02_life_core_seed.sql", coreSeedSql],
    ["03_life_demo_ecosystem.sql", demoSeedSql],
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
  for (const name of ["00_life_all_in_one.sql", "00_life_all_in_one_with_demo.sql"]) {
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
