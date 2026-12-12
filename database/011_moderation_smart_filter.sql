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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `safety_filter_settings` (
  `id` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `config` JSON NOT NULL,
  `updated_by` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
