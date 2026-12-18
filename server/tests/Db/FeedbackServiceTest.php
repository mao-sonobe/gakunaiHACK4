<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Mail\FileMailer;
use Fbp\Repository\FeedbackRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Service\FeedbackService;
use Fbp\Service\NotificationService;
use Fbp\Service\UnlockService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class FeedbackServiceTest extends ReviewTestCase
{
    private function feedback(): FeedbackService
    {
        $clock = new Clock(new DateTimeImmutable($this->now));
        return new FeedbackService(
            new FeedbackRepository($this->pdo),
            new ReviewRepository($this->pdo),
            new ProjectRepository($this->pdo),
            new UnlockService(new UnlockRepository($this->pdo), new SettingsRepository($this->pdo)),
            new NotificationService(new NotificationRepository($this->pdo), new FileMailer(sys_get_temp_dir(), $clock), new Config([]), $clock),
            new Config([]),
            $clock,
        );
    }

    /** 作者が読めるレビュー2件 @return array{0: array<string, mixed>, 1: list<int>, 2: list<array<string, mixed>>} */
    private function setUpReviews(): array
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $r1 = $this->user('R1');
        $r2 = $this->user('R2');
        $ids = [(int)$this->review('a', $r1), (int)$this->review('a', $r2)];
        $this->review($this->project('b', [$this->user('B')]), $author);
        return [$author, $ids, [$r1, $r2]];
    }

    private function notificationsOf(array $user): array
    {
        return $this->pdo->query("SELECT type FROM notifications WHERE user_id = {$user['id']} ORDER BY id")->fetchAll(\PDO::FETCH_COLUMN);
    }

    public function test更新ログで選んだレビューの書き手に届き対応したになる(): void
    {
        [$author, $ids, [$r1, $r2]] = $this->setUpReviews();
        $out = $this->feedback()->postUpdateLog('a', $author, [
            'title' => '登録後に完了メッセージを出すようにした', 'body' => 'ボタンを押したら「登録しました」と出ます',
            'change_url' => 'https://github.com/x/ofukuro/pull/12', 'review_ids' => [(string)$ids[0]],
        ]);
        self::assertSame(1, $out['notified_reviewers']);
        self::assertContains('update_log.published', $this->notificationsOf($r1));
        self::assertNotContains('update_log.published', $this->notificationsOf($r2));
        self::assertSame('done', $this->pdo->query("SELECT author_status FROM reviews WHERE id = {$ids[0]}")->fetchColumn());
        self::assertNotNull($this->pdo->query("SELECT last_update_log_at FROM projects WHERE slug = 'a'")->fetchColumn());
        $logs = $this->feedback()->updateLogs('a', null);
        self::assertSame(1, $logs[0]['review_count']);

        $me = $this->feedback()->myReviews($r1);
        self::assertTrue($me['data'][0]['led_to_update']);
        self::assertSame(['written' => 1, 'helpful' => 0, 'led_to_update' => 1, 'improved_projects' => 1], $me['meta']);
    }

    public function test読めないレビューは更新ログに選べずメンバー以外は書けない(): void
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $locked = (int)$this->review('a', $this->user('R'));
        try {
            $this->feedback()->postUpdateLog('a', $author, ['title' => 't', 'body' => 'b', 'review_ids' => [$locked]]);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertArrayHasKey('review_ids', $e->fields);
        }
        try {
            $this->feedback()->postUpdateLog('a', $this->user('Stranger'), ['title' => 't', 'body' => 'b']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
    }

    public function test役に立ったは初めて付けたときだけ知らせ外すこともできる(): void
    {
        [$author, $ids, [$r1]] = $this->setUpReviews();
        $this->feedback()->setHelpful($ids[0], $author, true);
        $this->feedback()->setHelpful($ids[0], $author, true);
        self::assertSame(['review.helpful'], array_values(array_filter($this->notificationsOf($r1), static fn ($t) => $t === 'review.helpful')));
        self::assertTrue($this->service()->listForProject('a', $author)['data'][0]['helpful']);
        self::assertSame(1, $this->feedback()->myReviews($r1)['meta']['helpful']);
        $this->feedback()->setHelpful($ids[0], $author, false);
        self::assertFalse($this->service()->listForProject('a', $author)['data'][0]['helpful']);
        // 付け直しても、もう知らせない
        $this->feedback()->setHelpful($ids[0], $author, true);
        self::assertCount(1, array_filter($this->notificationsOf($r1), static fn ($t) => $t === 'review.helpful'));
    }

    public function test対応状況は読めるレビューにだけ付けられる(): void
    {
        [$author, $ids] = $this->setUpReviews();
        self::assertSame('planned', $this->feedback()->setAuthorStatus($ids[1], $author, ['author_status' => 'planned'])['author_status']);
        try {
            $this->feedback()->setAuthorStatus($ids[1], $this->user('Stranger'), ['author_status' => 'done']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
    }

    public function test付箋ごとに直したの印を付け外しできる(): void
    {
        [$author, $ids] = $this->setUpReviews();
        $this->pin($ids[0]);
        $pinId = (int)$this->pdo->query("SELECT id FROM review_pins WHERE review_id = {$ids[0]}")->fetchColumn();
        self::assertTrue($this->feedback()->setPinFixed($pinId, $author, true)['fixed']);
        $pins = fn () => array_values(array_filter($this->service()->listForProject('a', $author)['data'], static fn ($r) => $r['id'] === (string)$ids[0]))[0]['pins'];
        self::assertTrue($pins()[0]['fixed']);
        $this->feedback()->setPinFixed($pinId, $author, false);
        self::assertFalse($pins()[0]['fixed']);
        try {
            $this->feedback()->setPinFixed($pinId, $this->user('Stranger'), true);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
    }

    public function test更新ログで付箋を選ぶとその付箋が直したになり書いた人に届く(): void
    {
        [$author, $ids, [$r1, $r2]] = $this->setUpReviews();
        $pinId = (int)$this->pdo->query("SELECT id FROM review_pins WHERE review_id = {$ids[1]}")->fetchColumn();
        $out = $this->feedback()->postUpdateLog('a', $author, ['title' => '完了メッセージを出した', 'body' => 'b', 'pin_ids' => [(string)$pinId]]);
        self::assertSame(1, $out['notified_reviewers']);
        self::assertContains('update_log.published', $this->notificationsOf($r2));
        self::assertNotContains('update_log.published', $this->notificationsOf($r1));
        self::assertNotNull($this->pdo->query("SELECT fixed_at FROM review_pins WHERE id = {$pinId}")->fetchColumn());
        self::assertSame((string)$pinId, (string)$this->pdo->query('SELECT pin_id FROM update_log_pins')->fetchColumn());
    }

    public function test読めない付箋は更新ログに選べない(): void
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $locked = (int)$this->review('a', $this->user('R'));
        $pinId = (int)$this->pdo->query("SELECT id FROM review_pins WHERE review_id = {$locked}")->fetchColumn();
        try {
            $this->feedback()->postUpdateLog('a', $author, ['title' => 't', 'body' => 'b', 'pin_ids' => [$pinId]]);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertArrayHasKey('pin_ids', $e->fields);
        }
        self::assertNull($this->pdo->query("SELECT fixed_at FROM review_pins WHERE id = {$pinId}")->fetchColumn());
    }
}
