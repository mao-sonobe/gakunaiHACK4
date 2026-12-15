<?php

declare(strict_types=1);

// bin/ のスクリプト共通の準備
use Fbp\Support\Config;
use Fbp\Support\Db;

$root = dirname(__DIR__);
is_file($root . '/vendor/autoload.php') ? require $root . '/vendor/autoload.php' : require $root . '/src/autoload.php';

$config = Config::load($root . '/config/config.php');
$pdo = Db::connect($config->require(in_array('--test', $argv ?? [], true) ? 'test_db' : 'db'));
