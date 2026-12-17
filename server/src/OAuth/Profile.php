<?php

declare(strict_types=1);

namespace Fbp\OAuth;

/** 外部のサービスで確かめた本人の情報 */
final class Profile
{
    public function __construct(
        public readonly string $subject,
        /** 小文字にそろえたメールアドレス */
        public readonly string $email,
        /** そのメールアドレスの今の持ち主だと、サービスが保証しているか */
        public readonly bool $emailTrusted,
        public readonly string $name,
    ) {
    }
}
