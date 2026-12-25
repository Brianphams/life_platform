-- Migration 017: Platform v4 — Flexible Apply, Unified HR Auto-Verification,
-- 2-Tier Career Taxonomy, AI Practice Tests & Question Bank, Post-Bypass Containment,
-- Root Admin RBAC & Scam Incident Claims (MariaDB 10.4+ & MySQL 8.0+ compatible)

-- 1. Users: Root Admin protection + Weighted Report Anti-Abuse Strikes
ALTER TABLE `users`
  ADD COLUMN `is_root_admin` TINYINT(1) NOT NULL DEFAULT 0 AFTER `role_label`,
  ADD COLUMN `false_report_strikes` INT NOT NULL DEFAULT 0 AFTER `can_create_company`,
  ADD COLUMN `report_muted_until` DATETIME(3) NULL AFTER `false_report_strikes`;

-- Promote existing ADMIN accounts to Root Admin by default (can be narrowed by Root Admin later)
UPDATE `users` SET `is_root_admin` = 1 WHERE UPPER(`role`) = 'ADMIN';

-- 2. Companies: Detailed Legal Info + Zero-Touch Verification Ladder + AI Test Kill-Switch
ALTER TABLE `companies`
  ADD COLUMN `owner_name` VARCHAR(160) NULL AFTER `name`,
  ADD COLUMN `director_name` VARCHAR(160) NULL AFTER `owner_name`,
  ADD COLUMN `contact_phone` VARCHAR(40) NULL AFTER `business_email`,
  ADD COLUMN `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `industry`,
  ADD COLUMN `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `domain_id`,
  ADD COLUMN `verification_tier` ENUM('INSTANT','TRUSTED_RECRUITER','DOMAIN_VERIFIED','BUSINESS_VERIFIED') NOT NULL DEFAULT 'INSTANT' AFTER `approval_status`,
  ADD COLUMN `verified_domain` VARCHAR(160) NULL AFTER `verification_tier`,
  ADD COLUMN `domain_otp_hash` CHAR(64) NULL AFTER `verified_domain`,
  ADD COLUMN `domain_otp_email` VARCHAR(160) NULL AFTER `domain_otp_hash`,
  ADD COLUMN `domain_otp_expires_at` DATETIME(3) NULL AFTER `domain_otp_email`,
  ADD COLUMN `domain_otp_attempts` INT NOT NULL DEFAULT 0 AFTER `domain_otp_expires_at`,
  ADD COLUMN `max_active_jobs` INT NOT NULL DEFAULT 2 AFTER `domain_otp_attempts`,
  ADD COLUMN `ai_test_privilege_blocked` TINYINT(1) NOT NULL DEFAULT 0 AFTER `max_active_jobs`;

UPDATE `companies`
  SET `verification_tier` = 'BUSINESS_VERIFIED', `max_active_jobs` = 100
  WHERE `is_verified` = 1;

-- 3. Company Wallets: Frozen balance for scam / dispute holds
ALTER TABLE `company_wallets`
  ADD COLUMN `frozen_vnd` BIGINT NOT NULL DEFAULT 0 AFTER `balance_vnd`;

-- 4. Jobs: 2-Tier Taxonomy links + Authenticity Score + Soft Warning / Confirmed Scam state
ALTER TABLE `jobs`
  ADD COLUMN `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `category`,
  ADD COLUMN `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `domain_id`,
  ADD COLUMN `authenticity_score` INT NOT NULL DEFAULT 50 AFTER `status`,
  ADD COLUMN `soft_warning_note` VARCHAR(320) NULL AFTER `authenticity_score`,
  ADD COLUMN `scam_confirmed` TINYINT(1) NOT NULL DEFAULT 0 AFTER `soft_warning_note`;

-- 5. Applications: Flexible Apply (nullable CV + candidate_snapshot JSON + CV access revoke)
ALTER TABLE `applications`
  MODIFY COLUMN `cv_file_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN `application_mode` ENUM('CV_ONLY','INFO_ONLY','CV_AND_INFO') NOT NULL DEFAULT 'CV_AND_INFO' AFTER `cv_file_id`,
  ADD COLUMN `candidate_snapshot` JSON NULL AFTER `cover_letter`,
  ADD COLUMN `cv_access_revoked` TINYINT(1) NOT NULL DEFAULT 0 AFTER `rejection_reason`,
  ADD COLUMN `job_scam_notice` VARCHAR(320) NULL AFTER `cv_access_revoked`;

-- 6. Moderation Reports: Reporter Trust Weight & IP cluster hash (Anti-Bomb-Report)
ALTER TABLE `moderation_reports`
  ADD COLUMN `reporter_weight` DECIMAL(4,2) NOT NULL DEFAULT 1.00 AFTER `source`,
  ADD COLUMN `reporter_ip_hash` CHAR(64) NULL AFTER `reporter_weight`;

-- 7. Admin Audit Log: Before/After Snapshots for Safe Rollback
ALTER TABLE `admin_audit_log`
  ADD COLUMN `before_json` JSON NULL AFTER `target_id`,
  ADD COLUMN `after_json` JSON NULL AFTER `before_json`;

-- 8. Dynamic 2-Tier Career Taxonomy (Major Domains -> Subdomains)
CREATE TABLE IF NOT EXISTS `career_domains` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `short_label` VARCHAR(80) NOT NULL,
  `description` VARCHAR(400) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `career_domains_code_uq` (`code`),
  KEY `career_domains_active_sort_idx` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `career_subdomains` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` VARCHAR(400) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `career_subdomains_domain_code_uq` (`domain_id`, `code`),
  KEY `career_subdomains_active_sort_idx` (`domain_id`, `is_active`, `sort_order`),
  CONSTRAINT `career_subdomains_domain_fk` FOREIGN KEY (`domain_id`) REFERENCES `career_domains` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. AI Practice Tests (Timed Assessment Sets) & Question Bank Extensions
CREATE TABLE IF NOT EXISTS `ai_practice_tests` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `description` TEXT NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `industry` VARCHAR(64) NOT NULL DEFAULT 'TECH_PRODUCT',
  `level` VARCHAR(24) NOT NULL DEFAULT 'MID',
  `duration_minutes` INT NOT NULL DEFAULT 20,
  `pass_score` INT NOT NULL DEFAULT 70,
  `question_limit` INT NOT NULL DEFAULT 5,
  `source_type` ENUM('ADMIN_OFFICIAL','COMPANY_CUSTOM') NOT NULL DEFAULT 'ADMIN_OFFICIAL',
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `visibility` ENUM('PUBLIC','COMPANY_APPLICANTS_ONLY') NOT NULL DEFAULT 'PUBLIC',
  `moderation_status` ENUM('APPROVED','PENDING_REVIEW','REJECTED','FLAGGED_REVIEW','QUARANTINED','ARCHIVED') NOT NULL DEFAULT 'APPROVED',
  `version` INT NOT NULL DEFAULT 1,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `apt_domain_sub_idx` (`domain_id`, `subdomain_id`, `is_active`),
  KEY `apt_source_status_idx` (`source_type`, `moderation_status`, `is_active`),
  KEY `apt_company_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `interview_questions`
  ADD COLUMN `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `industry`,
  ADD COLUMN `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `domain_id`,
  ADD COLUMN `test_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `subdomain_id`,
  ADD COLUMN `source_type` ENUM('ADMIN_OFFICIAL','COMPANY_CUSTOM') NOT NULL DEFAULT 'ADMIN_OFFICIAL' AFTER `test_id`,
  ADD COLUMN `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `source_type`,
  ADD COLUMN `moderation_status` ENUM('APPROVED','PENDING_REVIEW','REJECTED','FLAGGED_REVIEW','QUARANTINED') NOT NULL DEFAULT 'APPROVED' AFTER `company_id`,
  ADD COLUMN `version` INT NOT NULL DEFAULT 1 AFTER `moderation_status`,
  ADD COLUMN `report_count` INT NOT NULL DEFAULT 0 AFTER `version`,
  ADD COLUMN `guardrail_hits` INT NOT NULL DEFAULT 0 AFTER `report_count`,
  ADD COLUMN `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `guardrail_hits`;

ALTER TABLE `interview_sessions`
  ADD COLUMN `session_mode` ENUM('PRACTICE','TEST_MODE') NOT NULL DEFAULT 'PRACTICE' AFTER `level`,
  ADD COLUMN `test_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `session_mode`,
  ADD COLUMN `expires_at` DATETIME(3) NULL AFTER `test_id`,
  ADD COLUMN `guardrail_flags` JSON NULL AFTER `diagnosed_gaps`,
  ADD COLUMN `revoked_at` DATETIME(3) NULL AFTER `guardrail_flags`;

-- 10. Multi-Dimensional Anti-Scam Blocklist & Victim Support Claims
CREATE TABLE IF NOT EXISTS `scam_blocklist` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `kind` ENUM('TAX_CODE','EMAIL_DOMAIN','PHONE','JD_HASH','KEYWORD') NOT NULL,
  `value` VARCHAR(255) NOT NULL,
  `reason` VARCHAR(320) NULL,
  `source_company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `scam_blocklist_kind_value_uq` (`kind`, `value`(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `job_incident_claims` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `claimant_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `impact_level` ENUM('CONTACT_SPAM','DATA_EXPOSURE','INFO_EXPOSED','TIME_LOSS','FINANCIAL_LOSS') NOT NULL DEFAULT 'DATA_EXPOSURE',
  `description` TEXT NOT NULL,
  `evidence_urls` JSON NULL,
  `collusion_flags` JSON NULL,
  `status` ENUM('OPEN','PENDING','UNDER_REVIEW','VERIFIED','REJECTED','RESOLVED') NOT NULL DEFAULT 'OPEN',
  `goodwill_granted` VARCHAR(120) NULL,
  `resolution_note` TEXT NULL,
  `resolved_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `resolved_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `jic_job_claimant_uq` (`job_id`, `claimant_user_id`),
  KEY `jic_status_created_idx` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Default Seed: 8 Major Career Domains & 36 Subdomains
INSERT IGNORE INTO `career_domains` (`id`, `code`, `name`, `short_label`, `description`, `sort_order`, `is_active`) VALUES
  ('d0000001-0000-4000-8000-000000000001', 'TECH_PRODUCT', 'Công nghệ thông tin & Sản phẩm (IT)', 'IT & Sản phẩm', 'Phát triển phần mềm, phân tích nghiệp vụ, kiểm thử, dữ liệu và quản trị sản phẩm.', 1, 1),
  ('d0000001-0000-4000-8000-000000000002', 'MARKETING_MEDIA', 'Marketing & Truyền thông', 'Marketing', 'Performance, Content, Brand, SEO/Growth và truyền thông số.', 2, 1),
  ('d0000001-0000-4000-8000-000000000003', 'SALES_RETAIL', 'Kinh doanh & Bán lẻ', 'Kinh doanh', 'Sales B2B/B2C, Account Executive, phát triển thị trường và quản lý bán lẻ.', 3, 1),
  ('d0000001-0000-4000-8000-000000000004', 'FINANCE_BANKING', 'Tài chính, Kế toán & Ngân hàng', 'Tài chính & Kế toán', 'Kế toán tổng hợp, kiểm toán, phân tích tài chính và ngân hàng.', 4, 1),
  ('d0000001-0000-4000-8000-000000000005', 'HR_OPERATIONS', 'Nhân sự & Vận hành', 'Nhân sự & Vận hành', 'Tuyển dụng (TA), C&B, HRBP, đào tạo nội bộ và vận hành doanh nghiệp.', 5, 1),
  ('d0000001-0000-4000-8000-000000000006', 'DESIGN_CREATIVE', 'Thiết kế & Sáng tạo', 'Thiết kế', 'UI/UX, đồ họa, motion video và sáng tạo thương hiệu.', 6, 1),
  ('d0000001-0000-4000-8000-000000000007', 'HEALTHCARE_PHARMA', 'Y tế & Dược phẩm', 'Y tế & Dược', 'Dược sĩ lâm sàng, trình dược viên, điều dưỡng và đảm bảo chất lượng.', 7, 1),
  ('d0000001-0000-4000-8000-000000000008', 'LEGAL_LOGISTICS', 'Pháp chế, Giáo dục & Xuất nhập khẩu', 'Pháp chế & XNK', 'Pháp chế doanh nghiệp, chứng từ xuất nhập khẩu, chuỗi cung ứng và đào tạo.', 8, 1);

INSERT IGNORE INTO `career_subdomains` (`id`, `domain_id`, `code`, `name`, `description`, `sort_order`, `is_active`) VALUES
  -- IT & Sản phẩm
  ('s0000001-0000-4000-8000-000000000001', 'd0000001-0000-4000-8000-000000000001', 'DEV_BE', 'DEV Backend', 'Node.js, Java, Go, Python, .NET, kiến trúc API & cơ sở dữ liệu.', 1, 1),
  ('s0000001-0000-4000-8000-000000000002', 'd0000001-0000-4000-8000-000000000001', 'DEV_FE', 'DEV Frontend / Mobile', 'React, Next.js, Vue, Flutter, React Native, tối ưu hiệu năng UI.', 2, 1),
  ('s0000001-0000-4000-8000-000000000003', 'd0000001-0000-4000-8000-000000000001', 'BA', 'Business Analyst (BA)', 'Phân tích yêu cầu nghiệp vụ, viết SRS, vẽ UML/BPMN và phối hợp đội Dev.', 3, 1),
  ('s0000001-0000-4000-8000-000000000004', 'd0000001-0000-4000-8000-000000000001', 'QA_QC', 'QA / QC (Kiểm thử)', 'Manual Test, Automation Test, kiểm thử hiệu năng & bảo mật.', 4, 1),
  ('s0000001-0000-4000-8000-000000000005', 'd0000001-0000-4000-8000-000000000001', 'DEVOPS', 'DevOps & Cloud', 'CI/CD, Docker, Kubernetes, AWS/GCP/Azure, giám sát & an toàn hạ tầng.', 5, 1),
  ('s0000001-0000-4000-8000-000000000006', 'd0000001-0000-4000-8000-000000000001', 'DATA_AI', 'Data & AI Engineer', 'Data Pipeline, BI, Machine Learning, LLM & MLOps.', 6, 1),
  ('s0000001-0000-4000-8000-000000000007', 'd0000001-0000-4000-8000-000000000001', 'PM_PO', 'Product Manager / PO', 'Chiến lược sản phẩm, roadmap, phân tích chỉ số & tối ưu trải nghiệm.', 7, 1),
  ('s0000001-0000-4000-8000-000000000008', 'd0000001-0000-4000-8000-000000000001', 'SECURITY', 'An ninh mạng (Security)', 'Pentest, SOC, AppSec, đánh giá rủi ro và bảo mật hệ thống.', 8, 1),
  -- Marketing
  ('s0000001-0000-4000-8000-000000000009', 'd0000001-0000-4000-8000-000000000002', 'PERF_MKT', 'Performance Marketing', 'Chạy quảng cáo Facebook, Google, TikTok Ads & tối ưu ROAS/CPA.', 1, 1),
  ('s0000001-0000-4000-8000-000000000010', 'd0000001-0000-4000-8000-000000000002', 'CONTENT', 'Content & Social Media', 'Sản xuất nội dung đa kênh, kịch bản video và quản trị cộng đồng.', 2, 1),
  ('s0000001-0000-4000-8000-000000000011', 'd0000001-0000-4000-8000-000000000002', 'BRAND', 'Brand & Trade Marketing', 'Định vị thương hiệu, chiến dịch IMC và kích hoạt điểm bán.', 3, 1),
  ('s0000001-0000-4000-8000-000000000012', 'd0000001-0000-4000-8000-000000000002', 'SEO_GROWTH', 'SEO & Growth', 'Tối ưu công cụ tìm kiếm, phễu chuyển đổi và tăng trưởng tự nhiên.', 4, 1),
  -- Kinh doanh
  ('s0000001-0000-4000-8000-000000000013', 'd0000001-0000-4000-8000-000000000003', 'SALES_B2B', 'Sales B2B / Enterprise', 'Tư vấn giải pháp doanh nghiệp, đàm phán hợp đồng và quản trị pipeline.', 1, 1),
  ('s0000001-0000-4000-8000-000000000014', 'd0000001-0000-4000-8000-000000000003', 'ACCOUNT', 'Account Executive / AM', 'Chăm sóc khách hàng trọng yếu, upsell và gia hạn hợp đồng.', 2, 1),
  ('s0000001-0000-4000-8000-000000000015', 'd0000001-0000-4000-8000-000000000003', 'BD', 'Phát triển Kinh doanh (BD)', 'Mở rộng đối tác chiến lược, kênh phân phối và thị trường mới.', 3, 1),
  ('s0000001-0000-4000-8000-000000000016', 'd0000001-0000-4000-8000-000000000003', 'RETAIL_SUP', 'Giám sát Bán lẻ / Khu vực', 'Quản lý doanh số cửa hàng, đội ngũ bán hàng và vận hành điểm bán.', 4, 1),
  -- Tài chính
  ('s0000001-0000-4000-8000-000000000017', 'd0000001-0000-4000-8000-000000000004', 'ACCOUNTING', 'Kế toán Tổng hợp / Thuế', 'Hạch toán, lập báo cáo tài chính, quyết toán thuế theo chuẩn VAS/IFRS.', 1, 1),
  ('s0000001-0000-4000-8000-000000000018', 'd0000001-0000-4000-8000-000000000004', 'AUDIT', 'Kiểm toán Nội bộ / Độc lập', 'Đánh giá kiểm soát nội bộ, tuân thủ và kiểm toán báo cáo tài chính.', 2, 1),
  ('s0000001-0000-4000-8000-000000000019', 'd0000001-0000-4000-8000-000000000004', 'FP_A', 'Phân tích Tài chính (FP&A)', 'Lập ngân sách, dự báo dòng tiền và phân tích hiệu quả đầu tư.', 3, 1),
  ('s0000001-0000-4000-8000-000000000020', 'd0000001-0000-4000-8000-000000000004', 'BANKING_RM', 'Quan hệ Khách hàng (RM)', 'Tín dụng doanh nghiệp/cá nhân, thẩm định hồ sơ và bán chéo sản phẩm.', 4, 1),
  -- Nhân sự
  ('s0000001-0000-4000-8000-000000000021', 'd0000001-0000-4000-8000-000000000005', 'TA_HR', 'Tuyển dụng (TA / Headhunt)', 'Tìm nguồn ứng viên, phỏng vấn đánh giá và thương hiệu tuyển dụng.', 1, 1),
  ('s0000001-0000-4000-8000-000000000022', 'd0000001-0000-4000-8000-000000000005', 'CNB', 'C&B (Lương thưởng & Phúc lợi)', 'Tính lương, BHXH, thuế TNCN và thiết kế chính sách đãi ngộ.', 2, 1),
  ('s0000001-0000-4000-8000-000000000023', 'd0000001-0000-4000-8000-000000000005', 'HRBP', 'HRBP & Đào tạo (L&D)', 'Đối tác nhân sự phòng ban, khung năng lực và phát triển đội ngũ.', 3, 1),
  ('s0000001-0000-4000-8000-000000000024', 'd0000001-0000-4000-8000-000000000005', 'OPS', 'Vận hành & Hành chính', 'Quản lý quy trình vận hành, tối ưu chi phí và quản trị dự án nội bộ.', 4, 1),
  -- Thiết kế
  ('s0000001-0000-4000-8000-000000000025', 'd0000001-0000-4000-8000-000000000006', 'UI_UX', 'UI / UX Product Design', 'Nghiên cứu người dùng, wireframe, Figma design system và usability test.', 1, 1),
  ('s0000001-0000-4000-8000-000000000026', 'd0000001-0000-4000-8000-000000000006', 'GRAPHIC', 'Thiết kế Đồ họa & Brand', 'Nhận diện thương hiệu, ấn phẩm truyền thông và thiết kế bao bì.', 2, 1),
  ('s0000001-0000-4000-8000-000000000027', 'd0000001-0000-4000-8000-000000000006', 'VIDEO', 'Video Editor & Motion', 'Dựng video ngắn, motion graphics và hậu kỳ nội dung số.', 3, 1),
  -- Y tế
  ('s0000001-0000-4000-8000-000000000028', 'd0000001-0000-4000-8000-000000000007', 'PHARMA_CLINIC', 'Dược sĩ & Lâm sàng', 'Tư vấn dược, quản lý chất lượng GPP/GDP và nghiên cứu lâm sàng.', 1, 1),
  ('s0000001-0000-4000-8000-000000000029', 'd0000001-0000-4000-8000-000000000007', 'MED_REP', 'Trình dược viên / Kinh doanh Y tế', 'Phát triển kênh ETC/OTC bệnh viện, phòng khám và nhà thuốc.', 2, 1),
  ('s0000001-0000-4000-8000-000000000030', 'd0000001-0000-4000-8000-000000000007', 'NURSING', 'Điều dưỡng & Chăm sóc Y tế', 'Chăm sóc bệnh nhân, quy trình kiểm soát nhiễm khuẩn và quản lý phòng khám.', 3, 1),
  -- Pháp chế & XNK
  ('s0000001-0000-4000-8000-000000000031', 'd0000001-0000-4000-8000-000000000008', 'LEGAL_CORP', 'Pháp chế Doanh nghiệp', 'Soạn thảo rà soát hợp đồng, tuân thủ pháp luật và sở hữu trí tuệ.', 1, 1),
  ('s0000001-0000-4000-8000-000000000032', 'd0000001-0000-4000-8000-000000000008', 'IMPORT_EXPORT', 'Chứng từ Xuất nhập khẩu', 'Hải quan, Incoterms, L/C và điều phối vận tải quốc tế.', 2, 1),
  ('s0000001-0000-4000-8000-000000000033', 'd0000001-0000-4000-8000-000000000008', 'LOGISTICS', 'Logistics & Chuỗi cung ứng', 'Quản trị kho bãi, tồn kho, thu mua và tối ưu vận hành giao nhận.', 3, 1),
  ('s0000001-0000-4000-8000-000000000034', 'd0000001-0000-4000-8000-000000000008', 'EDUCATION', 'Giảng dạy & Học thuật', 'Giáo viên ngoại ngữ, quản lý học thuật và tư vấn chương trình đào tạo.', 4, 1);

-- Link existing seeded interview_questions to career_domains by industry code
UPDATE `interview_questions` iq
  JOIN `career_domains` cd ON cd.`code` = iq.`industry`
  SET iq.`domain_id` = cd.`id`
  WHERE iq.`domain_id` IS NULL;

-- Default AI Governance Policy in platform_settings
INSERT IGNORE INTO `platform_settings` (`setting_key`, `setting_value`) VALUES
  ('ai_governance_policy', JSON_OBJECT(
    'allowCompanyAiTests', false,
    'aiEmergencyFallback', false,
    'maxDailyLlmCalls', 1500,
    'maxHourlyLlmCalls', 250,
    'requireEmailVerifiedForLlm', true,
    'strictManualOrgApproval', false
  ));

-- Seed 2 Official Sample Timed AI Practice Tests
INSERT IGNORE INTO `ai_practice_tests` (`id`, `title`, `description`, `domain_id`, `subdomain_id`, `industry`, `level`, `duration_minutes`, `pass_score`, `question_limit`, `source_type`, `visibility`, `moderation_status`, `is_active`) VALUES
  ('t0000001-0000-4000-8000-000000000001', 'Bài kiểm tra chuẩn DEV Backend (Mid-Level)', 'Đánh giá thiết kế API, xử lý hiệu năng cơ sở dữ liệu, bảo mật và giải quyết tình huống production.', 'd0000001-0000-4000-8000-000000000001', 's0000001-0000-4000-8000-000000000001', 'TECH_PRODUCT', 'MID', 20, 70, 5, 'ADMIN_OFFICIAL', 'PUBLIC', 'APPROVED', 1),
  ('t0000001-0000-4000-8000-000000000002', 'Bài kiểm tra chuẩn Business Analyst (BA)', 'Đánh giá kỹ năng khai thác yêu cầu, phân tích nghiệp vụ, xử lý thay đổi phạm vi và phối hợp đội kỹ thuật.', 'd0000001-0000-4000-8000-000000000001', 's0000001-0000-4000-8000-000000000003', 'TECH_PRODUCT', 'MID', 20, 70, 5, 'ADMIN_OFFICIAL', 'PUBLIC', 'APPROVED', 1);
