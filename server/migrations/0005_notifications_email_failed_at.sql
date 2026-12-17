-- メールを送れなかった時刻。時間をおいてもう一度試すために使う（docs/03_database.mdの3.17）
ALTER TABLE notifications ADD COLUMN email_failed_at DATETIME(3) NULL AFTER emailed_at;
