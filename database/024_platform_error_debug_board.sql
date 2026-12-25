-- Migration 024: Platform-wide Error Monitoring & Admin Debug Board
-- Idempotent & MariaDB 10.6+ / MySQL 8.0+ compatible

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
