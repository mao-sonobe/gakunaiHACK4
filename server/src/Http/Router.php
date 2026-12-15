<?php

declare(strict_types=1);

namespace Fbp\Http;

/** 小さなルーター。パスの {name} を取り出してハンドラーに渡す（docs/02_architecture.md の3章） */
final class Router
{
    /** @var list<array{method: string, regex: string, names: list<string>, handler: callable(Request): Response}> */
    private array $routes = [];

    /** @param callable(Request): Response $handler */
    public function add(string $method, string $pattern, callable $handler): void
    {
        preg_match_all('#\{([a-zA-Z_]+)\}#', $pattern, $m);
        $regex = '#^' . preg_replace('#\\\{[a-zA-Z_]+\\\}#', '([^/]+)', preg_quote($pattern, '#')) . '$#';
        $this->routes[] = ['method' => $method, 'regex' => $regex, 'names' => $m[1], 'handler' => $handler];
    }

    public function dispatch(Request $request): Response
    {
        $pathMatched = false;
        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $request->path, $m)) {
                continue;
            }
            $pathMatched = true;
            if ($route['method'] !== $request->method) {
                continue;
            }
            $params = array_combine($route['names'], array_map('rawurldecode', array_slice($m, 1)));
            return ($route['handler'])($request->withParams($params ?: []));
        }
        if ($pathMatched) {
            throw new HttpException(405, 'method_not_allowed', 'このメソッドは使えません');
        }
        throw HttpException::notFound();
    }
}
