<?php

declare(strict_types=1);

namespace Fbp\External;

use Fbp\Support\Config;

/**
 * Claude APIのMessages APIを呼ぶ（docs/07_ai.mdの2章）
 *
 * 先生のサーバーにComposerのライブラリを増やさないため、公式のSDKではなくcURLで直接呼ぶ（docs/02_architecture.md）
 * 使うモデルは運営が変えるのでsettingsのai.modelから、キーと上限はconfig.phpのaiから読む
 */
final class ClaudeClient
{
    private const URL = 'https://api.anthropic.com/v1/messages';
    private const COUNT_URL = 'https://api.anthropic.com/v1/messages/count_tokens';
    // リクエストの形はこの版に合わせて書いている。版を変えるときは、送る項目も見直す
    private const API_VERSION = '2026-10-21';
    // AIが安全のために依頼を断ったとき、サーバー側で別のモデルに任せ直す機能
    private const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
    private const MAX_ERROR_DETAIL_LENGTH = 200;

    public function __construct(
        private readonly HttpTransport $transport,
        private readonly string $apiKey,
        private readonly int $maxOutputTokens,
        private readonly int $timeoutSeconds,
        private readonly bool $serverFallback,
    ) {
    }

    public static function fromConfig(Config $config, HttpTransport $transport): self
    {
        $apiKey = (string) $config->require('ai.api_key');
        if ($apiKey === '') {
            throw new \RuntimeException('設定ai.api_keyが空です。config.phpにAnthropicのAPIキーを書いてください');
        }
        return new self(
            $transport,
            $apiKey,
            (int) $config->require('ai.max_output_tokens'),
            (int) $config->require('ai.timeout_seconds'),
            (bool) $config->require('ai.server_fallback'),
        );
    }

    /**
     * @param list<array{role: string, content: string|list<array<string, mixed>>}> $messages
     * @param array<string, mixed> $outputConfig 出力の形（format）や考える深さ（effort）。空なら送らない
     * @param bool $fallback 断られたときに別のモデルへ任せ直すか。任せ直しのないモデル（Haiku）ではfalseにする
     * @throws ClaudeUnavailableException 届かなかった、または混んでいた
     * @throws ClaudeRequestFailedException 届いたが、提案を受け取れなかった
     */
    public function send(string $model, string $system, array $messages, array $outputConfig = [], bool $fallback = true): ClaudeResponse
    {
        $request = [
            'model' => $model,
            'max_tokens' => $this->maxOutputTokens,
            'system' => $system,
            'messages' => $messages,
        ];
        if ($outputConfig !== []) {
            $request['output_config'] = $outputConfig;
        }
        $headers = $this->headers();
        if ($this->serverFallback && $fallback) {
            // 断られた理由に合わせて、任せ直す先のモデルをAPIが選ぶ
            $request['fallbacks'] = 'default';
            $headers['anthropic-beta'] = self::FALLBACK_BETA;
        }

        $body = $this->post(self::URL, $headers, $request);
        if (!isset($body['content']) || !is_array($body['content'])) {
            throw new ClaudeRequestFailedException('Claude APIの返事を読めませんでした');
        }

        $stopReason = (string) ($body['stop_reason'] ?? '');
        if ($stopReason === 'refusal') {
            // 断られたときのcontentは途中までしかないので使わない
            $category = $body['stop_details']['category'] ?? null;
            throw new ClaudeRequestFailedException('AIが依頼を断りました' . (is_string($category) ? "（{$category}）" : ''));
        }

        return new ClaudeResponse(
            $this->joinText($body['content']),
            array_values($body['content']),
            (string) ($body['model'] ?? $model),
            $stopReason,
            (int) ($body['usage']['input_tokens'] ?? 0),
            (int) ($body['usage']['output_tokens'] ?? 0),
        );
    }

    /**
     * 送ったときの入力トークン数を数える（料金はかからない）。費用を見積もるときに使う
     *
     * @param list<array{role: string, content: string|list<array<string, mixed>>}> $messages
     * @throws ClaudeUnavailableException
     * @throws ClaudeRequestFailedException
     */
    public function countTokens(string $model, string $system, array $messages): int
    {
        $body = $this->post(self::COUNT_URL, $this->headers(), [
            'model' => $model,
            'system' => $system,
            'messages' => $messages,
        ]);
        if (!is_int($body['input_tokens'] ?? null)) {
            throw new ClaudeRequestFailedException('Claude APIの返事を読めませんでした');
        }
        return $body['input_tokens'];
    }

    /** @return array<string, string> */
    private function headers(): array
    {
        return [
            'Content-Type' => 'application/json',
            'x-api-key' => $this->apiKey,
            'anthropic-version' => self::API_VERSION,
        ];
    }

    /**
     * 送って、200の返事の中身を返す
     *
     * @param array<string, string> $headers
     * @param array<string, mixed> $request
     * @return array<string, mixed>
     * @throws ClaudeUnavailableException
     * @throws ClaudeRequestFailedException
     */
    private function post(string $url, array $headers, array $request): array
    {
        try {
            $result = $this->transport->post(
                $url,
                $headers,
                json_encode($request, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                $this->timeoutSeconds,
            );
        } catch (TransportException $e) {
            throw new ClaudeUnavailableException($e->getMessage(), 0, $e);
        }

        $status = $result['status'];
        $body = json_decode($result['body'], true);
        if ($status === 429 || $status >= 500) {
            throw new ClaudeUnavailableException("Claude APIが混んでいます（HTTP {$status}）" . $this->errorDetail($body));
        }
        if ($status !== 200) {
            throw new ClaudeRequestFailedException("Claude APIが依頼を受け付けませんでした（HTTP {$status}）" . $this->errorDetail($body));
        }
        if (!is_array($body)) {
            throw new ClaudeRequestFailedException('Claude APIの返事を読めませんでした');
        }
        return $body;
    }

    /**
     * 考えた過程（thinking）や切り替えの印（fallback）は除き、文章（text）だけをつなぐ
     *
     * @param array<mixed> $content
     */
    private function joinText(array $content): string
    {
        $text = '';
        foreach ($content as $block) {
            if (is_array($block) && ($block['type'] ?? null) === 'text' && is_string($block['text'] ?? null)) {
                $text .= $block['text'];
            }
        }
        return $text;
    }

    /** エラーの種類と説明だけを短く取り出す。調べるときに使う */
    private function errorDetail(mixed $body): string
    {
        $error = is_array($body) ? ($body['error'] ?? null) : null;
        if (!is_array($error)) {
            return '';
        }
        $detail = trim(($error['type'] ?? '') . ' ' . ($error['message'] ?? ''));
        return $detail === '' ? '' : '：' . mb_substr($detail, 0, self::MAX_ERROR_DETAIL_LENGTH);
    }
}
