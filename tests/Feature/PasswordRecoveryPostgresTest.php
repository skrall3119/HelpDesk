<?php

namespace Tests\Feature;

use App\Http\Controllers\PasswordRecoveryController;
use App\Mail\AdministratorPasswordReset;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Tests\Support\ApiPostgresTest;
use Tests\Support\ConcurrentRequests;

class PasswordRecoveryPostgresTest extends ApiPostgresTest
{
    use ConcurrentRequests;

    protected function setUp(): void
    {
        parent::setUp();
        DB::commit(); // Recovery mail must be dispatched only after the real commit.
        config(['recovery.mailer' => 'smtp']);
        Mail::fake();
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        parent::tearDown();
    }

    private function link(string $tenant = 'a'): array
    {
        Mail::fake();
        $this->postJson($this->url('password/forgot', $tenant), ['email' => 'SHARED@example.test'])
            ->assertStatus(202)->assertExactJson(['message' => PasswordRecoveryController::REQUEST_MESSAGE])
            ->assertHeader('Cache-Control', 'no-store, private');
        $mail = Mail::sent(AdministratorPasswordReset::class)->sole();
        $this->assertSame('https://'.$this->pair[$tenant]['slug'].'.example.test/', strtok($mail->resetUrl, '#'));
        parse_str(parse_url($mail->resetUrl, PHP_URL_FRAGMENT), $fragment);

        return ['email' => $fragment['email'], 'token' => $fragment['reset-password'],
            'password' => 'New administrator password 42', 'password_confirmation' => 'New administrator password 42'];
    }

    private function changeUser(array $changes): void
    {
        $this->fixtures->inTenant(DB::connection('pgsql_migrator'), $this->pair['a'], function ($connection) use ($changes): void {
            $connection->table('users')->where('id', $this->pair['a']['user_id'])->update($changes);
        });
    }

    public function test_link_is_hashed_single_use_and_reset_revokes_all_bearer_tokens(): void
    {
        config(['recovery.mailer' => 'mailpit']);
        $body = $this->link();
        $this->fixtures->inTenant(DB::connection(), $this->pair['a'], function () use ($body): void {
            $row = DB::table('administrator_password_resets')->first();
            $this->assertSame(hash('sha256', $body['token']), $row->token_hash);
            $this->assertSame(3600, strtotime($row->expires_at) - strtotime($row->created_at));
        });
        $this->getJson($this->url('me'), $this->headers)->assertOk();
        $this->postJson($this->url('password/reset'), $body)->assertOk()->assertExactJson(['message' => 'Password reset. Sign in with your new password.']);
        $this->getJson($this->url('me'), $this->headers)->assertUnauthorized();
        $this->postJson($this->url('password/reset'), $body)->assertUnprocessable();
        $this->postJson($this->url('login'), ['email' => $body['email'], 'password' => $body['password']])->assertOk();
        $this->postJson($this->url('login'), ['email' => $body['email'], 'password' => 'Synthetic fixture password only'])->assertUnauthorized();
    }

    public function test_unknown_technician_manager_disabled_and_deleted_accounts_have_generic_response_without_mail(): void
    {
        foreach ([['email' => 'missing@example.test'], ['role' => 'technician'], ['role' => 'manager'], ['role' => 'administrator', 'active' => false], ['active' => true, 'deleted_at' => now()]] as $changes) {
            if (! isset($changes['email'])) {
                $this->changeUser($changes);
            }
            $this->postJson($this->url('password/forgot'), ['email' => $changes['email'] ?? 'shared@example.test'])
                ->assertStatus(202)->assertExactJson(['message' => PasswordRecoveryController::REQUEST_MESSAGE]);
        }
        Mail::assertNothingSent();
    }

    public function test_expiry_replacement_and_duplicate_email_tenant_isolation(): void
    {
        $old = $this->link();
        $fresh = $this->link();
        $this->postJson($this->url('password/reset'), $old)->assertUnprocessable();
        $this->postJson($this->url('password/reset', 'b'), $fresh)->assertUnprocessable();
        $this->assertSame(0, DB::table('administrator_password_resets')->count());
        $this->fixtures->inTenant(DB::connection(), $this->pair['b'], fn () => $this->assertSame(0, DB::table('administrator_password_resets')->count()));
        $this->travel(1)->hours();
        $this->postJson($this->url('password/reset'), $fresh)->assertUnprocessable();
    }

    public function test_account_changes_invalidate_issued_links_and_validation_does_not_consume_them(): void
    {
        $body = $this->link();
        $this->postJson($this->url('password/reset'), [...$body, 'password_confirmation' => 'different'])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson($this->url('password/reset'), [...$body, 'password' => ['invalid'], 'password_confirmation' => ['invalid']])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson($this->url('password/reset'), [...$body, 'password' => str_repeat('é', 37), 'password_confirmation' => str_repeat('é', 37)])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson($this->url('password/reset'), [...$body, 'tenant_id' => $this->pair['b']['tenant_id']])->assertUnprocessable();
        $this->changeUser(['role' => 'manager']);
        $this->postJson($this->url('password/reset'), $body)->assertUnprocessable();
        $this->changeUser(['role' => 'administrator']);
        $this->postJson($this->url('password/reset'), $body)->assertUnprocessable();
        $fresh = $this->link();
        $this->postJson($this->url('password/reset'), $fresh)->assertOk();
    }

    public function test_concurrent_redemption_has_exactly_one_winner(): void
    {
        $body = $this->link();
        $request = ['url' => $this->url('password/reset'), 'method' => 'POST', 'authorization' => '', 'body' => $body];
        $responses = $this->concurrentRequests([$request, $request]);
        $statuses = array_column($responses, 'status');
        sort($statuses);
        $this->assertSame([200, 422], $statuses);
    }

    public function test_validation_rate_limits_and_untrusted_hosts(): void
    {
        $this->postJson($this->url('password/forgot'), ['email' => 'bad'])->assertUnprocessable();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson($this->url('password/forgot'), ['email' => 'unknown@example.test'])->assertStatus(202);
        }
        $this->postJson($this->url('password/forgot'), ['email' => 'unknown@example.test'])->assertStatus(429)->assertHeader('Retry-After')->assertJsonPath('code', 'rate_limited');
        $this->postJson('https://evil.example/api/v1/password/forgot', ['email' => 'shared@example.test'])->assertNotFound();
        Mail::assertNothingSent();
    }

    public function test_transport_failures_are_generic_and_never_logged_with_message_contents(): void
    {
        Mail::shouldReceive('mailer')->once()->with('smtp')->andThrow(new \RuntimeException('secret SMTP payload'));
        Log::shouldReceive('error')->once()->with('Administrator password recovery mail delivery failed.', ['tenant_id' => $this->pair['a']['tenant_id']]);
        $this->postJson($this->url('password/forgot'), ['email' => 'shared@example.test'])->assertStatus(202)->assertExactJson(['message' => PasswordRecoveryController::REQUEST_MESSAGE]);
    }

    public function test_log_mailer_is_rejected_for_all_accounts(): void
    {
        config(['recovery.mailer' => 'log']);
        foreach (['shared@example.test', 'unknown@example.test'] as $email) {
            $this->postJson($this->url('password/forgot'), ['email' => $email])->assertStatus(503)->assertJsonPath('code', 'server_error');
        }
        Mail::assertNothingSent();
    }
}
