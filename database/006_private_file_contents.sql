CREATE TABLE IF NOT EXISTS stored_file_contents (
  storage_key VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  content LONGBLOB NOT NULL,
  CONSTRAINT stored_file_contents_file_fk
    FOREIGN KEY (storage_key) REFERENCES stored_files(storage_key) ON DELETE CASCADE
) ENGINE=InnoDB;
