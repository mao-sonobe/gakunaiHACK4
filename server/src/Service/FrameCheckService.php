<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\External\HeaderFetcher;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;

/**
 * 作品を、プラットフォームの画面の枠に出せるか（GET /projects/{slug}/frame-check、docs/06_widget.mdの1.1）。
 * 出せる作品は同じタブの枠で、出せない作品は小窓でレビューする
 */
final class FrameCheckService
{
    public function __construct(private ProjectRepository $projects, private HeaderFetcher $fetcher, private string $appOrigin)
    {
    }

    /** @param array<string, mixed> $user @return array{frameable: bool|null} trueは出せる、falseは出せない、nullは分からない */
    public function check(string $slug, array $user): array
    {
        unset($user);
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($project['visibility'] !== 'public') {
            throw HttpException::notFound();
        }
        $url = (string)$project['deploy_url'];
        // httpの作品は、httpsの画面の枠に出せない（この画面もhttpで動かす手元の確かめでは、出せるか分からないとして画面に任せる）
        if (!str_starts_with($url, 'https://')) {
            return ['frameable' => str_starts_with($this->appOrigin, 'http://') && str_starts_with($url, 'http://') ? null : false];
        }
        $headers = $this->fetcher->headers($url);
        return ['frameable' => $headers === null ? null : self::allows($headers, $this->appOrigin)];
    }

    /** @param array<string, string> $headers */
    public static function allows(array $headers, string $appOrigin): bool
    {
        $csp = $headers['content-security-policy'] ?? '';
        if (preg_match('/(?:^|;)\s*frame-ancestors\s+([^;]*)/i', $csp, $m)) {
            $sources = preg_split('/\s+/', trim($m[1])) ?: [];
            foreach ($sources as $s) {
                if ($s === '*' || rtrim($s, '/') === $appOrigin || ($s === 'https:' && str_starts_with($appOrigin, 'https://'))) {
                    return true;
                }
            }
            return false;
        }
        // frame-ancestorsがなければ、X-Frame-Optionsを見る（DENY、SAMEORIGINは出せない）
        $xfo = strtolower($headers['x-frame-options'] ?? '');
        return !str_contains($xfo, 'deny') && !str_contains($xfo, 'sameorigin');
    }
}
