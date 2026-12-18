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

    public function test1対1方式に切り替えても読めていたレビューは読めたまま(): void
    {
        $admin = $this->user('Admin', 'admin');
        $this->mode('all_after_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $b = $this->project('b', [$this->user('B')]);
        $r1 = $this->review($a, $this->user('R1'));
        $r2 = $this->review($a, $this->user('R2'));
        $this->review($b, $author);
        // 読むときの保存がまだ済んでいない前のデータを再現する
        $this->pdo->exec('DELETE FROM review_unlocks');
        self::assertSame([$r1, $r2], $this->readable($a, $author));

        $this->manage()->updateSettings($admin, ['unlock.mode' => 'one_for_one']);
        self::assertSame([$r1, $r2], $this->readable($a, $author));
        // 全解放方式で得たクレジットは1対1方式ではまだ使っていない扱いなので、次に届いた1件はすぐ読める
        $r3 = $this->review($a, $this->user('R3'));
        self::assertSame([$r1, $r2, $r3], $this->readable($a, $author));
        // そのあとは、1件書くごとに1件読める
        $r4 = $this->review($a, $this->user('R4'));
        self::assertSame([$r1, $r2, $r3], $this->readable($a, $author));
        $this->review($this->project('c', [$this->user('C')]), $author);
        self::assertSame([$r1, $r2, $r3, $r4], $this->readable($a, $author));
    }

    public function testマイグレーションで1対1方式にしても読めていたレビューは読めたまま(): void
    {
        $this->mode('all_after_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $b = $this->project('b', [$this->user('B')]);
        $r1 = $this->review($a, $this->user('R1'));
        $this->review($b, $author);
        $this->pdo->exec('DELETE FROM review_unlocks');
        // 前のルールで、同じ作品への2件目としてクレジットにならなかったレビュー
        $second = $this->review($b, $author);
        $this->pdo->exec("UPDATE reviews SET counts_for_credit = 0 WHERE id = {$second}");
        $this->pdo->exec('DELETE FROM review_unlocks');

        $this->pdo->exec((string)file_get_contents(__DIR__ . '/../../migrations/0018_unlock_one_for_one.sql'));
        self::assertSame('"one_for_one"', $this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.mode'")->fetchColumn());
        self::assertSame([$r1], $this->readable($a, $author));
        // 作品bにはクレジットがないので、届いていたレビューは解放しない
        self::assertSame(1, (int)$this->pdo->query('SELECT COUNT(*) FROM review_unlocks')->fetchColumn());
        self::assertSame(0, (int)$this->pdo->query("SELECT COUNT(*) FROM reviews WHERE status = 'submitted' AND counts_for_credit = 0")->fetchColumn());
    }

    public function test作品を消してもレビューは残る(): void
    {
        $admin = $this->user('Admin', 'admin');
        $this->project('a', [$this->user('A')]);
        $reviewId = $this->review('a', $this->user('R'));
        $id = (int)$this->manage()->projects([])['data'][0]['id'];
        $this->manage()->deleteProject($id, $admin);
        self::assertSame(0, $this->manage()->projects([])['meta']['total']);
        self::assertNotNull($this->pdo->query('SELECT deleted_at FROM projects WHERE id = ' . $id)->fetchColumn());
        self::assertSame(1, (int)$this->pdo->query('SELECT COUNT(*) FROM reviews WHERE id = ' . (int)$reviewId)->fetchColumn());
        self::assertSame(1, $this->audits());
        self::assertSame(404, $this->code(fn () => $this->manage()->deleteProject($id, $admin)));
    }

    public function testユーザーを消すとログインできずその人だけの作品も消えレビューは残る(): void
    {
        $admin = $this->user('Admin', 'admin');
        $taro = $this->user('Taro');
        $hana = $this->user('Hana');
        $this->project('solo', [$taro]);
        $this->project('team', [$taro, $hana]);
        $reviewId = $this->review('team', $this->user('R'));
        $mine = $this->review('solo', $hana);

        self::assertSame(['deleted_projects' => 1], $this->manage()->deleteUser((int)$taro['id'], $admin));
        $users = new \Fbp\Repository\UserRepository($this->pdo);
        self::assertNull($users->findById((int)$taro['id']));
        self::assertNull($users->findByEmail('taro@stu.example.ac.jp'));
        // 同じメールアドレスでまた登録できる
        self::assertGreaterThan(0, $users->create('taro@stu.example.ac.jp', 'x', 'Taro2', 'campus'));
        // この人だけの作品は消え、ほかの人もいる作品は残る
        $left = array_map(static fn ($p) => $p['slug'], $this->manage()->projects([])['data']);
        self::assertSame(['team'], $left);
        // 運営のユーザー一覧にも出ない
        self::assertSame(['Taro2'], array_map(static fn ($u) => $u['display_name'], $this->manage()->users(['q' => 'taro'])['data']));
        // レビューは消さない
        self::assertSame(2, (int)$this->pdo->query('SELECT COUNT(*) FROM reviews WHERE id IN (' . (int)$reviewId . ', ' . (int)$mine . ')')->fetchColumn());
        self::assertSame(404, $this->code(fn () => $this->manage()->deleteUser((int)$taro['id'], $admin)));
    }

    public function test自分と最後の運営は消せない(): void
    {
        $admin = $this->user('Admin', 'admin');
        $other = $this->user('Other', 'admin');
        self::assertSame(409, $this->code(fn () => $this->manage()->deleteUser((int)$admin['id'], $admin)));
        $this->manage()->deleteUser((int)$other['id'], $admin);
        // 運営が1人だけになったら、その人は消せない（だれも運営の画面に入れなくなるため）
        $this->pdo->prepare("UPDATE users SET role = 'member' WHERE id = ?")->execute([$admin['id']]);
        $last = $this->user('Last', 'admin');
        self::assertSame(409, $this->code(fn () => $this->manage()->deleteUser((int)$last['id'], $admin)));
    }
}
