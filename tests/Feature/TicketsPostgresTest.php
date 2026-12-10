<?php

namespace Tests\Feature;

use App\Auth\BearerTokens;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Support\ApiPostgresTest;

class TicketsPostgresTest extends ApiPostgresTest
{
    private function inputTicket(): array
    {
        $this->role('administrator');
        $tenant = $this->pair['a']['tenant_id'];
        $client = DB::table('clients')->insertGetId(['tenant_id' => $tenant, 'name' => 'Client', 'client_type' => 'business']);
        $contact = DB::table('contacts')->insertGetId(['tenant_id' => $tenant, 'client_id' => $client, 'name' => 'Contact', 'phone' => '555-0100', 'is_primary' => true]);

        return ['client_id' => (string) $client, 'contact_id' => (string) $contact, 'subject' => 'Network failure', 'description' => 'Router cannot connect'];
    }

    public function test_creation_edits_audit_filters_and_historical_contact_information(): void
    {
        $body = $this->inputTicket();
        $ticket = $this->postJson($this->url('tickets'), $body, $this->headers)->assertCreated()->assertJsonPath('data.status', 'open')->json('data');
        $this->assertIsString($ticket['ticket_number']);
        $this->assertSame(1, DB::table('ticket_activities')->where('ticket_id', $ticket['id'])->count());
        $this->getJson($this->url('tickets?q=CL-'.str_pad($ticket['ticket_number'], 6, '0', STR_PAD_LEFT)), $this->headers)->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('tickets?q=router'), $this->headers)->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('tickets?view=my'), $this->headers)->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('tickets?view=unassigned&priority=normal'), $this->headers)->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('tickets?sort=bad'), $this->headers)->assertUnprocessable();
        $this->getJson($this->url('tickets?q=999999999999999999999999'), $this->headers)->assertUnprocessable();
        DB::table('contacts')->where('id', $body['contact_id'])->update(['phone' => '555-0200', 'active' => false]);
        $this->getJson($this->url('tickets/'.$ticket['id']), $this->headers)->assertJsonPath('data.contact.phone', '555-0200')->assertJsonPath('data.contact.active', false);
        $this->patchJson($this->url('tickets/'.$ticket['id']), ['description' => 'Corrected description', 'updated_at' => $ticket['updated_at']], $this->headers)->assertOk();
        $this->patchJson($this->url('tickets/'.$ticket['id']), ['subject' => 'Stale', 'updated_at' => $ticket['updated_at']], $this->headers)->assertConflict();
        $this->postJson($this->url('tickets'), $body, $this->headers)->assertUnprocessable();
        $this->assertSame(2, DB::table('ticket_activities')->where('ticket_id', $ticket['id'])->count());
    }

    public function test_generic_edits_cannot_bypass_assignment_status_or_identity_rules(): void
    {
        $body = $this->inputTicket();
        $other = $this->inputTicket();
        $this->postJson($this->url('tickets'), [...$body, 'contact_id' => $other['contact_id']], $this->headers)->assertUnprocessable();
        $ticket = $this->postJson($this->url('tickets'), $body, $this->headers)->assertCreated()->json('data');
        foreach (['status' => 'closed', 'assigned_user_id' => $this->pair['a']['user_id'], 'tenant_id' => $this->pair['b']['tenant_id'], 'closed_at' => now()->toISOString()] as $field => $value) {
            $this->patchJson($this->url('tickets/'.$ticket['id']), [$field => $value, 'updated_at' => $ticket['updated_at']], $this->headers)->assertUnprocessable();
        }
        $this->patchJson($this->url('tickets/'.$ticket['id']), ['client_id' => $other['client_id'], 'updated_at' => $ticket['updated_at']], $this->headers)->assertUnprocessable();
        $this->role('technician');
        $this->postJson($this->url('tickets'), [...$body, 'assigned_user_id' => $this->pair['b']['user_id']], $this->headers)->assertForbidden();
        $this->postJson($this->url('tickets'), [...$body, 'assigned_user_id' => $this->pair['a']['user_id']], $this->headers)->assertCreated();
        $this->getJson($this->url('tickets/999999999999999999999999'), $this->headers)->assertNotFound();
    }

    public function test_search_vector_tracks_edits_without_changing_audit_or_search_semantics(): void
    {
        $body = $this->inputTicket();
        $ticket = $this->postJson($this->url('tickets'), [...$body, 'subject' => 'Routers disconnecting', 'description' => 'Wireless outages'], $this->headers)->assertCreated()->json('data');
        $this->assertArrayNotHasKey('search_vector', $ticket);
        foreach (['router', 'wireless', 'router wireless'] as $q) {
            $this->getJson($this->url('tickets?q='.urlencode($q)), $this->headers)->assertOk()->assertJsonPath('meta.total', 1);
        }
        $this->getJson($this->url('tickets?q=the'), $this->headers)->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('tickets?q=zzznomatchzz'), $this->headers)->assertOk()->assertJsonPath('meta.total', 0);
        $updated = $this->patchJson($this->url('tickets/'.$ticket['id']), ['subject' => 'Printer jam', 'description' => 'Toner replacement', 'updated_at' => $ticket['updated_at']], $this->headers)->assertOk()->json('data');
        $this->getJson($this->url('tickets?q=wireless'), $this->headers)->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('tickets?q=toner'), $this->headers)->assertJsonPath('meta.total', 1);
        $this->patchJson($this->url('tickets/'.$ticket['id']), ['search_vector' => 'forged', 'updated_at' => $updated['updated_at']], $this->headers)->assertUnprocessable();
        foreach (DB::table('ticket_activities')->where('ticket_id', $ticket['id'])->get() as $activity) {
            $this->assertArrayNotHasKey('search_vector', json_decode($activity->new_values, true));
            if ($activity->old_values !== null) {
                $this->assertArrayNotHasKey('search_vector', json_decode($activity->old_values, true));
            }
        }
        $this->assertSame(2, DB::table('ticket_activities')->where('ticket_id', $ticket['id'])->count());
        $this->deleteJson($this->url('tickets/'.$ticket['id']), ['updated_at' => $updated['updated_at']], $this->headers)->assertNoContent();
        $this->getJson($this->url('tickets?q=toner&status=all'), $this->headers)->assertJsonPath('meta.total', 0);
    }

    public function test_collection_names_and_search_remain_current_bounded_and_tenant_scoped(): void
    {
        $body = $this->inputTicket();
        $ticket = $this->postJson($this->url('tickets'), $body, $this->headers)->assertCreated()->json('data');
        DB::table('clients')->where('id', $body['client_id'])->update(['name' => 'Renamed historical client', 'active' => false]);
        foreach (['administrator', 'manager', 'technician'] as $role) {
            $this->role($role);
            $list = $this->getJson($this->url('tickets?q=router&per_page=1'), $this->headers)->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.client_name', 'Renamed historical client')->json('data');
            $this->assertArrayNotHasKey('search_vector', $list[0]);
            $this->assertArrayNotHasKey('description', $list[0]);
        }
        DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$this->pair['b']['tenant_id']]);
        $token = app(BearerTokens::class)->issue(User::findOrFail($this->pair['b']['user_id']));
        $otherHeaders = ['Authorization' => 'Bearer '.$token['access_token']];
        $this->getJson($this->url('tickets?q=router', 'b'), $otherHeaders)->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('tickets?client_id='.$body['client_id'], 'b'), $otherHeaders)->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('tickets/'.$ticket['id'], 'b'), $otherHeaders)->assertNotFound();
    }

    public function test_client_name_enrichment_queries_only_the_returned_page(): void
    {
        for ($i = 0; $i < 3; $i++) {
            $body = $this->inputTicket();
            $this->postJson($this->url('tickets'), $body, $this->headers)->assertCreated();
        }
        DB::flushQueryLog();
        DB::enableQueryLog();
        try {
            $response = $this->getJson($this->url('tickets?per_page=1&page=3'), $this->headers)->assertOk()->assertJsonPath('meta.total', 3)->assertJsonCount(1, 'data');
            $nameQueries = array_values(array_filter(DB::getQueryLog(), fn ($query) => str_contains($query['query'], 'from "clients"')));
            $this->assertCount(1, $nameQueries);
            $this->assertSame([(string) $this->pair['a']['tenant_id'], $response->json('data.0.client_id')], array_map('strval', $nameQueries[0]['bindings']));
            $this->assertSame('Client', $response->json('data.0.client_name'));
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    }
}
