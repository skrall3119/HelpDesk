-- Laravel supplies a transaction; direct psql callers must use -1.
-- Stored text avoids per-row parsing under forced RLS, where the planner may
-- reject non-leakproof full-text index conditions. Do not weaken RLS/functions.
ALTER TABLE public.tickets ADD COLUMN search_vector tsvector
    GENERATED ALWAYS AS (to_tsvector('english', subject || ' ' || description)) STORED;
DROP INDEX public.tickets_search_idx;
CREATE INDEX tickets_search_idx ON public.tickets USING gin (search_vector) WHERE deleted_at IS NULL;

-- Derived search data is neither business history nor an API field.
CREATE OR REPLACE FUNCTION public.audit_ticket() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
DECLARE
    actor_id bigint := nullif(current_setting('app.user_id', true), '')::bigint;
    previous_values jsonb;
    current_values jsonb := to_jsonb(NEW) - 'updated_at' - 'search_vector';
    reason text;
BEGIN
    IF actor_id IS NULL THEN RAISE EXCEPTION 'app.user_id is required for ticket writes'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = actor_id AND tenant_id = NEW.tenant_id
        AND active AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Ticket actor must be an active user in the tenant';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        previous_values := to_jsonb(OLD) - 'updated_at' - 'search_vector';
        IF previous_values = current_values THEN RETURN NEW; END IF;
        IF OLD.status IS DISTINCT FROM NEW.status THEN
            reason := nullif(btrim(current_setting('app.status_reason', true)), '');
        END IF;
    ELSIF NEW.created_by_user_id <> actor_id THEN
        RAISE EXCEPTION 'Ticket creator must match app.user_id';
    END IF;
    INSERT INTO public.ticket_activities
        (tenant_id, ticket_id, user_id, activity_type, old_values, new_values, status_reason)
    VALUES (NEW.tenant_id, NEW.id, actor_id,
        CASE WHEN TG_OP = 'INSERT' THEN 'created' ELSE 'updated' END,
        previous_values, current_values, reason);
    RETURN NEW;
END;
$$;
