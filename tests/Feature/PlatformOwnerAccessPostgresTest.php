<?php

namespace Tests\Feature;

use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Tests\Support\ApiPostgresTest;

class PlatformOwnerAccessPostgresTest extends ApiPostgresTest
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.pgsql_provisioner.database' => getenv('CASELANTERN_TEST_DATABASE'),
            'platform.owner_tenant_id' => $this->pair['a']['tenant_id'], 'platform.owner_user_id' => $this->pair['a']['user_id']]);
        DB::purge('pgsql_provisioner');
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function selected(): array
    {
        return [...$this->headers, 'X-CaseLantern-Tenant' => $this->pair['b']['tenant_id']];
    }

    private function prepare(): string
    {
        $this->postJson($this->url('platform/tenant-access'), ['tenant_id' => $this->pair['b']['tenant_id']], $this->headers)->assertNoContent();

        return $this->getJson($this->url('me'), $this->selected())->assertOk()->assertJsonPath('user.tenant_id', $this->pair['b']['tenant_id'])->json('user.id');
    }

    public function test_owner_switches_and_edits_without_exposing_an_employee_or_transferring_authority(): void
    {
        $this->getJson($this->url('platform/tenants?q='.$this->pair['b']['slug']), $this->headers)->assertOk()->assertJsonPath('data.0.id', $this->pair['b']['tenant_id'])->assertJsonPath('home_tenant_id', $this->pair['a']['tenant_id']);
        $this->getJson($this->url('me'), $this->selected())->assertStatus(409);
        $actor = $this->prepare();
        $this->assertSame($actor, $this->prepare());
        $this->getJson($this->url('capabilities'), $this->selected())->assertJsonFragment(['platform.tenants.switch']);
        $this->getJson($this->url('admin/users'), $this->selected())->assertJsonMissing(['id' => $actor]);
        $this->getJson($this->url('admin/users/'.$actor), $this->selected())->assertNotFound();
        $client = $this->postJson($this->url('clients'), ['name' => 'Owner created client', 'client_type' => 'business', 'primary_contact' => ['name' => 'Synthetic contact', 'email' => 'contact@example.test']], $this->selected())->assertCreated()->json('data');
        $this->patchJson($this->url('clients/'.$client['id']), ['name' => 'Owner edited client', 'updated_at' => $client['updated_at']], $this->selected())->assertOk()->assertJsonPath('data.name', 'Owner edited client');
        $contact = DB::table('contacts')->where('client_id', $client['id'])->value('id');
        $ticket = $this->postJson($this->url('tickets'), ['client_id' => $client['id'], 'contact_id' => (string) $contact, 'subject' => 'Owner ticket', 'description' => 'Synthetic ticket'], $this->selected())->assertCreated()->json('data');
        $this->postJson($this->url('tickets/'.$ticket['id'].'/comments'), ['body' => 'Owner comment'], $this->selected())->assertCreated()->assertJsonPath('data.user_id', $actor);
        $this->assertSame($this->pair['a']['user_id'], (string) DB::table('users')->where('id', $actor)->value('platform_owner_id'));
        $this->assertSame($actor, (string) DB::table('ticket_activities')->where('ticket_id', $ticket['id'])->value('user_id'));
        $this->getJson($this->url('assignees'), $this->selected())->assertJsonMissing(['id' => $actor]);
        $this->getJson($this->url('clients/'.$client['id']), $this->headers)->assertNotFound();
        $this->getJson($this->url('me', 'b'), $this->headers)->assertUnauthorized();
        $this->getJson($this->url('me'), $this->headers)->assertOk()->assertJsonPath('user.id', $this->pair['a']['user_id']);
        $this->postJson($this->url('logout'), [], $this->selected())->assertNoContent();
        $this->getJson($this->url('me'), $this->selected())->assertUnauthorized();
        $this->getJson($this->url('me'), $this->headers)->assertUnauthorized();
    }

    public function test_user_view_applies_real_permissions_and_keeps_owner_controls_separate(): void
    {
        $this->prepare();
        DB::table('users')->where('id', $this->pair['b']['user_id'])->update(['role' => 'technician']);
        $view = [...$this->selected(), 'X-CaseLantern-User' => $this->pair['b']['user_id']];
        $this->getJson($this->url('me'), $view)->assertOk()->assertJsonPath('user.id', $this->pair['b']['user_id'])->assertJsonPath('user.role', 'technician')->assertJsonPath('platform_owner', true);
        $caps = $this->getJson($this->url('capabilities'), $view)->assertOk()->json('data');
        $this->assertNotContains('users.manage', $caps);
        $this->assertNotContains('platform.tenants.switch', $caps);
        $this->getJson($this->url('admin/users'), $view)->assertForbidden();
        $this->getJson($this->url('platform/tenants'), $view)->assertForbidden();
        $this->getJson($this->url('platform/users?tenant_id='.$this->pair['b']['tenant_id']), $view)->assertForbidden();
        $this->getJson($this->url('platform/users?tenant_id='.$this->pair['b']['tenant_id']), $this->headers)->assertOk()->assertJsonPath('data.0.id', $this->pair['b']['user_id']);
        $this->getJson($this->url('capabilities'), $this->selected())->assertJsonFragment(['users.manage']);
        $this->getJson($this->url('me'), [...$view, 'X-CaseLantern-User' => $this->pair['a']['user_id']])->assertNotFound();
        $this->getJson($this->url('me'), [...$view, 'X-CaseLantern-User' => '9223372036854775808'])->assertUnprocessable();
        $this->getJson($this->url('me'), $view)->assertOk();
        DB::table('users')->where('id', $this->pair['b']['user_id'])->update(['active' => false]);
        $this->getJson($this->url('me'), $view)->assertNotFound();
        $this->getJson($this->url('me'), $this->headers)->assertOk();
    }

    public function test_user_view_writes_use_selected_identity_and_logout_revokes_original_session(): void
    {
        $this->prepare();
        $view = [...$this->selected(), 'X-CaseLantern-User' => $this->pair['b']['user_id']];
        Log::spy();
        $client = $this->postJson($this->url('clients'), ['name' => 'User view client', 'client_type' => 'business', 'primary_contact' => ['name' => 'Contact', 'email' => 'contact@example.test']], $view)->assertCreated()->json('data');
        $contact = DB::table('contacts')->where('client_id', $client['id'])->value('id');
        $ticket = $this->postJson($this->url('tickets'), ['client_id' => $client['id'], 'contact_id' => (string) $contact, 'subject' => 'User view ticket', 'description' => 'Synthetic ticket'], $view)->assertCreated()->json('data');
        $this->assertSame($this->pair['b']['user_id'], $ticket['created_by_user_id']);
        $this->postJson($this->url('tickets/'.$ticket['id'].'/claim'), [], $view)->assertOk()->assertJsonPath('data.assigned_user_id', $this->pair['b']['user_id']);
        $this->getJson($this->url('tickets?view=my'), $view)->assertOk()->assertJsonPath('data.0.id', $ticket['id']);
        Log::shouldHaveReceived('info')->with('Platform owner user-view action.', \Mockery::on(fn ($context) => $context['owner_id'] === $this->pair['a']['user_id'] && $context['effective_user_id'] === $this->pair['b']['user_id']))->atLeast()->once();
        $this->postJson($this->url('logout'), [], $view)->assertNoContent();
        $this->getJson($this->url('me'), $view)->assertUnauthorized();
        $this->getJson($this->url('me'), $this->headers)->assertUnauthorized();
    }

    public function test_local_admin_cannot_discover_or_manage_the_hidden_owner(): void
    {
        $actor = $this->prepare();
        $hidden = DB::table('users')->where('id', $actor)->first();
        $this->postJson($this->url('login', 'b'), ['email' => $hidden->email, 'password' => $hidden->password])->assertUnauthorized();
        $login = $this->postJson($this->url('login', 'b'), ['email' => 'shared@example.test', 'password' => 'Synthetic fixture password only'])->assertOk();
        $local = ['Authorization' => 'Bearer '.$login->json('access_token')];
        $this->getJson($this->url('admin/users', 'b'), $local)->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('admin/users/'.$actor, 'b'), $local)->assertNotFound();
        $this->getJson($this->url('me', 'b'), [...$local, 'X-CaseLantern-Tenant' => $this->pair['a']['tenant_id']])->assertForbidden();
        $this->getJson($this->url('me', 'b'), [...$local, 'X-CaseLantern-User' => $this->pair['b']['user_id']])->assertForbidden();
        $version = DB::table('users')->where('id', $this->pair['b']['user_id'])->value('updated_at');
        $this->postJson($this->url('admin/users/'.$this->pair['b']['user_id'].'/deactivate', 'b'), ['updated_at' => $version], $local)->assertConflict();
    }

    public function test_forged_selection_and_owner_revocation_are_rejected(): void
    {
        $this->prepare();
        config(['platform.owner_user_id' => $this->pair['b']['user_id']]);
        $this->getJson($this->url('me'), $this->selected())->assertForbidden();
        $this->getJson($this->url('platform/tenants'), $this->headers)->assertForbidden();
        $this->postJson($this->url('platform/tenant-access'), ['tenant_id' => $this->pair['b']['tenant_id']], $this->headers)->assertForbidden();
        config(['platform.owner_user_id' => $this->pair['a']['user_id']]);
        $this->role('technician');
        $this->getJson($this->url('me'), $this->selected())->assertForbidden();
        $this->role('administrator');
        DB::table('users')->where('id', $this->pair['a']['user_id'])->update(['active' => false]);
        $this->getJson($this->url('me'), $this->selected())->assertUnauthorized();
    }

    public function test_owner_can_access_inactive_tenant_but_password_changes_invalidate_access(): void
    {
        $this->fixtures->inTenant(DB::connection('pgsql_migrator'), $this->pair['b'], fn ($db) => $db->table('tenants')->where('id', $this->pair['b']['tenant_id'])->update(['active' => false]));
        $this->prepare();
        $this->getJson($this->url('platform/tenants'), $this->selected())->assertOk()->assertJsonPath('selected.active', false);
        $this->getJson($this->url('me', 'b'), $this->headers)->assertNotFound();
        $this->role('administrator');
        DB::table('users')->where('id', $this->pair['a']['user_id'])->update(['password' => password_hash('Changed synthetic password', PASSWORD_BCRYPT)]);
        $this->getJson($this->url('me'), $this->selected())->assertUnauthorized();
    }
}
