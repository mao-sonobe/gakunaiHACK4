<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\NotificationService;

final class NotificationController
{
    public function __construct(private NotificationService $notifications, private AuthService $auth)
    {
    }

    public function index(Request $request): Response
    {
        $out = $this->notifications->list($this->auth->requireCurrentUser(), $request->query);
        return Response::data($out['data'], 200, $out['meta']);
    }

    public function read(Request $request): Response
    {
        return Response::data(['unread_count' => $this->notifications->markRead($this->auth->requireCurrentUser(), $request->json())]);
    }

    /** PATCH /me：プロフィールとメール通知の設定 */
    public function updateMe(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        $b = $request->json();
        // 先に全部の項目を確かめる。どれかが入力エラーなら、メール通知の設定も変えない
        if (array_key_exists('notify_email', $b) && !is_bool($b['notify_email'])) {
            throw HttpException::validation(['notify_email' => 'trueかfalseで送ってください']);
        }
        $profile = $this->auth->checkProfile($user, $b);
        if (array_key_exists('notify_email', $b)) {
            $this->notifications->setEmail($user, $b['notify_email']);
        }
        return Response::data(AuthController::present($this->auth->saveProfile($user, $profile)));
    }
}
