-- 試作用。項目名は docs/03_database.md に合わせる（scroll_x/scroll_y と has_shot は試作で追加）
CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, widget_key TEXT UNIQUE NOT NULL, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_origins (project_id INTEGER NOT NULL, origin TEXT NOT NULL, UNIQUE(project_id, origin));
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS review_sessions (id INTEGER PRIMARY KEY, review_id INTEGER NOT NULL, token_hash TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL, first_used_at INTEGER);
CREATE TABLE IF NOT EXISTS review_pins (id INTEGER PRIMARY KEY, review_id INTEGER NOT NULL, page_url TEXT, page_path TEXT,
  selector TEXT, el_x_ratio REAL, el_y_ratio REAL, page_x INTEGER, page_y INTEGER, viewport_w INTEGER, viewport_h INTEGER,
  scroll_x INTEGER, scroll_y INTEGER, comment TEXT NOT NULL, has_shot INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
INSERT OR IGNORE INTO projects (id, widget_key, title) VALUES (1, 'demo-key', 'サンプル作品');
INSERT OR IGNORE INTO project_origins (project_id, origin) VALUES (1, 'http://localhost:5174');
