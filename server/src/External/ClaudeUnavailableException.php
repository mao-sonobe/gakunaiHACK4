<?php

declare(strict_types=1);

namespace Fbp\External;

/**
 * Claude APIに届かなかった、または混んでいて断られた（通信の失敗、429、5xx）
 * 時間をおけば通る見込みがあるので、回数は消費しない（docs/07_ai.mdの8章）
 */
final class ClaudeUnavailableException extends \RuntimeException
{
}
