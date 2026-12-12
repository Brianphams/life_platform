-- Migration 014: Platform v3 Upgrades
-- 1. Multi-level Verification + Activity Star Tiers + Org Creation Permission
-- 2. Enterprise/Organization Registration Approval + Granular 10-Permission Matrix
-- 3. Advanced Ads (Manual Hot Override, Schedule, Reach Target, Daily Stats & ROI)
-- 4. Messaging (Zalo/Messenger Folders, Group Titles, Pin/Mute, Text Search Index)
-- 5. Paid Subscription Plans (B2C & B2B), Billing Orders & Persistent AI Usage Quotas

-- Users extensions
ALTER TABLE users
  ADD COLUMN verification_status ENUM('UNVERIFIED','EMAIL_VERIFIED','FULL_VERIFIED') NOT NULL DEFAULT 'UNVERIFIED' AFTER is_verified,
  ADD COLUMN star_tier ENUM('NONE','GOLD','BLUE','GREEN') NOT NULL DEFAULT 'NONE' AFTER verification_status,
  ADD COLUMN star_tier_mode ENUM('AUTO','MANUAL') NOT NULL DEFAULT 'AUTO' AFTER star_tier,
  ADD COLUMN can_create_company TINYINT(1) NOT NULL DEFAULT 0 AFTER star_tier_mode;

-- Companies / Organizations extensions
ALTER TABLE companies
  ADD COLUMN org_type ENUM('ENTERPRISE','AGENCY','SCHOOL_ORG','STARTUP') NOT NULL DEFAULT 'ENTERPRISE' AFTER industry,
  ADD COLUMN approval_status ENUM('APPROVED','PENDING_APPROVAL','REJECTED') NOT NULL DEFAULT 'APPROVED' AFTER is_verified,
  ADD COLUMN tax_code VARCHAR(40) NULL AFTER approval_status,
  ADD COLUMN business_email VARCHAR(160) NULL AFTER tax_code,
  ADD COLUMN rejection_reason VARCHAR(400) NULL AFTER business_email,
  ADD COLUMN approved_by CHAR(36) NULL AFTER rejection_reason,
  ADD COLUMN approved_at DATETIME(3) NULL AFTER approved_by;

-- Company members granular permissions
ALTER TABLE company_members
  ADD COLUMN permissions JSON NULL AFTER department;

-- Ad campaigns manual hot override, schedule, reach & conversions
ALTER TABLE ad_campaigns
  ADD COLUMN delivery_mode ENUM('ALGO','MANUAL_HOT') NOT NULL DEFAULT 'ALGO' AFTER status,
  ADD COLUMN manual_hot_score INT NOT NULL DEFAULT 0 AFTER delivery_mode,
  ADD COLUMN pinned_priority TINYINT(1) NOT NULL DEFAULT 0 AFTER manual_hot_score,
  ADD COLUMN target_reach_users INT NULL AFTER pinned_priority,
  ADD COLUMN start_at DATETIME(3) NULL AFTER target_reach_users,
  ADD COLUMN end_at DATETIME(3) NULL AFTER start_at,
  ADD COLUMN conversions_count INT NOT NULL DEFAULT 0 AFTER clicks,
  ADD COLUMN conversion_value_vnd BIGINT NOT NULL DEFAULT 1500000 AFTER conversions_count;

-- Conversations & participants (Zalo/Messenger folders, group title, pin/mute)
ALTER TABLE conversations
  ADD COLUMN title VARCHAR(140) NULL AFTER type,
  ADD COLUMN created_by CHAR(36) NULL AFTER title,
  ADD COLUMN last_message_at DATETIME(3) NULL AFTER created_by;

ALTER TABLE conversation_participants
  ADD COLUMN folder ENUM('INBOX','REQUEST','ARCHIVED') NOT NULL DEFAULT 'INBOX' AFTER last_read_at,
  ADD COLUMN is_pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER folder,
  ADD COLUMN is_muted TINYINT(1) NOT NULL DEFAULT 0 AFTER is_pinned,
  ADD COLUMN participant_role ENUM('OWNER','ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER' AFTER is_muted;

-- Platform settings (Star Tier config, Org registration policy, etc.)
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
