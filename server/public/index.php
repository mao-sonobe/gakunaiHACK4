<?php

declare(strict_types=1);

// すべての /api/* の入口（docs/02_architecture.mdの5.1）
use Fbp\Controller\SystemController;
use Fbp\Http\App;
use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use Fbp\Repository\SystemRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Db;
use Fbp\Support\Logger;

// 本番でもスタックトレース（DSNやパスワード）を画面に出さない
ini_set('display_errors', '0');

$root = dirname(__DIR__);
is_file($root . '/vendor/autoload.php') ? require $root . '/vendor/autoload.php' : require $root . '/src/autoload.php';

$clock = new Clock();
$logger = new Logger($root . '/storage/logs', bin2hex(random_bytes(8)), $clock);

try {
    $config = Config::load($root . '/config/config.php');

    $basePath = rtrim((string)$config->get('app.base_path', ''), '/');
    $request = Request::fromGlobals($basePath . '/api');

    session_name('fbp_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        // 空のままだとCookieにPathが付かず、URLごとに別のセッションになる
        'path' => $basePath . '/',
        'secure' => (bool)$config->get('app.secure_cookie', true),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    if ($request->usesSession()) {
        session_start();
    } else {
        $_SESSION = [];
    }

    $pdo = Db::connect($config->require('db'));
    $csrf = new Csrf($_SESSION);
    $system = new SystemController(new SystemRepository($pdo), $csrf);

    $router = new Router();
    $router->add('GET', '/health', [$system, 'health']);
    $router->add('GET', '/auth/me', [$system, 'me']);

    (new App($router, $csrf, $logger))->handle($request)->send();
} catch (Throwable $e) {
    // 設定の読み込みやDBの接続で失敗しても、JSONのserver_errorを返す（詳細はログにだけ出す）
    $logger->error('bootstrap_failed', ['error' => $e::class, 'message' => $e->getMessage()]);
    Response::fromException(HttpException::serverError())->send();
}
