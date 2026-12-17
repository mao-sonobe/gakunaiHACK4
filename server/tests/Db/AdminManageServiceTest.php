<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\AdminRepository;
use Fbp\Service\AdminManageService;

/** 運営の管理（S-18）：ユーザー、作品、設定 */
final class AdminManageServiceTest extends ReviewTestCase
{
    private function manage(): AdminManageService
    {
        return new AdminManageService(new AdminRepository($this->pdo));
    }

    private function code(callable $fn): int
    {
        try {
            $fn();
        } catch (HttpException $e) {
            return $e->status;
        }
        return 0;
    }

    private function audits(): int
    {
        return (int)$this->pdo->query('SELECT COUNT(*) FROM audit_logs')->fetchColumn();
    }

    public function testユーザーを探して所属を承認し記録を残す(): void
    {
        $admin = $this->user('Admin', 'admin');
        $this->user('Taro', 'member', 'pending');
        $hanako = $this->user('Hanako', 'member', 'pending');
        $this->project('a', [$hanako]);

        $out = $this->manage()->users(['q' => 'hana', 'affiliation' => 'pending']);
        self::assertSame(1, $out['meta']['total']);
        self::assertSame(['Hanako', 1, 0], [$out['data'][0]['display_name'], $out['data'][0]['project_count'], $out['data'][0]['review_count']]);
        // LIKE の % は文字として探す
        self::assertSame(0, $this->manage()->users(['q' => '%'])['meta']['total']);

        $this->manage()->updateUser((int)$hanako['id'], $admin, ['affiliation' => 'campus']);
        self::assertSame('campus', $this->pdo->query('SELECT affiliation FROM users WHERE id = ' . (int)$hanako['id'])->fetchColumn());
        self::assertSame(1, $this->audits());
        // 同じ値なら記録を増やさない
        $this->manage()->updateUser((int)$hanako['id'], $admin, ['affiliation' => 'campus']);
        self::assertSame(1, $this->audits());
    }

    public function test自分の運営の権限と最後の運営は外せない(): void
    {
        $admin = $this->user('Admin', 'admin');
        $other = $this->user('Other', 'admin');
        self::assertSame(409, $this->code(fn () => $this->manage()->updateUser((int)$admin['id'], $admin, ['role' => 'member'])));
        $this->manage()->updateUser((int)$other['id'], $admin, ['role' => 'member']);
        // ほかの運営が外れて1人になった。自分以外から外そうとしても、0人になる変更は断る
        $this->pdo->prepare("UPDATE users SET role = 'admin' WHERE id = ?")->execute([$other['id']]);
        $this->pdo->prepare("UPDATE users SET role = 'member' WHERE id = ?")->execute([$admin['id']]);
        self::assertSame(409, $this->code(fn () => $this->manage()->updateUser((int)$other['id'], $admin, ['role' => 'member'])));
        self::assertSame(422, $this->code(fn () => $this->manage()->updateUser((int)$other['id'], $admin, ['role' => 'owner'])));
        self::assertSame(422, $this->code(fn () => $this->manage()->updateUser((int)$other['id'], $admin, [])));
        self::assertSame(404, $this->code(fn () => $this->manage()->updateUser(999999, $admin, ['role' => 'member'])));
    }

    public function test作品を非公開にできる(): void
    {
        $admin = $this->user('Admin', 'admin');
        $this->project('a', [$this->user('A')]);
        $list = $this->manage()->projects(['visibility' => 'public']);
        self::assertSame(1, $list['meta']['total']);
        $id = (int)$list['data'][0]['id'];
        $this->manage()->updateProject($id, $admin, ['visibility' => 'private']);
        self::assertSame(0, $this->manage()->projects(['visibility' => 'public'])['meta']['total']);
        self::assertSame(1, $this->audits());
        self::assertSame(422, $this->code(fn () => $this->manage()->updateProject($id, $admin, ['visibility' => 'secret'])));
    }

    public function test設定は決めた範囲だけ変えられ誤りが1つでもあれば何も変えない(): void
    {
        $admin = $this->user('Admin', 'admin');
        $this->mode('all_after_one');
        $before = $this->manage()->settings();
        self::assertSame('unlock.mode', $before[0]['key']);
        self::assertSame('all_after_one', $before[0]['value']);

        foreach ([['review.edit_hours' => 999], ['review.edit_hours' => '24'], ['unlock.mode' => 'free'], ['unlock.alumni_counts' => 1], ['ai.model' => 'x']] as $bad) {
            self::assertSame(422, $this->code(fn () => $this->manage()->updateSettings($admin, $bad + ['unlock.mode' => 'one_for_one'])), json_encode($bad));
        }
        self::assertSame(422, $this->code(fn () => $this->manage()->updateSettings($admin, [])));
        $mode = fn () => json_decode((string)$this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.mode'")->fetchColumn());
        self::assertSame('all_after_one', $mode());

        $this->manage()->updateSettings($admin, ['unlock.mode' => 'one_for_one', 'review.edit_hours' => 48]);
        self::assertSame('one_for_one', $mode());
        self::assertSame(1, $this->audits());
    }
}
