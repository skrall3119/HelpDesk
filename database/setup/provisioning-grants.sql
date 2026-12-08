\set ON_ERROR_STOP on
-- Run as the database owner/administrator against the intended application database.
-- Required when PUBLIC CONNECT has been revoked. No table or schema-write grants.
SELECT format('GRANT CONNECT ON DATABASE %I TO caselantern_provisioner', current_database())
\gexec
