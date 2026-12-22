<?php

namespace Tests\Unit;

use App\Auth\Capabilities;
use App\Models\User;
use PHPUnit\Framework\TestCase;

class CapabilitiesTest extends TestCase
{
    public function test_an_unrecognized_role_has_no_capabilities(): void
    {
        $user = new User;
        $user->role = 'unknown';

        $this->assertSame([], Capabilities::for($user));
    }
}
