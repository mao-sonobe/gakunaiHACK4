-- 作者が付箋ごとに付ける「直した」の印。付けた時刻、外したらNULL（docs/03_database.mdの3.8、B2の付箋のボード）
ALTER TABLE review_pins ADD COLUMN fixed_at DATETIME(3) NULL AFTER sort_order;
