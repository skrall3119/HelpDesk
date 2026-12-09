# Platform-owner tenant wizard

The configured platform owner uses **New tenant** in the existing workspace
(`/?area=platform`). Sign in on the owner's tenant subdomain with the normal bearer
login. Session storage retains only the existing bearer and expiry, not wizard
fields or passwords. Organization → Administrator → Review → Complete creates a
tenant and its first administrator together. Initial passwords are entered manually;
no setup email is sent. New administrators never inherit platform-owner access.

## Authorization and setup

The server compares both `PLATFORM_OWNER_TENANT_ID` and `PLATFORM_OWNER_USER_ID`
against the authenticated, active, non-deleted administrator on every request.
Unset values disable access. Removing the grant or demoting/deactivating the owner
immediately prevents new API operations. Email is not an authorization key. Ordinary
administrators cannot assign this privilege through employee forms or APIs.

1. A database administrator runs `database/setup/provisioning-role.sql` once and
   assigns a unique password using `\password caselantern_provisioner` in psql.
   Run `database/setup/provisioning-grants.sql` against the intended application
   database to grant CONNECT explicitly, including where PUBLIC CONNECT is revoked.
2. Apply migrations using the usual command-scoped migration credentials.
3. Configure `DB_PROVISIONING_USERNAME=caselantern_provisioner` and its password.
   This role can execute only the fixed provisioning function; it has no table
   grants, memberships, ownership, superuser or BYPASSRLS privileges. The function
   is owned by the migrator, uses a fixed `pg_catalog` search path and qualified
   names, and is not executable by PUBLIC or the normal runtime account.
4. Resolve the intended existing administrator's IDs using a transaction-scoped
   tenant lookup and configure the two owner IDs. Clear cached application config.
   Never persist migration credentials in the web environment.
5. Confirm wildcard DNS/TLS and web hosting cover the configured base domain.
   Creating a database tenant does not provision DNS or certificates. The completion
   link is HTTPS and uses the server's `TENANT_BASE_DOMAIN`.

## GET /api/v1/platform/tenant-setup

No input fields. Requires bearer authentication and the explicit owner grant.
Returns 200: `{"data":{"base_domain":"example.test"}}`.

## POST /api/v1/platform/tenants

Requires the same owner authorization and host-derived tenant context. Five
requests per minute per authenticated tenant/account. JSON example:

```json
{
  "name": "Northstar",
  "slug": "northstar",
  "admin_name": "Taylor",
  "admin_email": "taylor@example.test",
  "password": "Example initial password",
  "password_confirmation": "Example initial password"
}
```

All fields are required. Names are nonblank, at most 255 characters. Email is RFC
validated, at most 254 characters, normalized to lowercase. Slugs are 1–63 lowercase
ASCII letters/digits with single internal hyphens. `www`, `api`, `admin`, `platform`,
`mail`, and `localhost` are reserved. Slug uniqueness is enforced atomically by the
database. Passwords require 12 characters, at most 72 UTF-8 bytes, and confirmation.
Unknown fields, including supplied IDs/roles/active flags, are rejected.

201 example:
```json
{"data":{"tenant_id":"12","user_id":"42","name":"Northstar","slug":"northstar","login_url":"https://northstar.example.test/"}}
```

The administrator starts active with the tenant administrator role. The independent
provisioning connection inserts both records atomically; failures leave neither.
The caller's original tenant context stays unchanged. A duplicate slug returns 409
and never modifies an existing account. No automatic retry: after an ambiguous
network failure check the displayed login URL before retrying. A retry after a
successful creation returns 409. The UI clears the entered password after success.
An operational log records actor IDs and the new tenant ID, not passwords, hashes,
emails, request payloads or SQL bindings.

## Errors

Both endpoints return JSON errors (`code`, `message`, optional field `errors`),
`Cache-Control: no-store`, and no HTML redirects. 401: missing/expired/wrong-tenant
bearer; 403: not the configured active administrator; 404: invalid or inactive tenant
host (existing tenant middleware error shape); 413: body over 128 KiB; 422: invalid or
unknown input. Creation additionally returns 409 for occupied slug, 429 with
`Retry-After`, and 503 for missing/unavailable provisioning configuration. Server
errors use the common generic message. Neither response exposes passwords/hashes.

See [OpenAPI contract](../openapi/platform-tenants.json).
