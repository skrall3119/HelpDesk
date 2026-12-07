<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
CREATE TABLE public.administrator_password_resets (
    tenant_id bigint NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id bigint NOT NULL,
    token_hash char(64) NOT NULL UNIQUE,
    user_version timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE,
    CHECK (expires_at = created_at + interval '1 hour')
);
ALTER TABLE public.administrator_password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.administrator_password_resets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.administrator_password_resets
    USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::bigint)
    WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::bigint);
GRANT SELECT, INSERT, UPDATE ON public.administrator_password_resets TO caselantern_app;
SQL);
    }

    public function down(): void
    {
        throw new RuntimeException('Use a reviewed forward migration for password recovery changes.');
    }
};
