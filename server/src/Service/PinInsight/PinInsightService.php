<?php

declare(strict_types=1);

namespace Fbp\Service\PinInsight;

use Fbp\External\ClaudeClient;
use Fbp\External\ClaudeRequestFailedException;
use Fbp\External\ClaudeUnavailableException;
use Fbp\Repository\PinInsightRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\Suggestion\AiQuota;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 付箋の写真から画面を読み取る（docs/07_ai.mdの10章）。schedulerの仕事（pin_insights）が1分ごとに呼ぶ
 * 読み取るだけで、コードは読まず、書き換えず、直し方の手順も作らない（docs/07_ai.mdの1章）
 */
final class PinInsightService
{
    public function __construct(
        private PinInsightRepository $insights,
        private SettingsRepository $settings,
        private Config $config,
        private Clock $clock,
        private string $uploadDir,
        private ?ClaudeClient $client,
        private ?AiQuota $quota,
    ) {
    }

    /** 待ち行列から決まった数まで読み取る。読み取った数を返す */
    public function run(): string
    {
        if ($this->client === null || $this->config->get('ai.pin_insight.enabled', false) !== true) {
            return 'off';
        }
        $now = $this->clock->now();
        $stale = $now->modify('-' . $this->config->int('jobs.stale_sec') . ' seconds')->format('Y-m-d H:i:s.v');
        $this->insights->resetStale($stale);
        $limit = max(1, (int)$this->settings->get('pin_insight.per_run', 5));
        $done = 0;
        for ($i = 0; $i < $limit; $i++) {
            // 月の上限に達したら止め、待ち行列に残す（docs/07_ai.mdの10.5）
            if ($this->quota !== null && $this->quota->monthlySpendUsd() >= (float)$this->config->require('ai.monthly_budget_usd')) {
                return "done={$done} budget";
            }
            $pin = $this->insights->claimNext($this->clock->now()->format('Y-m-d H:i:s.v'));
            if ($pin === null) {
                break;
            }
            $this->one($pin);
            $done++;
        }
        return "done={$done}";
    }

    /** @param array<string, mixed> $pin */
    private function one(array $pin): void
    {
        $pinId = (int)$pin['id'];
        $model = (string)$this->settings->get('pin_insight.model', '');
        if ($model === '') {
            $this->insights->fail($pinId, 'settingsにpin_insight.modelがありません', null, 0, 0);
            return;
        }
        $vw = max(1, (int)$pin['viewport_w']);
        $vh = max(1, (int)$pin['viewport_h']);
        $x = min(1.0, max(0.0, (int)$pin['page_x'] / $vw));
        $y = min(1.0, max(0.0, (int)$pin['page_y'] / $vh));
        $image = $this->markedImage((string)$pin['screenshot_path'], $x, $y);
        if ($image === null) {
            $this->insights->fail($pinId, '写真を読めませんでした', null, 0, 0);
            return;
        }
        $known = $this->insights->knownScreens((int)$pin['project_id'], (int)$this->settings->get('pin_insight.known_screens', 30));
        $messages = [[
            'role' => 'user',
            'content' => [
                ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => 'image/jpeg', 'data' => base64_encode($image)]],
                ['type' => 'text', 'text' => PinInsightOutput::userText((string)$pin['comment'], $x, $y, $known)],
            ],
        ]];
        try {
            // Haikuには断られたときの任せ直しがないので送らない
            $res = $this->client?->send($model, PinInsightOutput::SYSTEM, $messages, [
                'format' => PinInsightOutput::format(),
                'effort' => 'low',
            ], false);
        } catch (ClaudeUnavailableException | ClaudeRequestFailedException $e) {
            $this->insights->fail($pinId, $e->getMessage(), $model, 0, 0);
            return;
        }
        if ($res === null) {
            return;
        }
        $parsed = PinInsightOutput::parse($res->text);
        if ($parsed === null) {
            $this->insights->fail($pinId, '出力の形が合いませんでした', $res->model, $res->inputTokens, $res->outputTokens);
            return;
        }
        $this->insights->finish($pinId, $parsed, $res->model, $res->inputTokens, $res->outputTokens);
    }

    /** 長い辺を縮め、押した場所に赤い丸を描いたJPEG。保存はしない */
    private function markedImage(string $path, float $x, float $y): ?string
    {
        $file = $this->uploadDir . '/' . $path;
        if ($path === '' || str_contains($path, '..') || !is_file($file)) {
            return null;
        }
        $src = @imagecreatefromjpeg($file);
        if ($src === false) {
            return null;
        }
        $max = max(64, (int)$this->settings->get('pin_insight.image_max_px', 1024));
        $w = imagesx($src);
        $h = imagesy($src);
        $scale = min(1.0, $max / max($w, $h));
        if ($scale < 1.0) {
            $resized = imagescale($src, max(1, (int)round($w * $scale)), max(1, (int)round($h * $scale)));
            imagedestroy($src);
            if ($resized === false) {
                return null;
            }
            $src = $resized;
            $w = imagesx($src);
            $h = imagesy($src);
        }
        $red = imagecolorallocate($src, 230, 30, 30);
        $r = max(12, (int)round(min($w, $h) * 0.04));
        imagesetthickness($src, max(3, (int)round($r / 4)));
        $cx = (int)round($x * $w);
        $cy = (int)round($y * $h);
        if ($red !== false) {
            imagearc($src, $cx, $cy, $r * 2, $r * 2, 0, 360, $red);
        }
        ob_start();
        imagejpeg($src, null, 80);
        imagedestroy($src);
        $out = ob_get_clean();
        return $out === false ? null : $out;
    }
}
