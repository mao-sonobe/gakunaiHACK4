<?php

declare(strict_types=1);

// すべての /api/* の入口（docs/02_architecture.md の5.1）
use Fbp\Controller\AuthController;
use Fbp\Controller\MemberController;
use Fbp\Controller\RepoController;
use Fbp\GitHub\HttpGitHubClient;
use Fbp\Controller\ProjectController;
use Fbp\Controller\SystemController;
use Fbp\Http\App;
use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use Fbp\Mail\FileMailer;
use Fbp\Repository\InviteRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\SystemRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AuthService;
use Fbp\Service\MemberService;
use Fbp\Service\RepoSyncService;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\ProjectService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Db;
use Fbp\Support\Logger;
use Fbp\Support\Session;

// 本番でもスタックトレース（DSNやパスワード）を画面に出さない
ini_set('display_errors', '0');

$root = dirname(__DIR__);
is_file($root . '/vendor/autoload.php') ? require $root . '/vendor/autoload.php' : require $root . '/src/autoload.php';

$clock = new Clock();
$logger = new Logger($root . '/storage/logs', bin2hex(random_bytes(8)), $clock);

try {
    $config = Config::load($root . '/config/config.php');

    // 最後の操作から14日（docs/09_security_privacy.md の2章）
    $sessionLifetime = (int)$config->get('limits.session_lifetime_sec', 14 * 24 * 3600);
    ini_set('session.gc_maxlifetime', (string)$sessionLifetime);
    ini_set('session.use_strict_mode', '1');
    // 共用の /tmp だと、ほかのアプリやcronの掃除で14日より前に消される
    $sessionDir = $root . '/storage/sessions';
    if (!is_dir($sessionDir)) {
        mkdir($sessionDir, 0700, true);
    }
    ini_set('session.save_path', $sessionDir);
    $cookieParams = [
        // 空のままだとCookieにPathが付かず、URLごとに別のセッションになる
        'path' => rtrim((string)$config->get('app.base_path', ''), '/') . '/',
        'secure' => (bool)$config->get('app.secure_cookie', true),
        'httponly' => true,
        'samesite' => 'Lax',
    ];
    session_name('fbp_sid');
    session_set_cookie_params(['lifetime' => $sessionLifetime] + $cookieParams);
    session_start();
    // PHPは新しいセッションのときしかCookieを送らないので、ログイン中は毎回期限を延ばす（最後の操作から14日）
    if (isset($_SESSION['user_id'])) {
        setcookie(session_name(), session_id(), ['expires' => time() + $sessionLifetime] + $cookieParams);
    }

    $pdo = Db::connect($config->require('db'));
    $csrf = new Csrf($_SESSION);
    $session = new Session($_SESSION, static fn () => session_regenerate_id(true));
    $auth = new AuthService(
        new UserRepository($pdo),
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $session,
        $config,
        $clock,
        PasswordPolicy::fromFile((int)$config->get('limits.password_min', 10), $root . '/resources/common-passwords.txt'),
    );
    $system = new SystemController(new SystemRepository($pdo));
    $authController = new AuthController($auth, $csrf);
    $projectRepository = new ProjectRepository($pdo);
    $projectController = new ProjectController(new ProjectService($projectRepository, $config), $auth);
    // SMTPを入れるまでは storage/mail/ に書き出す
    $memberController = new MemberController(
        new MemberService($projectRepository, new InviteRepository($pdo), new FileMailer($root . '/storage/mail', $clock), $config, $clock),
        $auth,
    );
    $repoController = new RepoController(
        new RepoSyncService($projectRepository, new RepoSnapshotRepository($pdo), new HttpGitHubClient((string)$config->get('github.token', '')), $clock),
        $auth,
    );

    $router = new Router();
    $router->add('GET', '/health', [$system, 'health']);
    $router->add('GET', '/auth/me', [$authController, 'me']);
    $router->add('POST', '/auth/register', [$authController, 'register']);
    $router->add('POST', '/auth/login', [$authController, 'login']);
    $router->add('POST', '/auth/logout', [$authController, 'logout']);
    $router->add('GET', '/tags', [$projectController, 'tags']);
    $router->add('GET', '/projects', [$projectController, 'index']);
    $router->add('POST', '/projects', [$projectController, 'create']);
    $router->add('GET', '/projects/{slug}', [$projectController, 'show']);
    $router->add('PATCH', '/projects/{slug}', [$projectController, 'update']);
    $router->add('POST', '/projects/{slug}/invites', [$memberController, 'invite']);
    $router->add('POST', '/projects/{slug}/repo/sync', [$repoController, 'sync']);
    $router->add('POST', '/invites/{token}/accept', [$memberController, 'accept']);
    $router->add('DELETE', '/projects/{slug}/members/{userId}', [$memberController, 'remove']);

    $request = Request::fromGlobals(rtrim((string)$config->get('app.base_path', ''), '/') . '/api');
    (new App($router, $csrf, $logger))->handle($request)->send();
} catch (Throwable $e) {
    // 設定の読み込みやDBの接続で失敗しても、JSONの server_error を返す（詳細はログにだけ出す）
    $logger->error('bootstrap_failed', ['error' => $e::class, 'message' => $e->getMessage()]);
    Response::fromException(new HttpException(500, 'server_error', 'サーバーでエラーが起きました。時間をおいてお試しください'))->send();
}
