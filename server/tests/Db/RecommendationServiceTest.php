<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RecommendationRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\ProjectService;
use Fbp\Service\Recommendation\RecommendationService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class RecommendationServiceTest extends ReviewTestCase
{
    private function recommendations(array $limits = []): RecommendationService
    {
        $config = new Config(['limits' => $limits]);
        return new RecommendationService(
            new RecommendationRepository($this->pdo),
            new ProjectService(new ProjectRepository($this->pdo), $config),
            new SettingsRepository($this->pdo),
            $config,
            new Clock(new DateTimeImmutable($this->now)),
        );
    }

    /** @return list<string> */
    private function slugs(array $user, array $query = [], array $limits = []): array
    {
        return array_map(static fn ($p) => $p['slug'], $this->recommendations($limits)->reviewTargets($user, $query));
    }

    private function tag(string $name): int
    {
        $this->pdo->prepare('INSERT INTO tags (name, slug) VALUES (?, ?)')->execute([$name, strtolower($name)]);
        return (int)$this->pdo->lastInsertId();
    }

    private function tagProject(string $slug, int $tagId): void
    {
        $this->pdo->prepare('INSERT INTO project_tags (project_id, tag_id) SELECT id, ? FROM projects WHERE slug = ?')->execute([$tagId, $slug]);
    }

    private function createdAt(string $slug, string $at): void
    {
        $this->pdo->prepare('UPDATE projects SET created_at = ? WHERE slug = ?')->execute([$at, $slug]);
    }

    public function test自分の作品と提出済みと非公開と削除済みはおすすめしない(): void
    {
        $me = $this->user('Me');
        $other = $this->user('Other');
        $this->project('mine', [$me]);
        $this->project('team', [$other, $me]);
        $this->project('reviewed', [$other]);
        $this->project('drafted', [$other]);
        $this->project('private', [$other]);
        $this->project('deleted', [$other]);
        $this->project('open', [$other]);
        $this->review('reviewed', $me);
        $this->service()->startDraft('drafted', $me);
        $this->pdo->exec("UPDATE projects SET visibility = 'private' WHERE slug = 'private'");
        $this->pdo->exec("UPDATE projects SET deleted_at = '2026-12-01 00:00:00' WHERE slug = 'deleted'");

        $slugs = $this->slugs($me, ['limit' => '10']);
        sort($slugs);
        // 下書きだけの作品は、書きかけを思い出してもらえるように残す
        self::assertSame(['drafted', 'open'], $slugs);
    }

    public function test得意な技術が重なりレビューが少なく新しい作品を上に出す(): void
    {
        $me = $this->user('Me');
        $owner = $this->user('Owner');
        $react = $this->tag('React');
        $php = $this->tag('PHP');
        $this->pdo->prepare('INSERT INTO user_tags (user_id, tag_id) VALUES (?, ?)')->execute([$me['id'], $react]);
        foreach (['react-new', 'react-old', 'php-new', 'react-busy'] as $slug) {
            $this->project($slug, [$owner]);
        }
        $this->tagProject('react-new', $react);
        $this->tagProject('react-old', $react);
        $this->tagProject('react-busy', $react);
        $this->tagProject('php-new', $php);
        $this->createdAt('react-new', '2026-12-15 00:00:00');
        $this->createdAt('react-busy', '2026-12-15 00:00:00');
        $this->createdAt('php-new', '2026-12-15 00:00:00');
        $this->createdAt('react-old', '2026-10-01 00:00:00');
        $this->pdo->exec("UPDATE projects SET review_count = 5 WHERE slug = 'react-busy'");

        $out = $this->recommendations()->reviewTargets($me, ['limit' => '4']);
        // 初期の重み（技術0.5、少なさ0.3、新しさ0.2）では、2か月半前のReactの作品（0.5+0.3+0.2×0.02≒0.80）が、
        // レビュー5件の新しいReactの作品（0.5+0.3÷6+0.2×0.95≒0.74）より上になる
        self::assertSame(['react-new', 'react-old', 'react-busy', 'php-new'], array_map(static fn ($p) => $p['slug'], $out));
        // 作品一覧と同じ形に、点数の内訳が付く
        self::assertSame('React', $out[0]['tags'][0]['name']);
        self::assertEqualsWithDelta(1.0, $out[0]['recommendation']['tech'], 1e-9);
        self::assertEqualsWithDelta(0.0, $out[3]['recommendation']['tech'], 1e-9);
        self::assertGreaterThan($out[1]['recommendation']['score'], $out[0]['recommendation']['score']);
    }

    public function test最終活動は最終コミットと更新ログと登録日の一番新しいもの(): void
    {
        $me = $this->user('Me');
        $owner = $this->user('Owner');
        $this->project('committed', [$owner]);
        $this->project('quiet', [$owner]);
        $this->createdAt('committed', '2026-09-01 00:00:00');
        $this->createdAt('quiet', '2026-11-01 00:00:00');
        $this->pdo->exec("UPDATE projects SET last_commit_at = '2026-12-15 00:00:00' WHERE slug = 'committed'");

        self::assertSame(['committed', 'quiet'], $this->slugs($me, ['limit' => '2']));
    }

    public function test件数は既定3件で上限を超えて頼んでも上限まで(): void
    {
        $me = $this->user('Me');
        $owner = $this->user('Owner');
        foreach (range(1, 6) as $i) {
            $this->project("p{$i}", [$owner]);
        }
        self::assertCount(3, $this->slugs($me));
        self::assertCount(5, $this->slugs($me, ['limit' => '99'], ['recommend_targets_max' => 5]));
        self::assertCount(3, $this->slugs($me, ['limit' => 'abc']));
        self::assertCount(1, $this->slugs($me, ['limit' => '0']));
    }

    public function test候補がなければ空(): void
    {
        self::assertSame([], $this->slugs($this->user('Me')));
    }
}
