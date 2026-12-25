-- ============================================================================
-- HMB LIFE — COMPLETE SCHEMA (85 Tables)
-- Compatible with Hostinger MariaDB 10.4–11.x (phpMyAdmin) & MySQL 8.0–8.4
-- Charset: utf8mb4 / Collation: utf8mb4_unicode_ci
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';


-- Generated from the legacy schema; reviewed and run against MySQL 8.4.
CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `username` VARCHAR(255) NULL,
  `phone` TEXT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `admin_permissions` JSON NULL,
  `role_label` VARCHAR(80) NULL,
  `is_root_admin` TINYINT(1) NOT NULL DEFAULT 0,
  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `verification_status` ENUM('UNVERIFIED','EMAIL_VERIFIED','FULL_VERIFIED') NOT NULL DEFAULT 'UNVERIFIED',
  `star_tier` ENUM('NONE','GOLD','BLUE','GREEN') NOT NULL DEFAULT 'NONE',
  `star_tier_mode` ENUM('AUTO','MANUAL') NOT NULL DEFAULT 'AUTO',
  `can_create_company` TINYINT(1) NOT NULL DEFAULT 0,
  `false_report_strikes` INT NOT NULL DEFAULT 0,
  `report_muted_until` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3) NULL,
  `suspended_at` DATETIME(3) NULL,
  UNIQUE KEY `users_email_uq` (`email`),
  UNIQUE KEY `users_username_uq` (`username`),
  PRIMARY KEY (`id`),
  KEY `users_role_idx` (`role`),
  KEY `users_is_verified_idx` (`is_verified`),
  KEY `users_created_at_idx` (`created_at`),
  KEY `users_deleted_at_idx` (`deleted_at`),
  KEY `users_suspended_at_idx` (`suspended_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_follows` (
  `follower_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `followed_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`follower_id`,`followed_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_recovery_requests` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `email` VARCHAR(255) NULL,
  `phone` TEXT NULL,
  `status` VARCHAR(255) NOT NULL DEFAULT 'PENDING',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_profiles` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `full_name` TEXT NOT NULL,
  `headline` TEXT NULL,
  `about` TEXT NULL,
  `avatar_url` TEXT NULL,
  `cover_url` TEXT NULL,
  `location` TEXT NULL,
  `social_links` JSON NULL,
  `languages` JSON NULL,
  `public_slug` VARCHAR(255) NULL,
  `profile_completeness` INT NOT NULL DEFAULT 0,
  UNIQUE KEY `user_profiles_public_slug_uq` (`public_slug`),
  PRIMARY KEY (`user_id`),
  KEY `user_profiles_location_idx` (`location`(191)),
  KEY `user_profiles_completeness_idx` (`profile_completeness`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `certifications` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `issuer` TEXT NOT NULL,
  `issue_date` DATETIME(3) NULL,
  `credential_url` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `certifications_user_id_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `projects` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` TEXT NOT NULL,
  `description` TEXT NULL,
  `url` TEXT NULL,
  `skills` JSON NULL,
  `start_date` DATETIME(3) NULL,
  `end_date` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `projects_user_id_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `work_experiences` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company` TEXT NOT NULL,
  `position` TEXT NOT NULL,
  `start_date` DATETIME(3) NOT NULL,
  `end_date` DATETIME(3) NULL,
  `is_current` TINYINT(1) NOT NULL DEFAULT 0,
  `description` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `work_experiences_user_id_idx` (`user_id`),
  KEY `work_experiences_company_idx` (`company`(191)),
  KEY `work_experiences_start_date_idx` (`start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `educations` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `school` TEXT NOT NULL,
  `degree` TEXT NOT NULL,
  `major` TEXT NULL,
  `gpa` DECIMAL(3,2) NULL,
  `start_year` INT NOT NULL,
  `end_year` INT NULL,
  PRIMARY KEY (`id`),
  KEY `educations_user_id_idx` (`user_id`),
  KEY `educations_school_idx` (`school`(191)),
  KEY `educations_start_year_idx` (`start_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `skills` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `category` TEXT NULL,
  UNIQUE KEY `skills_name_uq` (`name`),
  PRIMARY KEY (`id`),
  KEY `skills_category_idx` (`category`(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_skills` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `skill_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `level` VARCHAR(32) NOT NULL,
  `years_exp` DECIMAL(4,1) NULL,
  PRIMARY KEY (`user_id`,`skill_id`),
  KEY `user_skills_skill_id_idx` (`skill_id`),
  KEY `user_skills_level_idx` (`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `skill_endorsements` (
  `endorser_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `skill_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (`endorser_id`,`user_id`,`skill_id`),
  KEY `skill_endorsements_user_skill_idx` (`user_id`,`skill_id`),
  KEY `skill_endorsements_endorser_idx` (`endorser_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cv_files` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `file_url` TEXT NOT NULL,
  `file_name` TEXT NOT NULL,
  `file_size` BIGINT NOT NULL,
  `is_primary` TINYINT(1) NOT NULL DEFAULT 0,
  `extracted_text` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `cv_files_user_id_idx` (`user_id`),
  KEY `cv_files_user_primary_idx` (`user_id`,`is_primary`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `companies` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `slug` VARCHAR(255) NOT NULL,
  `logo_url` TEXT NULL,
  `cover_url` TEXT NULL,
  `website` TEXT NULL,
  `industry` TEXT NULL,
  `size_range` TEXT NULL,
  `founded_year` INT NULL,
  `address` TEXT NULL,
  `description` TEXT NULL,
  `owner_name` VARCHAR(160) NULL,
  `director_name` VARCHAR(160) NULL,
  `contact_phone` VARCHAR(40) NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `org_type` ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE',
  `approval_status` ENUM('APPROVED','PENDING_APPROVAL','REJECTED') NOT NULL DEFAULT 'APPROVED',
  `verification_tier` ENUM('INSTANT','TRUSTED_RECRUITER','DOMAIN_VERIFIED','BUSINESS_VERIFIED') NOT NULL DEFAULT 'INSTANT',
  `verified_domain` VARCHAR(160) NULL,
  `domain_otp_hash` CHAR(64) NULL,
  `domain_otp_email` VARCHAR(160) NULL,
  `domain_otp_expires_at` DATETIME(3) NULL,
  `domain_otp_attempts` INT NOT NULL DEFAULT 0,
  `max_active_jobs` INT NOT NULL DEFAULT 2,
  `ai_test_privilege_blocked` TINYINT(1) NOT NULL DEFAULT 0,
  `tax_code` VARCHAR(40) NULL,
  `business_email` VARCHAR(160) NULL,
  `rejection_reason` VARCHAR(400) NULL,
  `approved_by` CHAR(36) NULL,
  `approved_at` DATETIME(3) NULL,
  UNIQUE KEY `companies_slug_uq` (`slug`),
  PRIMARY KEY (`id`),
  KEY `companies_industry_idx` (`industry`(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_members` (
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `department` VARCHAR(120) NULL,
  `permissions` JSON NULL,
  `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`company_id`,`user_id`),
  KEY `company_members_user_id_idx` (`user_id`),
  KEY `company_members_company_role_idx` (`company_id`,`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `jobs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` TEXT NOT NULL,
  `description` TEXT NOT NULL,
  `job_type` TEXT NOT NULL,
  `level` VARCHAR(255) NOT NULL,
  `experience_level` TEXT NULL,
  `category` TEXT NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `is_remote` TINYINT(1) NOT NULL DEFAULT 0,
  `is_urgent` TINYINT(1) NOT NULL DEFAULT 0,
  `min_salary` INT NULL,
  `max_salary` INT NULL,
  `salary_currency` VARCHAR(255) NOT NULL DEFAULT 'VND',
  `location` TEXT NULL,
  `required_skills` JSON NOT NULL,
  `media_urls` JSON NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  `authenticity_score` INT NOT NULL DEFAULT 50,
  `soft_warning_note` VARCHAR(320) NULL,
  `scam_confirmed` TINYINT(1) NOT NULL DEFAULT 0,
  `slug` VARCHAR(255) NULL,
  `views_count` INT NOT NULL DEFAULT 0,
  `published_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  UNIQUE KEY `jobs_slug_uq` (`slug`),
  PRIMARY KEY (`id`),
  KEY `jobs_company_id_idx` (`company_id`),
  KEY `jobs_created_by_idx` (`created_by`),
  KEY `jobs_status_idx` (`status`),
  KEY `jobs_expires_at_idx` (`expires_at`),
  KEY `jobs_location_idx` (`location`(191)),
  KEY `jobs_category_idx` (`category`(191)),
  KEY `jobs_experience_level_idx` (`experience_level`(191)),
  KEY `jobs_is_remote_idx` (`is_remote`),
  KEY `jobs_published_at_idx` (`published_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `external_jobs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source` VARCHAR(255) NOT NULL,
  `title` TEXT NOT NULL,
  `company` TEXT NOT NULL,
  `salary` TEXT NULL,
  `location` TEXT NULL,
  `url` VARCHAR(700) COLLATE utf8mb4_bin NOT NULL,
  `jd` TEXT NULL,
  `skills` JSON NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `crawled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY `external_jobs_url_uq` (`url`),
  PRIMARY KEY (`id`),
  KEY `external_jobs_source_idx` (`source`),
  KEY `external_jobs_crawled_at_idx` (`crawled_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `applications` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `candidate_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `cv_file_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `application_mode` ENUM('CV_ONLY','INFO_ONLY','CV_AND_INFO') NOT NULL DEFAULT 'CV_AND_INFO',
  `cover_letter` TEXT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'APPLIED',
  `applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `candidate_snapshot` JSON NULL,
  `assigned_hr_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `first_contacted_at` DATETIME(3) NULL,
  `interview_scheduled_at` DATETIME(3) NULL,
  `sla_due_at` DATETIME(3) NULL,
  `rejection_reason` VARCHAR(120) NULL,
  `cv_access_revoked` TINYINT(1) NOT NULL DEFAULT 0,
  `job_scam_notice` VARCHAR(320) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `applications_job_candidate_unique` (`job_id`,`candidate_id`),
  KEY `applications_candidate_id_idx` (`candidate_id`),
  KEY `applications_job_id_idx` (`job_id`),
  KEY `applications_status_idx` (`status`),
  KEY `applications_applied_at_idx` (`applied_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_screening_results` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `overall_score` DECIMAL(5,2) NOT NULL,
  `skill_score` DECIMAL(5,2) NOT NULL,
  `experience_score` DECIMAL(5,2) NOT NULL,
  `education_score` DECIMAL(5,2) NOT NULL,
  `other_score` DECIMAL(5,2) NOT NULL,
  `grade` VARCHAR(255) NOT NULL,
  `matched_skills` JSON NOT NULL,
  `missing_skills` JSON NOT NULL,
  `strengths` JSON NOT NULL,
  `concerns` JSON NOT NULL,
  `explanation` TEXT NOT NULL,
  `model_version` VARCHAR(255) NOT NULL,
  `processing_time_ms` INT NOT NULL,
  `interview_questions` JSON NULL,
  `recommendation` VARCHAR(32) NULL,
  `prompt_injection_flag` TINYINT(1) NOT NULL DEFAULT 0,
  `input_hash` CHAR(64) NULL,
  UNIQUE KEY `ai_screening_results_application_id_uq` (`application_id`),
  PRIMARY KEY (`id`),
  KEY `ai_screening_results_overall_score_idx` (`overall_score`),
  KEY `ai_screening_results_grade_idx` (`grade`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `offers` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `salary_amount` INT NULL,
  `salary_currency` VARCHAR(255) NOT NULL DEFAULT 'VND',
  `start_date` DATETIME(3) NULL,
  `response_deadline` DATETIME(3) NULL,
  `note` TEXT NULL,
  `offer_letter_url` TEXT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  `decline_reason` TEXT NULL,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `responded_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY `offers_application_id_uq` (`application_id`),
  PRIMARY KEY (`id`),
  KEY `offers_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `application_status_history` (
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `from_status` VARCHAR(32) NULL,
  `to_status` VARCHAR(32) NOT NULL,
  `changed_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `note` TEXT NULL,
  `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`application_id`,`changed_at`,`to_status`),
  KEY `application_status_history_changed_by_idx` (`changed_by`),
  KEY `application_status_history_application_changed_at_idx` (`application_id`,`changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `posts` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `author_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `content` TEXT NOT NULL,
  `media_urls` JSON NULL,
  `visibility` VARCHAR(32) NOT NULL DEFAULT 'PUBLIC',
  `audience_list_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `is_sponsored` TINYINT(1) NOT NULL DEFAULT 0,
  `ad_campaign_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `like_count` INT NOT NULL DEFAULT 0,
  `comment_count` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `posts_author_created_at_idx` (`author_id`,`created_at`),
  KEY `posts_company_created_at_idx` (`company_id`,`created_at`),
  KEY `posts_visibility_idx` (`visibility`),
  KEY `posts_deleted_at_idx` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `comments` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `parent_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `author_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `content` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `comments_post_created_at_idx` (`post_id`,`created_at`),
  KEY `comments_parent_id_idx` (`parent_id`),
  KEY `comments_author_id_idx` (`author_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reactions` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_type` VARCHAR(32) NOT NULL,
  `target_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reaction_type` VARCHAR(32) NOT NULL DEFAULT 'LIKE',
  PRIMARY KEY (`user_id`,`target_type`,`target_id`),
  KEY `reactions_target_idx` (`target_type`,`target_id`),
  KEY `reactions_reaction_type_idx` (`reaction_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `connections` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `requester_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `addressee_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  PRIMARY KEY (`id`),
  UNIQUE KEY `connections_requester_addressee_unique` (`requester_id`,`addressee_id`),
  KEY `connections_requester_status_idx` (`requester_id`,`status`),
  KEY `connections_addressee_status_idx` (`addressee_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversations` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `type` VARCHAR(32) NOT NULL DEFAULT 'DIRECT',
  `title` VARCHAR(140) NULL,
  `created_by` CHAR(36) NULL,
  `last_message_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `conversations_type_idx` (`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_participants` (
  `conversation_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `last_read_at` DATETIME(3) NULL,
  `folder` ENUM('INBOX','REQUEST','ARCHIVED') NOT NULL DEFAULT 'INBOX',
  `is_pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `is_muted` TINYINT(1) NOT NULL DEFAULT 0,
  `participant_role` ENUM('OWNER','ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER',
  PRIMARY KEY (`conversation_id`,`user_id`),
  KEY `conversation_participants_user_last_read_idx` (`user_id`,`last_read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `conversation_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `sender_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `content` TEXT NOT NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `messages_conversation_sent_at_idx` (`conversation_id`,`sent_at`),
  KEY `messages_sender_sent_at_idx` (`sender_id`,`sent_at`),
  KEY `messages_is_read_idx` (`is_read`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `type` VARCHAR(255) NOT NULL,
  `title` TEXT NOT NULL,
  `body` TEXT NOT NULL,
  `data` JSON NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `notifications_user_read_created_idx` (`user_id`,`is_read`,`created_at`),
  KEY `notifications_type_idx` (`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_jobs` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`job_id`),
  KEY `saved_jobs_user_created_idx` (`user_id`,`created_at`),
  KEY `saved_jobs_job_id_idx` (`job_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_external_jobs` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `external_job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`external_job_id`),
  KEY `saved_external_jobs_user_created_idx` (`user_id`,`created_at`),
  KEY `saved_external_jobs_job_id_idx` (`external_job_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `job_alerts` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `keyword` TEXT NULL,
  `filters` JSON NULL,
  `frequency` VARCHAR(32) NOT NULL DEFAULT 'DAILY',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_sent_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `job_alerts_user_id_idx` (`user_id`),
  KEY `job_alerts_active_frequency_idx` (`is_active`,`frequency`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_followers` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`company_id`),
  KEY `company_followers_company_id_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `generated_cvs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` TEXT NOT NULL,
  `template_id` VARCHAR(255) NOT NULL DEFAULT 'classic',
  `data` JSON NOT NULL,
  `is_primary` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `generated_cv_user_primary_idx` (`user_id`,`is_primary`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `moderation_reports` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reporter_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_type` VARCHAR(255) NOT NULL,
  `target_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reason` TEXT NOT NULL,
  `details` TEXT NULL,
  `status` VARCHAR(255) NOT NULL DEFAULT 'PENDING',
  `category` VARCHAR(40) NOT NULL DEFAULT 'OTHER',
  `severity` VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
  `source` VARCHAR(24) NOT NULL DEFAULT 'USER',
  `reporter_weight` DECIMAL(4,2) NOT NULL DEFAULT 1.00,
  `reporter_ip_hash` CHAR(64) NULL,
  `auto_hidden` TINYINT(1) NOT NULL DEFAULT 0,
  `resolved_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `resolved_at` DATETIME(3) NULL,
  `resolution_action` VARCHAR(32) NULL,
  `resolution_note` TEXT NULL,
  `ai_triage` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `moderation_reports_status_created_idx` (`status`,`created_at`),
  KEY `moderation_reports_target_idx` (`target_type`,`target_id`),
  KEY `mod_reports_severity_status_idx` (`status`,`severity`,`created_at`),
  KEY `mod_reports_reporter_target_idx` (`reporter_id`,`target_type`,`target_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `privacy_settings` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `profile_visibility` VARCHAR(255) NOT NULL DEFAULT 'PUBLIC',
  `show_activity` TINYINT(1) NOT NULL DEFAULT 1,
  `show_connections` TINYINT(1) NOT NULL DEFAULT 1,
  `allow_messages` VARCHAR(255) NOT NULL DEFAULT 'EVERYONE',
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- Runtime, Sessions, Identity Tokens, Files & Appearance Tables
CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `refresh_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `revoked_at` DATETIME(3) NULL,
  `access_hash` CHAR(64) NULL,
  `access_expires_at` DATETIME(3) NULL,
  KEY `auth_sessions_user_idx` (`user_id`),
  CONSTRAINT `auth_sessions_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `task_queue` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `kind` VARCHAR(32) NOT NULL,
  `payload` JSON NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  `attempts` INT NOT NULL DEFAULT 0,
  `available_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `locked_at` DATETIME(3) NULL,
  `last_error` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY `task_identity` (`kind`, `id`),
  KEY `claim_tasks` (`status`, `available_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_presence` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `last_seen_at` DATETIME(3) NOT NULL,
  CONSTRAINT `user_presence_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_typing` (
  `conversation_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`conversation_id`, `user_id`),
  CONSTRAINT `conversation_typing_participant_fk` FOREIGN KEY (`conversation_id`, `user_id`) REFERENCES `conversation_participants`(`conversation_id`, `user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stored_files` (
  `storage_key` VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `owner_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `original_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(150) NOT NULL,
  `size_bytes` BIGINT NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `visibility` VARCHAR(16) NOT NULL DEFAULT 'PRIVATE',
  KEY `stored_files_owner_idx` (`owner_id`),
  CONSTRAINT `stored_files_owner_fk` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stored_file_contents` (
  `storage_key` VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `content` LONGBLOB NOT NULL,
  CONSTRAINT `stored_file_contents_file_fk` FOREIGN KEY (`storage_key`) REFERENCES `stored_files`(`storage_key`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `verification_tokens` (
  `token_hash` CHAR(64) NOT NULL PRIMARY KEY,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  KEY `verification_tokens_user_idx` (`user_id`),
  CONSTRAINT `verification_tokens_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_rate_limits` (
  `bucket` CHAR(64) NOT NULL PRIMARY KEY,
  `window_started` DATETIME(3) NOT NULL,
  `requests` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `identity_tokens` (
  `token_hash` CHAR(64) NOT NULL PRIMARY KEY,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `purpose` VARCHAR(16) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `consumed_at` DATETIME(3) NULL,
  KEY `identity_tokens_user_idx` (`user_id`),
  CONSTRAINT `identity_tokens_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mail_outbox` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `recipient` VARCHAR(320) NOT NULL,
  `template` VARCHAR(32) NOT NULL,
  `payload` JSON NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  `attempts` INT NOT NULL DEFAULT 0,
  `available_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `pending_mail` (`status`, `available_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `career_goals` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(300) NOT NULL,
  `target_role` VARCHAR(160) NOT NULL,
  `target_salary` VARCHAR(120) NULL,
  `target_company` VARCHAR(160) NULL,
  `deadline` DATE NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'IN_PROGRESS',
  `progress` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `milestones` JSON NOT NULL,
  `skill_gaps` JSON NOT NULL,
  `ai_advice` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY `career_goals_user_updated` (`user_id`, `updated_at`),
  CONSTRAINT `career_goals_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_appearance` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `palette` VARCHAR(16) NOT NULL DEFAULT 'forest',
  `mode` VARCHAR(16) NOT NULL DEFAULT 'system'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_audit_log` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `actor_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `target_type` VARCHAR(32) NOT NULL,
  `target_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `before_json` JSON NULL,
  `after_json` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `admin_audit_created_idx` (`created_at`),
  KEY `admin_audit_actor_idx` (`actor_id`),
  CONSTRAINT `admin_audit_actor_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- HMB Life Ecosystem v2 Migration: Unified @handle, Granular Audience, Mobile Devices,
-- Company RBAC + Invitations + HR Progress/SLA + Scorecards, Monetization/Ads,
-- Career Edu -> Post-Hire Onboarding LMS, and Company Intelligence RAG.

CREATE TABLE IF NOT EXISTS `username_redirects` (
  `old_username` VARCHAR(64) NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`old_username`),
  KEY `username_redirects_user_idx` (`user_id`),
  KEY `username_redirects_expires_idx` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_devices` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `platform` VARCHAR(16) NOT NULL,
  `push_token` VARCHAR(512) NOT NULL,
  `device_name` VARCHAR(120) NULL,
  `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_devices_token_uq` (`push_token`),
  KEY `user_devices_user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audience_lists` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `owner_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `icon` VARCHAR(32) NOT NULL DEFAULT 'star',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `audience_lists_owner_idx` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audience_list_members` (
  `list_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `member_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`list_id`, `member_user_id`),
  KEY `audience_list_members_user_idx` (`member_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `post_audience_rules` (
  `post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `rule_type` VARCHAR(16) NOT NULL,
  PRIMARY KEY (`post_id`, `rule_type`, `target_user_id`),
  KEY `post_audience_target_rule_idx` (`target_user_id`, `rule_type`, `post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `connection_dismissals` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `dismissed_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `dismissed_user_id`),
  KEY `connection_dismissals_created_idx` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `post_engagements` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `event_type` VARCHAR(24) NOT NULL,
  `weight` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `post_id`, `event_type`),
  KEY `post_engagements_post_idx` (`post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_invitations` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `inviter_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `invitee_email` VARCHAR(255) NULL,
  `invitee_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `role` VARCHAR(32) NOT NULL DEFAULT 'RECRUITER',
  `department` VARCHAR(120) NULL,
  `token_hash` CHAR(64) NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  `expires_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `company_invitations_token_uq` (`token_hash`),
  KEY `company_invitations_company_idx` (`company_id`, `status`),
  KEY `company_invitations_user_idx` (`invitee_user_id`, `status`),
  KEY `company_invitations_email_idx` (`invitee_email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `interview_scorecards` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `interviewer_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `round_name` VARCHAR(80) NOT NULL DEFAULT 'Phỏng vấn chuyên môn',
  `technical_score` INT NOT NULL DEFAULT 4,
  `communication_score` INT NOT NULL DEFAULT 4,
  `culture_score` INT NOT NULL DEFAULT 4,
  `recommendation` VARCHAR(24) NOT NULL DEFAULT 'HIRE',
  `notes` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `interview_scorecards_app_idx` (`application_id`),
  KEY `interview_scorecards_interviewer_idx` (`interviewer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `learning_courses` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `title` VARCHAR(255) NOT NULL,
  `slug` VARCHAR(255) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'SKILL_GAP',
  `skill_name` VARCHAR(120) NOT NULL,
  `duration_minutes` INT NOT NULL DEFAULT 30,
  `level` VARCHAR(32) NOT NULL DEFAULT 'INTERMEDIATE',
  `summary` TEXT NULL,
  `modules` JSON NOT NULL,
  `slides` JSON NULL,
  `knowledge_tree` JSON NULL,
  `quiz` JSON NOT NULL,
  `is_public` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `learning_courses_slug_uq` (`slug`),
  KEY `learning_courses_company_idx` (`company_id`),
  KEY `learning_courses_skill_idx` (`skill_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_course_progress` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `course_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `completed_modules` JSON NOT NULL,
  `quiz_score` INT NULL,
  `badge_awarded` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
  `completed_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `course_id`),
  KEY `user_course_progress_course_idx` (`course_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `employee_onboardings` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `job_title` VARCHAR(255) NOT NULL,
  `manager_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `trainer_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `start_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `status` VARCHAR(32) NOT NULL DEFAULT 'PRE_BOARDING',
  `checklist` JSON NOT NULL,
  `milestones_30_60_90` JSON NOT NULL,
  `progress` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `employee_onboardings_company_idx` (`company_id`, `status`),
  KEY `employee_onboardings_user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_wallets` (
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `balance_vnd` BIGINT NOT NULL DEFAULT 0,
  `frozen_vnd` BIGINT NOT NULL DEFAULT 0,
  `total_deposited_vnd` BIGINT NOT NULL DEFAULT 0,
  `total_spent_vnd` BIGINT NOT NULL DEFAULT 0,
  `plan_tier` VARCHAR(32) NOT NULL DEFAULT 'STARTER',
  `cv_credits` INT NOT NULL DEFAULT 5,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wallet_transactions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `actor_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `amount_vnd` BIGINT NOT NULL,
  `balance_after_vnd` BIGINT NOT NULL,
  `reference_code` VARCHAR(120) NULL,
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `wallet_transactions_company_idx` (`company_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ad_campaigns` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `kind` VARCHAR(32) NOT NULL DEFAULT 'BOOST_JOB',
  `target_job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `target_post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  `delivery_mode` ENUM('ALGO','MANUAL_HOT') NOT NULL DEFAULT 'ALGO',
  `manual_hot_score` INT NOT NULL DEFAULT 0,
  `pinned_priority` TINYINT(1) NOT NULL DEFAULT 0,
  `target_reach_users` INT NULL,
  `start_at` DATETIME(3) NULL,
  `end_at` DATETIME(3) NULL,
  `bid_cpc_vnd` INT NOT NULL DEFAULT 5000,
  `daily_budget_vnd` BIGINT NOT NULL DEFAULT 200000,
  `total_budget_vnd` BIGINT NOT NULL DEFAULT 1000000,
  `spent_today_vnd` BIGINT NOT NULL DEFAULT 0,
  `spent_total_vnd` BIGINT NOT NULL DEFAULT 0,
  `target_skills` JSON NOT NULL,
  `target_locations` JSON NOT NULL,
  `impressions` INT NOT NULL DEFAULT 0,
  `clicks` INT NOT NULL DEFAULT 0,
  `conversions_count` INT NOT NULL DEFAULT 0,
  `conversion_value_vnd` BIGINT NOT NULL DEFAULT 1500000,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ad_campaigns_status_idx` (`status`, `kind`),
  KEY `ad_campaigns_company_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_knowledge_chunks` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `topic` VARCHAR(48) NOT NULL DEFAULT 'OVERVIEW',
  `title` VARCHAR(255) NOT NULL,
  `content` TEXT NOT NULL,
  `source_url` VARCHAR(512) NULL,
  `content_hash` CHAR(64) NOT NULL,
  `verified` TINYINT(1) NOT NULL DEFAULT 1,
  `visibility` VARCHAR(16) NOT NULL DEFAULT 'PUBLIC',
  `trust_tier` VARCHAR(32) NOT NULL DEFAULT 'OFFICIAL',
  `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  `expires_at` DATETIME(3) NULL,
  `embedding_json` JSON NULL,
  `crawled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `company_knowledge_hash_uq` (`company_id`, `content_hash`),
  KEY `company_knowledge_company_topic_idx` (`company_id`, `topic`),
  KEY `ckc_company_vis_status_idx` (`company_id`, `visibility`, `status`, `topic`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `company_crawl_runs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `source_url` VARCHAR(512) NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
  `chunks_indexed` INT NOT NULL DEFAULT 0,
  `matched_confidence` DECIMAL(4,2) NULL,
  `error_message` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `completed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `company_crawl_runs_created_idx` (`created_at`),
  KEY `company_crawl_runs_company_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 010: Production Company Knowledge (RAG) + Multi-Industry Interview Prep + Adaptive Edu Telemetry
-- Safe to run repeatedly alongside scripts/upgrade-interview-rag-edu.mjs

CREATE TABLE IF NOT EXISTS `company_interview_reports` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `role_title` VARCHAR(160) NOT NULL,
  `industry` VARCHAR(64) NOT NULL DEFAULT 'BUSINESS',
  `level` VARCHAR(24) NOT NULL DEFAULT 'MID',
  `rounds_count` INT NOT NULL DEFAULT 2,
  `difficulty` INT NOT NULL DEFAULT 3,
  `response_days` INT NULL,
  `outcome` VARCHAR(24) NOT NULL DEFAULT 'UNKNOWN',
  `process_summary` TEXT NOT NULL,
  `sample_questions` JSON NOT NULL,
  `tips` TEXT NULL,
  `moderation_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  `moderated_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `moderated_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `cir_company_status_idx` (`company_id`, `moderation_status`, `created_at`),
  KEY `cir_user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `interview_questions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `industry` VARCHAR(64) NOT NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `test_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `source_type` ENUM('ADMIN_OFFICIAL','COMPANY_CUSTOM') NOT NULL DEFAULT 'ADMIN_OFFICIAL',
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `moderation_status` ENUM('APPROVED','PENDING_REVIEW','REJECTED','FLAGGED_REVIEW','QUARANTINED') NOT NULL DEFAULT 'APPROVED',
  `version` INT NOT NULL DEFAULT 1,
  `report_count` INT NOT NULL DEFAULT 0,
  `guardrail_hits` INT NOT NULL DEFAULT 0,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `role_group` VARCHAR(100) NOT NULL,
  `level` VARCHAR(24) NOT NULL,
  `question_type` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',
  `question_format` VARCHAR(24) NOT NULL DEFAULT 'ESSAY',
  `question_text` TEXT NOT NULL,
  `intent` TEXT NOT NULL,
  `answer_framework` TEXT NOT NULL,
  `rubric` JSON NOT NULL,
  `mcq_options` JSON NULL,
  `mcq_correct_options` JSON NULL,
  `mcq_explanation` TEXT NULL,
  `common_pitfalls` JSON NOT NULL,
  `linked_skill_name` VARCHAR(120) NOT NULL,
  `linked_course_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `iq_industry_level_idx` (`industry`, `level`, `question_type`),
  KEY `iq_skill_idx` (`linked_skill_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `interview_sessions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `industry` VARCHAR(64) NOT NULL DEFAULT 'BUSINESS',
  `role_title` VARCHAR(160) NOT NULL,
  `level` VARCHAR(24) NOT NULL DEFAULT 'MID',
  `session_mode` ENUM('PRACTICE','TEST_MODE') NOT NULL DEFAULT 'PRACTICE',
  `test_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `expires_at` DATETIME(3) NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
  `brief` JSON NULL,
  `overall_score` INT NULL,
  `diagnosed_gaps` JSON NOT NULL,
  `guardrail_flags` JSON NULL,
  `revoked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `is_user_created_idx` (`user_id`, `created_at`),
  KEY `is_company_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `interview_turns` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `session_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `turn_order` INT NOT NULL DEFAULT 1,
  `source_question_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `question_type` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',
  `question_format` VARCHAR(24) NOT NULL DEFAULT 'ESSAY',
  `question_text` TEXT NOT NULL,
  `why_asked` TEXT NULL,
  `answer_framework` TEXT NULL,
  `rubric` JSON NULL,
  `mcq_options` JSON NULL,
  `mcq_correct_options` JSON NULL,
  `mcq_explanation` TEXT NULL,
  `skill_tag` VARCHAR(120) NULL,
  `user_answer` TEXT NULL,
  `selected_options` JSON NULL,
  `score` INT NULL,
  `band` VARCHAR(24) NULL,
  `evaluation` JSON NULL,
  `recommended_course_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `is_retry_after_edu` TINYINT(1) NOT NULL DEFAULT 0,
  `answered_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `it_session_order_idx` (`session_id`, `turn_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_eval_logs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `agent_name` VARCHAR(48) NOT NULL,
  `prompt_version` VARCHAR(48) NOT NULL,
  `provider` VARCHAR(32) NOT NULL DEFAULT 'local-fallback',
  `model` VARCHAR(80) NOT NULL DEFAULT 'deterministic-v1',
  `latency_ms` INT NOT NULL DEFAULT 0,
  `tokens_in` INT NOT NULL DEFAULT 0,
  `tokens_out` INT NOT NULL DEFAULT 0,
  `cache_hit` TINYINT(1) NOT NULL DEFAULT 0,
  `citation_valid` TINYINT(1) NOT NULL DEFAULT 1,
  `abstained` TINYINT(1) NOT NULL DEFAULT 0,
  `guardrail_flags` JSON NOT NULL,
  `user_rating` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ael_agent_created_idx` (`agent_name`, `created_at`),
  KEY `ael_company_idx` (`company_id`),
  KEY `ael_user_idx` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 011: Content Moderation Reports Enrichment & Smart Safety Filter

CREATE TABLE IF NOT EXISTS `content_safety_events` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `scope` VARCHAR(32) NOT NULL,
  `action` VARCHAR(24) NOT NULL,
  `tier` VARCHAR(16) NOT NULL DEFAULT 'TIER1',
  `risk_score` INT NOT NULL DEFAULT 0,
  `categories` JSON NOT NULL,
  `matched_rules` JSON NOT NULL,
  `reason` VARCHAR(255) NOT NULL DEFAULT '',
  `excerpt` VARCHAR(320) NOT NULL DEFAULT '',
  `target_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `cse_created_idx` (`created_at`),
  KEY `cse_scope_action_idx` (`scope`, `action`, `created_at`),
  KEY `cse_user_idx` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `safety_filter_settings` (
  `id` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `config` JSON NOT NULL,
  `updated_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 012: Edu Interactive Slide Studio, Knowledge Tree & Spaced Review (NotebookLM style)

CREATE TABLE IF NOT EXISTS `user_learning_nodes` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `course_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `node_id` VARCHAR(64) NOT NULL,
  `slide_id` VARCHAR(64) NULL,
  `mastery_score` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'UNSEEN',
  `correct_count` INT NOT NULL DEFAULT 0,
  `wrong_count` INT NOT NULL DEFAULT 0,
  `streak` INT NOT NULL DEFAULT 0,
  `is_bookmarked` TINYINT(1) NOT NULL DEFAULT 0,
  `user_milestone_note` TEXT NULL,
  `last_reviewed_at` DATETIME(3) NULL,
  `next_review_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_learning_nodes_uq` (`user_id`, `course_id`, `node_id`),
  KEY `user_learning_nodes_review_idx` (`user_id`, `next_review_at`),
  KEY `user_learning_nodes_course_idx` (`user_id`, `course_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_study_decks` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `skill_name` VARCHAR(120) NOT NULL DEFAULT 'Tự học',
  `summary` TEXT NULL,
  `source_excerpt` TEXT NULL,
  `slides` JSON NOT NULL,
  `knowledge_tree` JSON NOT NULL,
  `quiz` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `user_study_decks_user_idx` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_study_highlights (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  course_id CHAR(36) NOT NULL,
  slide_id VARCHAR(40) NULL,
  node_id VARCHAR(40) NULL,
  selected_text VARCHAR(600) NOT NULL,
  color ENUM('YELLOW', 'GREEN', 'RED', 'BLUE') NOT NULL DEFAULT 'YELLOW',
  action_type VARCHAR(24) NOT NULL DEFAULT 'EXPLAIN',
  user_question VARCHAR(400) NULL,
  ai_answer TEXT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  INDEX idx_ush_user_course (user_id, course_id, created_at),
  INDEX idx_ush_course_slide (course_id, slide_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Daily ad campaign stats for ROI & Trend charts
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Subscription plans (B2C & B2B) editable by Admin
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Active user subscriptions (B2C)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Billing orders (VietQR / Company Wallet / Admin Grant)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Persistent AI daily usage counters per user & feature
CREATE TABLE IF NOT EXISTS ai_daily_usage (
  user_id CHAR(36) NOT NULL,
  usage_date DATE NOT NULL,
  feature VARCHAR(40) NOT NULL,
  used_count INT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, usage_date, feature),
  KEY idx_ai_usage_date_feature (usage_date, feature)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 015: Multi-layer AI Response Cache, Persistent Slide Embeddings & Original Visual Slide Assets
-- Charset: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS ai_response_cache (
  id CHAR(36) NOT NULL,
  cache_key CHAR(64) NOT NULL,
  task_type VARCHAR(48) NOT NULL,
  scope_key VARCHAR(160) NOT NULL DEFAULT 'global',
  provider VARCHAR(32) NOT NULL DEFAULT '',
  model VARCHAR(80) NOT NULL DEFAULT '',
  query_text TEXT NULL,
  embedding_json MEDIUMTEXT NULL,
  response_text MEDIUMTEXT NULL,
  response_json LONGTEXT NULL,
  tokens_in INT NOT NULL DEFAULT 0,
  tokens_out INT NOT NULL DEFAULT 0,
  hit_count INT NOT NULL DEFAULT 0,
  tokens_in_saved BIGINT NOT NULL DEFAULT 0,
  tokens_out_saved BIGINT NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  last_hit_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ai_response_cache_key (cache_key),
  KEY idx_ai_cache_task_scope (task_type, scope_key, expires_at),
  KEY idx_ai_cache_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_slide_embeddings (
  id CHAR(36) NOT NULL,
  course_id VARCHAR(191) NOT NULL,
  slide_id VARCHAR(64) NOT NULL,
  slide_order INT NOT NULL DEFAULT 1,
  title VARCHAR(255) NOT NULL DEFAULT '',
  plain_text MEDIUMTEXT NOT NULL,
  content_hash CHAR(64) NOT NULL,
  embedding_model VARCHAR(80) NOT NULL DEFAULT 'local-trigram-256',
  embedding_dim INT NOT NULL DEFAULT 256,
  embedding_json MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_slide_embed_course_slide (course_id, slide_id),
  KEY idx_slide_embed_course (course_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_source_assets (
  id CHAR(36) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  source_type VARCHAR(24) NOT NULL,
  original_file_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  storage_rel_path VARCHAR(255) NOT NULL,
  render_kind VARCHAR(32) NOT NULL DEFAULT 'NONE',
  render_pdf_rel_path VARCHAR(255) NULL,
  page_count INT NOT NULL DEFAULT 1,
  visual_manifest_json LONGTEXT NULL,
  extracted_text MEDIUMTEXT NULL,
  extract_method VARCHAR(32) NOT NULL DEFAULT 'NATIVE',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_study_source_assets_sha (sha256),
  KEY idx_study_source_assets_type (source_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 016: Platform Brand & Logo Library (MariaDB 10.4+ & MySQL 8.0+ compatible)
CREATE TABLE IF NOT EXISTS `platform_assets` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `slug` VARCHAR(100) NOT NULL,
  `kind` VARCHAR(32) NOT NULL DEFAULT 'COMPANY_LOGO',
  `category` VARCHAR(64) NOT NULL DEFAULT 'Chung',
  `name` VARCHAR(140) NOT NULL,
  `asset_url` VARCHAR(512) NOT NULL,
  `theme_variant` VARCHAR(16) NOT NULL DEFAULT 'ANY',
  `tags` JSON NULL,
  `sort_order` INT NOT NULL DEFAULT 50,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `platform_assets_slug_uq` (`slug`),
  KEY `platform_assets_kind_active_idx` (`kind`, `is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS `ai_practice_tests` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `description` TEXT NULL,
  `domain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `subdomain_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `industry` VARCHAR(64) NOT NULL DEFAULT 'TECH_PRODUCT',
  `level` VARCHAR(24) NOT NULL DEFAULT 'MID',
  `test_format` VARCHAR(20) NOT NULL DEFAULT 'ESSAY',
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

CREATE TABLE IF NOT EXISTS `site_visit_daily` (
  `visit_date` DATE NOT NULL,
  `page_views` BIGINT NOT NULL DEFAULT 0,
  `unique_visitors` BIGINT NOT NULL DEFAULT 0,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visit_uniques` (
  `visit_date` DATE NOT NULL,
  `visitor_hash` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`visit_date`, `visitor_hash`),
  KEY `svu_date_idx` (`visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_ai_companions` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `species` VARCHAR(32) NOT NULL DEFAULT 'black_cat',
  `custom_name` VARCHAR(48) NOT NULL DEFAULT 'Miu Công Sở',
  `coach_persona` ENUM('friendly','strict','concise') NOT NULL DEFAULT 'friendly',
  `appearance_json` JSON NOT NULL,
  `unlocked_items_json` JSON NOT NULL,
  `xp_total` INT NOT NULL DEFAULT 0,
  `coins_balance` INT NOT NULL DEFAULT 40,
  `level` INT NOT NULL DEFAULT 1,
  `streak_days` INT NOT NULL DEFAULT 0,
  `best_streak_days` INT NOT NULL DEFAULT 0,
  `last_practice_date` DATE NULL,
  `daily_goal_target` INT NOT NULL DEFAULT 3,
  `daily_completed_count` INT NOT NULL DEFAULT 0,
  `daily_completed_date` DATE NULL,
  `sound_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `user_ai_companions_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_ai_xp_ledger` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `event_type` VARCHAR(32) NOT NULL,
  `ref_id` VARCHAR(120) NULL,
  `xp_delta` INT NOT NULL DEFAULT 0,
  `coins_delta` INT NOT NULL DEFAULT 0,
  `meta_json` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `uaxl_user_date_idx` (`user_id`, `created_at`),
  KEY `uaxl_user_ref_idx` (`user_id`, `event_type`, `ref_id`(64), `created_at`),
  CONSTRAINT `user_ai_xp_ledger_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_ai_bonus_credits` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `feature` VARCHAR(40) NOT NULL DEFAULT 'ALL',
  `balance` INT NOT NULL DEFAULT 0,
  `updated_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `feature`),
  KEY `uabc_user_idx` (`user_id`),
  CONSTRAINT `uabc_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_ai_bonus_ledger` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `feature` VARCHAR(40) NOT NULL DEFAULT 'ALL',
  `delta` INT NOT NULL,
  `balance_after` INT NOT NULL DEFAULT 0,
  `reason` VARCHAR(240) NULL,
  `actor_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `uabl_user_created_idx` (`user_id`, `created_at`),
  CONSTRAINT `uabl_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_otp_codes` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `target_email` VARCHAR(255) NOT NULL,
  `purpose` VARCHAR(32) NOT NULL,
  `code_hash` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `attempts` INT NOT NULL DEFAULT 0,
  `max_attempts` INT NOT NULL DEFAULT 5,
  `ip_address` VARCHAR(64) NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `consumed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `auth_otp_lookup_idx` (`target_email`, `purpose`, `consumed_at`, `expires_at`),
  KEY `auth_otp_user_idx` (`user_id`, `purpose`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `oauth_accounts` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `provider` VARCHAR(32) NOT NULL,
  `provider_account_id` VARCHAR(191) NOT NULL,
  `email` VARCHAR(255) NULL,
  `avatar_url` VARCHAR(512) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `oauth_accounts_provider_sub_uq` (`provider`, `provider_account_id`),
  KEY `oauth_accounts_user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notification_preferences` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `application_updates` TINYINT(1) NOT NULL DEFAULT 1,
  `org_approvals` TINYINT(1) NOT NULL DEFAULT 1,
  `network_invites` TINYINT(1) NOT NULL DEFAULT 1,
  `ai_practice_reminders` TINYINT(1) NOT NULL DEFAULT 0,
  `email_digest` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_error_logs` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `fingerprint` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source` ENUM('API_ERROR','LLM_ERROR','CLIENT_ERROR','USER_REPORT') NOT NULL,
  `severity` ENUM('CRITICAL','HIGH','MEDIUM','LOW') NOT NULL DEFAULT 'MEDIUM',
  `status` ENUM('OPEN','INVESTIGATING','RESOLVED','IGNORED') NOT NULL DEFAULT 'OPEN',
  `error_code` VARCHAR(80) NOT NULL,
  `title` VARCHAR(220) NOT NULL,
  `message` TEXT NOT NULL,
  `route_path` VARCHAR(220) NULL,
  `http_method` VARCHAR(12) NULL,
  `http_status` SMALLINT NULL,
  `provider` VARCHAR(64) NULL,
  `model` VARCHAR(80) NULL,
  `context_json` JSON NULL,
  `occurrence_count` INT NOT NULL DEFAULT 1,
  `last_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `last_user_email` VARCHAR(255) NULL,
  `resolution_note` VARCHAR(500) NULL,
  `resolved_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `resolved_at` DATETIME(3) NULL,
  `first_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `pel_fingerprint_uq` (`fingerprint`),
  KEY `pel_status_last_idx` (`status`, `last_seen_at`),
  KEY `pel_source_status_idx` (`source`, `status`, `last_seen_at`),
  KEY `pel_severity_status_idx` (`severity`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- Foreign Key Constraints
ALTER TABLE `user_follows` ADD CONSTRAINT `user_follows_follower_id_fk` FOREIGN KEY (`follower_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `user_follows` ADD CONSTRAINT `user_follows_followed_id_fk` FOREIGN KEY (`followed_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `user_profiles` ADD CONSTRAINT `user_profiles_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `certifications` ADD CONSTRAINT `certifications_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `projects` ADD CONSTRAINT `projects_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `work_experiences` ADD CONSTRAINT `work_experiences_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `educations` ADD CONSTRAINT `educations_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `user_skills` ADD CONSTRAINT `user_skills_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `user_skills` ADD CONSTRAINT `user_skills_skill_id_fk` FOREIGN KEY (`skill_id`) REFERENCES `skills` (`id`) ON DELETE CASCADE;

ALTER TABLE `skill_endorsements` ADD CONSTRAINT `skill_endorsements_endorser_id_fk` FOREIGN KEY (`endorser_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `skill_endorsements` ADD CONSTRAINT `skill_endorsements_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `skill_endorsements` ADD CONSTRAINT `skill_endorsements_skill_id_fk` FOREIGN KEY (`skill_id`) REFERENCES `skills` (`id`) ON DELETE CASCADE;

ALTER TABLE `cv_files` ADD CONSTRAINT `cv_files_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `company_members` ADD CONSTRAINT `company_members_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE;

ALTER TABLE `company_members` ADD CONSTRAINT `company_members_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `jobs` ADD CONSTRAINT `jobs_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE;

ALTER TABLE `jobs` ADD CONSTRAINT `jobs_created_by_fk` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

ALTER TABLE `applications` ADD CONSTRAINT `applications_job_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs` (`id`) ON DELETE CASCADE;

ALTER TABLE `applications` ADD CONSTRAINT `applications_candidate_id_fk` FOREIGN KEY (`candidate_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `applications` ADD CONSTRAINT `applications_cv_file_id_fk` FOREIGN KEY (`cv_file_id`) REFERENCES `cv_files` (`id`) ON DELETE RESTRICT;

ALTER TABLE `ai_screening_results` ADD CONSTRAINT `ai_screening_results_application_id_fk` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE CASCADE;

ALTER TABLE `offers` ADD CONSTRAINT `offers_application_id_fk` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE CASCADE;

ALTER TABLE `application_status_history` ADD CONSTRAINT `application_status_history_application_id_fk` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE CASCADE;

ALTER TABLE `application_status_history` ADD CONSTRAINT `application_status_history_changed_by_fk` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

ALTER TABLE `posts` ADD CONSTRAINT `posts_author_id_fk` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `posts` ADD CONSTRAINT `posts_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE SET NULL;

ALTER TABLE `comments` ADD CONSTRAINT `comments_post_id_fk` FOREIGN KEY (`post_id`) REFERENCES `posts` (`id`) ON DELETE CASCADE;

ALTER TABLE `comments` ADD CONSTRAINT `comments_parent_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `comments` (`id`) ON DELETE CASCADE;

ALTER TABLE `comments` ADD CONSTRAINT `comments_author_id_fk` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `reactions` ADD CONSTRAINT `reactions_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `connections` ADD CONSTRAINT `connections_requester_id_fk` FOREIGN KEY (`requester_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `connections` ADD CONSTRAINT `connections_addressee_id_fk` FOREIGN KEY (`addressee_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `conversation_participants` ADD CONSTRAINT `conversation_participants_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE;

ALTER TABLE `conversation_participants` ADD CONSTRAINT `conversation_participants_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `messages` ADD CONSTRAINT `messages_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE;

ALTER TABLE `messages` ADD CONSTRAINT `messages_sender_id_fk` FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `saved_jobs` ADD CONSTRAINT `saved_jobs_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `saved_jobs` ADD CONSTRAINT `saved_jobs_job_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs` (`id`) ON DELETE CASCADE;

ALTER TABLE `saved_external_jobs` ADD CONSTRAINT `saved_external_jobs_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `saved_external_jobs` ADD CONSTRAINT `saved_external_jobs_external_job_id_fk` FOREIGN KEY (`external_job_id`) REFERENCES `external_jobs` (`id`) ON DELETE CASCADE;

ALTER TABLE `job_alerts` ADD CONSTRAINT `job_alerts_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `company_followers` ADD CONSTRAINT `company_followers_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `company_followers` ADD CONSTRAINT `company_followers_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE;

ALTER TABLE `generated_cvs` ADD CONSTRAINT `generated_cvs_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `moderation_reports` ADD CONSTRAINT `moderation_reports_reporter_id_fk` FOREIGN KEY (`reporter_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

ALTER TABLE `privacy_settings` ADD CONSTRAINT `privacy_settings_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

SET FOREIGN_KEY_CHECKS = 1;

