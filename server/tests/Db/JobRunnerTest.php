<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Job\JobRunner;
use Fbp\Repository\JobRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class JobRunnerTest extends DbTestCase
{
    private function runner(string $now): JobRunner
    {
        return new JobRunner(new JobRepository($this->pdo), new Clock(new DateTimeImmutable($now)), new Config([]));
    }

    public function test間隔が来るまで動かず失敗は記録して次に回す(): void
    {
        self::assertSame('ok', $this->runner('2026-12-16 03:00:00')->run('x', 300, fn () => 'ok'));
        self::assertNull($this->runner('2026-12-16 03:04:00')->run('x', 300, fn () => 'ok'));
        try {
            $this->runner('2026-12-16 03:05:00')->run('x', 300, fn () => throw new \RuntimeException('だめ'));
        } catch (\RuntimeException) {
        }
        self::assertSame('error', $this->pdo->query("SELECT last_status FROM jobs WHERE name = 'x'")->fetchColumn());
        self::assertSame('ok', $this->runner('2026-12-16 03:10:00')->run('x', 300, fn () => 'ok'));
    }

    public function test止まったとみなす時間は処理ごとに決められる(): void
    {
        $second = [];
        $this->runner('2026-12-16 03:00:00')->run('x', 60, function () use (&$second) {
            // 1時間たっても終わっていない
            $second[] = $this->runner('2026-12-16 04:00:00')->run('x', 60, fn () => 'second', 6 * 3600);
            $second[] = $this->runner('2026-12-16 04:00:00')->run('x', 60, fn () => 'second');
            return 'first';
        });
        self::assertSame([null, 'second'], $second);
    }

    public function test動いている間は二重に始めない(): void
    {
        $runner = $this->runner('2026-12-16 03:00:00');
        $inner = null;
        $runner->run('x', 60, function () use (&$inner) {
            $inner = $this->runner('2026-12-16 03:02:00')->run('x', 60, fn () => 'second');
            return 'first';
        });
        self::assertNull($inner);
    }
}
