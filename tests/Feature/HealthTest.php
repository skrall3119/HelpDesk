<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\TestCase;

class HealthTest extends TestCase
{
    public function test_readiness_checks_the_default_connection_without_tenant_context(): void
    {
        $this->getJson('/up')->assertOk()->assertExactJson(['status' => 'up']);
    }

    public function test_probe_failure_is_redacted_in_both_representations(): void
    {
        config(['app.debug' => false]);
        DB::shouldReceive('selectOne')->twice()->with('select 1')->andThrow(new RuntimeException('sensitive database details'));
        $this->getJson('/up')->assertStatus(500)->assertExactJson(['status' => 'down']);
        $this->get('/up')->assertStatus(500)->assertDontSee('sensitive database details');
    }
}
