<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 作品に埋め込んだ widget.js からの受け口（docs/06_widget.md、docs/09_security_privacy.md の5章）。
 * Cookie は使わず、widget_key と Origin の組み合わせ、レビュー用トークンで確かめる
 */
final class WidgetService
{
    public function __construct(
        private WidgetRepository $widget,
        private ReviewRepository $reviews,
        private ProjectRepository $projects,
        private ReviewService $reviewService,
        private RateLimiter $limiter,
        private Config $config,
        private Clock $clock,
        private string $uploadDir,
        private BehaviorService $behavior,
    ) {
    }

    /** CORSで返してよいオリジンか */
    public function corsAllowed(string $origin): bool
    {
        return $origin !== '' && $this->widget->originRegistered($origin);
    }

    /** POST /widget/session @param array<string, mixed> $b @return array<string, mixed> */
    public function session(array $b, string $origin): array
    {
        $project = $this->project($b, $origin);
        $this->widget->markConnected((int)$project['id'], $this->now());
        $s = $this->validSession((int)$project['id'], (string)($b['review_token'] ?? ''), false);
        $review = null;
        if ($s !== null) {
            if ($s['activated_at'] === null) {
                // 使い始めたら、そこから3時間に延ばす（docs/03_database.md の3.11）
                $hours = (int)$this->config->get('limits.review_session_hours', 3);
                $this->widget->activateSession((int)$s['id'], $this->now(), $this->clock->now()->modify("+{$hours} hours")->format('Y-m-d H:i:s.v'));
            }
            $review = [
                'id' => (string)$s['review_id'],
                'project_title' => $project['title'],
                'pin_count' => $this->widget->pinCount((int)$s['review_id']),
                'return_url' => rtrim((string)$this->config->get('app.url', ''), '/') . '/reviews/' . $s['review_id'] . '/edit',
            ];
        }
        return ['tracking' => (int)$project['tracking_enabled'] === 1, 'review' => $review];
    }

    /** POST /widget/events。レビュー中（トークンが有効）なら、その操作をレビューと結びつける @param array<string, mixed> $b */
    public function events(array $b, string $origin): void
    {
        $project = $this->project($b, $origin);
        $s = $this->validSession((int)$project['id'], (string)($b['review_token'] ?? ''), false);
        $this->behavior->record($project, $s === null ? null : (int)$s['review_id'], $b);
    }

    /** POST /widget/pins @param array<string, mixed> $b @return array{id: string} */
    public function createPin(array $b, string $origin): array
    {
        $project = $this->project($b, $origin);
        $s = $this->validSession((int)$project['id'], (string)($b['review_token'] ?? ''), true);
        if ((string)($b['review_id'] ?? '') !== (string)$s['review_id']) {
            throw HttpException::forbidden('レビューが合いません。プラットフォームから開き直してください');
        }
        $reviewId = (int)$s['review_id'];
        $max = (int)$this->config->get('limits.pins_per_review', 30);
        $count = $this->widget->pinCount($reviewId);
        if ($count >= $max) {
            throw HttpException::validation(['comment' => "付箋は1つのレビューに{$max}枚までです"]);
        }
        $comment = trim((string)($b['comment'] ?? ''));
        $commentMax = (int)$this->config->get('limits.pin_comment_max', 500);
        if ($comment === '' || mb_strlen($comment) > $commentMax) {
            throw HttpException::validation(['comment' => "コメントは1〜{$commentMax}字で書いてください"]);
        }
        $pageUrl = self::stripQuery((string)($b['page_url'] ?? ''));
        if ($pageUrl === '') {
            throw HttpException::validation(['page_url' => '画面のURLが正しくありません']);
        }
        [$rx, $ry] = self::pair($b['el_ratio'] ?? null);
        [$px, $py] = self::pair($b['page_xy'] ?? null);
        [$vw, $vh] = self::pair($b['viewport'] ?? null);
        [$sx, $sy] = self::pair($b['scroll_xy'] ?? null);
        $id = $this->widget->createPin([
            'review_id' => $reviewId,
            'page_url' => mb_substr($pageUrl, 0, 1000),
            'page_path' => mb_substr((string)(parse_url($pageUrl, PHP_URL_PATH) ?: '/'), 0, 500),
            'selector' => mb_substr((string)($b['selector'] ?? ''), 0, 1000),
            'el_x_ratio' => self::clamp01($rx),
            'el_y_ratio' => self::clamp01($ry),
            'page_x' => (int)$px,
            'page_y' => (int)$py,
            'viewport_w' => max(0, min(65535, (int)$vw)),
            'viewport_h' => max(0, min(65535, (int)$vh)),
            'scroll_x' => (int)$sx,
            'scroll_y' => (int)$sy,
            'comment' => $comment,
            'sort_order' => $count + 1,
        ]);
        return ['id' => (string)$id];
    }

    /** DELETE /widget/pins/{id} @param array<string, mixed> $b */
    public function deletePin(int $pinId, array $b, string $origin): void
    {
        $this->ownPin($pinId, $b, $origin);
        $this->widget->deletePin($pinId);
        @unlink($this->uploadDir . '/pins/' . $pinId . '.jpg');
    }

    /**
     * POST /widget/pins/{id}/screenshot。中身で JPEG か確かめ、GD で読み直して縮小・保存し直す（メタデータを落とす）
     * @param array<string, mixed> $form @param array<string, mixed>|null $file $_FILES['image']
     */
    public function saveScreenshot(int $pinId, array $form, ?array $file, string $origin): void
    {
        $this->ownPin($pinId, $form, $origin);
        $maxBytes = (int)$this->config->get('limits.screenshot_max_bytes', 1024 * 1024);
        if ($file === null || ($file['error'] ?? 1) !== UPLOAD_ERR_OK || (int)$file['size'] > $maxBytes || !is_file((string)$file['tmp_name'])) {
            throw HttpException::validation(['image' => '画像は1MB以下のJPEGで送ってください']);
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file((string)$file['tmp_name']);
        $src = $mime === 'image/jpeg' ? @imagecreatefromjpeg((string)$file['tmp_name']) : false;
        if ($src === false) {
            throw HttpException::validation(['image' => 'JPEGの画像ではありません']);
        }
        $maxW = (int)$this->config->get('limits.screenshot_max_width', 1280);
        $w = imagesx($src);
        $h = imagesy($src);
        if ($w > $maxW) {
            $resized = imagescale($src, $maxW, (int)round($h * $maxW / $w));
            imagedestroy($src);
            if ($resized === false) {
                throw new \RuntimeException('imagescale failed');
            }
            $src = $resized;
        }
        $dir = $this->uploadDir . '/pins';
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        imagejpeg($src, $dir . '/' . $pinId . '.jpg', 70);
        imagedestroy($src);
        $this->widget->setScreenshot($pinId, 'pins/' . $pinId . '.jpg');
    }

    /**
     * POST /projects/{slug}/review-sessions：下書きを作り（なければ）、作品を開くための一時トークンを出す
     * @param array<string, mixed> $user @return array<string, mixed>
     */
    public function startReviewSession(string $slug, array $user): array
    {
        $draft = $this->reviewService->startDraft($slug, $user, true);
        $reviewId = (int)$draft['id'];
        $this->reviews->markViaWidget($reviewId);
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $token = bin2hex(random_bytes(32));
        $ttl = (int)$this->config->get('limits.review_token_ttl_sec', 900);
        $expires = $this->clock->now()->modify("+{$ttl} seconds");
        $this->widget->createSession($reviewId, (int)$project['id'], (int)$user['id'], hash('sha256', $token), $expires->format('Y-m-d H:i:s.v'));
        $url = (string)$project['deploy_url'];
        $sep = str_contains($url, '?') ? '&' : '?';
        if (str_contains($url, '#')) {
            [$url, $hash] = explode('#', $url, 2);
            $openUrl = $url . $sep . 'fbp_t=' . $token . '#' . $hash;
        } else {
            $openUrl = $url . $sep . 'fbp_t=' . $token;
        }
        return ['review_id' => (string)$reviewId, 'open_url' => $openUrl, 'expires_at' => Time::iso($expires->format('Y-m-d H:i:s.v'))];
    }

    /** オリジンごとの回数制限（docs/08_business_rules.md の5章） */
    public function rateLimit(string $origin): void
    {
        $bucket = 'widget:' . hash('sha256', $origin);
        $this->limiter->check($bucket, (int)$this->config->get('limits.widget_per_minute', 120), 60);
        $this->limiter->hit($bucket);
    }

    /** widget_key と Origin の組み合わせが登録されているときだけ受け付ける @param array<string, mixed> $b @return array<string, mixed> */
    private function project(array $b, string $origin): array
    {
        $project = $this->widget->projectByKey((string)($b['widget_key'] ?? ''));
        if ($project === null || $origin === '' || !$this->widget->originAllowed((int)$project['id'], $origin)) {
            throw HttpException::forbidden('この作品からは送れません。作品の設定で、許可するURLを確かめてください');
        }
        return $project;
    }

    /** 期限内で、その作品の、下書きのレビューのトークン @return array<string, mixed>|null */
    private function validSession(int $projectId, string $token, bool $required): ?array
    {
        $s = $token === '' ? null : $this->widget->sessionByHash(hash('sha256', $token));
        $ok = $s !== null && (int)$s['project_id'] === $projectId && $this->now() < $s['expires_at'];
        if ($ok) {
            $review = $this->reviews->findById((int)$s['review_id']);
            $ok = $review !== null && $review['status'] === 'draft';
        }
        if (!$ok) {
            if ($required) {
                throw HttpException::forbidden('レビューの期限が切れました。プラットフォームから開き直してください');
            }
            return null;
        }
        return $s;
    }

    /** 自分のトークンのレビューの付箋か @param array<string, mixed> $b */
    private function ownPin(int $pinId, array $b, string $origin): void
    {
        $project = $this->project($b, $origin);
        $s = $this->validSession((int)$project['id'], (string)($b['review_token'] ?? ''), true);
        $pin = $this->widget->findPin($pinId);
        if ($pin === null || (int)$pin['review_id'] !== (int)$s['review_id']) {
            throw HttpException::notFound();
        }
    }

    /** トークンや検索語が入らないよう、クエリとハッシュを落とす（docs/06_widget.md の5.2） */
    public static function stripQuery(string $url): string
    {
        $u = parse_url($url);
        if (!$u || empty($u['host']) || !in_array($u['scheme'] ?? '', ['http', 'https'], true)) {
            return '';
        }
        return $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '') . ($u['path'] ?? '/');
    }

    /** @return array{0: float, 1: float} */
    private static function pair(mixed $v): array
    {
        if (!is_array($v) || count($v) !== 2) {
            return [0.0, 0.0];
        }
        return [is_numeric($v[0]) ? (float)$v[0] : 0.0, is_numeric($v[1]) ? (float)$v[1] : 0.0];
    }

    private static function clamp01(float $v): float
    {
        return max(0.0, min(1.0, $v));
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }
}
