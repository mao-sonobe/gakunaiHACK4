<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Repository\BehaviorRepository;
use Fbp\Mail\FileMailer;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\NotificationService;
use Fbp\Service\ReviewPresenter;
use Fbp\Service\ReviewService;
use Fbp\Service\UnlockService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** レビューと解放のテストの共通部分 */
abstract class ReviewTestCase extends DbTestCase
{
    protected string $now = '2026-12-16 03:00:00';

    /** ReviewServiceに渡す設定（config.phpの形）。空なら見本の値を使う @var array<string, mixed> */
    protected array $reviewConfig = [];

    /** 前からのテストは全解放方式で書いてあるので、既定を全解放方式にする。1対1方式のテストはmode()で切り替える */
    protected function setUp(): void
    {
        parent::setUp();
        $this->mode('all_after_one');
    }

    protected function service(): ReviewService
    {
        $reviews = new ReviewRepository($this->pdo);
        $settings = new SettingsRepository($this->pdo);
        $unlock = new UnlockService(new UnlockRepository($this->pdo), $settings);
        return new ReviewService(
            $reviews,
            new ProjectRepository($this->pdo),
            new UserRepository($this->pdo),
            $unlock,
            new ReviewPresenter($reviews, $unlock, new BehaviorRepository($this->pdo)),
            $settings,
            new Config($this->reviewConfig),
            new Clock(new DateTimeImmutable($this->now)),
            new NotificationService(new NotificationRepository($this->pdo), new FileMailer(sys_get_temp_dir(), new Clock()), new Config([]), new Clock(new DateTimeImmutable($this->now))),
        );
    }

    protected function mode(string $mode): void
    {
        $this->pdo->prepare('REPLACE INTO settings (`key`, value) VALUES (?, ?)')->execute(['unlock.mode', json_encode($mode)]);
    }

    /** @return array<string, mixed> */
    protected function user(string $name, string $role = 'member', string $affiliation = 'campus'): array
    {
        $users = new UserRepository($this->pdo);
        $id = $users->create(strtolower($name) . '@stu.example.ac.jp', 'x', $name, $affiliation);
        $this->pdo->prepare('UPDATE users SET role = ? WHERE id = ?')->execute([$role, $id]);
        return $users->findById($id);
    }

    /** 作品を作り、メンバーを入れる @param list<array<string, mixed>> $members */
    protected function project(string $slug, array $members): string
    {
        $this->pdo->prepare("INSERT INTO projects (slug, title, summary, deploy_url, widget_key, created_by) VALUES (?, ?, 'x', 'https://x.example', ?, ?)")
            ->execute([$slug, strtoupper($slug), bin2hex(random_bytes(16)), $members[0]['id']]);
        $pid = (int)$this->pdo->lastInsertId();
        foreach ($members as $i => $m) {
            $this->pdo->prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)')
                ->execute([$pid, $m['id'], $i === 0 ? 'owner' : 'member']);
        }
        return $slug;
    }

    /** 下書きを作って中身を書き、提出する。少しずつ時刻を進めて順番をはっきりさせる @param array<string, mixed> $user */
    protected function review(string $slug, array $user, string $oneFix = '登録ボタンを押したあと何も出ず、登録できたか分からない'): string
    {
        $this->now = (new DateTimeImmutable($this->now))->modify('+1 minute')->format('Y-m-d H:i:s');
        $svc = $this->service();
        $draft = $svc->startDraft($slug, $user);
        // 前に書かれたレビューと同じ形にするため、文章の欄も入れておく
        $svc->update((int)$draft['id'], $user, ['one_fix' => $oneFix, 'good_point' => '見た目が分かりやすい']);
        $this->pin((int)$draft['id'], $oneFix);
        return $svc->submit((int)$draft['id'], $user)['id'];
    }

    /** 下書きに付箋を1枚貼る（提出には付箋が要る） */
    protected function pin(int $reviewId, string $comment = '登録ボタンを押したあと何も出ない'): void
    {
        $this->pdo->prepare("INSERT INTO review_pins (review_id, page_url, page_path, selector, comment) VALUES (?, 'https://x.example/', '/', '', ?)")
            ->execute([$reviewId, $comment]);
    }

    /** 作者から見て読めるレビューのID @param array<string, mixed> $author @return list<string> */
    protected function readable(string $slug, array $author): array
    {
        $out = $this->service()->listForProject($slug, $author);
        return array_values(array_map(static fn ($r) => $r['id'], array_filter($out['data'], static fn ($r) => $r['locked'] === false)));
    }
}
