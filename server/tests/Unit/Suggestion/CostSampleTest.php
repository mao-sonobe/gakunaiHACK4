<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Suggestion;

use Fbp\Service\Suggestion\CostSample;
use Fbp\Service\Suggestion\PromptBuilder;
use Fbp\Service\Suggestion\PromptLimits;
use Fbp\Support\Config;
use PHPUnit\Framework\TestCase;

final class CostSampleTest extends TestCase
{
    private function builder(): PromptBuilder
    {
        $sample = require dirname(__DIR__, 3) . '/config/config.sample.php';
        return new PromptBuilder(PromptLimits::fromConfig(new Config($sample)));
    }

    private function build(string $case): \Fbp\Service\Suggestion\BuiltPrompt
    {
        $input = CostSample::input($case);
        return $this->builder()->build($input['project'], $input['reviews'], $input['behavior'], $input['repo']);
    }

    public function testmaxは上限いっぱいまで入り上限を超えない(): void
    {
        $sample = require dirname(__DIR__, 3) . '/config/config.sample.php';
        $prompt = $this->build('max');

        self::assertLessThanOrEqual($sample['ai']['prompt']['max_total_chars'], $prompt->totalChars());
        // レビューの件数とファイルの合計文字数の上限まで入っていれば、いちばん高くつく場合を測れている
        self::assertCount($sample['ai']['prompt']['max_reviews'], $prompt->reviewIds);
        self::assertStringContainsString('ファイルの合計文字数の上限', implode('、', $prompt->trimmed));
    }

    public function testtypicalは削られずmaxより小さい(): void
    {
        $typical = $this->build('typical');

        self::assertSame([], $typical->trimmed);
        self::assertCount(8, $typical->reviewIds);
        self::assertLessThan($this->build('max')->totalChars(), $typical->totalChars());
    }

    public function test毎回同じ中身になる(): void
    {
        self::assertSame($this->build('max')->user, $this->build('max')->user);
    }

    public function test知らないcaseは例外(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CostSample::input('huge');
    }
}
