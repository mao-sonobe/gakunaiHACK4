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
 * 作品に埋め込んだwidget.jsからの受け口（docs/06_widget.md、docs/09_security_privacy.mdの5章）。
 * Cookieは使わず、widget_keyとOriginの組み合わせ、レビュー用トークンで確かめる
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
                // 使い始めたら、そこから3時間に延ばす（docs/03_database.mdの3.11）
                $hours = $this->config->int('limits.review_session_hours');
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
        return $this->storePin((int)$s['review_id'], $b);
    }

    /**
     * POST /reviews/{id}/pins：作品を枠の中に出して、上から貼った付箋（docs/06_widget.mdの1.1）。
     * 中の画面は読めないので、場所は枠の中の位置だけ。画面はレビュアーが書いたパス（page_path）を、
     * 登録してある作品のホストにつなぐ。書かれていなければ、登録してある作品のURLにする
     * @param array<string, mixed> $user @param array<string, mixed> $b @return array{id: string}
     */
    public function createOverlayPin(int $reviewId, array $user, array $b): array
    {
        $project = $this->projects->findById((int)$this->ownDraft($reviewId, $user)['project_id']) ?? throw HttpException::notFound();
        $out = $this->storePin($reviewId, [
            'page_url' => self::overlayPageUrl((string)$project['deploy_url'], $b['page_path'] ?? null),
            'page_xy' => $b['page_xy'] ?? null,
            'viewport' => $b['viewport'] ?? null,
            'comment' => $b['comment'] ?? '',
        ]);
        $this->reviews->markViaWidget($reviewId);
        return $out;
    }

    /** DELETE /reviews/{id}/pins/{pinId} @param array<string, mixed> $user */
    /** PATCH /reviews/{id}/pins/{pinId}：送る前の付箋の文を直す。場所と写真はそのまま @param array<string, mixed> $user @param array<string, mixed> $b */
    public function updateOwnPin(int $reviewId, int $pinId, array $user, array $b): void
    {
        $this->ownDraftPin($reviewId, $pinId, $user);
        $this->widget->updatePinComment($pinId, $this->pinComment($b));
    }

    public function deleteOwnPin(int $reviewId, int $pinId, array $user): void
    {
        $this->ownDraftPin($reviewId, $pinId, $user);
        $this->removePin($pinId);
    }

    /** PUT /reviews/{id}/pins/order：付箋を並べ替える。いまある付箋と過不足があれば受け付けない @param array<string, mixed> $user @param array<string, mixed> $b */
    public function reorderPins(int $reviewId, array $user, array $b): void
    {
        $this->ownDraft($reviewId, $user);
        $ids = array_map('intval', is_array($b['ids'] ?? null) ? array_values(array_filter($b['ids'], 'is_scalar')) : []);
        $this->reviews->transaction(function () use ($reviewId, $ids): void {
            $this->reviews->lockById($reviewId);
            $current = array_map(static fn ($p) => (int)$p['id'], $this->reviews->pinsFor([$reviewId])[$reviewId] ?? []);
            $sorted = $ids;
            sort($sorted);
            sort($current);
            if ($sorted !== $current) {
                throw new HttpException(409, 'conflict', '付箋が変わっています。画面を開き直してください');
            }
            $this->widget->reorderPins($reviewId, $ids);
        });
    }

    /** POST /reviews/{id}/pins/{pinId}/screenshot @param array<string, mixed> $user @param array<string, mixed>|null $file $_FILES['image'] */
    public function saveOwnScreenshot(int $reviewId, int $pinId, array $user, ?array $file): void
    {
        $this->ownDraftPin($reviewId, $pinId, $user);
        $this->storeScreenshot($pinId, $file);
    }

    /** @param array<string, mixed> $b @return array{id: string} */
    private function storePin(int $reviewId, array $b): array
    {
        $max = $this->config->int('limits.pins_per_review');
        $comment = $this->pinComment($b);
        $pageUrl = self::stripQuery((string)($b['page_url'] ?? ''));
        if ($pageUrl === '') {
            throw HttpException::validation(['page_url' => '画面のURLが正しくありません']);
        }
        [$rx, $ry] = self::pair($b['el_ratio'] ?? null);
        [$px, $py] = self::pair($b['page_xy'] ?? null);
        [$vw, $vh] = self::pair($b['viewport'] ?? null);
        [$sx, $sy] = self::pair($b['scroll_xy'] ?? null);
        $pin = [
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
        ];
        // レビューの行を押さえてから数えるので、同時に送られても上限を超えず、順番も重ならない
        $id = $this->reviews->transaction(function () use ($pin, $reviewId, $max): int {
            $this->reviews->lockById($reviewId);
            if ($this->widget->pinCount($reviewId) >= $max) {
                throw HttpException::validation(['comment' => "付箋は1つのレビューに{$max}枚までです"]);
            }
            return $this->widget->createPin($pin + ['sort_order' => $this->widget->lastSortOrder($reviewId) + 1]);
        });
        return ['id' => (string)$id];
    }

    /** DELETE /widget/pins/{id} @param array<string, mixed> $b */
    public function deletePin(int $pinId, array $b, string $origin): void
    {
        $this->ownPin($pinId, $b, $origin);
        $this->removePin($pinId);
    }

    /** 付箋の文。前後の空白を落とし、長さを確かめる @param array<string, mixed> $b */
    private function pinComment(array $b): string
    {
        $comment = trim(is_scalar($b['comment'] ?? null) ? (string)$b['comment'] : '');
        $commentMax = $this->config->int('limits.pin_comment_max');
        if ($comment === '' || mb_strlen($comment) > $commentMax) {
            throw HttpException::validation(['comment' => "コメントは1〜{$commentMax}字で書いてください"]);
        }
        return $comment;
    }

    private function removePin(int $pinId): void
    {
        $this->widget->deletePin($pinId);
        @unlink($this->uploadDir . '/pins/' . $pinId . '.jpg');
    }

    /**
     * POST /widget/pins/{id}/screenshot。中身でJPEGか確かめ、GDで読み直して縮小・保存し直す（メタデータを落とす）
     * @param array<string, mixed> $form @param array<string, mixed>|null $file $_FILES['image']
     */
    public function saveScreenshot(int $pinId, array $form, ?array $file, string $origin): void
    {
        $this->ownPin($pinId, $form, $origin);
        $this->storeScreenshot($pinId, $file);
    }

    /** @param array<string, mixed>|null $file */
    private function storeScreenshot(int $pinId, ?array $file): void
    {
        $maxBytes = $this->config->int('limits.screenshot_max_bytes');
        if ($file === null || ($file['error'] ?? 1) !== UPLOAD_ERR_OK || (int)$file['size'] > $maxBytes || !is_file((string)$file['tmp_name'])) {
            throw HttpException::validation(['image' => '画像は1MB以下のJPEGで送ってください']);
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file((string)$file['tmp_name']);
        // 縦横だけが巨大な画像は、開くだけでメモリを使い切るので、開く前に大きさを見る
        $size = @getimagesize((string)$file['tmp_name']);
        if ($size !== false && $size[0] * $size[1] > $this->config->int('limits.screenshot_max_pixels')) {
            throw HttpException::validation(['image' => '画像の縦横が大きすぎます']);
        }
        $src = $mime === 'image/jpeg' ? @imagecreatefromjpeg((string)$file['tmp_name']) : false;
        if ($src === false) {
            throw HttpException::validation(['image' => 'JPEGの画像ではありません']);
        }
        $maxW = $this->config->int('limits.screenshot_max_width');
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
        $ttl = $this->config->int('limits.review_token_ttl_sec');
        $expires = $this->clock->now()->modify("+{$ttl} seconds");
        $this->widget->createSession($reviewId, (int)$project['id'], (int)$user['id'], hash('sha256', $token), $expires->format('Y-m-d H:i:s.v'));
        $url = (string)$project['deploy_url'];
        // 区切りは#より前だけで決める（#/home?tab=1のように、ハッシュの中に?がある作品もある）
        [$base, $hash] = explode('#', $url, 2) + [1 => null];
        $openUrl = $base . (str_contains($base, '?') ? '&' : '?') . 'fbp_t=' . $token . ($hash === null ? '' : '#' . $hash);
        return ['review_id' => (string)$reviewId, 'open_url' => $openUrl, 'expires_at' => Time::iso($expires->format('Y-m-d H:i:s.v'))];
    }

    /** オリジンごとの回数制限（docs/08_business_rules.mdの5章） */
    public function rateLimit(string $origin): void
    {
        $this->limiter->consume('widget:' . hash('sha256', $origin), $this->config->int('limits.widget_per_minute'), 60);
    }

    /** widget_keyとOriginの組み合わせが登録されているときだけ受け付ける @param array<string, mixed> $b @return array<string, mixed> */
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

    /** 自分の、まだ提出していないレビューか @param array<string, mixed> $user @return array<string, mixed> */
    private function ownDraft(int $reviewId, array $user): array
    {
        $r = $this->reviews->findById($reviewId);
        if ($r === null || (int)$r['reviewer_id'] !== (int)$user['id'] || $r['status'] === 'hidden') {
            throw HttpException::notFound();
        }
        if ($r['status'] !== 'draft') {
            throw new HttpException(409, 'conflict', '提出したレビューの付箋は変えられません');
        }
        return $r;
    }

    /** @param array<string, mixed> $user */
    private function ownDraftPin(int $reviewId, int $pinId, array $user): void
    {
        $this->ownDraft($reviewId, $user);
        $pin = $this->widget->findPin($pinId);
        if ($pin === null || (int)$pin['review_id'] !== $reviewId) {
            throw HttpException::notFound();
        }
    }

    /** トークンや検索語が入らないよう、クエリとハッシュを落とす（docs/06_widget.mdの5.2） */
    /**
     * 枠の中の付箋の画面。パスは「/」で始まるものだけ受け付け、クエリとハッシュは捨てる（docs/06_widget.mdの5.2）。
     * ホストは必ず登録してある作品のものにするので、ほかのサイトのURLは残らない
     */
    private static function overlayPageUrl(string $deployUrl, mixed $path): string
    {
        if ($path === null || (is_string($path) && trim($path) === '')) {
            return $deployUrl;
        }
        $path = is_string($path) ? trim(preg_split('/[?#]/', $path)[0]) : '';
        if ($path === '' || $path[0] !== '/' || str_starts_with($path, '//') || mb_strlen($path) > 500
            || preg_match('/[\s\x00-\x1f\x7f\\\\]/u', $path)) {
            throw HttpException::validation(['page_path' => '画面は「/」で始まるパスで書いてください（例：/recipes）']);
        }
        $base = parse_url(self::stripQuery($deployUrl));
        if (!$base || empty($base['host'])) {
            return $deployUrl;
        }
        return $base['scheme'] . '://' . $base['host'] . (isset($base['port']) ? ':' . $base['port'] : '') . $path;
    }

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
