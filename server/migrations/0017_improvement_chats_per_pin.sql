-- 付箋を画面ごとにまとめず1枚ずつ見せるので、AIとの会話の記録も付箋1枚ごとにする（docs/07_ai.mdの9.8、docs/03_database.mdの3.15.1）
-- 付箋の会話はpin_id、付箋のない前のレビューの会話はreview_idに入れる。画面のパスでまとめていたpage_pathはやめる
ALTER TABLE improvement_chats
  ADD COLUMN pin_id BIGINT UNSIGNED NULL AFTER project_id,
  ADD COLUMN review_id BIGINT UNSIGNED NULL AFTER pin_id,
  DROP COLUMN page_path;

-- 画面のパスでしか分からない前の会話は、どの付箋にも出せないので消す
DELETE m FROM improvement_chat_messages m JOIN improvement_chats c ON c.id = m.chat_id WHERE c.pin_id IS NULL AND c.review_id IS NULL;
DELETE FROM improvement_chats WHERE pin_id IS NULL AND review_id IS NULL;
