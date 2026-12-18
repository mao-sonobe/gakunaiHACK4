<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AccountService;
use Fbp\Service\AffiliationService;
use Fbp\Service\AuthService;

final class AuthController
{
    public function __construct(private AuthService $auth, private Csrf $csrf, private AffiliationService $affiliation)
    {
    }

    /** S-04。在学中なら大学のアドレスに確認のメールを送り、卒業したならOB・OGの申請も一緒に作る */
    public function register(Request $request): Response
    {
        $b = $request->json();
        $status = $b['status'] ?? 'student';
        if (!in_array($status, ['student', 'alumni'], true)) {
            throw HttpException::validation(['status' => '在学中か卒業したかを選んでください']);
        }
        [$alumni, $errors] = $status === 'alumni' ? $this->affiliation->checkAlumni($b) : [null, []];
        $user = $this->auth->register(
            (string)($b['email'] ?? ''),
            (string)($b['password'] ?? ''),
            (string)($b['display_name'] ?? ''),
            $status === 'student',
            $errors,
        );
        $out = ['user' => self::present($user) + ['popular' => false], 'csrf_token' => $this->csrf->token()];
        if ($alumni !== null) {
            $out['alumni_application'] = $this->affiliation->applyAlumni($user, $alumni);
        } else {
            try {
                $out['campus_verification_sent_to'] = $this->affiliation->sendCampusVerification($user, (string)$user['email'])['email'];
            } catch (\Throwable $e) {
                // 登録はできている。メールが送れなくても、マイページの所属からもう一度送れる
                error_log('campus verification mail failed: ' . $e->getMessage());
                $out['campus_verification_sent_to'] = null;
            }
        }
        return Response::data($out, 201);
    }

    public function login(Request $request): Response
    {
        $b = $request->json();
        $user = $this->auth->login((string)($b['email'] ?? ''), (string)($b['password'] ?? ''));
        return Response::data(['user' => self::present($user) + ['popular' => $this->affiliation->isPopular((int)$user['id'])], 'csrf_token' => $this->csrf->token()]);
    }

    public function logout(Request $request): Response
    {
        $this->auth->logout();
        return Response::noContent();
    }

    public function me(Request $request): Response
    {
        $user = $this->auth->currentUser();
        $out = $user === null ? null : self::present($user) + ['popular' => $this->affiliation->isPopular((int)$user['id'])];
        return Response::data(['user' => $out, 'csrf_token' => $this->csrf->token()]);
    }

    /** 画面に返してよい項目だけ（password_hashなどは返さない） @param array<string, mixed> $u @return array<string, mixed> */
    public static function present(array $u): array
    {
        return [
            'id' => (string)$u['id'],
            'email' => $u['email'],
            'display_name' => $u['display_name'],
            'role' => $u['role'],
            'affiliation' => $u['affiliation'],
            'grade' => $u['grade'] === null ? null : (int)$u['grade'],
            'email_verified' => $u['email_verified_at'] !== null,
            'bio' => $u['bio'],
            'notify_email' => (int)$u['notify_email'] === 1,
            'password_set' => (int)($u['password_set'] ?? 1) === 1,
            'avatar_url' => AccountService::avatarUrl($u),
        ];
    }
}
