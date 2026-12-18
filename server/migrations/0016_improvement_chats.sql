-- 付箋ごとにAIと直す（docs/07_ai.mdの9.8、docs/03_database.mdの3.15と3.15.1）
-- AIの下書きと更新ログに、もとにした付箋を持たせる。公開すると、その付箋に「直した」の印を付ける
ALTER TABLE update_log_drafts ADD COLUMN pin_ids JSON NULL AFTER review_ids;

CREATE TABLE update_log_pins (
  update_log_id BIGINT UNSIGNED NOT NULL,
  pin_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (update_log_id, pin_id),
  KEY ix_update_log_pins_pin (pin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 付箋（S-08で画面ごとにまとめた声）について作者とAIが話したやり取り。AIがMCPのsave_improvement_chatで送ったまま残す。読めるのは話した作者だけ
-- page_pathは付箋の画面のパス。画面を選ばずに書かれた声の付箋は空
CREATE TABLE improvement_chats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  page_path VARCHAR(500) NOT NULL DEFAULT '',
  user_id BIGINT UNSIGNED NOT NULL,
  mcp_grant_id BIGINT UNSIGNED NULL,
  message_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_improvement_chats_project (project_id, user_id, updated_at),
  KEY ix_improvement_chats_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE improvement_chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  chat_id BIGINT UNSIGNED NOT NULL,
  role ENUM('user','assistant') NOT NULL,
  body MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_improvement_chat_messages_chat (chat_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
