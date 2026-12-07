\set ON_ERROR_STOP on
-- Cluster administrator, once before the tenant-wizard migration. Set a unique
-- password interactively with \password caselantern_provisioner (never in git).
CREATE ROLE caselantern_provisioner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
-- No table grants or memberships. Migration grants only the provisioning function.
