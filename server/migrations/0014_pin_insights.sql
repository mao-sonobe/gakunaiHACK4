-- 付箋の写真をAIが読み取った結果（docs/03_database.mdの3.8.1、docs/07_ai.mdの10章）
-- 提出のときにqueuedで作り、schedulerの仕事（pin_insights）が読み取る。1枚の付箋に1行
CREATE TABLE pin_insights (
  pin_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  status ENUM('queued','running','done','failed') NOT NULL DEFAULT 'queued',
  screen VARCHAR(40) NULL,
  screen_key VARCHAR(40) NULL,
  element VARCHAR(40) NULL,
  element_key VARCHAR(40) NULL,
  request VARCHAR(120) NULL,
  category ENUM('bug','usability','feature','performance','other') NULL,
  confidence ENUM('high','low') NULL,
  model VARCHAR(64) NULL,
  input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  output_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  error VARCHAR(255) NULL,
  started_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_pin_insights_status (status, created_at),
  KEY ix_pin_insights_screen (project_id, screen_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
