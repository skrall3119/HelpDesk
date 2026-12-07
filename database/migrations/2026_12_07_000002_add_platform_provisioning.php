<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
CREATE FUNCTION public.provision_platform_tenant(organization_name text, tenant_slug text,
    administrator_name text, administrator_email text, password_hash text)
RETURNS TABLE (tenant_id bigint, user_id bigint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE new_tenant bigint; new_user bigint;
BEGIN
    IF length(organization_name) NOT BETWEEN 1 AND 255 OR btrim(organization_name) = ''
       OR length(tenant_slug) NOT BETWEEN 1 AND 63 OR tenant_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       OR length(administrator_name) NOT BETWEEN 1 AND 255 OR btrim(administrator_name) = ''
       OR length(administrator_email) NOT BETWEEN 3 AND 254 OR btrim(administrator_email) = ''
       OR password_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
       OR organization_name IS NULL OR tenant_slug IS NULL OR administrator_name IS NULL
       OR administrator_email IS NULL OR password_hash IS NULL THEN
        RAISE EXCEPTION 'Invalid provisioning input' USING ERRCODE = '22023';
    END IF;
    new_tenant := nextval(pg_get_serial_sequence('public.tenants', 'id'));
    PERFORM set_config('app.tenant_id', new_tenant::text, true);
    PERFORM set_config('app.user_id', '', true);
    INSERT INTO public.tenants(id, name, slug) OVERRIDING SYSTEM VALUE
        VALUES(new_tenant, organization_name, tenant_slug);
    INSERT INTO public.users(tenant_id, name, email, password, role, active)
        VALUES(new_tenant, administrator_name, lower(administrator_email), password_hash, 'administrator', true)
        RETURNING id INTO new_user;
    RETURN QUERY SELECT new_tenant, new_user;
END;
$$;
REVOKE ALL ON FUNCTION public.provision_platform_tenant(text, text, text, text, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO caselantern_provisioner;
GRANT EXECUTE ON FUNCTION public.provision_platform_tenant(text, text, text, text, text) TO caselantern_provisioner;
SQL);
    }

    public function down(): void
    {
        throw new RuntimeException('Use a reviewed forward migration for platform provisioning changes.');
    }
};
