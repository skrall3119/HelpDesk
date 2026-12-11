\set ON_ERROR_STOP on
BEGIN;
\ir ../migrations/002_names_and_ticket_workflow.sql
INSERT INTO public.tenants(id,name,slug) OVERRIDING SYSTEM VALUE VALUES (9500,'Search upgrade fixture','search-upgrade-fixture');
INSERT INTO public.users(id,tenant_id,name,email,password,role) OVERRIDING SYSTEM VALUE VALUES (9500,9500,'Search actor','search@example.test','synthetic-hash','administrator');
INSERT INTO public.clients(id,tenant_id,client_type,name) OVERRIDING SYSTEM VALUE VALUES (9500,9500,'business','Search client');
INSERT INTO public.contacts(id,tenant_id,client_id,name,is_primary,phone) OVERRIDING SYSTEM VALUE VALUES (9500,9500,9500,'Search contact',true,'555-0100');
SET LOCAL app.user_id='9500';
INSERT INTO public.tickets(id,tenant_id,client_id,contact_id,created_by_user_id,subject,description) OVERRIDING SYSTEM VALUE VALUES (9500,9500,9500,9500,9500,'Routers disconnecting','Wireless outages');
CREATE TEMP TABLE before_search_ticket AS SELECT to_jsonb(t) AS snapshot FROM public.tickets t WHERE id=9500;
CREATE TEMP TABLE before_search_audit AS SELECT * FROM public.ticket_activities WHERE ticket_id=9500;
\ir ../migrations/004_ticket_search_vector.sql
DO $$
BEGIN
 IF (SELECT to_jsonb(t)-'search_vector' FROM public.tickets t WHERE id=9500) <> (SELECT snapshot FROM before_search_ticket) THEN RAISE EXCEPTION 'Search migration altered business fields'; END IF;
 IF NOT (SELECT search_vector @@ plainto_tsquery('english','router wireless') FROM public.tickets WHERE id=9500) THEN RAISE EXCEPTION 'Search vector backfill failed'; END IF;
 IF EXISTS (SELECT * FROM before_search_audit EXCEPT SELECT * FROM public.ticket_activities WHERE ticket_id=9500) OR (SELECT count(*) FROM public.ticket_activities WHERE ticket_id=9500) <> (SELECT count(*) FROM before_search_audit) THEN RAISE EXCEPTION 'Search migration changed audit history'; END IF;
 IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.tickets'::regclass) THEN RAISE EXCEPTION 'Search migration weakened RLS'; END IF;
END $$;
UPDATE public.tickets SET description='Toner replacement' WHERE id=9500;
DO $$
BEGIN
 IF (SELECT search_vector @@ plainto_tsquery('english','wireless') FROM public.tickets WHERE id=9500) OR NOT (SELECT search_vector @@ plainto_tsquery('english','toner') FROM public.tickets WHERE id=9500) THEN RAISE EXCEPTION 'Generated search update failed'; END IF;
 IF EXISTS (SELECT 1 FROM public.ticket_activities WHERE ticket_id=9500 AND (new_values ? 'search_vector' OR old_values ? 'search_vector')) THEN RAISE EXCEPTION 'Derived search data leaked into audit'; END IF;
END $$;
ROLLBACK;
\echo 'Search upgrade backfill/history/RLS checks passed.'
