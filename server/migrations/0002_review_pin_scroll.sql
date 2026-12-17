-- 付箋を貼ったときのスクロール位置。スクリーンショット（見えている範囲）の上に丸を正しく重ねるのに使う（#2 の試作で分かった）
ALTER TABLE review_pins
  ADD COLUMN scroll_x INT NOT NULL DEFAULT 0 AFTER viewport_h,
  ADD COLUMN scroll_y INT NOT NULL DEFAULT 0 AFTER scroll_x;
