-- Migration 013: Granular Admin RBAC Permissions & Edu Highlight-to-Ask-AI Notebook
-- Compatible with MariaDB / MySQL (utf8mb4_unicode_ci)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS admin_permissions JSON NULL AFTER role,
  ADD COLUMN IF NOT EXISTS role_label VARCHAR(80) NULL AFTER admin_permissions;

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
