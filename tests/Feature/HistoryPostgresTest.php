<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\Support\ApiPostgresTest;
use Tests\Support\TicketFixture;

class HistoryPostgresTest extends ApiPostgresTest
{
    use TicketFixture;

    public function test_rejected_request_rolls_back_the_ticket_and_its_audit_entry(): void
    {
        $ticket = $this->ticketFixture();
        Route::middleware(['api', 'auth:api'])->post('/api/v1/test-ticket-rollback', function () use ($ticket) {
            DB::table('tickets')->where('id', $ticket->id)->update(['description' => 'Uncommitted']);
            $this->assertSame(2, DB::table('ticket_activities')->where('ticket_id', $ticket->id)->count());
            abort(422, 'Rejected');
        });
        $this->postJson($this->url('test-ticket-rollback'), [], $this->headers)->assertUnprocessable();
        $this->assertSame($ticket->description, DB::table('tickets')->where('id', $ticket->id)->value('description'));
        $this->assertSame(1, DB::table('ticket_activities')->where('ticket_id', $ticket->id)->count());
    }

    public function test_deleted_ticket_filter_is_client_scoped_and_supports_inactive_clients(): void
    {
        $first = $this->ticketFixture();
        $second = $this->ticketFixture();
        DB::table('tickets')->whereIn('id', [$first->id, $second->id])->update(['deleted_at' => now()]);
        DB::table('clients')->where('id', $first->client_id)->update(['active' => false]);
        $this->getJson($this->url('deleted-tickets?client_id='.$first->client_id.'&per_page=1'), $this->headers)
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', (string) $first->id);
        $this->getJson($this->url('deleted-tickets?client_id='.$second->client_id), $this->headers)
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', (string) $second->id);
        $this->getJson($this->url('deleted-tickets?client_id=9223372036854775807'), $this->headers)->assertNotFound();
        $this->getJson($this->url('deleted-tickets?client_id=0'), $this->headers)->assertUnprocessable();
        DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$this->pair['b']['tenant_id']]);
        $otherClient = DB::table('clients')->insertGetId(['tenant_id' => $this->pair['b']['tenant_id'], 'name' => 'Other tenant client', 'client_type' => 'business']);
        $this->getJson($this->url('deleted-tickets?client_id='.$otherClient), $this->headers)->assertNotFound();
        DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$this->pair['a']['tenant_id']]);
        DB::table('tickets')->where('id', $first->id)->update(['deleted_at' => null]);
        $this->getJson($this->url('deleted-tickets?client_id='.$first->client_id), $this->headers)
            ->assertOk()->assertJsonPath('meta.total', 0);
        $this->role('technician');
        $this->getJson($this->url('deleted-tickets?client_id='.$second->client_id), $this->headers)->assertForbidden();
    }

    public function test_delete_restore_preserve_status_assignment_comments_and_audited_snapshots(): void
    {
        $ticket = $this->ticketFixture();
        DB::table('tickets')->where('id', $ticket->id)->update(['assigned_user_id' => $this->pair['a']['user_id']]);
        $ticket = DB::table('tickets')->where('id', $ticket->id)->first();
        DB::table('ticket_comments')->insert(['tenant_id' => $this->pair['a']['tenant_id'], 'ticket_id' => $ticket->id, 'user_id' => $this->pair['a']['user_id'], 'body' => 'Retained']);
        $this->deleteJson($this->url('tickets/'.$ticket->id), ['updated_at' => $ticket->updated_at], $this->headers)->assertNoContent();
        $this->getJson($this->url('deleted-tickets'), $this->headers)->assertOk()->assertJsonPath('meta.total', 1);
        $row = $this->getJson($this->url('deleted-tickets/'.$ticket->id), $this->headers)->assertOk()->json('data');
        $this->getJson($this->url('tickets/'.$ticket->id.'/activity'), $this->headers)->assertNotFound();
        $history = $this->getJson($this->url('tickets/'.$ticket->id.'/activity?deleted_ticket=1'), $this->headers)->assertOk()->json('data');
        $this->assertCount(3, $history);
        $this->assertIsString($history[0]['new_values']['ticket_number']);
        $this->assertSame($this->pair['a']['user_id'], $history[0]['new_values']['created_by_user_id']);
        $this->postJson($this->url('tickets/'.$ticket->id.'/restore'), ['updated_at' => $ticket->updated_at], $this->headers)->assertConflict();
        $this->postJson($this->url('tickets/'.$ticket->id.'/restore'), ['updated_at' => $row['updated_at']], $this->headers)->assertOk()->assertJsonPath('data.status', 'open')->assertJsonPath('data.assigned_user_id', $this->pair['a']['user_id'])->assertJsonPath('data.deleted_at', null);
        $this->assertSame(1, DB::table('ticket_comments')->where('ticket_id', $ticket->id)->count());
        $this->getJson($this->url('tickets/'.$ticket->id.'/activity'), $this->headers)->assertJsonPath('meta.total', 4);
    }

    public function test_technicians_cannot_read_deleted_records_or_delete_restore(): void
    {
        $ticket = $this->ticketFixture();
        $this->role('technician');
        $this->getJson($this->url('tickets/'.$ticket->id.'/activity'), $this->headers)->assertOk();
        $this->getJson($this->url('deleted-tickets'), $this->headers)->assertForbidden();
        $this->getJson($this->url('deleted-tickets/'.$ticket->id), $this->headers)->assertForbidden();
        $this->getJson($this->url('tickets/'.$ticket->id.'/activity?deleted_ticket=1'), $this->headers)->assertForbidden();
        $this->deleteJson($this->url('tickets/'.$ticket->id), ['updated_at' => $ticket->updated_at], $this->headers)->assertForbidden();
        $this->postJson($this->url('tickets/'.$ticket->id.'/restore'), ['updated_at' => $ticket->updated_at], $this->headers)->assertForbidden();
    }
}
