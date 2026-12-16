<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ReviewService;

/** 公開ディレクトリの外に置いた画像を、見る権限を確かめてから返す（docs/09_security_privacy.md の3章） */
final class FileController
{
    public function __construct(private ReviewService $reviews, private AuthService $auth, private string $uploadDir)
    {
    }

    public function pin(Request $request): Response
    {
        if (!preg_match('/^(\d+)\.jpg$/', $request->param('name'), $m)) {
            throw HttpException::notFound();
        }
        $path = $this->reviews->pinScreenshotPath((int)$m[1], $this->auth->currentUser());
        $file = $this->uploadDir . '/' . $path;
        if (!is_file($file)) {
            throw HttpException::notFound();
        }
        return new Response(200, (string)file_get_contents($file), [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'private, max-age=3600',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
