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

    /** PATCH /me。今はメール通知の設定だけ（プロフィールは別の段で足す） */
    public function updateMe(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        $b = $request->json();
        if (array_key_exists('notify_email', $b)) {
            if (!is_bool($b['notify_email'])) {
                throw HttpException::validation(['notify_email' => 'true か false で送ってください']);
            }
            $this->notifications->setEmail($user, $b['notify_email']);
        }
        return Response::data(['notify_email' => (bool)($b['notify_email'] ?? (int)$user['notify_email'] === 1)]);
    }
}
