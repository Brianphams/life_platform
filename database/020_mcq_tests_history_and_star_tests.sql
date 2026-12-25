-- ============================================================================
-- Migration 020: HMB Life v6 — MCQ Multiple-Choice AI Practice Tests,
-- Admin Test Attempts History, Test-Based Green Tick / Star Tiers &
-- Defensive Company Column Sync (Idempotent for MariaDB 10.4+ & MySQL 8.0+)
-- ============================================================================
SET NAMES utf8mb4;

DELIMITER $$
DROP PROCEDURE IF EXISTS _hmb_add_col_020$$
CREATE PROCEDURE _hmb_add_col_020(
  IN p_table VARCHAR(64),
  IN p_col VARCHAR(64),
  IN p_def TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND COLUMN_NAME = p_col
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_col, '` ', p_def);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

-- 1. AI Practice Tests: test_format (ESSAY | MCQ | MIXED)
CALL _hmb_add_col_020('ai_practice_tests', 'test_format', "VARCHAR(20) NOT NULL DEFAULT 'ESSAY' AFTER `level`");

-- 2. Interview Questions: MCQ format, options, correct answers & explanation
CALL _hmb_add_col_020('interview_questions', 'question_format', "VARCHAR(24) NOT NULL DEFAULT 'ESSAY' AFTER `question_type`");
CALL _hmb_add_col_020('interview_questions', 'mcq_options', "JSON NULL AFTER `rubric`");
CALL _hmb_add_col_020('interview_questions', 'mcq_correct_options', "JSON NULL AFTER `mcq_options`");
CALL _hmb_add_col_020('interview_questions', 'mcq_explanation', "TEXT NULL AFTER `mcq_correct_options`");

-- 3. Interview Turns: MCQ snapshot & candidate selected options
CALL _hmb_add_col_020('interview_turns', 'question_format', "VARCHAR(24) NOT NULL DEFAULT 'ESSAY' AFTER `question_type`");
CALL _hmb_add_col_020('interview_turns', 'mcq_options', "JSON NULL AFTER `rubric`");
CALL _hmb_add_col_020('interview_turns', 'mcq_correct_options', "JSON NULL AFTER `mcq_options`");
CALL _hmb_add_col_020('interview_turns', 'mcq_explanation', "TEXT NULL AFTER `mcq_correct_options`");
CALL _hmb_add_col_020('interview_turns', 'selected_options', "JSON NULL AFTER `user_answer`");

-- 4. Defensive sync for companies, jobs & company_wallets (ensures older Hostinger DBs never fail on create/approve/detail)
CALL _hmb_add_col_020('companies', 'org_type', "ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE'");
CALL _hmb_add_col_020('companies', 'tax_code', "VARCHAR(40) NULL");
CALL _hmb_add_col_020('companies', 'business_email', "VARCHAR(160) NULL");
CALL _hmb_add_col_020('companies', 'verified_domain', "VARCHAR(160) NULL");
CALL _hmb_add_col_020('companies', 'owner_name', "VARCHAR(160) NULL");
CALL _hmb_add_col_020('companies', 'director_name', "VARCHAR(160) NULL");
CALL _hmb_add_col_020('companies', 'contact_phone', "VARCHAR(40) NULL");
CALL _hmb_add_col_020('companies', 'domain_id', "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL");
CALL _hmb_add_col_020('companies', 'subdomain_id', "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL");
CALL _hmb_add_col_020('companies', 'approval_status', "ENUM('PENDING_APPROVAL','APPROVED','REJECTED') NOT NULL DEFAULT 'APPROVED'");
CALL _hmb_add_col_020('companies', 'approved_by', "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL");
CALL _hmb_add_col_020('companies', 'approved_at', "DATETIME(3) NULL");
CALL _hmb_add_col_020('companies', 'rejection_reason', "VARCHAR(400) NULL");
CALL _hmb_add_col_020('companies', 'verification_tier', "ENUM('INSTANT','TRUSTED_RECRUITER','DOMAIN_VERIFIED','BUSINESS_VERIFIED') NOT NULL DEFAULT 'INSTANT'");
CALL _hmb_add_col_020('companies', 'max_active_jobs', "INT NOT NULL DEFAULT 2");
CALL _hmb_add_col_020('companies', 'domain_otp_attempts', "INT NOT NULL DEFAULT 0");
CALL _hmb_add_col_020('companies', 'ai_test_privilege_blocked', "TINYINT(1) NOT NULL DEFAULT 0");
CALL _hmb_add_col_020('company_wallets', 'frozen_vnd', "BIGINT NOT NULL DEFAULT 0");
CALL _hmb_add_col_020('jobs', 'authenticity_score', "INT NOT NULL DEFAULT 50");
CALL _hmb_add_col_020('jobs', 'soft_warning_note', "VARCHAR(320) NULL");
CALL _hmb_add_col_020('jobs', 'scam_confirmed', "TINYINT(1) NOT NULL DEFAULT 0");

DROP PROCEDURE IF EXISTS _hmb_add_col_020;

-- 5. Update default star tier config to TEST_ONLY if not yet customized by Admin
INSERT IGNORE INTO `platform_settings` (`setting_key`, `setting_value`, `updated_at`)
VALUES (
  'user_star_tier_config',
  '{"mode":"TEST_ONLY","countMode":"DISTINCT_JOBS","testCountMode":"DISTINCT_TESTS","blueTestThreshold":3,"blueMinAvgScore":70,"greenTestThreshold":8,"greenMinAvgScore":80,"allowEmailVerifiedForTestStar":true,"blueCvThreshold":5,"blueInterviewThreshold":1,"greenCvThreshold":20,"greenInterviewThreshold":2,"autoUpgradeEnabled":true}',
  UTC_TIMESTAMP(3)
);
