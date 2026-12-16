<?php

declare(strict_types=1);

// すべての /api/* の入口（docs/02_architecture.md の5.1）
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

    session_name('fbp_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        // 空のままだとCookieにPathが付かず、URLごとに別のセッションになる
        'path' => rtrim((string)$config->get('app.base_path', ''), '/') . '/',
        'secure' => (bool)$config->get('app.secure_cookie', true),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();

    $pdo = Db::connect($config->require('db'));
    $csrf = new Csrf($_SESSION);
    $system = new SystemController(new SystemRepository($pdo), $csrf);

    $router = new Router();
    $router->add('GET', '/health', [$system, 'health']);
    $router->add('GET', '/auth/me', [$system, 'me']);

    $request = Request::fromGlobals(rtrim((string)$config->get('app.base_path', ''), '/') . '/api');
    (new App($router, $csrf, $logger))->handle($request)->send();
} catch (Throwable $e) {
    // 設定の読み込みやDBの接続で失敗しても、JSONの server_error を返す（詳細はログにだけ出す）
    $logger->error('bootstrap_failed', ['error' => $e::class, 'message' => $e->getMessage()]);
    Response::fromException(new HttpException(500, 'server_error', 'サーバーでエラーが起きました。時間をおいてお試しください'))->send();
}
