-- テスト用のDBも作る（docs/11_dev_guide.md の5章）
CREATE DATABASE IF NOT EXISTS fbp_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON fbp_test.* TO 'fbp'@'%';
