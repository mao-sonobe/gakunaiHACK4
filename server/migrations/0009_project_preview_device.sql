-- S-19のプレビューで、作品を最初にどちらの大きさの画面で見せるか。作者が作品の登録・編集で選ぶ
ALTER TABLE projects
  ADD COLUMN preview_device ENUM('pc', 'mobile') NOT NULL DEFAULT 'pc' AFTER deploy_url;
