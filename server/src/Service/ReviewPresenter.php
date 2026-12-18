<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ReviewRepository;

/**
 * レビューを画面に返す形にする。本文を返す道はここだけにして、必ずUnlockService::canRead()を通す（CLAUDE.md、docs/09_security_privacy.mdの4章）
 */
final class ReviewPresenter
{

    public function __construct(private ReviewRepository $reviews, private UnlockService $unlock, private BehaviorRepository $behavior)
    {
    }

    /** 作者（作品のメンバー）向け @param array<string, mixed> $project @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function forAuthor(array $project): array
    {
        $projectId = (int)$project['id'];
        $rows = $this->reviews->submittedForProject($projectId);
        $state = $this->unlock->state($projectId);
        $ids = array_map(static fn ($r) => (int)$r['id'], $rows);
        $pins = $this->reviews->pinsFor($ids);
        $helpful = $this->reviews->helpfulFor($ids, $projectId);
        $behavior = $this->behavior->forReviews($ids);
        $data = [];
        $locked = 0;
        foreach ($rows as $r) {
            $id = (int)$r['id'];
            if (!$this->unlock->canRead($r, $state)) {
                $locked++;
                $data[] = [
                    'id' => (string)$id,
                    'locked' => true,
                    'submitted_at' => Time::iso($r['submitted_at']),
                    // 本文も付箋のコメントも1字も返さない。画面はこの長さの目安でモザイクを描く
                    'size' => self::size($r, $pins[$id] ?? []),
                    'pin_count' => count($pins[$id] ?? []),
                ];
                continue;
            }
            $data[] = [
                'id' => (string)$id,
                'locked' => false,
                'reviewer' => self::reviewer($r),
                'submitted_at' => Time::iso($r['submitted_at']),
                'one_fix' => $r['one_fix'],
                'stuck_point' => $r['stuck_point'],
                'good_point' => $r['good_point'],
                'free_text' => $r['free_text'],
                'category' => $r['category'],
                'device_type' => $r['device_type'],
                'pins' => array_map(static fn ($p) => [
                    'id' => (string)$p['id'],
                    'page_path' => $p['page_path'],
                    'comment' => $p['comment'],
                    'screenshot_url' => $p['screenshot_path'] === null ? null : '/api/files/pins/' . $p['id'] . '.jpg',
                    'page_x' => (int)$p['page_x'],
                    'page_y' => (int)$p['page_y'],
                    'viewport_w' => (int)$p['viewport_w'],
                    'viewport_h' => (int)$p['viewport_h'],
                    'scroll_x' => (int)$p['scroll_x'],
                    'scroll_y' => (int)$p['scroll_y'],
                    'fixed' => ($p['fixed_at'] ?? null) !== null,
                    // AIが付箋の写真から読み取ったもの（docs/07_ai.mdの10.4）。解放したレビューの付箋にだけ入れる
                    'insight' => self::insight($p),
                ], $pins[$id] ?? []),
                'helpful' => isset($helpful[$id]),
                'author_status' => $r['author_status'],
                'behavior' => $behavior[$id] ?? null,
            ];
        }
        $credits = $this->unlock->availableCredits($state);
        return ['data' => $data, 'meta' => ['unlock' => [
            'mode' => $state['mode'],
            'locked_count' => $locked,
            'available_credits' => $credits,
            'next_action' => self::nextAction($state['mode'], $locked),
        ]]];
    }

    /**
     * AI改善提案のプロンプトに入れるレビュー（docs/07_ai.mdの3.1）。作者が読める（解放済みの）ものだけを、新しい順に返す。
     * まだ読めないレビューは中身を入れず、件数だけ返す。プロンプトを作る処理は、必ずここからレビューを受け取る
     * @param array<string, mixed> $project
     * @return array{reviews: list<array<string, mixed>>, locked_count: int}
     */
    public function forPrompt(array $project): array
    {
        $projectId = (int)$project['id'];
        $rows = $this->reviews->submittedForProject($projectId);
        $state = $this->unlock->state($projectId);
        $readable = array_values(array_filter($rows, fn ($r) => $this->unlock->canRead($r, $state)));
        usort($readable, static fn ($a, $b) => strcmp((string)$b['submitted_at'], (string)$a['submitted_at']) ?: (int)$b['id'] <=> (int)$a['id']);
        $pins = $this->reviews->pinsFor(array_map(static fn ($r) => (int)$r['id'], $readable));
        $reviews = array_map(static fn ($r) => [
            'id' => (string)$r['id'],
            'device' => (string)($r['device_type'] ?? 'unknown'),
            'status' => (string)$r['author_status'],
            'one_fix' => $r['one_fix'],
            'stuck_point' => $r['stuck_point'],
            'good_point' => $r['good_point'],
            'free_text' => $r['free_text'],
            // レビュアーの名前は入れない（docs/07_ai.mdの3.1）
            'pins' => array_map(static fn ($p) => [
                'path' => $p['page_path'],
                'selector' => $p['selector'] === '' ? null : $p['selector'],
                'comment' => $p['comment'],
            ], $pins[(int)$r['id']] ?? []),
        ], $readable);
        return ['reviews' => $reviews, 'locked_count' => count($rows) - count($readable)];
    }

    /**
     * 作品のメンバー以外の人向け（ログインしていない人も含む）：作品ページの「みんなのレビュー」（docs/08_business_rules.mdの1.6）。
     * 作者がすでに読めるレビューと、呼んだ人が自分で書いたレビューだけ。まだ読めないものは数だけを返す。
     * 匿名のレビューは名前を出さない。行動ログ、作者の対応状況、役に立ったは出さない
     * @param array<string, mixed> $project @param array<string, mixed>|null $viewer
     * @return array{data: list<array<string, mixed>>, meta: array<string, mixed>}
     */
    public function forCommunity(array $project, ?array $viewer): array
    {
        $all = $this->reviews->submittedForProject((int)$project['id']);
        $state = $this->unlock->state((int)$project['id']);
        $viewerId = $viewer === null ? null : (int)$viewer['id'];
        $rows = array_values(array_filter($all, fn ($r) => $this->unlock->canReadInComments($r, $state, $viewerId, false)));
        $ids = array_map(static fn ($r) => (int)$r['id'], $rows);
        $pins = $this->reviews->pinsFor($ids);
        $data = [];
        // 新しいものを上に出す（コメント欄と同じ）
        foreach (array_reverse($rows) as $r) {
            $id = (int)$r['id'];
            $data[] = [
                'id' => (string)$id,
                'reviewer' => self::reviewer($r),
                'mine' => (int)$r['reviewer_id'] === $viewerId,
                'submitted_at' => Time::iso($r['submitted_at']),
                'device_type' => $r['device_type'],
                'one_fix' => $r['one_fix'],
                'stuck_point' => $r['stuck_point'],
                'good_point' => $r['good_point'],
                'free_text' => $r['free_text'],
                'pins' => array_map(static fn ($p) => self::pin($p), $pins[$id] ?? []),
            ];
        }
        return ['data' => $data, 'meta' => ['count' => count($all), 'locked_count' => count($all) - count($rows)]];
    }

    /** @param array<string, mixed> $p @return array<string, mixed> */
    private static function pin(array $p): array
    {
        return [
            'id' => (string)$p['id'],
            'page_path' => $p['page_path'],
            'comment' => $p['comment'],
            'screenshot_url' => $p['screenshot_path'] === null ? null : '/api/files/pins/' . $p['id'] . '.jpg',
            'page_x' => (int)$p['page_x'],
            'page_y' => (int)$p['page_y'],
            'viewport_w' => (int)$p['viewport_w'],
            'viewport_h' => (int)$p['viewport_h'],
            'scroll_x' => (int)$p['scroll_x'],
            'scroll_y' => (int)$p['scroll_y'],
        ];
    }

    /**
     * 運営向け：通報の確認のため、解放の状態によらず本文と、匿名でも書いた人を返す（FR-RV-12「運営には見える」）。
     * 運営以外が呼んだら止める
     * @param array<string, mixed> $r @param array<string, mixed> $viewer @return array<string, mixed>
     */
    public function forAdmin(array $r, array $viewer): array
    {
        if (($viewer['role'] ?? '') !== 'admin') {
            throw new \Fbp\Http\HttpException(403, 'forbidden', 'この操作をする権限がありません');
        }
        return [
            'id' => (string)$r['id'],
            'status' => $r['status'],
            'reviewer' => ['id' => (string)$r['reviewer_id'], 'display_name' => $this->reviews->reviewerName((int)$r['reviewer_id'])],
            'is_anonymous' => (bool)$r['is_anonymous'],
            'submitted_at' => Time::iso($r['submitted_at']),
            'one_fix' => $r['one_fix'],
            'stuck_point' => $r['stuck_point'],
            'good_point' => $r['good_point'],
            'free_text' => $r['free_text'],
            'pins' => array_map(static fn ($p) => ['id' => (string)$p['id'], 'page_path' => $p['page_path'], 'comment' => $p['comment']],
                $this->reviews->pinsFor([(int)$r['id']])[(int)$r['id']] ?? []),
        ];
    }

    /** 書いた本人向け（下書きの編集画面など） @param array<string, mixed> $r @return array<string, mixed> */
    public function forWriter(array $r): array
    {
        return [
            'id' => (string)$r['id'],
            'project_id' => (string)$r['project_id'],
            'project' => $this->reviews->projectBrief((int)$r['project_id']),
            'status' => $r['status'],
            'stuck_point' => (string)$r['stuck_point'],
            'good_point' => (string)$r['good_point'],
            'one_fix' => (string)$r['one_fix'],
            'free_text' => (string)$r['free_text'],
            'device_type' => $r['device_type'],
            'browser' => $r['browser'],
            'is_anonymous' => (bool)$r['is_anonymous'],
            'via_widget' => (bool)$r['via_widget'],
            'submitted_at' => Time::iso($r['submitted_at']),
            'editable_until' => Time::iso($r['editable_until']),
            'pins' => array_map(static fn ($p) => [
                'id' => (string)$p['id'],
                'page_path' => $p['page_path'],
                'comment' => $p['comment'],
                'screenshot_url' => $p['screenshot_path'] === null ? null : '/api/files/pins/' . $p['id'] . '.jpg',
                'page_x' => (int)$p['page_x'],
                'page_y' => (int)$p['page_y'],
                'viewport_w' => (int)$p['viewport_w'],
                'viewport_h' => (int)$p['viewport_h'],
                'scroll_x' => (int)$p['scroll_x'],
                'scroll_y' => (int)$p['scroll_y'],
            ], $this->reviews->pinsFor([(int)$r['id']])[(int)$r['id']] ?? []),
        ];
    }

    /** @param array<string, mixed> $r @return array{id: string|null, display_name: string, affiliation?: string} */
    private static function reviewer(array $r): array
    {
        if ((int)$r['is_anonymous'] === 1) {
            return ['id' => null, 'display_name' => '匿名'];
        }
        if ($r['reviewer_deleted_at'] !== null) {
            return ['id' => null, 'display_name' => '退会したユーザー'];
        }
        $out = ['id' => (string)$r['reviewer_id'], 'display_name' => $r['reviewer_name']];
        // 学内かOB・OGかで、アイコンの縁取りを変える（匿名と退会した人には出さない）
        if (isset($r['reviewer_affiliation'])) {
            $out['affiliation'] = (string)$r['reviewer_affiliation'];
        }
        return $out;
    }

    /** 未解放のレビューの長さの目安。モザイクの行数に使う。中身が分からないよう、3段階だけにする @param array<string, mixed> $r @param list<array<string, mixed>> $pins */
    private static function size(array $r, array $pins = []): string
    {
        $n = 0;
        foreach (['one_fix', 'stuck_point', 'good_point', 'free_text'] as $k) {
            $n += mb_strlen(trim((string)($r[$k] ?? '')));
        }
        // 付箋だけのレビューは、付箋のコメントの長さで決める
        foreach ($pins as $p) {
            $n += mb_strlen(trim((string)($p['comment'] ?? '')));
        }
        return $n < 80 ? 'short' : ($n < 240 ? 'medium' : 'long');
    }

    private static function nextAction(string $mode, int $locked): ?string
    {
        if ($locked === 0) {
            return null;
        }
        return $mode === UnlockService::ONE
            ? 'まだレビューしていない作品に1件書くと、古い順にもう1件読めます。'
            : 'チームのだれかが、ほかの作品にレビューを1件書くと、届いたレビューがすべて読めます。';
    }

    /** @param array<string, mixed> $p @return array<string, string|null>|null */
    private static function insight(array $p): ?array
    {
        if (($p['insight_status'] ?? null) !== 'done') {
            return null;
        }
        return [
            'screen' => $p['insight_screen'],
            'screen_key' => $p['insight_screen_key'],
            'element' => $p['insight_element'],
            'element_key' => $p['insight_element_key'],
            'request' => $p['insight_request'],
            'category' => $p['insight_category'],
            'confidence' => $p['insight_confidence'],
        ];
    }
}
