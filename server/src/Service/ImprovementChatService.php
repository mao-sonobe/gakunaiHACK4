<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ImprovementChatRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;

/**
 * 付箋ごとにAIと直すときの会話の記録（docs/07_ai.mdの9.8）。付箋1枚ごと、付箋のない前のレビューは1件ごとに残す。
 * AIがMCPのsave_improvement_chatで送ったまま残す。書けるのは、その付箋を読める作者だけ。読めるのは話した作者だけ。
 * 中身は作者とAIの言葉で、レビューの本文は入れない（レビューはAIがget_reviewsで読む。ReviewPresenterを通る）
 */
final class ImprovementChatService
{
    private const ROLES = ['user', 'assistant'];

    public function __construct(
        private ImprovementChatRepository $chats,
        private ReviewRepository $reviews,
        private ProjectRepository $projects,
        private UnlockService $unlock,
        private SettingsRepository $settings,
    ) {
    }

    /**
     * MCPのsave_improvement_chatから
     * @param array<string, mixed> $user @param array<string, mixed> $a @return array<string, mixed>
     */
    public function save(array $user, array $a): array
    {
        $pinId = is_numeric($a['pin_id'] ?? null) ? (int)$a['pin_id'] : 0;
        $reviewId = is_numeric($a['review_id'] ?? null) ? (int)$a['review_id'] : 0;
        if (($pinId > 0) === ($reviewId > 0)) {
            throw new \InvalidArgumentException('pin_id（付箋のID）か、付箋のないレビューならreview_id（レビューのID）の、どちらか1つを指定してください');
        }
        $messages = $this->messages($a['messages'] ?? null);
        $project = $this->readableTarget($pinId, $reviewId, $user, 'その付箋（レビュー）は見つからないか、あなたが読めるものではありません。get_reviewsでIDを確かめてください');
        $chatId = is_numeric($a['chat_id'] ?? null) ? (int)$a['chat_id'] : 0;
        $max = (int)$this->settings->get('mcp.chat_messages_max', 300);

        $id = $this->chats->transaction(function () use ($chatId, $pinId, $reviewId, $project, $user, $messages, $max): int {
            if ($chatId > 0) {
                $chat = $this->chats->findForUpdate($chatId);
                if ($chat === null || (int)$chat['user_id'] !== (int)$user['id']
                    || (int)($chat['pin_id'] ?? 0) !== $pinId || (int)($chat['review_id'] ?? 0) !== $reviewId) {
                    throw new HttpException(404, 'not_found', 'その会話（chat_id）は見つかりません。chat_idを空にすると、新しい会話として記録します');
                }
                if ((int)$chat['message_count'] + count($messages) > $max) {
                    throw new HttpException(422, 'too_long', "1つの会話に記録できるのは{$max}件までです。chat_idを空にして、新しい会話として記録してください");
                }
                $this->chats->append($chatId, $messages);
                return $chatId;
            }
            if (count($messages) > $max) {
                throw new HttpException(422, 'too_long', "1つの会話に記録できるのは{$max}件までです");
            }
            $id = $this->chats->create((int)$project['id'], $pinId > 0 ? $pinId : null, $reviewId > 0 ? $reviewId : null,
                (int)$user['id'], isset($user['grant_id']) ? (int)$user['grant_id'] : null);
            $this->chats->append($id, $messages);
            return $id;
        });
        return [
            'chat_id' => (string)$id,
            'message' => 'やり取りを記録しました。続きを記録するときは、このchat_idを入れてください。記録は作者だけが、作品ダッシュボードの付箋の中で読めます',
        ];
    }

    /** GET /projects/{slug}/improvement-chats：自分が話した会話だけ @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function listForProject(string $slug, array $user): array
    {
        $project = $this->projects->findBySlug($slug);
        if ($project === null || $this->projects->memberRole((int)$project['id'], (int)$user['id']) === null) {
            throw new HttpException(404, 'not_found', '見つかりません');
        }
        $chats = $this->chats->listForProject((int)$project['id'], (int)$user['id']);
        $messages = $this->chats->messagesFor(array_map(static fn ($c) => (int)$c['id'], $chats));
        return array_map(static fn ($c) => [
            'id' => (string)$c['id'],
            'pin_id' => $c['pin_id'] === null ? null : (string)$c['pin_id'],
            'review_id' => $c['review_id'] === null ? null : (string)$c['review_id'],
            'client_name' => $c['client_name'],
            'created_at' => Time::iso((string)$c['created_at']),
            'updated_at' => Time::iso((string)$c['updated_at']),
            'messages' => array_map(static fn ($m) => [
                'role' => $m['role'],
                'text' => (string)$m['body'],
                'created_at' => Time::iso((string)$m['created_at']),
            ], $messages[(int)$c['id']] ?? []),
        ], $chats);
    }

    /** DELETE /improvement-chats/{id}：自分が話した会話だけ @param array<string, mixed> $user */
    public function delete(int $chatId, array $user): void
    {
        $chat = $this->chats->find($chatId);
        if ($chat === null || (int)$chat['user_id'] !== (int)$user['id']) {
            throw HttpException::notFound();
        }
        $this->chats->delete($chatId);
    }

    /** 送られた発言を確かめる @return list<array{role: string, text: string}> */
    private function messages(mixed $raw): array
    {
        if (!is_array($raw) || $raw === []) {
            throw new \InvalidArgumentException('messagesに、記録するやり取り（roleとtext）を1件以上入れてください');
        }
        $turnMax = (int)$this->settings->get('mcp.chat_turn_messages_max', 10);
        $textMax = (int)$this->settings->get('mcp.chat_message_max', 20000);
        if (count($raw) > $turnMax) {
            throw new \InvalidArgumentException("1回に記録できるのは{$turnMax}件までです。分けて記録してください");
        }
        $out = [];
        foreach (array_values($raw) as $i => $m) {
            $role = is_array($m) ? (string)($m['role'] ?? '') : '';
            $text = is_array($m) && is_string($m['text'] ?? null) ? trim($m['text']) : '';
            if (!in_array($role, self::ROLES, true)) {
                throw new \InvalidArgumentException("messages[{$i}].roleは、作者の発言ならuser、あなたの答えならassistantにしてください");
            }
            if ($text === '' || mb_strlen($text) > $textMax) {
                throw new \InvalidArgumentException("messages[{$i}].textは1〜{$textMax}字にしてください");
            }
            $out[] = ['role' => $role, 'text' => $text];
        }
        return $out;
    }

    /**
     * 作者が読める（解放済みの）レビューか、その付箋だけ。読めないものは存在も見せない（UnlockService::canRead()）
     * @param array<string, mixed> $user @return array<string, mixed> 作品
     */
    private function readableTarget(int $pinId, int $reviewId, array $user, string $message): array
    {
        if ($pinId > 0) {
            $pin = $this->reviews->findPinWithReview($pinId);
            $reviewId = $pin === null ? 0 : (int)$pin['review_id'];
        }
        $review = $reviewId > 0 ? $this->reviews->findById($reviewId) : null;
        $project = $review === null ? null : $this->projects->findById((int)$review['project_id']);
        if ($review === null || $project === null
            || $this->projects->memberRole((int)$project['id'], (int)$user['id']) === null
            || !$this->unlock->canRead($review, $this->unlock->state((int)$project['id']))) {
            throw new HttpException(404, 'not_found', $message);
        }
        return $project;
    }
}
