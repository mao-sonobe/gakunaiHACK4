-- 自分のAIからMCPで作る更新ログの下書き（docs/03_database.mdの3.15b、docs/07_ai.mdの9.4のdraft_update_log）。
-- だれにも見せず通知もしない。作者がS-10で投稿すると消す
CREATE TABLE update_log_drafts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(100) NOT NULL,
  body TEXT NOT NULL,
  change_url VARCHAR(500) NULL,
  review_ids VARCHAR(500) NOT NULL DEFAULT '',
  source VARCHAR(100) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  KEY ix_update_log_drafts_project (project_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
