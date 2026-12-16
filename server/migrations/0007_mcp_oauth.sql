-- MCPをブラウザのログインでつなぐためのOAuth 2.1（docs/07_ai.mdの9.6）。コードとトークンはSHA-256だけを保存する
CREATE TABLE oauth_clients (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  redirect_uris TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 1行が1つのつながり。許可したときにcode、つないだあとはaccessとrefreshが入る
CREATE TABLE mcp_grants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  client_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code_challenge VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  redirect_uri VARCHAR(500) NOT NULL,
  code_expires_at DATETIME(3) NOT NULL,
  code_used_at DATETIME(3) NULL,
  access_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  access_expires_at DATETIME(3) NULL,
  refresh_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  refresh_expires_at DATETIME(3) NULL,
  prev_refresh_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  refreshed_at DATETIME(3) NULL,
  last_used_at DATETIME(3) NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_mcp_grants_code (code_hash),
  UNIQUE KEY uq_mcp_grants_access (access_hash),
  UNIQUE KEY uq_mcp_grants_refresh (refresh_hash),
  KEY ix_mcp_grants_prev (prev_refresh_hash),
  KEY ix_mcp_grants_user (user_id),
  KEY ix_mcp_grants_client (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
