-- Additive migration. Existing sessions must sign in again after cutover.
ALTER TABLE auth_sessions ADD COLUMN access_hash CHAR(64) NULL;
ALTER TABLE auth_sessions ADD COLUMN access_expires_at DATETIME(3) NULL;
CREATE TABLE identity_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purpose VARCHAR(16) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE mail_outbox (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  recipient VARCHAR(320) NOT NULL,
  template VARCHAR(32) NOT NULL,
  payload JSON NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  available_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY pending_mail (status, available_at)
) ENGINE=InnoDB;
