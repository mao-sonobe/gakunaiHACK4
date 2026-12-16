<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\WidgetService;

/**
 * /widget/* は他のサイトから呼ばれるので、登録されたオリジンにだけ CORS のヘッダーを付ける。
 * エラーでもヘッダーを付けて返し、ウィジェットが理由を読めるようにする
 */
final class WidgetController
{
    public function __construct(private WidgetService $widget, private AuthService $auth)
    {
    }

    public function preflight(Request $request): Response
    {
        $origin = $request->header('Origin') ?? '';
        if (!$this->widget->corsAllowed($origin)) {
            return new Response(403);
        }
        return (new Response(204))->withHeaders($this->cors($origin) + [
            'Access-Control-Allow-Methods' => 'POST, DELETE, OPTIONS',
            'Access-Control-Allow-Headers' => 'Content-Type',
            'Access-Control-Max-Age' => '600',
        ]);
    }

    public function session(Request $request): Response
    {
        return $this->run($request, fn (string $o) => Response::data($this->widget->session($request->json(), $o)));
    }

    /** ページを離れるときは sendBeacon（text/plain）で来るので、本文は Content-Type によらず JSON として読む */
    public function events(Request $request): Response
    {
        return $this->run($request, function (string $o) use ($request): Response {
            $this->widget->events($request->json(), $o);
            return Response::noContent();
        });
    }

    public function createPin(Request $request): Response
    {
        return $this->run($request, fn (string $o) => Response::json($this->widget->createPin($request->json(), $o), 201));
    }

    public function deletePin(Request $request): Response
    {
        return $this->run($request, function (string $o) use ($request): Response {
            $this->widget->deletePin((int)$request->param('id'), $request->json(), $o);
            return Response::noContent();
        });
    }

    public function screenshot(Request $request): Response
    {
        return $this->run($request, function (string $o) use ($request): Response {
            $this->widget->saveScreenshot((int)$request->param('id'), $request->form, $request->files['image'] ?? null, $o);
            return Response::noContent();
        });
    }

    /** プラットフォームの画面から呼ぶ（Cookieでログイン、CSRFあり） */
    public function startSession(Request $request): Response
    {
        return Response::data($this->widget->startReviewSession($request->param('slug'), $this->auth->requireCurrentUser()), 201);
    }

    /** @param callable(string): Response $fn */
    private function run(Request $request, callable $fn): Response
    {
        $origin = $request->header('Origin') ?? '';
        $headers = $this->widget->corsAllowed($origin) ? $this->cors($origin) : [];
        try {
            $this->widget->rateLimit($origin);
            return $fn($origin)->withHeaders($headers);
        } catch (HttpException $e) {
            return Response::fromException($e)->withHeaders($headers);
        }
    }

    /** @return array<string, string> */
    private function cors(string $origin): array
    {
        return ['Access-Control-Allow-Origin' => $origin, 'Vary' => 'Origin'];
    }
}
