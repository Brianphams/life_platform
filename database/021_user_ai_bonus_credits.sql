-- ============================================================================
-- HMB LIFE — Migration 021: Admin-Granted User AI Bonus Credits & Audit Ledger
-- MariaDB 10.4+ & MySQL 8.0+ Idempotent Migration (Safe for phpMyAdmin)
-- ============================================================================
SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';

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
