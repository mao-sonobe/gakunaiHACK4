<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Support\Config;

/**
 * プラットフォームの画面の中に表示した作品の上に貼る付箋（docs/06_widget.mdの10章）。
 * widget.jsを入れていない作品でも付箋を貼れるようにする。ログインしたレビューの書き手だけが、自分の下書きに貼る
 */
final class PreviewPinService
{
    public function __construct(
        private ReviewRepository $reviews,
        private WidgetRepository $widget,
        private ProjectRepository $projects,
        private Config $config,
    ) {
    }

    /**
     * POST /reviews/{id}/pins
     * @param array<string, mixed> $user @param array<string, mixed> $b @return array{id: string}
     */
    public function add(int $reviewId, array $user, array $b): array
    {
        $review = $this->draft($reviewId, $user);
        $commentMax = $this->config->int('limits.pin_comment_max');
        $comment = is_string($b['comment'] ?? null) ? trim($b['comment']) : '';
        $errors = [];
        if ($comment === '' || mb_strlen($comment) > $commentMax) {
            $errors['comment'] = "コメントは1〜{$commentMax}字で書いてください";
        }
        $path = self::path($b['page_path'] ?? '/');
        if ($path === null) {
            $errors['page_path'] = '画面は / で始まる形で書いてください（例：/register）';
        }
        $xy = self::pair($b['xy'] ?? null, 0, 100000);
        $viewport = self::pair($b['viewport'] ?? null, 1, 65535);
        if ($xy === null || $viewport === null) {
            $errors['xy'] = '付箋の位置が正しくありません';
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $project = $this->projects->findById((int)$review['project_id']) ?? throw HttpException::notFound();
        $base = self::origin((string)$project['deploy_url']);
        $pin = [
            'review_id' => $reviewId,
            'source' => 'preview',
            'page_url' => mb_substr($base . $path, 0, 1000),
            'page_path' => $path,
            'selector' => '',
            'el_x_ratio' => 0,
            'el_y_ratio' => 0,
            'page_x' => $xy[0],
            'page_y' => $xy[1],
            'viewport_w' => $viewport[0],
            'viewport_h' => $viewport[1],
            'scroll_x' => 0,
            'scroll_y' => 0,
            'comment' => $comment,
        ];
        $max = $this->config->int('limits.pins_per_review');
        // ウィジェットの付箋と同じく、レビューの行を押さえてから数える（同時に送られても上限を超えない）
        $id = $this->reviews->transaction(function () use ($pin, $reviewId, $max): int {
            $this->reviews->lockById($reviewId);
            if ($this->widget->pinCount($reviewId) >= $max) {
                throw HttpException::validation(['comment' => "付箋は1つのレビューに{$max}枚までです"]);
            }
            return $this->widget->createPin($pin + ['sort_order' => $this->widget->lastSortOrder($reviewId) + 1]);
        });
        return ['id' => (string)$id];
    }

    /** DELETE /reviews/{id}/pins/{pinId} @param array<string, mixed> $user */
    public function delete(int $reviewId, int $pinId, array $user): void
    {
        $this->draft($reviewId, $user);
        $pin = $this->widget->findPin($pinId);
        if ($pin === null || (int)$pin['review_id'] !== $reviewId) {
            throw HttpException::notFound();
        }
        $this->widget->deletePin($pinId);
    }

    /** 自分の下書き。提出したあとは付箋を変えない（ウィジェットと同じ） @param array<string, mixed> $user @return array<string, mixed> */
    private function draft(int $reviewId, array $user): array
    {
        $r = $this->reviews->findById($reviewId);
        if ($r === null || (int)$r['reviewer_id'] !== (int)$user['id']) {
            throw HttpException::notFound();
        }
        if ($r['status'] !== 'draft') {
            throw new HttpException(409, 'conflict', '提出したレビューには、付箋を足したり外したりできません');
        }
        return $r;
    }

    /** 作品の中の画面のパス。クエリとハッシュは記録しない（docs/06_widget.mdの5.2） */
    private static function path(mixed $v): ?string
    {
        if (!is_string($v)) {
            return null;
        }
        $v = trim($v);
        $v = $v === '' ? '/' : preg_replace('/[?#].*$/s', '', $v);
        if (!str_starts_with($v, '/') || str_starts_with($v, '//') || mb_strlen($v) > 500 || preg_match('/[\x00-\x1f\x7f\s]/', $v) === 1) {
            return null;
        }
        return $v;
    }

    /** デプロイ先のスキームとホスト（とポート）だけ */
    private static function origin(string $url): string
    {
        $u = parse_url($url) ?: [];
        return ($u['scheme'] ?? 'https') . '://' . ($u['host'] ?? '') . (isset($u['port']) ? ':' . $u['port'] : '');
    }

    /** @return array{0: int, 1: int}|null */
    private static function pair(mixed $v, int $min, int $max): ?array
    {
        if (!is_array($v) || count($v) !== 2 || !array_is_list($v)) {
            return null;
        }
        $out = [];
        foreach ($v as $n) {
            if (!is_int($n) && !(is_float($n) && is_finite($n))) {
                return null;
            }
            $n = (int)round($n);
            if ($n < $min || $n > $max) {
                return null;
            }
            $out[] = $n;
        }
        return [$out[0], $out[1]];
    }
}
