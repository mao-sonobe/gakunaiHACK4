-- 運営が書いたレビューも、ほかと同じくモザイクで届くようにする（docs/08_business_rules.mdの1.3）
UPDATE settings SET value = JSON_ARRAY() WHERE `key` = 'unlock.exempt_roles';

-- 今のルールでは読めないはずなのに解放されていたレビューを、モザイクに戻す（docs/08_business_rules.mdの1.5の例外）
-- 1. 運営が書いたので、書いた時点で解放されたもの
DELETE FROM review_unlocks WHERE reason = 'exempt';
-- 2. 届く前に書いたレビューの分（ためていたクレジット）で解放されたもの。届いたあとに書いた分で解放されたものは残す
DELETE u FROM review_unlocks u
JOIN reviews t ON t.id = u.review_id
JOIN reviews c ON c.id = u.credit_review_id
WHERE u.reason = 'credit' AND c.submitted_at < t.submitted_at;
