<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Tests\Support\ApiPostgresTest;

class PlatformTenantsPostgresTest extends ApiPostgresTest
{
    private ?array $created = null;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.pgsql_provisioner.database' => getenv('CASELANTERN_TEST_DATABASE')]);
        DB::purge('pgsql_provisioner');
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    protected function tearDown(): void
    {
        while (DB::connection()->transactionLevel() > 0) {
            DB::rollBack();
        }
        if ($this->created) {
            $this->fixtures->inTenant(DB::connection('pgsql_migrator'), $this->created, function ($connection): void {
                $connection->table('users')->where('tenant_id', $this->created['tenant_id'])->delete();
                $connection->table('tenants')->where('id', $this->created['tenant_id'])->delete();
            });
        }
        DB::purge('pgsql_provisioner');
        parent::tearDown();
    }

    private function owner(): void
    {
        config(['platform.owner_tenant_id' => $this->pair['a']['tenant_id'], 'platform.owner_user_id' => $this->pair['a']['user_id']]);
    }

    private function payload(): array
    {
        return ['name' => 'New organization', 'slug' => 'wizard-'.bin2hex(random_bytes(8)),
            'admin_name' => 'First administrator', 'admin_email' => 'FIRST@example.test',
            'password' => 'Synthetic initial password', 'password_confirmation' => 'Synthetic initial password'];
    }

    public function test_ordinary_admin_and_forged_owner_fields_cannot_provision(): void
    {
        $this->getJson($this->url('platform/tenant-setup'))->assertUnauthorized();
        $this->postJson($this->url('platform/tenants'), $this->payload(), $this->headers)->assertForbidden();
        $this->getJson($this->url('platform/tenant-setup'), $this->headers)->assertForbidden();
        $this->owner();
        config(['platform.owner_tenant_id' => $this->pair['b']['tenant_id']]);
        $this->postJson($this->url('platform/tenants'), $this->payload(), $this->headers)->assertForbidden();
        $this->owner();
        $this->postJson($this->url('platform/tenants'), [...$this->payload(), 'role' => 'platform-owner'], $this->headers)->assertUnprocessable();
        $this->role('technician');
        $this->getJson($this->url('platform/tenant-setup'), $this->headers)->assertForbidden();
    }

    public function test_owner_creates_isolated_tenant_and_admin_atomically_without_transferring_owner_access(): void
    {
        $this->owner();
        $this->getJson($this->url('capabilities'), $this->headers)->assertJsonFragment(['platform.tenants.create']);
        $this->getJson($this->url('platform/tenant-setup'), $this->headers)->assertJsonPath('data.base_domain', 'example.test');
        $data = $this->payload();
        $response = $this->postJson($this->url('platform/tenants'), $data, $this->headers)->assertCreated();
        $this->created = $response->json('data');
        $response->assertJsonPath('data.login_url', 'https://'.$data['slug'].'.example.test/');
        $this->postJson($this->url('platform/tenants'), $data, $this->headers)->assertConflict();
        $login = $this->postJson('http://'.$data['slug'].'.example.test/api/v1/login', ['email' => 'first@example.test', 'password' => $data['password']])->assertOk();
        $newHeaders = ['Authorization' => 'Bearer '.$login->json('access_token')];
        $this->getJson('http://'.$data['slug'].'.example.test/api/v1/platform/tenant-setup', $newHeaders)->assertForbidden();
        $this->getJson($this->url('me'), $newHeaders)->assertUnauthorized();
        $this->getJson($this->url('me'), $this->headers)->assertOk()->assertJsonPath('user.id', $this->pair['a']['user_id']);
    }

    public function test_invalid_inputs_and_unconfigured_connection_fail_without_creating_a_tenant(): void
    {
        $this->owner();
        foreach ([['slug' => 'admin'], ['slug' => 'Bad.Slug'], ['name' => '  '], ['password' => 'short'], ['password_confirmation' => 'mismatch'], ['password' => str_repeat('é', 37), 'password_confirmation' => str_repeat('é', 37)]] as $invalid) {
            $this->postJson($this->url('platform/tenants'), [...$this->payload(), ...$invalid], $this->headers)->assertUnprocessable();
        }
        config(['database.connections.pgsql_provisioner.username' => null]);
        $this->postJson($this->url('platform/tenants'), $this->payload(), $this->headers)->assertStatus(503);
    }

    public function test_runtime_cannot_execute_provisioning_and_provisioner_cannot_read_tenants(): void
    {
        try {
            DB::connection('pgsql_provisioner')->select('SELECT * FROM public.tenants');
            $this->fail('Provisioning role must not read tenant data.');
        } catch (QueryException $exception) {
            $this->assertSame('42501', (string) $exception->getCode());
        }
        $this->expectException(QueryException::class);
        DB::select('SELECT * FROM public.provision_platform_tenant(?, ?, ?, ?, ?)', array_fill(0, 5, 'denied'));
    }

    public function test_failure_creating_first_admin_rolls_back_the_organization(): void
    {
        $slug = 'atomic-'.bin2hex(random_bytes(8));
        try {
            DB::connection('pgsql_provisioner')->select('SELECT * FROM public.provision_platform_tenant(?, ?, ?, ?, ?)',
                ['Atomic test', $slug, 'Admin', ' invalid@example.test ', password_hash('Synthetic fixture password', PASSWORD_BCRYPT)]);
            $this->fail('Invalid email whitespace must fail the user insert.');
        } catch (QueryException $exception) {
            $this->assertSame('23514', (string) $exception->getCode());
        }
        $this->assertNull(DB::selectOne('SELECT * FROM public.lookup_tenant(?)', [$slug]));
    }
}
