<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Suggestion;

use Fbp\Service\Suggestion\InvalidOutputException;
use Fbp\Service\Suggestion\OutputValidator;
use PHPUnit\Framework\TestCase;

final class OutputValidatorTest extends TestCase
{
    private const REVIEW_IDS = ['88', '91'];
    private const REPO_FILES = ['src/pages/Register.tsx', 'README.md'];

    /**
     * @param array<string, mixed> $override
     * @return array<string, mixed>
     */
    private function validItem(array $override = []): array
    {
        return array_merge([
            'title' => '登録後に完了メッセージを出す',
            'rationale' => '2人が「登録できたのか分からなかった」と書いています',
            'evidence_review_ids' => ['88'],
            'consistency' => 'consistent',
            'related_files' => ['src/pages/Register.tsx'],
            'steps' => ['登録ボタンを押したあとの処理を読む'],
            'prompt' => 'まず、今のコードで登録後に何が起きているかを説明してください',
            'effort' => 'S',
        ], $override);
    }

    /**
     * @param array<string, mixed> $output
     * @return array{overall: ?string, items: list<array<string, mixed>>}
     */
    private function validate(array $output): array
    {
        $json = json_encode($output, JSON_THROW_ON_ERROR);
        return (new OutputValidator())->validate($json, self::REVIEW_IDS, self::REPO_FILES);
    }

    public function test出てきた順にrankが付く(): void
    {
        $result = $this->validate(['items' => [$this->validItem(), $this->validItem(['title' => '2つ目'])]]);
        self::assertSame([1, 2], array_column($result['items'], 'rank'));
    }

    public function test入力にないレビューIDは取り除く(): void
    {
        $result = $this->validate(['items' => [$this->validItem(['evidence_review_ids' => ['88', '999']])]]);
        self::assertSame(['88'], $result['items'][0]['evidence_review_ids']);
    }

    public function test存在しないファイルは取り除く(): void
    {
        $result = $this->validate(['items' => [$this->validItem(['related_files' => ['src/pages/Register.tsx', 'src/Nothing.tsx']])]]);
        self::assertSame(['src/pages/Register.tsx'], $result['items'][0]['related_files']);
    }

    public function testJSONでなければ例外(): void
    {
        $this->expectException(InvalidOutputException::class);
        (new OutputValidator())->validate('提案は次のとおりです', self::REVIEW_IDS, self::REPO_FILES);
    }

    public function test必須項目がないとエラーに項目名が入る(): void
    {
        $item = $this->validItem();
        unset($item['prompt']);
        try {
            $this->validate(['items' => [$item]]);
            self::fail('例外が出ませんでした');
        } catch (InvalidOutputException $e) {
            self::assertSame(['items[0].promptがありません'], $e->errors);
        }
    }

    public function test決められた値以外のeffortはエラー(): void
    {
        $this->expectException(InvalidOutputException::class);
        $this->validate(['items' => [$this->validItem(['effort' => 'XL'])]]);
    }

    public function test候補が8件以上ならエラー(): void
    {
        $this->expectException(InvalidOutputException::class);
        $this->validate(['items' => array_fill(0, 8, $this->validItem())]);
    }

    public function test長すぎるタイトルはエラー(): void
    {
        $this->expectException(InvalidOutputException::class);
        $this->validate(['items' => [$this->validItem(['title' => str_repeat('あ', 121)])]]);
    }
}
