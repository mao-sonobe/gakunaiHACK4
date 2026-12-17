<?php

declare(strict_types=1);

namespace Fbp\OAuth;

use RuntimeException;

/** Google（OpenID Connect）。読むのは名前とメールアドレスだけ */
final class GoogleProvider implements Provider
{
    public function __construct(private string $clientId, private string $clientSecret, private HttpClient $http)
    {
    }

    public function authorizeUrl(string $redirectUri, string $state, string $nonce, string $challenge): string
    {
        return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
            'client_id' => $this->clientId,
            'redirect_uri' => $redirectUri,
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'nonce' => $nonce,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
            // 大学用と個人用を間違えないよう、毎回アカウントを選ばせる
            'prompt' => 'select_account',
        ]);
    }

    public function fetchProfile(string $code, string $redirectUri, string $nonce, string $verifier, int $now): Profile
    {
        $token = $this->http->json('https://oauth2.googleapis.com/token', [], [
            'grant_type' => 'authorization_code',
            'code' => $code,
            'client_id' => $this->clientId,
            'client_secret' => $this->clientSecret,
            'redirect_uri' => $redirectUri,
            'code_verifier' => $verifier,
        ]);
        // IDトークンはTLSでGoogleから直接受け取るので、署名の代わりに通信の相手で確かめる（OpenID Connect Core 3.1.3.7の6）
        $parts = explode('.', (string)($token['id_token'] ?? ''));
        $c = json_decode((string)base64_decode(strtr($parts[1] ?? '', '-_', '+/'), true), true);
        if (!is_array($c)
            || !in_array($c['iss'] ?? '', ['https://accounts.google.com', 'accounts.google.com'], true)
            || ($c['aud'] ?? '') !== $this->clientId
            || (int)($c['exp'] ?? 0) <= $now
            || !hash_equals($nonce, (string)($c['nonce'] ?? ''))
            || (string)($c['sub'] ?? '') === '') {
            throw new RuntimeException('GoogleのIDトークンを確かめられません');
        }
        $email = strtolower((string)($c['email'] ?? ''));
        $domain = substr((string)strrchr($email, '@'), 1);
        // Googleが持ち主を保証するのは、gmail.comと、hd（組織のアカウント）が付いたものだけ
        $trusted = ($c['email_verified'] ?? false) === true && ($domain === 'gmail.com' || strtolower((string)($c['hd'] ?? '')) !== '');
        return new Profile((string)$c['sub'], $email, $trusted, (string)($c['name'] ?? ''));
    }
}
