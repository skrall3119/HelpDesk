<?php

namespace Tests\Feature;

use Tests\TestCase;

class FrontendShellTest extends TestCase
{
    public function test_the_root_serves_the_static_frontend_shell(): void
    {
        $this->withoutVite();

        $response = $this->get('/');

        $response->assertStatus(200)
            ->assertViewIs('app')
            ->assertSee('id="app"', false)
            ->assertSee('CaseLantern');
    }
}
