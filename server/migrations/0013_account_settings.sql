-- アカウント情報（S-22。docs/03_database.mdの3.1と3.23、docs/04_api.md）
-- password_set：自分でパスワードを決めたか。GoogleやGitHubだけで登録した人は0
-- avatar_path：プロフィール画像（storage/uploads/からの相対パス）。avatar_updated_atは画像のURLの?v=に使う
ALTER TABLE users
  ADD COLUMN password_set TINYINT(1) NOT NULL DEFAULT 1 AFTER password_hash,
  ADD COLUMN avatar_path VARCHAR(255) NULL AFTER bio,
  ADD COLUMN avatar_updated_at DATETIME(3) NULL AFTER avatar_path;

-- メールアドレスの変更の確認のトークン。DBにはSHA-256だけを入れる。1時間で切れ、使ったら used_at を入れる
CREATE TABLE email_changes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  new_email VARCHAR(255) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_email_changes_token (token_hash),
  KEY ix_email_changes_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
