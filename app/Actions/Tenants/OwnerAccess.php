<?php

namespace App\Actions\Tenants;

use App\Auth\PlatformOwner;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class OwnerAccess
{
    public function tenants()
    {
        return DB::connection('pgsql_provisioner')->query()->fromRaw('public.list_platform_tenants()');
    }

    public function target(string $id): object
    {
        abort_unless(preg_match('/^[1-9][0-9]{0,18}$/D', $id)
            && (strlen($id) < 19 || strcmp($id, '9223372036854775807') <= 0), 422, 'Invalid tenant selection.');

        return $this->tenants()->where('id', $id)->first() ?? abort(404, 'Tenant not found.');
    }

    public function prepare(User $identity, string $target): void
    {
        abort_unless(PlatformOwner::allows($identity), 403);
        $identity = $identity->platformIdentity ?? $identity;
        $this->target($target);
        if ($target === (string) $identity->tenant_id) {
            return;
        }
        $context = DB::selectOne("SELECT current_setting('app.tenant_id', true) AS tenant, current_setting('app.user_id', true) AS actor");
        try {
            DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$target]);
            // A non-login attribution record, not an employee or shared account.
            DB::table('users')->insertOrIgnore([
                'tenant_id' => $target, 'platform_owner_id' => $identity->id,
                'name' => 'Platform owner: '.$identity->name,
                'email' => Str::uuid().'@platform-owner.invalid',
                'password' => '!platform-owner:'.bin2hex(random_bytes(32)),
                'role' => 'administrator', 'active' => true,
            ]);
        } finally {
            DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$context->tenant]);
            DB::selectOne("SELECT set_config('app.user_id', ?, true)", [$context->actor ?? '']);
        }
    }
}
