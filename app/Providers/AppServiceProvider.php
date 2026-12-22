<?php

namespace App\Providers;

use App\Auth\BearerTokens;
use App\Auth\Capabilities;
use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Events\DiagnosingHealth;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Event::listen(DiagnosingHealth::class, function (): void {
            try {
                DB::selectOne('select 1');
            } catch (\Throwable) {
                // The framework may display the message on the HTML health page.
                throw new \RuntimeException('Database unavailable.');
            }
        });

        foreach (Capabilities::ALL as $capability) {
            Gate::define($capability, fn (User $user) => in_array($capability, Capabilities::for($user), true));
        }
        Auth::viaRequest('tenant-bearer', fn (Request $request) => app(BearerTokens::class)->authenticate($request));
        RateLimiter::for('login', function (Request $request): array {
            $email = $request->input('email');
            $account = hash('sha256', $request->getHost().'|'.(is_string($email) ? strtolower(trim($email)) : ''));

            return [
                Limit::perMinute(30)->by('login-ip:'.$request->ip()),
                Limit::perMinute(5)->by('login-account:'.$account),
            ];
        });
        RateLimiter::for('password-recovery', function (Request $request): array {
            $email = $request->input('email');
            $account = hash('sha256', $request->getHost().'|'.(is_string($email) ? strtolower(trim($email)) : ''));

            return [Limit::perMinute(30)->by('recovery-ip:'.$request->ip()),
                Limit::perMinute(5)->by('recovery-account-minute:'.$account),
                Limit::perHour(10)->by('recovery-account-hour:'.$account)];
        });
        RateLimiter::for('password-reset', fn (Request $request) => Limit::perMinute(10)->by('reset-ip:'.$request->ip()));
        RateLimiter::for('platform-provisioning', fn (Request $request) => Limit::perMinute(5)->by('platform-create:'.$request->attributes->get('tenant_id').':'.$request->user('api')?->id));
    }
}
