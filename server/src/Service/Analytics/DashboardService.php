<?php

declare(strict_types=1);

namespace Fbp\Service\Analytics;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Http\HttpException;
use Fbp\Repository\DashboardRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use InvalidArgumentException;

/**
 * GET /admin/dashboard：運営ダッシュボード（S-17）の数字（docs/10_analytics.mdの2.2、2.3、3章）。
 * 計算はEffectMetricsとSurvival。計算した結果はsettingsのanalytics.dashboardに置き、
 * limits.dashboard_cache_secのあいだは置いたものを返す
 */
final class DashboardService
{
    /** settingsのキーと初期値（docs/03_database.mdの3.19） */
    public const SETTINGS = [
        'metrics.period_days' => 30,
        'metrics.zero_review_days' => 14,
        'survival.inactive_days' => 30,
        // 作品がこの数より少ないうちは、割合ではなく数で書く（2.3の注意）
        'metrics.small_sample_projects' => 20,
    ];

    public const CACHE_KEY = 'analytics.dashboard';

    private const DB_TIME = 'Y-m-d H:i:s';

    public function __construct(
        private DashboardRepository $repo,
        private SettingsRepository $settings,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /** @param array<string, mixed> $user @param array<string, string> $query @return array<string, mixed> */
    public function get(array $user, array $query): array
    {
        if (($user['role'] ?? '') !== 'admin') {
            throw HttpException::forbidden('運営アカウントだけが見られます');
        }
        $now = $this->clock->now();
        $cached = $this->settings->get(self::CACHE_KEY);
        $ttl = (int)$this->config->get('limits.dashboard_cache_sec', 3600);
        if (($query['refresh'] ?? '') !== '1' && is_array($cached) && isset($cached['computed_at'])
            && $now->getTimestamp() - (new DateTimeImmutable((string)$cached['computed_at']))->getTimestamp() < $ttl) {
            return $cached;
        }
        $out = $this->build($now);
        $this->settings->set(self::CACHE_KEY, $out);
        return $out;
    }

    /** @return array<string, mixed> */
    public function build(DateTimeImmutable $now): array
    {
        $get = fn (string $key, mixed $default): mixed => $this->settings->get($key, $default);
        $n = [];
        foreach (self::SETTINGS as $key => $default) {
            $value = $get($key, $default);
            if (!is_int($value) || $value < 1) {
                throw new InvalidArgumentException("settingsの{$key}は1以上の整数にしてください");
            }
            $n[$key] = $value;
        }
        $metrics = EffectMetrics::fromSettings($get);
        $asOf = $now->setTimezone(new DateTimeZone('UTC'))->format(self::DB_TIME);

        $projects = $this->repo->projects();
        $activity = $this->repo->activity();
        $reviews = $this->repo->reviews();
        $linked = $this->repo->linkedUpdateProjects();

        $inputs = [];
        foreach ($projects as $p) {
            $inputs[$p['id']] = [
                'origin' => $p['origin'],
                'started_at' => $p['started_at'],
                'activity_at' => $activity[$p['id']] ?? [],
                'reviews' => $reviews[$p['id']] ?? [],
                'linked_update' => isset($linked[$p['id']]),
            ];
        }

        // 2.2：公開から一定の日数がたってもレビューが0件の作品
        $zeroBefore = $now->modify('-' . $n['metrics.zero_review_days'] . ' days')->format(self::DB_TIME);
        $zero = count(array_filter($projects, static fn (array $p) => $p['created_at'] <= $zeroBefore && ($reviews[$p['id']] ?? []) === []));

        $share = $this->repo->reviewerShare($now->modify('-' . $n['metrics.period_days'] . ' days')->format(self::DB_TIME));
        $helpful = $this->repo->helpful();
        $postUnlock = $metrics->postUnlock($this->repo->teamReviews(), $asOf);

        return [
            'computed_at' => $now->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z'),
            'small_sample' => count($projects) < $n['metrics.small_sample_projects'],
            'metrics' => $metrics->summarize(array_values($inputs), $asOf),
            'platform' => [
                'reviewer_share' => $share + ['period_days' => $n['metrics.period_days'], 'rate' => self::rate($share['reviewers'], $share['members'])],
                'zero_review_projects' => ['count' => $zero, 'days' => $n['metrics.zero_review_days']],
                'helpful' => $helpful + ['rate' => self::rate($helpful['helpful'], $helpful['unlocked'])],
            ],
            'post_unlock' => [
                'mode' => (string)$this->settings->get('unlock.mode', 'all_after_one'),
                'teams' => count($postUnlock['teams']),
                'total' => $postUnlock['total'],
                'settled' => $postUnlock['settled'],
            ],
            'survival' => $this->survival($inputs, $asOf, $n['survival.inactive_days']),
        ];
    }

    /**
     * 3章の生存曲線。全部の作品と、レビューを受け取った作品・受け取っていない作品（3.2の群）
     * @param array<int, array{started_at: string, activity_at: list<string>, reviews: list<array{submitted_at: string, reviewer_id: int}>}> $inputs
     * @return array<string, mixed>
     */
    private function survival(array $inputs, string $asOf, int $inactiveDays): array
    {
        // 日の区切りは書き出し（ExportService）と同じ日本時間にして、Pythonの分析とそろえる
        $utc = new DateTimeZone('UTC');
        $zone = new DateTimeZone((string)$this->config->get('app.timezone', 'Asia/Tokyo'));
        $day = static fn (string $at): string => (new DateTimeImmutable($at, $utc))->setTimezone($zone)->format('Y-m-d');
        $groups = ['all' => [], 'with_reviews' => [], 'without_reviews' => []];
        foreach ($inputs as $p) {
            if ($day($p['started_at']) > $day($asOf)) {
                continue; // 開催日がまだ先のハッカソン作品は、始まってから数える
            }
            $o = Survival::outcome($day($p['started_at']), array_map($day, $p['activity_at']), $day($asOf), $inactiveDays);
            $groups['all'][] = $o;
            $groups[$p['reviews'] === [] ? 'without_reviews' : 'with_reviews'][] = $o;
        }
        $out = ['inactive_days' => $inactiveDays];
        foreach ($groups as $name => $outcomes) {
            $steps = Survival::kaplanMeier($outcomes);
            $out[$name] = [
                'projects' => count($outcomes),
                'stopped' => count(array_filter($outcomes, static fn (array $o) => $o['stopped'])),
                'steps' => array_map(static fn (array $s): array => ['survival' => round($s['survival'], 4)] + $s, $steps),
                'at_30_days' => round(Survival::survivalAt($steps, 30), 4),
            ];
        }
        return $out;
    }

    private static function rate(int $numerator, int $denominator): ?float
    {
        return $denominator === 0 ? null : $numerator / $denominator;
    }
}
