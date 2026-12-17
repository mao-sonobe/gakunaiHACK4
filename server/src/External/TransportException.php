<?php

declare(strict_types=1);

namespace Fbp\External;

/** 外部のAPIに届かなかった（接続できない、時間切れなど） */
final class TransportException extends \RuntimeException
{
}
