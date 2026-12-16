<?php

declare(strict_types=1);

namespace Fbp\OAuth;

use RuntimeException;

/** GitHub。読むのはアカウントの名前とメールアドレスだけ（リポジトリの権限は求めない） */
final class GitHubProvider implements Provider
{
    public function __construct(private string $clientId, private string $clientSecret, private HttpClient $http)
    {
    }

    public function authorizeUrl(string $redirectUri, string $state, string $nonce, string $challenge): string
    {
        return 'https://github.com/login/oauth/authorize?' . http_build_query([
            'client_id' => $this->clientId,
            'redirect_uri' => $redirectUri,
            'scope' => 'read:user user:email',
            'state' => $state,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
        ]);
    }

    public function fetchProfile(string $code, string $redirectUri, string $nonce, string $verifier, int $now): Profile
    {
        $token = $this->http->json('https://github.com/login/oauth/access_token', [], [
            'code' => $code,
            'client_id' => $this->clientId,
            'client_secret' => $this->clientSecret,
            'redirect_uri' => $redirectUri,
            'code_verifier' => $verifier,
        ]);
        $access = (string)($token['access_token'] ?? '');
        if ($access === '') {
            throw new RuntimeException('GitHubのトークンを受け取れません');
        }
        $headers = ['Accept' => 'application/vnd.github+json', 'Authorization' => 'Bearer ' . $access];
        $user = $this->http->json('https://api.github.com/user', $headers);
        if (!is_int($user['id'] ?? null)) {
            throw new RuntimeException('GitHubのユーザーを確かめられません');
        }
        $email = '';
        foreach ($this->http->json('https://api.github.com/user/emails', $headers) as $e) {
            if (is_array($e) && ($e['primary'] ?? false) === true && ($e['verified'] ?? false) === true) {
                $email = strtolower((string)$e['email']);
            }
        }
        // GitHubの確認済みは、前に一度受け取れたことしか分からない（卒業して使えなくなった大学のアドレスも残る）ので、今の持ち主とは扱わない
        return new Profile((string)$user['id'], $email, false, (string)($user['name'] ?? $user['login'] ?? ''));
    }
}
