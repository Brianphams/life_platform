-- ============================================================================
-- HMB LIFE — Migration 018: Platform V5 (TopCV Job Media, Verified Default,
--                           HR AI Screening Upgrade & Upload Firewall Support)
-- MariaDB 10.4+ & MySQL 8.0+ Idempotent Migration (Safe for phpMyAdmin)
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';

-- 1. Job gallery images (up to 6 uploaded photos) & urgent hiring flag
ALTER TABLE `jobs`
  ADD COLUMN IF NOT EXISTS `media_urls` JSON NULL AFTER `required_skills`,
  ADD COLUMN IF NOT EXISTS `is_urgent` TINYINT(1) NOT NULL DEFAULT 0 AFTER `is_remote`;

-- 2. HR AI Screening V5 structured columns (interview questions, recommendation, injection guard, input cache hash)
ALTER TABLE `ai_screening_results`
  ADD COLUMN IF NOT EXISTS `interview_questions` JSON NULL AFTER `concerns`,
  ADD COLUMN IF NOT EXISTS `recommendation` VARCHAR(32) NULL AFTER `grade`,
  ADD COLUMN IF NOT EXISTS `prompt_injection_flag` TINYINT(1) NOT NULL DEFAULT 0 AFTER `recommendation`,
  ADD COLUMN IF NOT EXISTS `input_hash` CHAR(64) NULL AFTER `model_version`;

-- 3. Default verified-only policy on /jobs: promote existing APPROVED companies so live jobs stay visible
UPDATE `companies`
SET `is_verified` = 1,
    `verification_tier` = CASE
      WHEN `verification_tier` IS NULL OR `verification_tier` = '' OR `verification_tier` = 'INSTANT'
        THEN 'BUSINESS_VERIFIED'
      ELSE `verification_tier`
    END
WHERE COALESCE(`approval_status`, 'APPROVED') = 'APPROVED'
  AND `is_verified` = 0;
