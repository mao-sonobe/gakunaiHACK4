<?php

declare(strict_types=1);

namespace Fbp\Service\Recommendation;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Http\HttpException;
use Fbp\Repository\RecommendationRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\ProjectService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * GET /recommendations/review-targets：レビューを待っている作品を、点数の高い順に返す（docs/10_analytics.md の5章）
 * 候補を集めて除外するのはここ、点数の計算は ReviewTargetScorer
 */
final class RecommendationService
{
    /** 出した場所（docs/03_database.md の3.20）。最初が既定 */
    public const PLACEMENTS = ['top', 'after_submit'];

    private const DB_TIME = 'Y-m-d H:i:s.v';

    public function __construct(
        private RecommendationRepository $repo,
        private ProjectService $projects,
        private SettingsRepository $settings,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /**
     * @param array<string, mixed> $user @param array<string, string> $query
     * @return list<array<string, mixed>> 作品一覧と同じ形に、点数の内訳（recommendation）を足したもの
     */
    public function reviewTargets(array $user, array $query): array
    {
        $default = (int)$this->config->get('limits.recommend_targets_default', 3);
        $max = (int)$this->config->get('limits.recommend_targets_max', 10);
        $limit = isset($query['limit']) && ctype_digit($query['limit']) ? (int)$query['limit'] : $default;
        $limit = max(1, min($max, $limit));

        $userId = (int)$user['id'];
        $rows = $this->repo->candidates($userId, (int)$this->config->get('limits.recommend_candidates_max', 200));
        if ($rows === []) {
            return [];
        }
        $byId = [];
        foreach ($rows as $r) {
            $byId[(int)$r['id']] = $r;
        }
        $tags = $this->repo->tagIdsFor(array_keys($byId));
        $now = $this->clock->now();
        $candidates = [];
        foreach ($byId as $id => $r) {
            $candidates[] = [
                'id' => $id,
                'tag_ids' => $tags[$id] ?? [],
                'review_count' => (int)$r['review_count'],
                'days_since_activity' => self::daysSince($now, self::lastActivity($r)),
            ];
        }

        $scorer = ReviewTargetScorer::fromSettings(fn (string $key, mixed $default): mixed => $this->settings->get($key, $default));
        $ranked = $scorer->rank($this->repo->userTagIds($userId), $candidates, $limit);

        $placement = in_array($query['placement'] ?? '', self::PLACEMENTS, true) ? $query['placement'] : self::PLACEMENTS[0];
        $dedupe = (int)$this->config->get('limits.recommend_log_dedupe_sec', 3600);
        $logIds = $this->repo->logShown(
            $userId,
            $placement,
            array_map(static fn (array $s, int $i): array => ['project_id' => $s['id'], 'position' => $i + 1] + $s, $ranked, array_keys($ranked)),
            $now->format(self::DB_TIME),
            $now->modify("-{$dedupe} seconds")->format(self::DB_TIME),
        );

        $summaries = $this->projects->presentMany(array_map(static fn (array $s) => $byId[$s['id']], $ranked));
        return array_map(static fn (array $summary, array $s, int $logId): array => $summary + ['recommendation' => [
            'id' => (string)$logId,
            'score' => round($s['score'], 4),
            'tech' => round($s['tech'], 4),
            'few_reviews' => round($s['few_reviews'], 4),
            'recency' => round($s['recency'], 4),
        ]], $summaries, $ranked, $logIds);
    }

    /** POST /recommendations/{id}/click：おすすめを押したことを残す @param array<string, mixed> $user */
    public function click(int $id, array $user): void
    {
        if (!$this->repo->markClicked($id, (int)$user['id'], $this->clock->now()->format(self::DB_TIME))) {
            throw HttpException::notFound();
        }
    }

    /** 最終活動：最終コミット、最後の更新ログ、登録した日のうち一番新しいもの（docs/10_analytics.md の5章） @param array<string, mixed> $r */
    private static function lastActivity(array $r): string
    {
        return (string)max(array_filter([$r['last_commit_at'], $r['last_update_log_at'], $r['created_at']], static fn ($v) => $v !== null && $v !== ''));
    }

    private static function daysSince(DateTimeImmutable $now, string $dbTime): float
    {
        $then = new DateTimeImmutable($dbTime, new DateTimeZone('UTC'));
        return ($now->getTimestamp() - $then->getTimestamp()) / 86400;
    }
}
