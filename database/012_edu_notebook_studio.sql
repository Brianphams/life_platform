-- Migration 012: Edu Interactive Slide Studio, Knowledge Tree & Spaced Review (NotebookLM style)

CREATE TABLE IF NOT EXISTS `user_learning_nodes` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `course_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `node_id` VARCHAR(64) NOT NULL,
  `slide_id` VARCHAR(64) NULL,
  `mastery_score` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(24) NOT NULL DEFAULT 'UNSEEN',
  `correct_count` INT NOT NULL DEFAULT 0,
  `wrong_count` INT NOT NULL DEFAULT 0,
  `streak` INT NOT NULL DEFAULT 0,
  `is_bookmarked` TINYINT(1) NOT NULL DEFAULT 0,
  `user_milestone_note` TEXT NULL,
  `last_reviewed_at` DATETIME(3) NULL,
  `next_review_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_learning_nodes_uq` (`user_id`, `course_id`, `node_id`),
  KEY `user_learning_nodes_review_idx` (`user_id`, `next_review_at`),
  KEY `user_learning_nodes_course_idx` (`user_id`, `course_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_study_decks` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `skill_name` VARCHAR(120) NOT NULL DEFAULT 'Tự học',
  `summary` TEXT NULL,
  `source_excerpt` TEXT NULL,
  `slides` JSON NOT NULL,
  `knowledge_tree` JSON NOT NULL,
  `quiz` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `user_study_decks_user_idx` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
