-- ============================================================================
-- HMB LIFE — Migration 019: Website Traffic Analytics + Interactive Black Cat
--                           AI Coach Companion & Anti-Farm XP/Coin Economy
-- MariaDB 10.4+ & MySQL 8.0+ Idempotent Migration (Safe for phpMyAdmin)
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';

-- 1. Website Traffic Tracking (Privacy-Safe Daily Page Views & Unique Visitors)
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

-- 2. Interactive Customizable AI Companion (Default: Mèo Đen Công Sở — Áo trắng, Cà vạt nâu be)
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

-- 3. Anti-Farm XP & Coins Ledger (Daily Cap, Cooldown & Atomic Purchase Audit)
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
