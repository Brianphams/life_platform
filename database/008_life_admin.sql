ALTER TABLE users ADD COLUMN suspended_at DATETIME(3) NULL;
CREATE INDEX users_suspended_at_idx ON users(suspended_at);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY admin_audit_created_idx (created_at),
  KEY admin_audit_actor_idx (actor_id),
  CONSTRAINT admin_audit_actor_fk FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
