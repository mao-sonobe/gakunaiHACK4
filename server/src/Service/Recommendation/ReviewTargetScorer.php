<?php

declare(strict_types=1);

namespace Fbp\Service\Recommendation;

use InvalidArgumentException;

/**
 * レビューを待っている作品の点数（docs/10_analytics.md の5章）。
 *
 *   score = 技術の近さの重み × Jaccard(ユーザーの得意な技術, 作品の技術タグ)
 *         + レビューの少なさの重み × 1 / (1 + レビュー数)
 *         + 新しさの重み × 0.5 ^ (最終活動からの日数 / 半減期)
 *
 * DBには触らない。除外（自分がメンバーの作品、レビュー済みの作品、非公開、削除済み）は、
 * 候補を集める側で済ませてから渡す。
 */
final class ReviewTargetScorer
{
    /** settings のキーと初期値（docs/03_database.md の3.19） */
    public const SETTINGS = [
        'recommend.weight_tech' => 0.5,
        'recommend.weight_few_reviews' => 0.3,
        'recommend.weight_recency' => 0.2,
        'recommend.half_life_days' => 14,
    ];

    public function __construct(
        private float $weightTech,
        private float $weightFewReviews,
        private float $weightRecency,
        private float $halfLifeDays,
    ) {
        if ($weightTech < 0 || $weightFewReviews < 0 || $weightRecency < 0) {
            throw new InvalidArgumentException('おすすめの重みは0以上にしてください');
        }
        if ($halfLifeDays <= 0) {
            throw new InvalidArgumentException('おすすめの半減期は0より大きくしてください');
        }
    }

    /**
     * settings の値から作る。$get はキーと初期値を受け取り、値を返す（SettingsRepository::get と同じ形）
     * @param callable(string, mixed): mixed $get
     */
    public static function fromSettings(callable $get): self
    {
        $v = [];
        foreach (self::SETTINGS as $key => $default) {
            $value = $get($key, $default);
            if (!is_int($value) && !is_float($value)) {
                throw new InvalidArgumentException("settings の {$key} は数にしてください");
            }
            $v[] = (float)$value;
        }
        return new self(...$v);
    }

    /**
     * @param list<int> $userTagIds ユーザーの得意な技術（user_tags）
     * @param list<int> $projectTagIds 作品の技術タグ（project_tags）
     * @return array{score: float, tech: float, few_reviews: float, recency: float}
     */
    public function score(array $userTagIds, array $projectTagIds, int $reviewCount, float $daysSinceActivity): array
    {
        $tech = self::jaccard($userTagIds, $projectTagIds);
        $few = 1 / (1 + max(0, $reviewCount));
        $recency = 0.5 ** (max(0.0, $daysSinceActivity) / $this->halfLifeDays);
        return [
            'score' => $this->weightTech * $tech + $this->weightFewReviews * $few + $this->weightRecency * $recency,
            'tech' => $tech,
            'few_reviews' => $few,
            'recency' => $recency,
        ];
    }

    /**
     * 点数の高い順に並べて、上から $limit 件を返す。
     * 同じ点数なら、レビューの少ない作品、IDの小さい作品の順（毎回同じ並びにするため）
     *
     * @param list<int> $userTagIds
     * @param list<array{id: int, tag_ids: list<int>, review_count: int, days_since_activity: float}> $candidates
     * @return list<array{id: int, score: float, tech: float, few_reviews: float, recency: float}>
     */
    public function rank(array $userTagIds, array $candidates, int $limit): array
    {
        $scored = [];
        foreach ($candidates as $c) {
            $s = $this->score($userTagIds, $c['tag_ids'], $c['review_count'], $c['days_since_activity']);
            $scored[] = ['id' => $c['id'], 'review_count' => $c['review_count']] + $s;
        }
        usort($scored, static fn (array $a, array $b): int => [$b['score'], $a['review_count'], $a['id']] <=> [$a['score'], $b['review_count'], $b['id']]);

        return array_map(
            static fn (array $s): array => ['id' => $s['id'], 'score' => $s['score'], 'tech' => $s['tech'], 'few_reviews' => $s['few_reviews'], 'recency' => $s['recency']],
            array_slice($scored, 0, max(0, $limit)),
        );
    }

    /** どちらかが空なら0（得意な技術を登録していない人は、技術の近さで差がつかない） @param list<int> $a @param list<int> $b */
    private static function jaccard(array $a, array $b): float
    {
        $a = array_unique($a);
        $b = array_unique($b);
        if ($a === [] || $b === []) {
            return 0.0;
        }
        $union = count(array_unique([...$a, ...$b]));
        return count(array_intersect($a, $b)) / $union;
    }
}
