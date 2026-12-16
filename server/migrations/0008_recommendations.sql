-- おすすめした作品の記録（docs/03_database.md の3.20）
-- 番号は、並行して進めている0002〜0004の次にしている
CREATE TABLE recommendations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  project_id BIGINT UNSIGNED NOT NULL,
  placement ENUM('top','after_submit') NOT NULL,
  position TINYINT UNSIGNED NOT NULL,
  score DECIMAL(6,4) NOT NULL,
  tech DECIMAL(5,4) NOT NULL,
  few_reviews DECIMAL(5,4) NOT NULL,
  recency DECIMAL(5,4) NOT NULL,
  shown_at DATETIME(3) NOT NULL,
  clicked_at DATETIME(3) NULL,
  KEY ix_recommendations_user (user_id, project_id, placement, shown_at),
  KEY ix_recommendations_shown (shown_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
