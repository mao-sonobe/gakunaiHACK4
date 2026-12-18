<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\External\CurlImageFetcher;
use Fbp\External\ImageFetcher;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 作品のサムネイル（docs/04_api.mdの「サムネイル」）。
 * 作者が選んだ画像をいちばん優先し、選んでいなければ、作品のページ、GitHub、READMEの順に画像を探して取る
 */
final class ThumbnailService
{
    private const HTML_MAX_BYTES = 2 * 1024 * 1024;
    /** これより小さい画像は、アイコンやロゴとみなして使わない */
    private const MIN_WIDTH = 200;
    private const MIN_HEIGHT = 100;
    /** READMEの画像は、前からこの数まで試す */
    private const README_TRIES = 5;

    public function __construct(
        private ProjectRepository $projects,
        private ImageFetcher $fetcher,
        private RateLimiter $limiter,
        private Config $config,
        private Clock $clock,
        private string $uploadDir,
        private string $githubToken = '',
    ) {
    }

    /** 画面に返すサムネイルのURL。画像がなければnull @param array<string, mixed> $p projectsの行 */
    public static function urlFor(array $p): ?string
    {
        if (($p['thumbnail_path'] ?? null) === null) {
            return null;
        }
        $v = $p['thumbnail_checked_at'] === null ? 0 : strtotime((string)$p['thumbnail_checked_at'] . ' UTC');
        return '/api/files/projects/' . (int)$p['id'] . '.jpg?v=' . $v;
    }

    /** POST /projects/{slug}/thumbnail @param array<string, mixed> $user @return array{thumbnail_url: ?string, source: ?string} */
    public function refreshBySlug(string $slug, array $user): array
    {
        $p = $this->memberProject($slug, $user);
        $this->limiter->consume('thumbnail:' . (int)$p['id'], $this->config->int('limits.thumbnail_refresh_per_hour'), 3600);
        $this->refresh($p);
        return $this->present((int)$p['id']);
    }

    /**
     * POST /projects/{slug}/thumbnail/image：作者が選んだ画像にする
     * @param array<string, mixed> $user @param array<string, mixed>|null $file $_FILES['image'] @return array{thumbnail_url: ?string, source: ?string}
     */
    public function upload(string $slug, array $user, ?array $file): array
    {
        $p = $this->memberProject($slug, $user);
        $max = $this->config->int('limits.thumbnail_upload_max_bytes');
        if ($file === null || ($file['error'] ?? 1) !== UPLOAD_ERR_OK || (int)$file['size'] > $max || !is_file((string)$file['tmp_name'])) {
            throw HttpException::validation(['image' => '画像は' . intdiv($max, 1024 * 1024) . 'MB以下のJPEGかPNGで選んでください']);
        }
        $bytes = (string)file_get_contents((string)$file['tmp_name']);
        $info = @getimagesizefromstring($bytes);
        if ($info === false || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true)) {
            throw HttpException::validation(['image' => 'JPEGかPNGの画像を選んでください']);
        }
        if (!$this->save((int)$p['id'], $bytes, false)) {
            throw HttpException::validation(['image' => 'この画像は読み込めませんでした。縦横が大きすぎないか確かめてください']);
        }
        $this->projects->setThumbnail((int)$p['id'], self::path((int)$p['id']), 'upload', $this->now());
        return $this->present((int)$p['id']);
    }

    /** DELETE /projects/{slug}/thumbnail/image：選んだ画像を外し、自動で取り直す @param array<string, mixed> $user @return array{thumbnail_url: ?string, source: ?string} */
    public function removeUpload(string $slug, array $user): array
    {
        $p = $this->memberProject($slug, $user);
        if ($p['thumbnail_source'] === 'upload') {
            $this->clear((int)$p['id']);
            $p['thumbnail_source'] = null;
            $this->refresh($p);
        }
        return $this->present((int)$p['id']);
    }

    /** 定期処理：登録したばかりの作品と、URLを変えた作品のサムネイルを取る（docs/02_architecture.mdの5.3） */
    public function runPending(): int
    {
        $rows = $this->projects->pendingThumbnails($this->config->int('jobs.thumbnail_per_run'));
        foreach ($rows as $p) {
            $this->refresh($p);
        }
        return count($rows);
    }

    /** GET /files/projects/{id}.jpg。公開の作品はだれでも、非公開の作品はメンバーだけ @param array<string, mixed>|null $viewer */
    public function file(int $projectId, ?array $viewer): string
    {
        $p = $this->projects->findById($projectId) ?? throw HttpException::notFound();
        if ($p['visibility'] !== 'public' && ($viewer === null || $this->projects->memberRole($projectId, (int)$viewer['id']) === null)) {
            throw HttpException::notFound();
        }
        $file = $this->uploadDir . '/' . (string)($p['thumbnail_path'] ?? '');
        if ($p['thumbnail_path'] === null || !is_file($file)) {
            throw HttpException::notFound();
        }
        return $file;
    }

    /** 自動で探して保存する。作者が選んだ画像があるときは何もしない @param array<string, mixed> $p projectsの行 */
    public function refresh(array $p): void
    {
        $id = (int)$p['id'];
        if ($p['thumbnail_source'] === 'upload') {
            return;
        }
        foreach ($this->candidates($p) as [$source, $url]) {
            $res = $this->fetcher->get($url, $this->config->int('limits.thumbnail_fetch_max_bytes'));
            if ($res !== null && $res['status'] === 200 && $this->save($id, $res['body'], true)) {
                $this->projects->setThumbnail($id, self::path($id), $source, $this->now());
                return;
            }
        }
        $this->clear($id);
    }

    /**
     * 画像の候補を、使う順に返す。ページやREADMEは、前の候補で決まらなかったときだけ読みに行く
     * @param array<string, mixed> $p @return \Generator<int, array{0: string, 1: string}>
     */
    private function candidates(array $p): \Generator
    {
        $page = $this->fetcher->get((string)$p['deploy_url'], self::HTML_MAX_BYTES);
        if ($page !== null && $page['status'] === 200) {
            $img = self::metaImage($page['body']);
            $abs = $img === null ? null : CurlImageFetcher::resolve($img, $page['url']);
            if ($abs !== null) {
                yield ['og', $abs];
            }
        }
        if ($p['repo_owner'] === null || $p['repo_name'] === null) {
            return;
        }
        $repo = rawurlencode((string)$p['repo_owner']) . '/' . rawurlencode((string)$p['repo_name']);
        $gh = $this->fetcher->get('https://github.com/' . $repo, self::HTML_MAX_BYTES);
        if ($gh !== null && $gh['status'] === 200) {
            $img = self::metaImage($gh['body']);
            if ($img !== null && !self::isGitHubAutoCard($img)) {
                $abs = CurlImageFetcher::resolve($img, $gh['url']);
                if ($abs !== null) {
                    yield ['github', $abs];
                }
            }
        }
        $headers = ['Accept: application/vnd.github.raw', 'X-GitHub-Api-Version: 2022-11-28'];
        if ($this->githubToken !== '') {
            $headers[] = 'Authorization: Bearer ' . $this->githubToken;
        }
        $readme = $this->fetcher->get('https://api.github.com/repos/' . $repo . '/readme', self::HTML_MAX_BYTES, $headers);
        if ($readme === null || $readme['status'] !== 200) {
            return;
        }
        $base = 'https://raw.githubusercontent.com/' . $repo . '/HEAD/';
        foreach (array_slice(self::readmeImages($readme['body']), 0, self::README_TRIES) as $img) {
            $abs = CurlImageFetcher::resolve($img, $base);
            if ($abs !== null) {
                // github.com/…/blob/…の画像は、そのままではHTMLのページなので、生のファイルを指すURLにする
                yield ['readme', preg_replace('#^https://github\.com/([^/]+/[^/]+)/blob/#', 'https://raw.githubusercontent.com/$1/', $abs) ?? $abs];
            }
        }
    }

    /** HTMLのog:image（なければtwitter:image） */
    public static function metaImage(string $html): ?string
    {
        $found = [];
        if (preg_match_all('/<meta\b[^>]*>/i', $html, $tags) === false) {
            return null;
        }
        foreach ($tags[0] as $tag) {
            if (preg_match('/\b(?:property|name)\s*=\s*["\']?\s*(og:image(?::url|:secure_url)?|twitter:image(?::src)?)\s*["\'\s>\/]/i', $tag, $k) !== 1) {
                continue;
            }
            if (preg_match('/\bcontent\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))/i', $tag, $c) !== 1) {
                continue;
            }
            $value = trim(($c[1] ?? '') . ($c[2] ?? '') . ($c[3] ?? ''));
            $key = str_starts_with(strtolower($k[1]), 'og:') ? 'og' : 'twitter';
            if ($value !== '' && !isset($found[$key])) {
                $found[$key] = $value;
            }
        }
        return $found['og'] ?? $found['twitter'] ?? null;
    }

    /** GitHubが自動で作るカード（リポジトリ名と星の数の画像）か */
    public static function isGitHubAutoCard(string $url): bool
    {
        $host = strtolower((string)parse_url($url, PHP_URL_HOST));
        return $host === 'opengraph.githubassets.com' || $host === 'github.githubassets.com';
    }

    /**
     * READMEの画像を、出てくる順に返す。バッジとSVGは飛ばす
     * @return list<string>
     */
    public static function readmeImages(string $markdown): array
    {
        // コードの中の画像は、例として書かれたものなので見ない
        $text = preg_replace('/```.*?```/s', '', $markdown) ?? $markdown;
        preg_match_all('/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["\'][^)]*["\'])?\s*\)|<img\b[^>]*?\bsrc\s*=\s*["\']([^"\']+)["\']/i', $text, $m, PREG_SET_ORDER);
        $out = [];
        foreach ($m as $hit) {
            $url = ($hit[1] ?? '') !== '' ? $hit[1] : ($hit[2] ?? '');
            if ($url !== '' && !self::isBadge($url) && !in_array($url, $out, true)) {
                $out[] = $url;
            }
        }
        return $out;
    }

    private static function isBadge(string $url): bool
    {
        $u = strtolower($url);
        $path = strtolower((string)(parse_url($url, PHP_URL_PATH) ?? $url));
        if (str_ends_with($path, '.svg')) {
            return true;
        }
        foreach (['shields.io', 'badgen.net', 'badge.fury.io', 'travis-ci.', 'codecov.io', 'circleci.com', 'vercel.com/button', 'deploy.workers.cloudflare.com', 'netlify.com/img'] as $h) {
            if (str_contains($u, $h)) {
                return true;
            }
        }
        return str_contains($path, '/badge') || str_contains($path, 'badge.');
    }

    /**
     * 画像を確かめ、GDで読み直し、幅をそろえてJPEGで保存する（元の画像のメタデータは残さない）。
     * $strictなら、小さすぎる画像（アイコンなど）は使わない
     */
    private function save(int $projectId, string $bytes, bool $strict): bool
    {
        $info = @getimagesizefromstring($bytes);
        if ($info === false || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_GIF, IMAGETYPE_WEBP], true)) {
            return false;
        }
        [$w, $h] = $info;
        // 縦横だけが巨大な画像は、開くだけでメモリを使い切るので、開く前に大きさを見る
        if ($w * $h > $this->config->int('limits.screenshot_max_pixels') || ($strict && ($w < self::MIN_WIDTH || $h < self::MIN_HEIGHT))) {
            return false;
        }
        $src = @imagecreatefromstring($bytes);
        if ($src === false) {
            return false; // このサーバーのGDが読めない形式（WebPなど）
        }
        $maxW = $this->config->int('limits.thumbnail_width');
        $outW = min($w, $maxW);
        $outH = max(1, (int)round($h * $outW / $w));
        $dst = imagecreatetruecolor($outW, $outH);
        // 透明な部分は白にする（JPEGは透明を持てない）
        imagefill($dst, 0, 0, (int)imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $outW, $outH, $w, $h);
        imagedestroy($src);
        $dir = $this->uploadDir . '/projects';
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $tmp = $dir . '/' . $projectId . '.tmp';
        $ok = imagejpeg($dst, $tmp, 80);
        imagedestroy($dst);
        return $ok && rename($tmp, $this->uploadDir . '/' . self::path($projectId));
    }

    private function clear(int $projectId): void
    {
        @unlink($this->uploadDir . '/' . self::path($projectId));
        $this->projects->setThumbnail($projectId, null, null, $this->now());
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function memberProject(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        return $p;
    }

    /** @return array{thumbnail_url: ?string, source: ?string} */
    private function present(int $projectId): array
    {
        $p = $this->projects->findById($projectId) ?? throw HttpException::notFound();
        return ['thumbnail_url' => self::urlFor($p), 'source' => $p['thumbnail_source']];
    }

    private static function path(int $projectId): string
    {
        return 'projects/' . $projectId . '.jpg';
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }
}
