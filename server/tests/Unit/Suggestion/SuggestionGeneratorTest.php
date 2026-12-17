<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Suggestion;

use Fbp\External\ClaudeClient;
use Fbp\Service\Suggestion\BuiltPrompt;
use Fbp\Service\Suggestion\OutputValidator;
use Fbp\Service\Suggestion\SuggestionFailedException;
use Fbp\Service\Suggestion\SuggestionGenerator;
use Fbp\Tests\Unit\External\FakeTransport;
use PHPUnit\Framework\TestCase;

final class SuggestionGeneratorTest extends TestCase
{
    private function prompt(): BuiltPrompt
    {
        return new BuiltPrompt('system', 'user', ['88'], ['src/pages/Register.tsx'], true, []);
    }

    private function generator(FakeTransport $transport): SuggestionGenerator
    {
        return new SuggestionGenerator(new ClaudeClient($transport, 'test-key', 16000, 180, true), new OutputValidator());
    }

    private function validOutput(): string
    {
        return json_encode(['items' => [[
            'title' => '登録後に完了メッセージを出す',
            'rationale' => '登録できたのか分からなかったという声があります',
            'evidence_review_ids' => ['88'],
            'consistency' => 'consistent',
            'related_files' => ['src/pages/Register.tsx'],
            'steps' => ['登録ボタンを押したあとの処理を読む'],
            'prompt' => 'まず、今のコードで登録後に何が起きているかを説明してください',
            'effort' => 'S',
        ]]], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    public function test1回目で通ればそのまま返す(): void
    {
        $transport = new FakeTransport([FakeTransport::ok($this->validOutput(), 1000, 200)]);
        $result = $this->generator($transport)->generate('claude-sonnet-5-5', $this->prompt());

        self::assertSame(1, $result->attempts);
        self::assertSame(1, $result->items[0]['rank']);
        self::assertSame('claude-sonnet-5-5', $result->model);
        self::assertSame(1000, $result->inputTokens);
        self::assertCount(1, $transport->requests);
    }

    public function testコードの囲みは外して検証する(): void
    {
        $transport = new FakeTransport([FakeTransport::ok("```json\n" . $this->validOutput() . "\n```")]);
        $result = $this->generator($transport)->generate('claude-sonnet-5-5', $this->prompt());
        self::assertSame(1, $result->attempts);
    }

    public function test通らなければエラーを付けて1回だけ直してもらう(): void
    {
        $transport = new FakeTransport([
            FakeTransport::ok('提案は次のとおりです', 1000, 100),
            FakeTransport::ok($this->validOutput(), 1100, 200),
        ]);
        $result = $this->generator($transport)->generate('claude-sonnet-5-5', $this->prompt());

        self::assertSame(2, $result->attempts);
        self::assertSame(2100, $result->inputTokens, '2回分の費用を記録する');
        self::assertSame(300, $result->outputTokens);

        $messages = $transport->requests[1]['body']['messages'];
        self::assertSame(['user', 'assistant', 'user'], array_column($messages, 'role'));
        self::assertSame('thinking', $messages[1]['content'][0]['type'], 'AIの返事は手を加えずに戻す');
        self::assertStringContainsString('JSONとして読めません', $messages[2]['content']);
    }

    public function test直してもらってもだめなら失敗にする(): void
    {
        $transport = new FakeTransport([
            FakeTransport::ok('提案は次のとおりです'),
            FakeTransport::ok('{"items":[]}'),
        ]);
        try {
            $this->generator($transport)->generate('claude-sonnet-5-5', $this->prompt());
            self::fail('例外が出ませんでした');
        } catch (SuggestionFailedException $e) {
            self::assertSame(['itemsは1〜7件にしてください'], $e->errors);
            self::assertSame('{"items":[]}', $e->rawOutput);
            self::assertSame(200, $e->inputTokens);
        }
        self::assertCount(2, $transport->requests, '3回目は頼まない');
    }
}
