<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 付箋の写真をAIが読み取った結果（docs/03_database.mdの3.8.1、docs/07_ai.mdの10章） */
final class PinInsightRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** runningのまま長く止まっているものを、queuedに戻す */
    public function resetStale(string $startedBefore): int
    {
        $st = $this->pdo->prepare("UPDATE pin_insights SET status = 'queued', started_at = NULL
            WHERE status = 'running' AND started_at < ?");
        $st->execute([$startedBefore]);
        return $st->rowCount();
    }

    /**
     * 古い順に1件取り、runningにする。ほかの処理が先に取ったら次を見る
     * @return array<string, mixed>|null 付箋の行（insightの作品のidをproject_idに入れる）
     */
    public function claimNext(string $now): ?array
    {
        for ($i = 0; $i < 5; $i++) {
            $id = $this->pdo->query("SELECT pin_id FROM pin_insights WHERE status = 'queued' ORDER BY created_at, pin_id LIMIT 1")->fetchColumn();
            if ($id === false) {
                return null;
            }
            $st = $this->pdo->prepare("UPDATE pin_insights SET status = 'running', started_at = ? WHERE pin_id = ? AND status = 'queued'");
            $st->execute([$now, $id]);
            if ($st->rowCount() !== 1) {
                continue;
            }
            $pin = $this->pdo->prepare('SELECT p.id, p.comment, p.page_x, p.page_y, p.viewport_w, p.viewport_h, p.screenshot_path, i.project_id
                FROM pin_insights i JOIN review_pins p ON p.id = i.pin_id WHERE i.pin_id = ?');
            $pin->execute([$id]);
            $row = $pin->fetch();
            if ($row === false) {
                // 付箋が消えていた
                $this->fail((int)$id, '付箋がありません', null, 0, 0);
                continue;
            }
            return $row;
        }
        return null;
    }

    /** 同じ作品で読み取った画面の名前。多い順 @return list<string> */
    public function knownScreens(int $projectId, int $limit): array
    {
        $st = $this->pdo->prepare("SELECT screen FROM pin_insights
            WHERE project_id = ? AND status = 'done' AND screen IS NOT NULL
            GROUP BY screen_key, screen ORDER BY COUNT(*) DESC, MIN(created_at) LIMIT " . max(1, $limit));
        $st->execute([$projectId]);
        return array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @param array{screen: string, screen_key: string, element: string, element_key: string, request: string, category: string, confidence: string} $r */
    public function finish(int $pinId, array $r, string $model, int $inputTokens, int $outputTokens): void
    {
        $st = $this->pdo->prepare("UPDATE pin_insights SET status = 'done', screen = ?, screen_key = ?, element = ?, element_key = ?,
                request = ?, category = ?, confidence = ?, model = ?, input_tokens = ?, output_tokens = ?, error = NULL
            WHERE pin_id = ?");
        $st->execute([$r['screen'], $r['screen_key'], $r['element'], $r['element_key'], $r['request'], $r['category'], $r['confidence'],
            $model, $inputTokens, $outputTokens, $pinId]);
    }

    /** 失敗。AIに届いていれば、使ったトークンも残す（月の費用に数えるため） */
    public function fail(int $pinId, string $error, ?string $model, int $inputTokens, int $outputTokens): void
    {
        $st = $this->pdo->prepare("UPDATE pin_insights SET status = 'failed', error = ?, model = ?, input_tokens = ?, output_tokens = ?
            WHERE pin_id = ?");
        $st->execute([mb_substr($error, 0, 255), $model, $inputTokens, $outputTokens, $pinId]);
    }

    /** @return array<string, mixed>|null */
    public function find(int $pinId): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM pin_insights WHERE pin_id = ?');
        $st->execute([$pinId]);
        return $st->fetch() ?: null;
    }
}
