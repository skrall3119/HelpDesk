<?php

namespace Tests\Feature;

use App\Auth\BearerTokens;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\Support\ApiPostgresTest;
use Tests\Support\ConcurrentRequests;
use Tests\Support\TicketFixture;

class AssignmentPostgresTest extends ApiPostgresTest
{
    use ConcurrentRequests;
    use TicketFixture;

    public function test_closure_and_unassignment_cannot_commit_the_same_version(): void
    {
        $ticket = $this->ticketFixture();
        $path = 'tickets/'.$ticket->id;
        $claimed = $this->postJson($this->url($path.'/claim'), [], $this->headers)->assertOk()->json('data');
        DB::commit();
        $this->fixtures = null; // Committed append-only audit belongs to the disposable test database.
        $request = ['method' => 'POST', 'authorization' => $this->headers['Authorization']];
        $version = ['updated_at' => $claimed['updated_at']];
        $responses = $this->concurrentRequests([
            [...$request, 'url' => $this->url($path.'/unassign'), 'body' => $version],
            [...$request, 'url' => $this->url($path.'/status'), 'body' => [...$version, 'status' => 'closed', 'reason' => 'Fixed']],
        ]);
        $this->assertEqualsCanonicalizing([200, 409], array_column($responses, 'status'));
        $closed = $responses[1]['status'] === 200;
        $current = $this->getJson($this->url($path), $this->headers)->assertOk()->json('data');
        $this->assertSame($closed ? 'closed' : 'open', $current['status']);
        $this->assertSame($closed ? $this->pair['a']['user_id'] : null, $current['assigned_user_id']);
        $this->assertSame($closed, $current['closed_at'] !== null);
        $this->getJson($this->url($path.'/activity'), $this->headers)->assertOk()->assertJsonPath('meta.total', 3);
    }

    public function test_assignee_search_is_literal_case_insensitive_and_tenant_scoped(): void
    {
        $this->role('administrator');
        $id = DB::table('users')->insertGetId(['tenant_id' => $this->pair['a']['tenant_id'], 'name' => 'Morgan 100% Reed', 'email' => 'search@example.test', 'role' => 'technician', 'password' => Hash::make('Synthetic password')]);
        $this->getJson($this->url('assignees?q=MORGAN&per_page=1'), $this->headers)->assertOk()->assertJsonPath('data.0.id', (string) $id)->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('assignees?q=%25'), $this->headers)->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson($this->url('assignees?q=shared'), $this->headers)->assertOk()->assertJsonPath('meta.total', 0);
        DB::table('users')->where('id', $id)->update(['active' => false]);
        $this->getJson($this->url('assignees?q=Morgan'), $this->headers)->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($this->url('assignees?q='.str_repeat('a', 256)), $this->headers)->assertUnprocessable();
    }

    public function test_two_independent_http_processes_produce_one_claim_winner(): void
    {
        $ticket = $this->ticketFixture();
        $id = DB::table('users')->insertGetId(['tenant_id' => $this->pair['a']['tenant_id'], 'name' => 'Second claimant', 'email' => 'claimant@example.test', 'role' => 'technician', 'password' => Hash::make('Synthetic password')]);
        $second = app(BearerTokens::class)->issue(User::findOrFail($id));
        DB::commit();
        // Races require committed rows. Preserve append-only audit in this uniquely
        // named synthetic tenant; CI discards the entire _test database afterward.
        $this->fixtures = null;
        $request = ['url' => $this->url('tickets/'.$ticket->id.'/claim'), 'method' => 'POST', 'body' => []];
        $responses = $this->concurrentRequests([
            [...$request, 'authorization' => $this->headers['Authorization']],
            [...$request, 'authorization' => 'Bearer '.$second['access_token']],
        ]);
        $statuses = array_column($responses, 'status');
        sort($statuses);
        $this->assertSame([200, 409], $statuses);
        $winner = array_values(array_filter($responses, fn ($r) => $r['status'] === 200))[0]['body']['data']['assigned_user_id'];
        $loser = array_values(array_filter($responses, fn ($r) => $r['status'] === 409))[0]['body']['assigned_user_id'];
        $this->assertSame($winner, $loser);
        DB::beginTransaction();
        DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$this->pair['a']['tenant_id']]);
        $this->assertSame(2, DB::table('ticket_activities')->where('ticket_id', $ticket->id)->count());
    }

    public function test_claim_is_self_only_and_cannot_take_assigned_work(): void
    {
        $ticket = $this->ticketFixture();
        $this->role('technician');
        $this->postJson($this->url('tickets/'.$ticket->id.'/claim'), ['assigned_user_id' => $this->pair['b']['user_id']], $this->headers)->assertUnprocessable();
        $this->postJson($this->url('tickets/'.$ticket->id.'/claim'), [], $this->headers)->assertOk()->assertJsonPath('data.assigned_user_id', $this->pair['a']['user_id']);
        $this->postJson($this->url('tickets/'.$ticket->id.'/claim'), [], $this->headers)->assertConflict()->assertJsonPath('assigned_user_id', $this->pair['a']['user_id']);
        $this->postJson($this->url('tickets/'.$ticket->id.'/assignment'), ['assigned_user_id' => $this->pair['a']['user_id'], 'updated_at' => $ticket->updated_at], $this->headers)->assertForbidden();
        $this->postJson($this->url('tickets/'.$ticket->id.'/unassign'), ['updated_at' => $ticket->updated_at], $this->headers)->assertForbidden();
        $this->assertSame(2, DB::table('ticket_activities')->where('ticket_id', $ticket->id)->count());
    }

    public function test_manager_assignment_checks_tenant_and_closed_unassignment_reopens_atomically(): void
    {
        $ticket = $this->ticketFixture();
        $this->postJson($this->url('tickets/'.$ticket->id.'/assignment'), ['assigned_user_id' => $this->pair['b']['user_id'], 'updated_at' => $ticket->updated_at], $this->headers)->assertNotFound();
        $ticket = $this->postJson($this->url('tickets/'.$ticket->id.'/assignment'), ['assigned_user_id' => $this->pair['a']['user_id'], 'updated_at' => $ticket->updated_at], $this->headers)->assertOk()->json('data');
        DB::selectOne("SELECT set_config('app.status_reason', 'Fixed', true)");
        DB::table('tickets')->where('id', $ticket['id'])->update(['status' => 'closed']);
        $row = DB::table('tickets')->where('id', $ticket['id'])->first();
        $this->postJson($this->url('tickets/'.$row->id.'/unassign'), ['updated_at' => $row->updated_at], $this->headers)->assertUnprocessable();
        $this->postJson($this->url('tickets/'.$row->id.'/unassign'), ['updated_at' => $row->updated_at, 'reopen_reason' => 'Additional investigation'], $this->headers)->assertOk()->assertJsonPath('data.status', 'in_progress')->assertJsonPath('data.assigned_user_id', null)->assertJsonPath('data.closed_at', null);
        $this->postJson($this->url('tickets/'.$row->id.'/assignment'), ['assigned_user_id' => $this->pair['a']['user_id'], 'updated_at' => $row->updated_at], $this->headers)->assertConflict();
    }
}
