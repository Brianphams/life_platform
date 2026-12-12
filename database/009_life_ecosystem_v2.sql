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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `audience_lists` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `owner_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `icon` VARCHAR(32) NOT NULL DEFAULT 'star',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `audience_lists_owner_idx` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `audience_list_members` (
  `list_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `member_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`list_id`, `member_user_id`),
  KEY `audience_list_members_user_idx` (`member_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `post_audience_rules` (
  `post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `rule_type` VARCHAR(16) NOT NULL,
  PRIMARY KEY (`post_id`, `rule_type`, `target_user_id`),
  KEY `post_audience_target_rule_idx` (`target_user_id`, `rule_type`, `post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `connection_dismissals` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `dismissed_user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `dismissed_user_id`),
  KEY `connection_dismissals_created_idx` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `post_engagements` (
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `event_type` VARCHAR(24) NOT NULL,
  `weight` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `post_id`, `event_type`),
  KEY `post_engagements_post_idx` (`post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
  `quiz` JSON NOT NULL,
  `is_public` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `learning_courses_slug_uq` (`slug`),
  KEY `learning_courses_company_idx` (`company_id`),
  KEY `learning_courses_skill_idx` (`skill_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `company_wallets` (
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `balance_vnd` BIGINT NOT NULL DEFAULT 0,
  `total_deposited_vnd` BIGINT NOT NULL DEFAULT 0,
  `total_spent_vnd` BIGINT NOT NULL DEFAULT 0,
  `plan_tier` VARCHAR(32) NOT NULL DEFAULT 'STARTER',
  `cv_credits` INT NOT NULL DEFAULT 5,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ad_campaigns` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `kind` VARCHAR(32) NOT NULL DEFAULT 'BOOST_JOB',
  `target_job_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `target_post_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  `bid_cpc_vnd` INT NOT NULL DEFAULT 5000,
  `daily_budget_vnd` BIGINT NOT NULL DEFAULT 200000,
  `total_budget_vnd` BIGINT NOT NULL DEFAULT 1000000,
  `spent_today_vnd` BIGINT NOT NULL DEFAULT 0,
  `spent_total_vnd` BIGINT NOT NULL DEFAULT 0,
  `target_skills` JSON NOT NULL,
  `target_locations` JSON NOT NULL,
  `impressions` INT NOT NULL DEFAULT 0,
  `clicks` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ad_campaigns_status_idx` (`status`, `kind`),
  KEY `ad_campaigns_company_idx` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `company_knowledge_chunks` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `company_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `topic` VARCHAR(48) NOT NULL DEFAULT 'OVERVIEW',
  `title` VARCHAR(255) NOT NULL,
  `content` TEXT NOT NULL,
  `source_url` VARCHAR(512) NULL,
  `content_hash` CHAR(64) NOT NULL,
  `verified` TINYINT(1) NOT NULL DEFAULT 1,
  `crawled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `company_knowledge_hash_uq` (`company_id`, `content_hash`),
  KEY `company_knowledge_company_topic_idx` (`company_id`, `topic`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
