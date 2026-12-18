-- 解放のしかたを1対1方式にし、同じ作品への2件目以降もクレジットに数える（docs/08_business_rules.mdの1.1、1.2、1.5）。
-- 先に、全解放方式で今読めているレビューを解放済みとして保存し、読めていたものが読めなくならないようにする
INSERT IGNORE INTO review_unlocks (review_id, project_id, reason)
SELECT r.id, r.project_id, 'all_mode' FROM reviews r
WHERE r.status = 'submitted'
  AND EXISTS (SELECT 1 FROM settings s WHERE s.`key` = 'unlock.mode' AND JSON_UNQUOTE(s.value) = 'all_after_one')
  AND EXISTS (SELECT 1 FROM reviews c JOIN project_members m ON m.user_id = c.reviewer_id AND m.project_id = r.project_id
              WHERE c.status = 'submitted' AND c.counts_for_credit = 1 AND c.project_id <> r.project_id);

-- 同じ作品への2件目以降もクレジットに数える（docs/08_business_rules.mdの1.2）
UPDATE reviews SET counts_for_credit = 1 WHERE status = 'submitted' AND counts_for_credit = 0;

UPDATE settings SET value = JSON_QUOTE('one_for_one') WHERE `key` = 'unlock.mode';
