-- AIがMCPで書いた、改善の記録の下書き（docs/03_database.mdの3.15、docs/07_ai.mdの9.2）
CREATE TABLE update_log_drafts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  mcp_grant_id BIGINT UNSIGNED NULL,
  title VARCHAR(100) NOT NULL,
  body TEXT NOT NULL,
  change_url VARCHAR(500) NULL,
  review_ids JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_update_log_drafts_project (project_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
