<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Mail\FileMailer;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReportRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\NotificationService;
use Fbp\Service\ReportService;
use Fbp\Service\ReviewPresenter;
use Fbp\Service\UnlockService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class ReportServiceTest extends ReviewTestCase
{
    private function reports(): ReportService
    {
        $clock = new Clock(new DateTimeImmutable($this->now));
        $reviews = new ReviewRepository($this->pdo);
        $unlock = new UnlockService(new UnlockRepository($this->pdo), new SettingsRepository($this->pdo));
        return new ReportService(
            new ReportRepository($this->pdo),
            $reviews,
            new ProjectRepository($this->pdo),
            new UserRepository($this->pdo),
            $unlock,
            new ReviewPresenter($reviews, $unlock, new BehaviorRepository($this->pdo)),
            new NotificationService(new NotificationRepository($this->pdo), new FileMailer(sys_get_temp_dir(), $clock), new Config([]), $clock),
            new Config([]),
            $clock,
        );
    }

    /** 作者が読めるレビューを1件用意する @return array{0: array<string, mixed>, 1: int, 2: array<string, mixed>} */
    private function readableReview(): array
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $reviewer = $this->user('R');
        $id = (int)$this->review('a', $reviewer);
        $this->review($this->project('b', [$this->user('B')]), $author);
        return [$author, $id, $reviewer];
    }

    private function expectStatus(int $code, callable $fn): void
    {
        try {
            $fn();
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame($code, $e->status);
        }
    }

    public function test作者は読めるレビューを通報でき運営に知らせが届く(): void
    {
        $admin = $this->user('Admin', 'admin');
        [$author, $id] = $this->readableReview();
        self::assertArrayHasKey('id', $this->reports()->report($id, $author, ['reason' => 'abuse', 'detail' => '言葉がきつい']));
        self::assertSame('admin.report', $this->pdo->query("SELECT type FROM notifications WHERE user_id = {$admin['id']}")->fetchColumn());
        $this->expectStatus(409, fn () => $this->reports()->report($id, $author, ['reason' => 'abuse']));
    }

    public function test読めないレビューや自分のレビューは通報できない(): void
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $reviewer = $this->user('R');
        $id = (int)$this->review('a', $reviewer);
        $this->expectStatus(404, fn () => $this->reports()->report($id, $author, ['reason' => 'spam']));
        $this->expectStatus(404, fn () => $this->reports()->report($id, $this->user('Stranger'), ['reason' => 'spam']));
        $this->expectStatus(404, fn () => $this->reports()->report($id, $reviewer, ['reason' => 'spam']));
        // 運営でも自分のレビューは通報できない
        $this->pdo->exec("UPDATE users SET role = 'admin' WHERE id = {$reviewer['id']}");
        $this->expectStatus(403, fn () => $this->reports()->report($id, ['role' => 'admin'] + $reviewer, ['reason' => 'spam']));
    }

    public function test運営が非表示にすると一覧から消えレビュー数も減り戻すと元に戻る(): void
    {
        $admin = $this->user('Admin', 'admin');
        [$author, $id] = $this->readableReview();
        $reportId = (int)$this->reports()->report($id, $author, ['reason' => 'personal_info'])['id'];
        $list = $this->reports()->listForAdmin($admin, []);
        self::assertSame('登録ボタンを押したあと何も出ず、登録できたか分からない', $list[0]['review']['one_fix']);
        self::assertSame('R', $list[0]['review']['reviewer']['display_name']);
        $out = $this->reports()->resolve($reportId, $admin, ['resolution' => 'hidden']);
        self::assertSame('hidden', $out['review_status']);
        self::assertSame([], $this->readable('a', $author));
        self::assertSame(0, (int)$this->pdo->query("SELECT review_count FROM projects WHERE slug = 'a'")->fetchColumn());
        self::assertSame([], $this->reports()->listForAdmin($admin, []));
        self::assertCount(1, $this->reports()->listForAdmin($admin, ['status' => 'resolved']));
        self::assertSame('report.resolve', $this->pdo->query('SELECT action FROM audit_logs ORDER BY id LIMIT 1')->fetchColumn());

        $this->reports()->setReviewStatus($id, $admin, ['status' => 'submitted']);
        self::assertSame([(string)$id], $this->readable('a', $author));
        self::assertSame(1, (int)$this->pdo->query("SELECT review_count FROM projects WHERE slug = 'a'")->fetchColumn());
    }

    public function test残すを選ぶとレビューはそのまま(): void
    {
        $admin = $this->user('Admin', 'admin');
        [$author, $id] = $this->readableReview();
        $reportId = (int)$this->reports()->report($id, $author, ['reason' => 'other'])['id'];
        self::assertSame('submitted', $this->reports()->resolve($reportId, $admin, ['resolution' => 'kept'])['review_status']);
        self::assertSame([(string)$id], $this->readable('a', $author));
    }

    public function test非表示にしたレビューはクレジットに数えないが解放済みの分は読めたまま(): void
    {
        $admin = $this->user('Admin', 'admin');
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $old = $this->review('a', $this->user('R'));
        $credit = (int)$this->review($this->project('b', [$this->user('B')]), $author);
        // この解放が保存される前のデータ（直す前に提出されたもの）でも、非表示にする前に保存する
        $this->pdo->exec('DELETE FROM review_unlocks');
        $this->reports()->setReviewStatus($credit, $admin, ['status' => 'hidden']);
        self::assertSame([$old], $this->readable('a', $author));
        $this->review('a', $this->user('R2'));
        self::assertSame([$old], $this->readable('a', $author));
    }

    public function test対応済みの通報は対応し直せない(): void
    {
        $admin = $this->user('Admin', 'admin');
        [$author, $id] = $this->readableReview();
        $reportId = (int)$this->reports()->report($id, $author, ['reason' => 'other'])['id'];
        $this->reports()->resolve($reportId, $admin, ['resolution' => 'kept']);
        $this->expectStatus(409, fn () => $this->reports()->resolve($reportId, $admin, ['resolution' => 'hidden']));
        self::assertSame([(string)$id], $this->readable('a', $author));
        // 2回続けて非表示にしても、レビュー数は1つしか減らない
        $this->review('a', $this->user('R2'));
        $this->reports()->setReviewStatus($id, $admin, ['status' => 'hidden']);
        $this->reports()->setReviewStatus($id, $admin, ['status' => 'hidden']);
        self::assertSame(1, (int)(new ProjectRepository($this->pdo))->findBySlug('a')['review_count']);
    }
}
