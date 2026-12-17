<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Repository\BehaviorRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * POST /widget/eventsの中身を確かめて保存する。
 * 記録してはいけないもの（入力の中身、URLのクエリなど）は、ウィジェットで取らないうえに、ここでも受け取らない（docs/06_widget.mdの5.2）
 */
final class BehaviorService
{
    private const TYPES = ['pageview', 'click', 'scroll', 'leave', 'error'];
    private const DEPTHS = [25, 50, 75, 100];

    public function __construct(private BehaviorRepository $behavior, private Config $config, private Clock $clock)
    {
    }

    /** @param array<string, mixed> $project @param array<string, mixed> $b @return int保存した件数 */
    public function record(array $project, ?int $reviewId, array $b): int
    {
        if ((int)$project['tracking_enabled'] !== 1) {
            return 0;
        }
        $uid = (string)($b['session_uid'] ?? '');
        if (!preg_match('/^[0-9a-f-]{16,36}$/', $uid)) {
            return 0;
        }
        $events = is_array($b['events'] ?? null) ? array_slice(array_values($b['events']), 0, $this->config->int('limits.events_per_request')) : [];
        $nowMs = (int)round((float)$this->clock->now()->format('U.u') * 1000);
        $rows = [];
        foreach ($events as $e) {
            $row = is_array($e) ? $this->row($e, $nowMs) : null;
            if ($row !== null) {
                $rows[] = $row;
            }
        }
        $now = $this->clock->now()->format('Y-m-d H:i:s.v');
        [$vw, $vh] = is_array($b['viewport'] ?? null) && count($b['viewport']) === 2 ? array_map('intval', $b['viewport']) : [0, 0];
        $device = match ($b['device_type'] ?? '') {
            'mobile' => 'mobile',
            'tablet' => 'tablet',
            'desktop', 'pc' => 'pc',
            default => 'unknown',
        };
        // 1セッション500件まで。それより後は記録しない（docs/06_widget.mdの5.3）
        $max = $this->config->int('limits.events_per_session');
        return $this->behavior->transaction(function () use ($project, $uid, $reviewId, $device, $vw, $vh, $now, $rows, $max): int {
            // 行を押さえてから数えるので、同時に送られても上限を超えない
            $sessionId = $this->behavior->upsertSession((int)$project['id'], $uid, $reviewId, $device, max(0, min(65535, $vw)), max(0, min(65535, $vh)), $now);
            $rows = array_slice($rows, 0, max(0, $max - $this->behavior->lockEventCount($sessionId)));
            $this->behavior->insertEvents((int)$project['id'], $sessionId, $rows);
            $pageviews = count(array_filter($rows, static fn ($r) => $r['type'] === 'pageview'));
            $this->behavior->bumpSession($sessionId, count($rows), $pageviews, $now);
            return count($rows);
        });
    }

    /** @param array<string, mixed> $e @return array<string, mixed>|null */
    private function row(array $e, int $nowMs): ?array
    {
        $type = $e['t'] ?? null;
        $at = $e['at'] ?? null;
        if (!in_array($type, self::TYPES, true) || !is_numeric($at)) {
            return null;
        }
        // 現在時刻から24時間以上ずれていたら捨てる
        if (abs($nowMs - (int)$at) > 24 * 3600 * 1000) {
            return null;
        }
        $path = self::path((string)($e['path'] ?? ''));
        if ($path === null) {
            return null;
        }
        $row = ['type' => $type, 'page_path' => $path, 'selector' => null, 'x_ratio' => null, 'y_ratio' => null,
            'scroll_depth' => null, 'duration_ms' => null,
            'occurred_at' => gmdate('Y-m-d H:i:s', intdiv((int)$at, 1000)) . sprintf('.%03d', (int)$at % 1000)];
        if ($type === 'click') {
            if (!is_numeric($e['x'] ?? null) || !is_numeric($e['y'] ?? null)) {
                return null;
            }
            $row['selector'] = mb_substr((string)($e['sel'] ?? ''), 0, 500) ?: null;
            $row['x_ratio'] = max(0.0, min(1.0, (float)$e['x']));
            $row['y_ratio'] = max(0.0, min(1.0, (float)$e['y']));
        } elseif ($type === 'scroll') {
            if (!in_array((int)($e['depth'] ?? -1), self::DEPTHS, true)) {
                return null;
            }
            $row['scroll_depth'] = (int)$e['depth'];
        } elseif ($type === 'leave') {
            $row['duration_ms'] = max(0, min(24 * 3600 * 1000, (int)($e['dur'] ?? 0)));
        }
        return $row;
    }

    /** パスだけを受け取る。クエリやハッシュが付いていたら落とす */
    private static function path(string $p): ?string
    {
        $p = (string)preg_replace('/[?#].*$/s', '', $p);
        if ($p === '' || $p[0] !== '/') {
            return null;
        }
        return mb_substr($p, 0, 500);
    }
}
