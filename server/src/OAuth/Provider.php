<?php

declare(strict_types=1);

namespace Fbp\OAuth;

interface Provider
{
    /** ログインの画面のURL。$challengeはPKCE（S256） */
    public function authorizeUrl(string $redirectUri, string $state, string $nonce, string $challenge): string;

    /** 戻ってきたcodeを本人の情報に換える。確かめられなければRuntimeException */
    public function fetchProfile(string $code, string $redirectUri, string $nonce, string $verifier, int $now): Profile;
}
