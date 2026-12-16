<?php

declare(strict_types=1);

namespace Fbp\Http;

/** CSRFトークン。状態を変えるリクエストは X-CSRF-Token が必要（docs/04_api.md の1章） */
final class Csrf
{
    private const KEY = 'csrf_token';

    /** @param array<string, mixed> $session セッション配列（$_SESSION） */
    public function __construct(private array &$session)
    {
    }

    public function token(): string
    {
        if (!is_string($this->session[self::KEY] ?? null)) {
            $this->session[self::KEY] = bin2hex(random_bytes(32));
        }
        return $this->session[self::KEY];
    }

    /** ウィジェット（/widget/*）は Cookie を使わないので対象外 */
    public function verify(Request $request): void
    {
        // MCP（/mcp）も Cookie を使わず Authorization: Bearer で確かめるので対象外
        if (!$request->isStateChanging() || str_starts_with($request->path, '/widget/') || $request->path === '/mcp') {
            return;
        }
        $sent = $request->header('X-CSRF-Token') ?? '';
        $expected = $this->session[self::KEY] ?? '';
        if (!is_string($expected) || $expected === '' || !hash_equals($expected, $sent)) {
            throw HttpException::csrfFailed();
        }
    }
}
