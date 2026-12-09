<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
ALTER TABLE public.users ADD COLUMN platform_owner_id bigint REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE public.users ADD CONSTRAINT platform_actor_identity CHECK (
    platform_owner_id IS NULL OR (role = 'administrator' AND password LIKE '!platform-owner:%')
);
CREATE UNIQUE INDEX users_platform_actor_unique ON public.users(tenant_id, platform_owner_id) WHERE platform_owner_id IS NOT NULL;
GRANT SELECT (name) ON public.tenants TO caselantern_tenant_lookup;
CREATE FUNCTION public.list_platform_tenants()
RETURNS TABLE (id bigint, name text, slug text, active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT t.id, t.name, t.slug, t.active FROM public.tenants t $$;
REVOKE ALL ON FUNCTION public.list_platform_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_platform_tenants() TO caselantern_provisioner;
GRANT CREATE ON SCHEMA public TO caselantern_tenant_lookup;
ALTER FUNCTION public.list_platform_tenants() OWNER TO caselantern_tenant_lookup;
REVOKE CREATE ON SCHEMA public FROM caselantern_tenant_lookup;
SQL);
    }

    public function down(): void
    {
        throw new RuntimeException('Use a reviewed forward migration for platform access.');
    }
};
