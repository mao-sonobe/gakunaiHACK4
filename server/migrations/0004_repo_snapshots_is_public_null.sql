-- 通信に失敗したときは公開かどうか分からないので、NULLを入れられるようにする（docs/03_database.mdの3.6）
-- 番号は、並行して進めている0002と0003の次にしている
ALTER TABLE repo_snapshots MODIFY is_public TINYINT(1) NULL;
