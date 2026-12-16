<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Service\PasswordPolicy;
use PHPUnit\Framework\TestCase;

final class PasswordPolicyTest extends TestCase
{
    private string $file;

    protected function setUp(): void
    {
        $this->file = (string)tempnam(sys_get_temp_dir(), 'pw');
    }

    protected function tearDown(): void
    {
        unlink($this->file);
    }

    public function test長さの境目(): void
    {
        $p = new PasswordPolicy(10, []);
        self::assertNotNull($p->problem('123456789'));
        self::assertNull($p->problem('1234567890'));
    }

    public function testよく使われるものは改行や大文字小文字が違っても断る(): void
    {
        file_put_contents($this->file, "password123\r\n\r\nQwertyuiop\r\n");
        $p = PasswordPolicy::fromFile(10, $this->file);
        self::assertNotNull($p->problem('Password123'));
        self::assertNotNull($p->problem('qwertyuiop'));
        self::assertNull($p->problem('correct horse battery'));
    }

    public function test一覧が空なら例外(): void
    {
        $this->expectException(\RuntimeException::class);
        PasswordPolicy::fromFile(10, $this->file);
    }
}
