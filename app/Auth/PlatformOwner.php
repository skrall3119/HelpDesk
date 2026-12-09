<?php

namespace App\Auth;

use App\Models\User;

final class PlatformOwner
{
    public static function allows(User $user): bool
    {
        $user = $user->platformIdentity ?? $user;

        return $user->role === 'administrator' && $user->active && $user->deleted_at === null
            && (string) config('platform.owner_tenant_id') === (string) $user->tenant_id
            && (string) config('platform.owner_user_id') === (string) $user->id;
    }
}
