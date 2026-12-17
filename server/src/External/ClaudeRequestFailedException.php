<?php

declare(strict_types=1);

namespace Fbp\External;

/**
 * Claude APIに届いたが、提案を受け取れなかった（キーや依頼の誤り、AIが依頼を断った、返事が読めない）
 * もう一度送っても同じ結果になりやすいので、failedにして運営が調べる
 */
final class ClaudeRequestFailedException extends \RuntimeException
{
}
