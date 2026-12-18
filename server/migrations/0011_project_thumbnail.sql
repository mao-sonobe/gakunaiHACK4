-- 作品のサムネイル（docs/03_database.mdの3.3、docs/04_api.mdの「サムネイル」）。作者が選んだ画像（upload）を自動で取ったものより優先する
ALTER TABLE projects
  ADD COLUMN thumbnail_path VARCHAR(255) NULL AFTER review_count,
  ADD COLUMN thumbnail_source ENUM('upload','og','github','readme') NULL AFTER thumbnail_path,
  ADD COLUMN thumbnail_checked_at DATETIME(3) NULL AFTER thumbnail_source,
  ADD KEY ix_projects_thumbnail_checked (thumbnail_checked_at);
