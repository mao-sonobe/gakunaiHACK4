<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Support\Config;

/**
 * ウィジェットの設定（S-07）：埋め込みコード、接続状況、許可するオリジン、行動ログのスイッチ、鍵の作り直し。
 * 作品のメンバーだけ（docs/09_security_privacy.mdの4章・5章）
 */
final class WidgetSettingsService
{
    public function __construct(private ProjectRepository $projects, private WidgetRepository $widget, private Config $config)
    {
    }

    /** GET /projects/{slug}/widget @param array<string, mixed> $user @return array<string, mixed> */
    public function show(string $slug, array $user): array
    {
        return $this->present($this->memberProject($slug, $user));
    }

    /**
     * PUT /projects/{slug}/origins：許可するオリジンをまるごと置き換える。httpsのみ。httpはlocalhostだけ（テスト用）
     * @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed>
     */
    public function setOrigins(string $slug, array $user, array $b): array
    {
        $p = $this->memberProject($slug, $user);
        if (!is_array($b['origins'] ?? null)) {
            throw HttpException::validation(['origins' => 'オリジンの一覧で送ってください']);
        }
        $max = $this->config->int('limits.origins_per_project');
        $origins = [];
        foreach ($b['origins'] as $o) {
            $norm = self::normalize((string)$o);
            if ($norm === null) {
                throw HttpException::validation(['origins' => "「{$o}」は使えません。https://example.comのように、https:// とホストだけを書いてください（httpはlocalhostだけ）"]);
            }
            $origins[$norm] = true;
        }
        if ($origins === [] || count($origins) > $max) {
            throw HttpException::validation(['origins' => "オリジンは1〜{$max}個にしてください"]);
        }
        $this->widget->replaceOrigins((int)$p['id'], array_keys($origins));
        return $this->present($p);
    }

    /** PATCH /projects/{slug}/widget：行動ログを取るか @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function update(string $slug, array $user, array $b): array
    {
        $p = $this->memberProject($slug, $user);
        if (array_key_exists('tracking_enabled', $b)) {
            if (!is_bool($b['tracking_enabled'])) {
                throw HttpException::validation(['tracking_enabled' => 'trueかfalseで送ってください']);
            }
            $this->widget->setTracking((int)$p['id'], $b['tracking_enabled']);
        }
        return $this->present($this->projects->findById((int)$p['id']) ?? $p);
    }

    /**
     * POST /projects/{slug}/widget-key：鍵を作り直す。古い鍵からの送信はすぐ受け付けなくなる。
     * 作者は作品の埋め込みコードを新しい鍵に書き換えてデプロイし直す必要がある
     * @param array<string, mixed> $user @return array<string, mixed>
     */
    public function regenerateKey(string $slug, array $user): array
    {
        $p = $this->memberProject($slug, $user);
        $this->widget->setKey((int)$p['id'], bin2hex(random_bytes(16)));
        return $this->present($this->projects->findById((int)$p['id']) ?? $p);
    }

    /** @param array<string, mixed> $p @return array<string, mixed> */
    private function present(array $p): array
    {
        $base = rtrim((string)$this->config->get('app.url', ''), '/');
        $key = (string)$p['widget_key'];
        return [
            'widget_key' => $key,
            'embed_code' => '<script async src="' . $base . '/widget.js" data-fbp-key="' . htmlspecialchars($key, ENT_QUOTES) . '"></script>',
            'connected' => $p['widget_connected_at'] !== null,
            'connected_at' => Time::iso($p['widget_connected_at']),
            'last_received_at' => Time::iso($this->widget->lastReceivedAt((int)$p['id'])),
            'origins' => $this->projects->origins((int)$p['id']),
            'tracking_enabled' => (int)$p['tracking_enabled'] === 1,
        ];
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function memberProject(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug);
        if ($p === null || $this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        return $p;
    }

    /** スキーム・ホスト・ポートだけにする。パスやクエリ、ユーザー名が付いていたら使えない */
    public static function normalize(string $o): ?string
    {
        $o = rtrim(trim($o), '/');
        $u = parse_url($o);
        if (!$u || empty($u['host']) || isset($u['path']) || isset($u['query']) || isset($u['fragment']) || isset($u['user'])) {
            return null;
        }
        $scheme = strtolower($u['scheme'] ?? '');
        $host = strtolower($u['host']);
        $local = in_array($host, ['localhost', '127.0.0.1'], true);
        if (!($scheme === 'https' || ($scheme === 'http' && $local)) || !preg_match('/^[a-z0-9.-]+$/', $host)) {
            return null;
        }
        // ブラウザはOriginに既定のポート（httpsの443、httpの80）を付けないので、書かれていたら落とす
        $port = ($u['port'] ?? null) === ($scheme === 'https' ? 443 : 80) ? null : ($u['port'] ?? null);
        return $scheme . '://' . $host . ($port === null ? '' : ':' . $port);
    }
}
