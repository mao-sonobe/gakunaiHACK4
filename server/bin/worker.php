<?php

declare(strict_types=1);

// workerコンテナで動かし続ける（docs/02_architecture.mdの5.1）
// AI改善提案の待ち行列（ai_suggestionsのqueued）を、古い順に1件ずつ処理する（docs/07_ai.mdの2章）
use Fbp\External\ClaudeClient;
use Fbp\External\CurlTransport;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\SuggestionRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Service\ReviewPresenter;
use Fbp\Service\Suggestion\OutputValidator;
use Fbp\Service\Suggestion\PromptBuilder;
use Fbp\Service\Suggestion\PromptLimits;
use Fbp\Service\Suggestion\SuggestionGenerator;
use Fbp\Service\Suggestion\SuggestionWorker;
use Fbp\Service\UnlockService;
use Fbp\Support\Clock;

require __DIR__ . '/bootstrap.php';

// キーがないときは、待つだけにする（依頼もAPIが503で断る）
if ((string)$config->get('ai.api_key', '') === '') {
    while (true) {
        sleep(30);
    }
}

$reviews = new ReviewRepository($pdo);
$worker = new SuggestionWorker(
    new SuggestionRepository($pdo),
    new ProjectRepository($pdo),
    new ReviewPresenter($reviews, new UnlockService(new UnlockRepository($pdo), new SettingsRepository($pdo)), new BehaviorRepository($pdo)),
    new PromptBuilder(PromptLimits::fromConfig($config)),
    new SuggestionGenerator(ClaudeClient::fromConfig($config, new CurlTransport()), new OutputValidator()),
    new Clock(),
);

while (true) {
    try {
        $r = $worker->runOne();
    } catch (\Throwable $e) {
        fwrite(STDERR, date('c') . ' suggestion error ' . $e->getMessage() . "\n");
        $r = null;
    }
    if ($r !== null) {
        fwrite(STDOUT, date('c') . " suggestion {$r}\n");
        continue;
    }
    sleep(3);
}
