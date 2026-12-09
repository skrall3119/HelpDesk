<?php

return [
    // Explicit identity pair; ordinary tenant administrators never inherit this grant.
    'owner_tenant_id' => env('PLATFORM_OWNER_TENANT_ID'),
    'owner_user_id' => env('PLATFORM_OWNER_USER_ID'),
];
