<?php

namespace App\Http\Middleware;

use App\Actions\Tenants\OwnerAccess;
use App\Auth\BearerTokens;
use App\Auth\PlatformOwner;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class TenantContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $base = preg_quote(strtolower((string) config('tenancy.base_domain')), '/');
        if (! preg_match('/^([a-z0-9]+(?:-[a-z0-9]+)*)\.'.$base.'$/D', $request->getHost(), $matches)
            || strlen($matches[1]) > 63) {
            abort(404, 'Not found.');
        }

        $connection = DB::connection();
        $tenant = $connection->selectOne('SELECT * FROM public.lookup_tenant(?)', [$matches[1]]);
        abort_unless($tenant && $tenant->active, 404, 'Not found.');

        // Never inherit an authenticated user or database context from another request.
        Auth::forgetGuards();
        $connection->beginTransaction();
        try {
            $connection->selectOne("SELECT set_config('app.tenant_id', ?, true)", [(string) $tenant->id]);
            $connection->selectOne("SELECT set_config('app.user_id', '', true)");
            $connection->selectOne("SELECT set_config('app.status_reason', '', true)");
            $request->attributes->set('tenant_id', (string) $tenant->id);
            if ($request->headers->has('X-CaseLantern-Tenant') || $request->headers->has('X-CaseLantern-User')) {
                $request->attributes->set('endpoint_errors', true);
                abort_if($request->is('api/v1/login', 'api/v1/password/*'), 403, 'Tenant selection is not supported for this endpoint.');
                $identity = app(BearerTokens::class)->authenticate($request);
                abort_unless($identity, 401, 'Unauthenticated.');
                abort_unless(PlatformOwner::allows($identity), 403, 'Platform-owner access is required.');
                $target = app(OwnerAccess::class)->target((string) ($request->header('X-CaseLantern-Tenant') ?? $tenant->id));
                $request->attributes->set('platform_identity', $identity);
                if ($request->headers->has('X-CaseLantern-User')) {
                    $userId = (string) $request->header('X-CaseLantern-User');
                    abort_unless(preg_match('/^[1-9][0-9]{0,18}$/D', $userId) && (strlen($userId) < 19 || strcmp($userId, '9223372036854775807') <= 0), 422, 'Invalid user selection.');
                    $connection->selectOne("SELECT set_config('app.tenant_id', ?, true)", [(string) $target->id]);
                    $actor = User::where('tenant_id', $target->id)->whereKey($userId)->whereNull('platform_owner_id')
                        ->where('id', '<>', $identity->id)->where('active', true)->whereNull('deleted_at')->first();
                    abort_unless($actor, 404, 'Selected user is unavailable.');
                    // Do not attach platformIdentity: all authorization uses this user's own permissions.
                    $request->attributes->set('tenant_id', (string) $target->id);
                    $request->attributes->set('platform_actor', $actor);
                    $request->attributes->set('view_as_user', true);
                    $connection->selectOne("SELECT set_config('app.user_id', ?, true)", [(string) $actor->id]);
                } elseif ((string) $target->id !== (string) $tenant->id) {
                    $connection->selectOne("SELECT set_config('app.tenant_id', ?, true)", [(string) $target->id]);
                    $actor = User::where('tenant_id', $target->id)->where('platform_owner_id', $identity->id)
                        ->where('active', true)->whereNull('deleted_at')->first();
                    abort_unless($actor, 409, 'Select this tenant through the tenant switcher first.');
                    $actor->platformIdentity = $identity;
                    $actor->name = $identity->name;
                    $actor->email = $identity->email;
                    $request->attributes->set('tenant_id', (string) $target->id);
                    $request->attributes->set('platform_actor', $actor);
                    $connection->selectOne("SELECT set_config('app.user_id', ?, true)", [(string) $actor->id]);
                }
            }
            $response = $next($request);
            if ($response->getStatusCode() >= 400) {
                $connection->rollBack();
            } else {
                $connection->commit();
                if ($request->attributes->get('view_as_user') && ! $request->isMethodSafe()) {
                    Log::info('Platform owner user-view action.', ['owner_id' => (string) $identity->id, 'tenant_id' => (string) $target->id, 'effective_user_id' => (string) $actor->id, 'method' => $request->method(), 'path' => $request->path(), 'status' => $response->getStatusCode()]);
                }
            }
            $response->headers->set('Cache-Control', 'no-store');

            return $response;
        } catch (Throwable $exception) {
            $connection->rollBack();
            throw $exception;
        } finally {
            Auth::forgetGuards();
        }
    }
}
