<?php

namespace App\Providers;

use App\Auth\BearerTokens;
use App\Auth\Capabilities;
use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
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
