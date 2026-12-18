<?php

declare(strict_types=1);

// すべての /api/* の入口（docs/02_architecture.mdの5.1）
use Fbp\Controller\AuthController;
use Fbp\Controller\PasswordResetController;
use Fbp\Controller\AffiliationController;
use Fbp\Repository\AffiliationRepository;
use Fbp\Service\AffiliationService;
use Fbp\Controller\DashboardController;
use Fbp\Controller\ExportController;
use Fbp\Controller\MemberController;
use Fbp\Controller\RepoController;
use Fbp\Controller\ReviewController;
use Fbp\Controller\FrameCheckController;
use Fbp\External\CurlHeaderFetcher;
use Fbp\Service\FrameCheckService;
use Fbp\Controller\MyController;
use Fbp\Controller\NotificationController;
use Fbp\Controller\AdminController;
use Fbp\Controller\AdminManageController;
use Fbp\Controller\ReportController;
use Fbp\Controller\FeedbackController;
use Fbp\Controller\ExternalLoginController;
use Fbp\Controller\AccountController;
use Fbp\Controller\McpController;
use Fbp\Controller\McpOAuthController;
use Fbp\Controller\WidgetSettingsController;
use Fbp\Controller\InsightsController;
use Fbp\Controller\WidgetController;
use Fbp\Controller\FileController;
use Fbp\Controller\ThumbnailController;
use Fbp\External\CurlImageFetcher;
use Fbp\Service\ThumbnailService;
use Fbp\GitHub\HttpGitHubClient;
use Fbp\Controller\ProjectController;
use Fbp\Controller\RecommendationController;
use Fbp\Controller\SystemController;
use Fbp\Http\App;
use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use Fbp\Mail\MailerFactory;
use Fbp\OAuth\ProviderFactory;
use Fbp\OAuth\StreamHttpClient;
use Fbp\Repository\DashboardRepository;
use Fbp\Repository\ExportRepository;
use Fbp\Repository\EmailChangeRepository;
use Fbp\Repository\InviteRepository;
use Fbp\Repository\PasswordResetRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RecommendationRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ReportRepository;
use Fbp\Repository\FeedbackRepository;
use Fbp\Repository\IdentityRepository;
use Fbp\Repository\McpGrantRepository;
use Fbp\Repository\McpTokenRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Repository\AdminRepository;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ReviewInsightsRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SystemRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AdminManageService;
use Fbp\Service\Analytics\DashboardService;
use Fbp\Service\Analytics\ExportService;
use Fbp\Service\AuthService;
use Fbp\Service\PasswordResetService;
use Fbp\Service\MemberService;
use Fbp\Service\RepoSyncService;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\ProjectService;
use Fbp\Service\Recommendation\RecommendationService;
use Fbp\Service\RateLimiter;
use Fbp\Service\UnlockService;
use Fbp\Service\NotificationService;
use Fbp\Service\ReportService;
use Fbp\Service\FeedbackService;
use Fbp\Service\ExternalLoginService;
use Fbp\Service\McpOAuthService;
use Fbp\Service\AccountService;
use Fbp\Service\McpServer;
use Fbp\Service\McpTokenService;
use Fbp\Service\WidgetSettingsService;
use Fbp\Service\InsightsService;
use Fbp\Controller\SuggestionController;
use Fbp\Controller\UpdateLogDraftController;
use Fbp\Controller\ImprovementChatController;
use Fbp\Repository\ImprovementChatRepository;
use Fbp\Service\ImprovementChatService;
use Fbp\Repository\UpdateLogDraftRepository;
use Fbp\Service\UpdateLogDraftService;
use Fbp\Repository\AiUsageRepository;
use Fbp\Repository\SuggestionRepository;
use Fbp\Service\Suggestion\AiQuota;
use Fbp\Service\Suggestion\SuggestionService;
use Fbp\Service\ReviewInsightsService;
use Fbp\Service\WidgetService;
use Fbp\Service\BehaviorService;
use Fbp\Service\ReviewService;
use Fbp\Service\ReviewPresenter;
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

    $basePath = rtrim((string)$config->get('app.base_path', ''), '/');
    $maxBody = $config->int('limits.widget_body_max_bytes');
    $request = Request::fromGlobals($basePath . '/api', $maxBody);

    // 最後の操作から14日（docs/09_security_privacy.mdの2章）
    $sessionLifetime = $config->int('limits.session_lifetime_sec');
    ini_set('session.gc_maxlifetime', (string)$sessionLifetime);
    ini_set('session.use_strict_mode', '1');
    // 共用の /tmpだと、ほかのアプリやcronの掃除で14日より前に消される
    $sessionDir = $root . '/storage/sessions';
    if (!is_dir($sessionDir) && !mkdir($sessionDir, 0700, true) && !is_dir($sessionDir)) {
        throw new RuntimeException('セッションの保存先を作れません');
    }
    ini_set('session.save_path', $sessionDir);
    // Debian系のPHPは既定で掃除をしない（gc_probability=0）。保存先を分けたので、古いファイルは自分で消す
    ini_set('session.gc_probability', '1');
    ini_set('session.gc_divisor', '100');
    $cookieParams = [
        // 空のままだとCookieにPathが付かず、URLごとに別のセッションになる
        'path' => $basePath . '/',
        'secure' => (bool)$config->get('app.secure_cookie', true),
        'httponly' => true,
        'samesite' => 'Lax',
    ];
    session_name('fbp_sid');
    session_set_cookie_params(['lifetime' => $sessionLifetime] + $cookieParams);
    if (!$request->usesSession()) {
        $_SESSION = [];
    } elseif (!session_start()) {
        throw new RuntimeException('セッションを始められません');
    }
    // PHPは新しいセッションのときしかCookieを送らないので、ログイン中は毎回期限を延ばす（最後の操作から14日）
    if (isset($_SESSION['user_id'])) {
        setcookie(session_name(), session_id(), ['expires' => time() + $sessionLifetime] + $cookieParams);
    }

    $pdo = Db::connect($config->require('db'));
    $csrf = new Csrf($_SESSION);
    $session = new Session($_SESSION, static function (): void {
        // 失敗したままログインさせない（セッション固定の対策が効かなくなるため）
        if (!session_regenerate_id(true)) {
            throw new RuntimeException('セッションIDを作り直せません');
        }
    });
    $passwordPolicy = PasswordPolicy::fromFile($config->int('limits.password_min'), $root . '/resources/common-passwords.txt');
    $auth = new AuthService(
        new UserRepository($pdo),
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $session,
        $config,
        $clock,
        $passwordPolicy,
    );
    $system = new SystemController(new SystemRepository($pdo));
    $externalLogin = new ExternalLoginController(
        new ExternalLoginService(ProviderFactory::make($config, new StreamHttpClient()), new IdentityRepository($pdo), new UserRepository($pdo), $auth, $session, $config, $clock),
        $auth,
        $csrf,
        $config,
        $logger,
    );
    $projectRepository = new ProjectRepository($pdo);
    // 開発ではstorage/mail/ に書き出し、本番はSMTP（config.phpのmail.driver）
    $mailer = MailerFactory::make($config, $root, $clock);
    $passwordResetController = new PasswordResetController(new PasswordResetService(
        new UserRepository($pdo),
        new PasswordResetRepository($pdo),
        $passwordPolicy,
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $mailer,
        $config,
        $clock,
    ));
    $accountController = new AccountController(new AccountService(
        new UserRepository($pdo),
        new EmailChangeRepository($pdo),
        new PasswordResetRepository($pdo),
        $auth,
        $passwordPolicy,
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $mailer,
        $config,
        $clock,
        $root . '/storage/uploads',
    ), $auth);
    $notificationService = new NotificationService(new NotificationRepository($pdo), $mailer, $config, $clock);
    $affiliationService = new AffiliationService(
        new AffiliationRepository($pdo),
        new UserRepository($pdo),
        $notificationService,
        new SettingsRepository($pdo),
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $mailer,
        $config,
        $clock,
    );
    $authController = new AuthController($auth, $csrf, $affiliationService);
    $affiliationController = new AffiliationController($affiliationService, $auth);
    $github = new HttpGitHubClient((string)$config->get('github.token', ''));
    $settingsRepository = new SettingsRepository($pdo);
    $projectService = new ProjectService($projectRepository, $config, $github, (int)$settingsRepository->get('badge.popular_reviews', 10));
    $projectController = new ProjectController($projectService, $auth);
    $unlockService = new UnlockService(new UnlockRepository($pdo), $settingsRepository);
    $memberController = new MemberController(
        new MemberService($projectRepository, new InviteRepository($pdo), $mailer, $config, $clock, new RateLimiter(new RateLimitRepository($pdo), $clock), $unlockService),
        $auth,
    );
    $repoController = new RepoController(
        new RepoSyncService($projectRepository, new RepoSnapshotRepository($pdo), $github, $clock, new RateLimiter(new RateLimitRepository($pdo), $clock), $config),
        $auth,
    );

    $reviewRepository = new ReviewRepository($pdo);
    // 付箋ごとにAIと直すときの会話の記録（docs/07_ai.mdの9.8）
    $improvementChatRepo = new ImprovementChatRepository($pdo);
    $improvementChats = new ImprovementChatService($improvementChatRepo, $reviewRepository, $projectRepository, $unlockService, $settingsRepository);
    $improvementChatController = new ImprovementChatController($improvementChats, $auth);
    $reviewService = new ReviewService(
        $reviewRepository,
        $projectRepository,
        new UserRepository($pdo),
        $unlockService,
        new ReviewPresenter($reviewRepository, $unlockService, new BehaviorRepository($pdo)),
        $settingsRepository,
        $config,
        $clock,
        $notificationService,
    );
    $reviewController = new ReviewController($reviewService, $auth);
    $notificationController = new NotificationController($notificationService, $auth);
    $myController = new MyController($projectService, $reviewService, $notificationService, $auth);
    $reportService = new ReportService(
        new ReportRepository($pdo),
        $reviewRepository,
        $projectRepository,
        new UserRepository($pdo),
        $unlockService,
        new ReviewPresenter($reviewRepository, $unlockService, new BehaviorRepository($pdo)),
        $notificationService,
        $config,
        $clock,
    );
    // AI改善提案（docs/07_ai.md）。キーがないときは依頼を受けない（503）
    $aiOn = (string)$config->get('ai.api_key', '') !== '';
    $suggestionController = new SuggestionController(new SuggestionService(
        new SuggestionRepository($pdo),
        $projectRepository,
        new ReviewPresenter($reviewRepository, $unlockService, new BehaviorRepository($pdo)),
        $settingsRepository,
        $aiOn ? AiQuota::fromConfig($config, $settingsRepository, new AiUsageRepository($pdo), $clock) : null,
        $clock,
    ), $auth);
    $reportController = new ReportController($reportService, $auth);
    $adminController = new AdminController($reportService, $auth);
    $adminManage = new AdminManageController(new AdminManageService(new AdminRepository($pdo), $root . '/storage/uploads'), $auth);
    // AIがMCPで書く改善の記録の下書き（docs/07_ai.mdの9.2）
    $updateLogDraftRepo = new UpdateLogDraftRepository($pdo);
    $updateLogDrafts = new UpdateLogDraftService($updateLogDraftRepo, $projectRepository, $config);
    $updateLogDraftController = new UpdateLogDraftController($updateLogDrafts, $auth);
    $feedbackController = new FeedbackController(new FeedbackService(
        new FeedbackRepository($pdo),
        $reviewRepository,
        $projectRepository,
        $unlockService,
        $notificationService,
        $config,
        $clock,
        $updateLogDraftRepo,
    ), $auth);
    $uploadDir = $root . '/storage/uploads';
    $widgetController = new WidgetController(new WidgetService(
        new WidgetRepository($pdo),
        $reviewRepository,
        $projectRepository,
        $reviewService,
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $config,
        $clock,
        $uploadDir,
        new BehaviorService(new BehaviorRepository($pdo), $config, $clock),
    ), $auth);
    $fileController = new FileController($reviewService, $auth, $uploadDir);
    $thumbnailController = new ThumbnailController(new ThumbnailService(
        $projectRepository,
        new CurlImageFetcher(),
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $config,
        $clock,
        $uploadDir,
        (string)$config->get('github.token', ''),
    ), $auth);
    $mcpTokens = new McpTokenRepository($pdo);
    $mcpOAuth = new McpOAuthService(new McpGrantRepository($pdo), new RateLimiter(new RateLimitRepository($pdo), $clock), $config, $clock);
    $mcpOAuthController = new McpOAuthController($mcpOAuth, $auth);
    $mcpController = new McpController(
        new McpServer($projectRepository, $reviewRepository, new ReviewPresenter($reviewRepository, $unlockService, new BehaviorRepository($pdo)), new BehaviorRepository($pdo), $mcpTokens, $updateLogDrafts, $improvementChats),
        new McpTokenService($mcpTokens, $config, $clock),
        $mcpOAuth,
        $auth,
        new RateLimiter(new RateLimitRepository($pdo), $clock),
        $settingsRepository,
        $config,
    );
    $insightsController = new InsightsController(new InsightsService($projectRepository, new BehaviorRepository($pdo), $config, $clock,
        new ReviewInsightsService(new ReviewInsightsRepository($pdo), $config)), $auth);
    $widgetSettingsController = new WidgetSettingsController(new WidgetSettingsService($projectRepository, new WidgetRepository($pdo), $config), $auth);
    $recommendationController = new RecommendationController(
        new RecommendationService(new RecommendationRepository($pdo), $projectService, $settingsRepository, $config, $clock),
        $auth,
    );
    $dashboardController = new DashboardController(
        new DashboardService(new DashboardRepository($pdo), $settingsRepository, $config, $clock),
        $auth,
    );
    $exportController = new ExportController(new ExportService(new ExportRepository($pdo), $config, $clock), $auth);
    $frameCheckController = new FrameCheckController(new FrameCheckService($projectRepository, new CurlHeaderFetcher(), rtrim((string)$config->get('app.url', ''), '/')), $auth);
    $router = new Router();
    $router->add('GET', '/health', [$system, 'health']);
    $router->add('GET', '/auth/me', [$authController, 'me']);
    $router->add('POST', '/auth/register', [$authController, 'register']);
    $router->add('POST', '/auth/login', [$authController, 'login']);
    $router->add('POST', '/auth/logout', [$authController, 'logout']);
    $router->add('POST', '/auth/password/forgot', [$passwordResetController, 'forgot']);
    $router->add('POST', '/auth/password/reset', [$passwordResetController, 'reset']);
    $router->add('GET', '/auth/providers', [$externalLogin, 'providers']);
    $router->add('GET', '/auth/external/pending', [$externalLogin, 'pending']);
    $router->add('POST', '/auth/external/complete', [$externalLogin, 'complete']);
    $router->add('GET', '/auth/{provider}/start', [$externalLogin, 'start']);
    $router->add('GET', '/auth/{provider}/callback', [$externalLogin, 'callback']);
    $router->add('GET', '/me/identities', [$externalLogin, 'linked']);
    $router->add('GET', '/tags', [$projectController, 'tags']);
    $router->add('GET', '/projects', [$projectController, 'index']);
    $router->add('GET', '/users', [$projectController, 'accounts']);
    $router->add('GET', '/me/supported-projects', [$projectController, 'supported']);
    $router->add('POST', '/projects', [$projectController, 'create']);
    $router->add('GET', '/projects/{slug}', [$projectController, 'show']);
    $router->add('PATCH', '/projects/{slug}', [$projectController, 'update']);
    $router->add('POST', '/projects/{slug}/invites', [$memberController, 'invite']);
    $router->add('GET', '/projects/{slug}/invites', [$memberController, 'pending']);
    $router->add('DELETE', '/projects/{slug}/invites/{id}', [$memberController, 'cancel']);
    $router->add('POST', '/projects/{slug}/repo/sync', [$repoController, 'sync']);
    $router->add('GET', '/invites/{token}', [$memberController, 'preview']);
    $router->add('POST', '/invites/{token}/accept', [$memberController, 'accept']);
    $router->add('POST', '/projects/{slug}/reviews', [$reviewController, 'start']);
    $router->add('GET', '/projects/{slug}/reviews', [$reviewController, 'index']);
    $router->add('GET', '/reviews/{id}', [$reviewController, 'show']);
    $router->add('PATCH', '/reviews/{id}', [$reviewController, 'update']);
    $router->add('POST', '/reviews/{id}/submit', [$reviewController, 'submit']);
    $router->add('DELETE', '/reviews/{id}', [$reviewController, 'delete']);
    $router->add('GET', '/me/unlock-status', [$reviewController, 'unlockStatus']);
    $router->add('GET', '/me/projects', [$myController, 'projects']);
    $router->add('POST', '/reviews/{id}/reports', [$reportController, 'create']);
    $router->add('GET', '/projects/{slug}/update-logs', [$feedbackController, 'updateLogs']);
    $router->add('POST', '/projects/{slug}/update-logs', [$feedbackController, 'postUpdateLog']);
    $router->add('GET', '/projects/{slug}/update-log-drafts', [$updateLogDraftController, 'index']);
    $router->add('DELETE', '/update-log-drafts/{id}', [$updateLogDraftController, 'delete']);
    $router->add('PUT', '/reviews/{id}/helpful', [$feedbackController, 'addHelpful']);
    $router->add('DELETE', '/reviews/{id}/helpful', [$feedbackController, 'removeHelpful']);
    $router->add('PATCH', '/reviews/{id}/author-status', [$feedbackController, 'authorStatus']);
    $router->add('PUT', '/pins/{id}/fixed', [$feedbackController, 'addPinFixed']);
    $router->add('DELETE', '/pins/{id}/fixed', [$feedbackController, 'removePinFixed']);
    $router->add('GET', '/projects/{slug}/improvement-chats', [$improvementChatController, 'index']);
    $router->add('DELETE', '/improvement-chats/{id}', [$improvementChatController, 'delete']);
    $router->add('GET', '/me/reviews', [$feedbackController, 'myReviews']);
    $router->add('POST', '/mcp', [$mcpController, 'handle']);
    $router->add('GET', '/mcp', [$mcpController, 'noStream']);
    foreach (['', '/api/mcp'] as $suffix) {
        $router->add('GET', $basePath . '/.well-known/oauth-protected-resource' . $suffix, [$mcpOAuthController, 'resourceMetadata']);
        $router->add('GET', $basePath . '/.well-known/oauth-authorization-server' . $suffix, [$mcpOAuthController, 'serverMetadata']);
    }
    $router->add('POST', '/oauth/register', [$mcpOAuthController, 'register']);
    $router->add('POST', '/oauth/token', [$mcpOAuthController, 'token']);
    $router->add('GET', '/oauth/authorize', [$mcpOAuthController, 'describe']);
    $router->add('POST', '/oauth/authorize', [$mcpOAuthController, 'decide']);
    $router->add('POST', '/me/campus-verification', [$affiliationController, 'sendCampus']);
    $router->add('POST', '/campus-verification/confirm', [$affiliationController, 'confirmCampus']);
    $router->add('GET', '/me/alumni-application', [$affiliationController, 'myApplication']);
    $router->add('POST', '/me/alumni-application', [$affiliationController, 'apply']);
    $router->add('GET', '/admin/alumni-applications', [$affiliationController, 'applications']);
    $router->add('POST', '/admin/alumni-applications/{id}/approve', [$affiliationController, 'approve']);
    $router->add('POST', '/admin/alumni-applications/{id}/reject', [$affiliationController, 'reject']);
    $router->add('GET', '/me/mcp-connections', [$mcpOAuthController, 'connections']);
    $router->add('DELETE', '/me/mcp-connections/{id}', [$mcpOAuthController, 'disconnect']);
    $router->add('POST', '/me/mcp-tokens', [$mcpController, 'issueToken']);
    $router->add('GET', '/me/mcp-tokens', [$mcpController, 'tokens']);
    $router->add('DELETE', '/me/mcp-tokens/{id}', [$mcpController, 'revokeToken']);
    $router->add('GET', '/admin/reports', [$adminController, 'reports']);
    $router->add('PATCH', '/admin/reports/{id}', [$adminController, 'resolveReport']);
    $router->add('PATCH', '/admin/reviews/{id}', [$adminController, 'reviewStatus']);
    $router->add('GET', '/admin/users', [$adminManage, 'users']);
    $router->add('PATCH', '/admin/users/{id}', [$adminManage, 'updateUser']);
    $router->add('DELETE', '/admin/users/{id}', [$adminManage, 'deleteUser']);
    $router->add('GET', '/admin/projects', [$adminManage, 'projects']);
    $router->add('PATCH', '/admin/projects/{id}', [$adminManage, 'updateProject']);
    $router->add('DELETE', '/admin/projects/{id}', [$adminManage, 'deleteProject']);
    $router->add('GET', '/admin/settings', [$adminManage, 'settings']);
    $router->add('PATCH', '/admin/settings', [$adminManage, 'updateSettings']);
    $router->add('GET', '/notifications', [$notificationController, 'index']);
    $router->add('POST', '/notifications/read', [$notificationController, 'read']);
    $router->add('PATCH', '/me', [$notificationController, 'updateMe']);
    $router->add('POST', '/me/email', [$accountController, 'requestEmailChange']);
    $router->add('POST', '/email-change/confirm', [$accountController, 'confirmEmailChange']);
    $router->add('POST', '/me/password', [$accountController, 'changePassword']);
    $router->add('POST', '/me/avatar', [$accountController, 'uploadAvatar']);
    $router->add('DELETE', '/me/avatar', [$accountController, 'removeAvatar']);
    $router->add('GET', '/files/avatars/{name}', [$accountController, 'avatarFile']);
    $router->add('POST', '/projects/{slug}/review-sessions', [$widgetController, 'startSession']);
    $router->add('POST', '/reviews/{id}/pins', [$widgetController, 'createOverlayPin']);
    $router->add('PUT', '/reviews/{id}/pins/order', [$widgetController, 'reorderPins']);
    $router->add('PATCH', '/reviews/{id}/pins/{pinId}', [$widgetController, 'updateOwnPin']);
    $router->add('DELETE', '/reviews/{id}/pins/{pinId}', [$widgetController, 'deleteOwnPin']);
    $router->add('POST', '/reviews/{id}/pins/{pinId}/screenshot', [$widgetController, 'saveOwnScreenshot']);
    $router->add('GET', '/projects/{slug}/insights', [$insightsController, 'show']);
    $router->add('POST', '/projects/{slug}/suggestions', [$suggestionController, 'create']);
    $router->add('GET', '/projects/{slug}/suggestions', [$suggestionController, 'index']);
    $router->add('GET', '/suggestions/{id}', [$suggestionController, 'show']);
    $router->add('PATCH', '/suggestion-items/{id}', [$suggestionController, 'decide']);
    $router->add('GET', '/projects/{slug}/frame-check', [$frameCheckController, 'show']);
    $router->add('GET', '/projects/{slug}/widget', [$widgetSettingsController, 'show']);
    $router->add('PATCH', '/projects/{slug}/widget', [$widgetSettingsController, 'update']);
    $router->add('PUT', '/projects/{slug}/origins', [$widgetSettingsController, 'origins']);
    $router->add('POST', '/projects/{slug}/widget-key', [$widgetSettingsController, 'regenerateKey']);
    $router->add('GET', '/files/pins/{name}', [$fileController, 'pin']);
    $router->add('GET', '/files/projects/{name}', [$thumbnailController, 'file']);
    $router->add('POST', '/projects/{slug}/thumbnail', [$thumbnailController, 'refresh']);
    $router->add('POST', '/projects/{slug}/thumbnail/image', [$thumbnailController, 'upload']);
    $router->add('DELETE', '/projects/{slug}/thumbnail/image', [$thumbnailController, 'remove']);
    foreach (['/widget/session', '/widget/events', '/widget/pins', '/widget/pins/{id}', '/widget/pins/{id}/screenshot'] as $path) {
        $router->add('OPTIONS', $path, [$widgetController, 'preflight']);
    }
    $router->add('POST', '/widget/session', [$widgetController, 'session']);
    $router->add('POST', '/widget/events', [$widgetController, 'events']);
    $router->add('POST', '/widget/pins', [$widgetController, 'createPin']);
    $router->add('DELETE', '/widget/pins/{id}', [$widgetController, 'deletePin']);
    $router->add('POST', '/widget/pins/{id}/screenshot', [$widgetController, 'screenshot']);
    $router->add('GET', '/recommendations/review-targets', [$recommendationController, 'reviewTargets']);
    $router->add('POST', '/recommendations/{id}/click', [$recommendationController, 'click']);
    $router->add('GET', '/admin/dashboard', [$dashboardController, 'show']);
    $router->add('GET', '/admin/export/{table}', [$exportController, 'show']);
    // {userId}より先に置く（先に合った行が使われる）
    $router->add('DELETE', '/projects/{slug}/members/me', [$memberController, 'leave']);
    $router->add('DELETE', '/projects/{slug}/members/{userId}', [$memberController, 'remove']);

    (new App($router, $csrf, $logger, $maxBody))->handle($request)->send();
} catch (Throwable $e) {
    // 設定の読み込みやDBの接続で失敗しても、JSONのserver_errorを返す（詳細はログにだけ出す）
    $logger->error('bootstrap_failed', ['error' => $e::class, 'message' => $e->getMessage()]);
    Response::fromException(HttpException::serverError())->send();
}
