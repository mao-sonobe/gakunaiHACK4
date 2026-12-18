<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\UpdateLogDraftRepository;
use Fbp\Support\Config;

/** AIがMCPで書く、改善の記録の下書き（docs/07_ai.mdの9.2）。公開と通知は作者が画面で行う */
final class UpdateLogDraftService
{
    public function __construct(
        private UpdateLogDraftRepository $drafts,
        private ProjectRepository $projects,
        private Config $config,
    ) {
    }

    /**
     * MCPのsave_update_log_draftから。レビューのIDは、公開のときに読めるものか確かめ直す
     * @param array<string, mixed> $project @param array<string, mixed> $user @param array<string, mixed> $a
     * @return array<string, mixed>
     */
    public function save(array $project, array $user, array $a): array
    {
        $title = trim((string)($a['title'] ?? ''));
        $body = trim((string)($a['body'] ?? ''));
        $url = trim((string)($a['change_url'] ?? ''));
        $titleMax = $this->config->int('limits.update_log_title_max');
        $bodyMax = $this->config->int('limits.update_log_body_max');
        if ($title === '' || mb_strlen($title) > $titleMax) {
            throw new \InvalidArgumentException("titleは1〜{$titleMax}字にしてください");
        }
        if ($body === '' || mb_strlen($body) > $bodyMax) {
            throw new \InvalidArgumentException("bodyは1〜{$bodyMax}字にしてください");
        }
        if ($url !== '' && (!preg_match('#^https://#', $url) || filter_var($url, FILTER_VALIDATE_URL) === false || mb_strlen($url) > 500)) {
            throw new \InvalidArgumentException('change_urlは https:// で始まるURLにしてください');
        }
        $ids = array_values(array_unique(array_map('strval', array_filter((array)($a['review_ids'] ?? []), 'is_numeric'))));
        // 付箋のIDも、公開のときに読めるものか確かめ直す（公開すると、その付箋が「直した」になる）
        $pins = array_values(array_unique(array_map('strval', array_filter((array)($a['pin_ids'] ?? []), 'is_numeric'))));
        $id = $this->drafts->create((int)$project['id'], (int)$user['id'], isset($user['grant_id']) ? (int)$user['grant_id'] : null, $title, $body, $url === '' ? null : $url, $ids, $pins);
        return [
            'draft_id' => (string)$id,
            'message' => '下書きを保存しました。まだ公開していません。作者が作品ダッシュボードで確かめて公開します。公開すると、もとにした付箋が「直した」になります',
        ];
    }

    /** @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function list(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug);
        if ($p === null || $this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        return array_map(static fn ($d) => [
            'id' => (string)$d['id'],
            'title' => (string)$d['title'],
            'body' => (string)$d['body'],
            'change_url' => $d['change_url'],
            'review_ids' => array_map('strval', (array)json_decode((string)$d['review_ids'], true)),
            'pin_ids' => array_map('strval', (array)json_decode((string)($d['pin_ids'] ?? '[]'), true)),
            'client_name' => $d['client_name'],
            'created_at' => Time::iso((string)$d['created_at']),
        ], $this->drafts->listForProject((int)$p['id']));
    }

    /** @param array<string, mixed> $user */
    public function delete(int $id, array $user): void
    {
        $d = $this->drafts->find($id);
        if ($d === null || $this->projects->memberRole((int)$d['project_id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        $this->drafts->delete($id);
    }
}
