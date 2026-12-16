<?php

declare(strict_types=1);

namespace Fbp\Service\Analytics;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Http\HttpException;
use Fbp\Repository\ExportRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * GET /admin/export/{table}：分析用のCSV（docs/10_analytics.mdの7章）。
 * 個人が分かる列は書き出さず、IDは書き出し用のIDに置き換える
 */
final class ExportService
{
    /** 書き出せる表。ほかの表（reviews、behavior_daily、recommendations）は、使う分析ができたときに足す */
    public const TABLES = ['projects_activity'];

    public const PROJECTS_ACTIVITY_COLUMNS = [
        'project_id', 'started_on', 'origin', 'tag_count', 'member_count', 'activity_dates', 'review_dates', 'update_log_dates',
    ];

    public function __construct(
        private ExportRepository $repo,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /**
     * @param array<string, mixed> $user
     * @return array{filename: string, csv: string}
     */
    public function export(array $user, string $table): array
    {
        if (($user['role'] ?? '') !== 'admin') {
            throw HttpException::forbidden('運営アカウントだけが書き出せます');
        }
        if (!in_array($table, self::TABLES, true)) {
            throw HttpException::notFound('この表は書き出せません');
        }
        $this->salt(); // 鍵がないときは、作品がなくても先に知らせる
        $rows = $this->projectsActivity();
        $date = $this->clock->now()->setTimezone($this->zone())->format('Ymd');
        return ['filename' => "{$table}-{$date}.csv", 'csv' => self::csv(self::PROJECTS_ACTIVITY_COLUMNS, $rows)];
    }

    /** @return list<list<string|int>> */
    public function projectsActivity(): array
    {
        $commits = $this->repo->commitTimes();
        $logs = $this->repo->updateLogTimes();
        $reviews = $this->repo->reviewTimes();
        $out = [];
        foreach ($this->repo->projects() as $p) {
            $id = $p['id'];
            $logDays = $this->days($logs[$id] ?? []);
            $out[] = [
                $this->exportId('project', $id),
                $this->days([$p['started_at']])[0],
                $p['origin'],
                $p['tag_count'],
                $p['member_count'],
                implode(';', $this->days(array_merge($commits[$id] ?? [], $logs[$id] ?? []))),
                implode(';', $this->days($reviews[$id] ?? [])),
                implode(';', $logDays),
            ];
        }
        return $out;
    }

    /**
     * 書き出し用のID。config.phpのexport.id_saltを鍵にしたHMACなので、何度書き出しても同じIDになり、元のIDは分からない
     */
    public function exportId(string $kind, int $id): string
    {
        return substr(hash_hmac('sha256', "{$kind}:{$id}", $this->salt()), 0, 16);
    }

    private function salt(): string
    {
        $salt = (string)$this->config->get('export.id_salt', '');
        if ($salt === '') {
            throw new HttpException(500, 'config_error', 'config.phpのexport.id_saltを設定してから書き出してください');
        }
        return $salt;
    }

    /**
     * UTCの日時を、日本時間（app.timezone）の'Y-m-d'にして、重なりを除いて並べる
     * @param list<string> $times
     * @return list<string>
     */
    private function days(array $times): array
    {
        $utc = new DateTimeZone('UTC');
        $days = [];
        foreach ($times as $t) {
            $days[(new DateTimeImmutable($t, $utc))->setTimezone($this->zone())->format('Y-m-d')] = true;
        }
        $days = array_keys($days);
        sort($days);
        return $days;
    }

    private function zone(): DateTimeZone
    {
        return new DateTimeZone((string)$this->config->get('app.timezone', 'Asia/Tokyo'));
    }

    /**
     * @param list<string> $header
     * @param list<list<string|int>> $rows
     */
    private static function csv(array $header, array $rows): string
    {
        $fp = fopen('php://temp', 'r+');
        fputcsv($fp, $header, ',', '"', '');
        foreach ($rows as $row) {
            fputcsv($fp, $row, ',', '"', '');
        }
        rewind($fp);
        $csv = (string)stream_get_contents($fp);
        fclose($fp);
        return $csv;
    }
}
