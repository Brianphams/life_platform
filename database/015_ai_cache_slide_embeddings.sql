-- Migration 015: Multi-layer AI Response Cache, Persistent Slide Embeddings & Original Visual Slide Assets
-- Charset: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS ai_response_cache (
  id CHAR(36) NOT NULL,
  cache_key CHAR(64) NOT NULL,
  task_type VARCHAR(48) NOT NULL,
  scope_key VARCHAR(160) NOT NULL DEFAULT 'global',
  provider VARCHAR(32) NOT NULL DEFAULT '',
  model VARCHAR(80) NOT NULL DEFAULT '',
  query_text TEXT NULL,
  embedding_json MEDIUMTEXT NULL,
  response_text MEDIUMTEXT NULL,
  response_json LONGTEXT NULL,
  tokens_in INT NOT NULL DEFAULT 0,
  tokens_out INT NOT NULL DEFAULT 0,
  hit_count INT NOT NULL DEFAULT 0,
  tokens_in_saved BIGINT NOT NULL DEFAULT 0,
  tokens_out_saved BIGINT NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  last_hit_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ai_response_cache_key (cache_key),
  KEY idx_ai_cache_task_scope (task_type, scope_key, expires_at),
  KEY idx_ai_cache_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_slide_embeddings (
  id CHAR(36) NOT NULL,
  course_id VARCHAR(191) NOT NULL,
  slide_id VARCHAR(64) NOT NULL,
  slide_order INT NOT NULL DEFAULT 1,
  title VARCHAR(255) NOT NULL DEFAULT '',
  plain_text MEDIUMTEXT NOT NULL,
  content_hash CHAR(64) NOT NULL,
  embedding_model VARCHAR(80) NOT NULL DEFAULT 'local-trigram-256',
  embedding_dim INT NOT NULL DEFAULT 256,
  embedding_json MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_slide_embed_course_slide (course_id, slide_id),
  KEY idx_slide_embed_course (course_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_source_assets (
  id CHAR(36) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  source_type VARCHAR(24) NOT NULL,
  original_file_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  storage_rel_path VARCHAR(255) NOT NULL,
  render_kind VARCHAR(32) NOT NULL DEFAULT 'NONE',
  render_pdf_rel_path VARCHAR(255) NULL,
  page_count INT NOT NULL DEFAULT 1,
  visual_manifest_json LONGTEXT NULL,
  extracted_text MEDIUMTEXT NULL,
  extract_method VARCHAR(32) NOT NULL DEFAULT 'NATIVE',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_study_source_assets_sha (sha256),
  KEY idx_study_source_assets_type (source_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
