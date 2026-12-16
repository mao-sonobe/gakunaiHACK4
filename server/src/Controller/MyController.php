<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\NotificationService;
use Fbp\Service\ProjectService;
use Fbp\Service\ReviewService;

/** マイページ（S-12）の自分の作品と、レビューを待っている作品 */
final class MyController
{
    public function __construct(
        private ProjectService $projects,
        private ReviewService $reviews,
        private NotificationService $notifications,
        private AuthService $auth,
    ) {
    }

    public function projects(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        $locked = array_column($this->reviews->unlockStatus($user), 'locked_count', 'project_slug');
        $unread = $this->notifications->unreadReviewsByProject($user);
        return Response::data(array_map(static fn (array $p) => $p + [
            'locked_review_count' => (int)($locked[$p['slug']] ?? 0),
            'unread_review_count' => $unread[$p['slug']] ?? 0,
        ], $this->projects->mine($user)));
    }

    public function reviewTargets(Request $request): Response
    {
        return Response::data($this->projects->reviewTargets($this->auth->requireCurrentUser(), (int)($request->query['limit'] ?? 6)));
    }
}
