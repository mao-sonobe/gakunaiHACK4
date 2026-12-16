<?php

declare(strict_types=1);

namespace Fbp\OAuth;

/** GoogleとGitHubのAPIを呼ぶ口。テストでは差し替える */
interface HttpClient
{
    /**
     * @param array<string, string> $headers
     * @param array<string, string>|null $form あればPOST（application/x-www-form-urlencoded）、なければGET
     * @return array<mixed> JSONの中身。つながらない、または200以外ならRuntimeException
     */
    public function json(string $url, array $headers = [], ?array $form = null): array;
}
