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
