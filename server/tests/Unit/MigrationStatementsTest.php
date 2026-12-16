<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Repository\MigrationRepository;
use PHPUnit\Framework\TestCase;

final class MigrationStatementsTest extends TestCase
{
    public function testコメントを除いて文に分ける(): void
    {
        $sql = "-- 説明\nCREATE TABLE a (id INT);\n\n-- 次\nCREATE TABLE b (id INT);\n";
        self::assertSame(['CREATE TABLE a (id INT)', 'CREATE TABLE b (id INT)'], MigrationRepository::statements($sql));
    }

    public function test最初のマイグレーションに全テーブルがある(): void
    {
        $sql = (string)file_get_contents(dirname(__DIR__, 2) . '/migrations/0001_init.sql');
        preg_match_all('/CREATE TABLE (\w+)/', $sql, $m);
        // docs/03_database.mdの2章の一覧から、あとで足すemail_verificationsとpassword_resetsを除いた数
        self::assertCount(31, $m[1]);
        self::assertContains('review_unlocks', $m[1]);
        self::assertContains('behavior_click_cells', $m[1]);
    }
}
