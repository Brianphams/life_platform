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
  `role_group` VARCHAR(100) NOT NULL,
  `level` VARCHAR(24) NOT NULL,
  `question_type` VARCHAR(24) NOT NULL DEFAULT 'DOMAIN',
  `question_text` TEXT NOT NULL,
  `intent` TEXT NOT NULL,
  `answer_framework` TEXT NOT NULL,
  `rubric` JSON NOT NULL,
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
  `status` VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
  `brief` JSON NULL,
  `overall_score` INT NULL,
  `diagnosed_gaps` JSON NOT NULL,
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
  `question_text` TEXT NOT NULL,
  `why_asked` TEXT NULL,
  `answer_framework` TEXT NULL,
  `rubric` JSON NULL,
  `skill_tag` VARCHAR(120) NULL,
  `user_answer` TEXT NULL,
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
