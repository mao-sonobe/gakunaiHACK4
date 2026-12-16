<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Recommendation;

use Fbp\Service\Recommendation\ReviewTargetScorer;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class ReviewTargetScorerTest extends TestCase
{
    private function scorer(): ReviewTargetScorer
    {
        return ReviewTargetScorer::fromSettings(static fn (string $key, mixed $default): mixed => $default);
    }

    public function test設計書の式どおりに点数を出す(): void
    {
        // 得意 {React, TypeScript, Firebase}、作品 {React, TypeScript, Vercel} → 共通2 / 合わせて4 = 0.5
        $s = $this->scorer()->score([1, 4, 13], [1, 4, 17], 1, 14.0);

        self::assertEqualsWithDelta(0.5, $s['tech'], 1e-9);
        self::assertEqualsWithDelta(0.5, $s['few_reviews'], 1e-9);
        self::assertEqualsWithDelta(0.5, $s['recency'], 1e-9); // 半減期ちょうど
        self::assertEqualsWithDelta(0.5 * 0.5 + 0.3 * 0.5 + 0.2 * 0.5, $s['score'], 1e-9);
    }

    public function test得意な技術がないか作品にタグがなければ技術の近さは0(): void
    {
        self::assertSame(0.0, $this->scorer()->score([], [1, 2], 0, 0.0)['tech']);
        self::assertSame(0.0, $this->scorer()->score([1, 2], [], 0, 0.0)['tech']);
        // レビュー0件で今日動いた作品は、技術が合わなくても少なさと新しさの分は付く
        self::assertEqualsWithDelta(0.5, $this->scorer()->score([], [], 0, 0.0)['score'], 1e-9);
    }

    public function test重なったタグは1つとして数える(): void
    {
        self::assertSame(1.0, $this->scorer()->score([3, 3], [3], 0, 0.0)['tech']);
    }

    public function test日数がマイナスでも新しさは1を超えない(): void
    {
        self::assertSame(1.0, $this->scorer()->score([], [], 0, -2.0)['recency']);
    }

    public function testレビューが少なく技術が近い作品を上に出す(): void
    {
        $ranked = $this->scorer()->rank([1, 4], [
            ['id' => 10, 'tag_ids' => [9], 'review_count' => 5, 'days_since_activity' => 0.0],
            ['id' => 11, 'tag_ids' => [1, 4], 'review_count' => 0, 'days_since_activity' => 3.0],
            ['id' => 12, 'tag_ids' => [1], 'review_count' => 2, 'days_since_activity' => 60.0],
        ], 2);

        self::assertSame([11, 12], array_column($ranked, 'id'));
        self::assertSame(['id', 'score', 'tech', 'few_reviews', 'recency'], array_keys($ranked[0]));
    }

    public function test同じ点数ならレビューの少ない作品とIDの小さい作品を先にする(): void
    {
        $scorer = new ReviewTargetScorer(0.0, 0.0, 1.0, 14.0); // 新しさだけで比べる
        $ranked = $scorer->rank([], [
            ['id' => 30, 'tag_ids' => [], 'review_count' => 1, 'days_since_activity' => 0.0],
            ['id' => 20, 'tag_ids' => [], 'review_count' => 3, 'days_since_activity' => 0.0],
            ['id' => 21, 'tag_ids' => [], 'review_count' => 1, 'days_since_activity' => 0.0],
        ], 10);

        self::assertSame([21, 30, 20], array_column($ranked, 'id'));
    }

    public function test重みをsettingsで変えられる(): void
    {
        $values = ['recommend.weight_tech' => 1, 'recommend.weight_few_reviews' => 0, 'recommend.weight_recency' => 0];
        $scorer = ReviewTargetScorer::fromSettings(static fn (string $key, mixed $default): mixed => $values[$key] ?? $default);

        self::assertEqualsWithDelta(1.0, $scorer->score([1], [1], 10, 100.0)['score'], 1e-9);
    }

    public function testsettingsの値が数でなければ止める(): void
    {
        $this->expectException(InvalidArgumentException::class);
        ReviewTargetScorer::fromSettings(static fn (string $key, mixed $default): mixed => $key === 'recommend.half_life_days' ? '14' : $default);
    }

    public function test半減期が0以下なら止める(): void
    {
        $this->expectException(InvalidArgumentException::class);
        new ReviewTargetScorer(0.5, 0.3, 0.2, 0.0);
    }
}
