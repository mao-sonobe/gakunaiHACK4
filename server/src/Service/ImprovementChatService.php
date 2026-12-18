<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ImprovementChatRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\SettingsRepository;

/**
 * 付箋ごとにAIと直すときの会話の記録（docs/07_ai.mdの9.8）。付箋は、S-08で画面ごとにまとめた声。
 * AIがMCPのsave_improvement_chatで送ったまま残す。書けるのも読めるのも、話した作者だけ。
 * 中身は作者とAIの言葉で、レビューの本文は入れない（レビューはAIがget_reviewsで読む。ReviewPresenterを通る）
 */
final class ImprovementChatService
{
    private const ROLES = ['user', 'assistant'];

    public function __construct(
        private ImprovementChatRepository $chats,
        private ProjectRepository $projects,
        private SettingsRepository $settings,
    ) {
    }

    /**
     * MCPのsave_improvement_chatから
     * @param array<string, mixed> $user @param array<string, mixed> $a @return array<string, mixed>
     */
    public function save(array $user, array $a): array
    {
        $slug = trim((string)($a['project'] ?? ''));
        if ($slug === '') {
            throw new \InvalidArgumentException('project（作品のslug）を指定してください');
        }
        $path = $this->pagePath($a['page_path'] ?? '');
        $messages = $this->messages($a['messages'] ?? null);
        $project = $this->memberProject($slug, $user, 'その作品は見つからないか、あなたがメンバーの作品ではありません。list_my_projectsで確かめてください');
        $chatId = is_numeric($a['chat_id'] ?? null) ? (int)$a['chat_id'] : 0;
        $max = (int)$this->settings->get('mcp.chat_messages_max', 300);

        $id = $this->chats->transaction(function () use ($chatId, $path, $project, $user, $messages, $max): int {
            if ($chatId > 0) {
                $chat = $this->chats->findForUpdate($chatId);
                if ($chat === null || (int)$chat['user_id'] !== (int)$user['id'] || (int)$chat['project_id'] !== (int)$project['id']
                    || (string)$chat['page_path'] !== $path) {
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
            $id = $this->chats->create((int)$project['id'], $path, (int)$user['id'], isset($user['grant_id']) ? (int)$user['grant_id'] : null);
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
        $project = $this->memberProject($slug, $user);
        $chats = $this->chats->listForProject((int)$project['id'], (int)$user['id']);
        $messages = $this->chats->messagesFor(array_map(static fn ($c) => (int)$c['id'], $chats));
        return array_map(static fn ($c) => [
            'id' => (string)$c['id'],
            'page_path' => (string)$c['page_path'],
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

    /** 付箋の画面のパス。画面を選ばずに書かれた声の付箋は空 */
    private function pagePath(mixed $raw): string
    {
        $path = is_string($raw) ? trim($raw) : '';
        if (mb_strlen($path) > 500 || ($path !== '' && !str_starts_with($path, '/'))) {
            throw new \InvalidArgumentException('page_pathは、付箋の画面のパス（/から始まる）にしてください。画面を選ばずに書かれた声なら空にします');
        }
        return $path;
    }

    /** 自分がメンバーの作品だけ。ほかは存在も見せない @param array<string, mixed> $user @return array<string, mixed> */
    private function memberProject(string $slug, array $user, string $message = '見つかりません'): array
    {
        $project = $this->projects->findBySlug($slug);
        if ($project === null || $this->projects->memberRole((int)$project['id'], (int)$user['id']) === null) {
            throw new HttpException(404, 'not_found', $message);
        }
        return $project;
    }
}
