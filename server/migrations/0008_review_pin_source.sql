-- 付箋をどこで貼ったか。widget：作品に入れたwidget.js、preview：プラットフォームの画面の中に表示した作品の上
-- previewの付箋は、どの要素かは分からない（別のサイトの中は読めないため）。page_x、page_yは表示した枠の中の位置
ALTER TABLE review_pins
  ADD COLUMN source ENUM('widget', 'preview') NOT NULL DEFAULT 'widget' AFTER review_id;
