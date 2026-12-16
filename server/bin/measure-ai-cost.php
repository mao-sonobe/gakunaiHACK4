<?php

declare(strict_types=1);

// 改善提案1回の費用を測る（docs/07_ai.mdの7章、Issue #23）
//
//   php bin/measure-ai-cost.php            プロンプトの文字数だけを見る（APIを呼ばない）
//   php bin/measure-ai-cost.php --count    入力のトークン数を数える（料金はかからない。キーが要る）
//   php bin/measure-ai-cost.php --send     実際に1回ずつ送る（料金がかかる。1回あたり数十円の見込み）
//
//   --case=typical か --case=max で片方だけにする。--model=... でモデルを変える（既定はsettingsの初期値と同じ）
//   --config=... で設定ファイルを変える（既定はconfig/config.php）
//
// 入力は作り物（CostSample）で、本物のレビューやコードは送らない。キーはconfig.phpのai.api_keyから読み、画面には出さない

use Fbp\External\ClaudeClient;
use Fbp\External\ClaudeRequestFailedException;
use Fbp\External\ClaudeUnavailableException;
use Fbp\External\CurlTransport;
use Fbp\Service\Suggestion\AiQuota;
use Fbp\Service\Suggestion\AiUsageReader;
use Fbp\Service\Suggestion\CostSample;
use Fbp\Service\Suggestion\OutputValidator;
use Fbp\Service\Suggestion\PromptBuilder;
use Fbp\Service\Suggestion\PromptLimits;
use Fbp\Service\Suggestion\SuggestionFailedException;
use Fbp\Service\Suggestion\SuggestionGenerator;
use Fbp\Support\Clock;
use Fbp\Support\Config;

$root = dirname(__DIR__);
is_file($root . '/vendor/autoload.php') ? require $root . '/vendor/autoload.php' : require $root . '/src/autoload.php';

$options = getopt('', ['count', 'send', 'case:', 'model:', 'config:']);
$mode = isset($options['send']) ? 'send' : (isset($options['count']) ? 'count' : 'local');
$cases = isset($options['case']) ? [(string)$options['case']] : CostSample::CASES;
// settingsのai.modelの初期値（bin/seed-data/settings.php）と同じ
$model = (string)($options['model'] ?? 'claude-sonnet-5-5');
// 出力トークンの見込み（docs/07_ai.mdの7章）。--send以外で費用を出すときに使う
$assumedOutputTokens = 4000;

$config = Config::load((string)($options['config'] ?? $root . '/config/config.php'));
$builder = new PromptBuilder(PromptLimits::fromConfig($config));
$pricing = [];
foreach ((array)$config->require('ai.pricing') as $name => $price) {
    $pricing[(string)$name] = ['input' => (float)$price['input'], 'output' => (float)$price['output']];
}
// 費用の計算だけに使うので、使った量は読まない
$noUsage = new class implements AiUsageReader {
    public function countRequests(int $projectId, string $since, string $until): int
    {
        return 0;
    }

    public function tokensByModel(string $since, string $until): array
    {
        return [];
    }
};
$quota = new AiQuota($noUsage, 0, (float)$config->require('ai.monthly_budget_usd'), $pricing, new DateTimeZone('UTC'), new Clock());
$budget = (float)$config->require('ai.monthly_budget_usd');

$client = null;
if ($mode !== 'local') {
    try {
        $client = ClaudeClient::fromConfig($config, new CurlTransport());
    } catch (RuntimeException $e) {
        fwrite(STDERR, $e->getMessage() . "\n");
        exit(1);
    }
}
if ($mode === 'send') {
    fwrite(STDERR, "実際にAIに送ります。料金がかかります（モデル：{$model}、" . count($cases) . "回）\n");
}
if (!isset($pricing[$model])) {
    fwrite(STDERR, "注意：料金表（ai.pricing）に{$model}がないので、表で一番高い料金で計算します\n");
}

foreach ($cases as $case) {
    $input = CostSample::input($case);
    $prompt = $builder->build($input['project'], $input['reviews'], $input['behavior'], $input['repo']);

    echo "== {$case}\n";
    printf("  プロンプト：%s字（system %s字、user %s字）、レビュー%d件\n",
        number_format($prompt->totalChars()), number_format(mb_strlen($prompt->system)), number_format(mb_strlen($prompt->user)), count($prompt->reviewIds));
    if ($prompt->trimmed !== []) {
        echo '  上限のために削ったもの：' . implode('、', $prompt->trimmed) . "\n";
    }

    try {
        if ($mode === 'count') {
            $inputTokens = $client->countTokens($model, $prompt->system, [['role' => 'user', 'content' => $prompt->user]]);
            $cost = $quota->costUsd($model, $inputTokens, $assumedOutputTokens);
            printf("  入力：%sトークン（1字あたり%.2f）\n", number_format($inputTokens), $inputTokens / max(1, $prompt->totalChars()));
            printf("  費用の見込み：%.3fドル（出力を%sトークンとして）\n", $cost, number_format($assumedOutputTokens));
        } elseif ($mode === 'send') {
            $started = microtime(true);
            try {
                $result = (new SuggestionGenerator($client, new OutputValidator()))->generate($model, $prompt);
                [$in, $out, $attempts, $usedModel, $note] = [$result->inputTokens, $result->outputTokens, $result->attempts, $result->model, '候補' . count($result->items) . '件'];
            } catch (SuggestionFailedException $e) {
                // 出力が壊れていても、AIに届いた分の料金はかかる
                [$in, $out, $attempts, $usedModel, $note] = [$e->inputTokens, $e->outputTokens, 2, $model, '出力を検証できなかった'];
            }
            $cost = $quota->costUsd($usedModel, $in, $out);
            printf("  入力：%sトークン、出力：%sトークン、%d回送った（%s、%.0f秒、モデル%s）\n",
                number_format($in), number_format($out), $attempts, $note, microtime(true) - $started, $usedModel);
            printf("  費用：%.3fドル\n", $cost);
        } else {
            echo "  （--count でトークン数を、--send で実際の費用を測れます）\n";
            continue;
        }
        if ($cost > 0) {
            printf("  月の上限%.0fドルで、約%d回\n", $budget, (int)floor($budget / $cost));
        }
    } catch (ClaudeUnavailableException | ClaudeRequestFailedException $e) {
        echo '  失敗しました：' . $e->getMessage() . "\n";
    }
}
