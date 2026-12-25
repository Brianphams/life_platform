-- HMB Life v10 Migration: Real 6-Digit Email OTP, Google OAuth 2.0 Accounts,
-- and Notification Preferences (MariaDB 10.4+ & MySQL 8.0+ dual-compatible).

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
