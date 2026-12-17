<?php

declare(strict_types=1);

namespace Fbp\OAuth;

use Fbp\Support\Config;

final class ProviderFactory
{
    /** config.phpにIDと秘密の両方があるサービスだけ使える @return array<string, Provider> */
    public static function make(Config $config, HttpClient $http): array
    {
        $out = [];
        foreach (['google' => GoogleProvider::class, 'github' => GitHubProvider::class] as $name => $class) {
            $id = (string)$config->get("oauth.{$name}.client_id", '');
            $secret = (string)$config->get("oauth.{$name}.client_secret", '');
            if ($id !== '' && $secret !== '') {
                $out[$name] = new $class($id, $secret, $http);
            }
        }
        return $out;
    }
}
