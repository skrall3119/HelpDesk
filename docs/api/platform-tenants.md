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

## Platform-owner tenant selection

The configured owner may view and edit all tenant workspaces, including inactive tenants. Sign in on the owner's home subdomain. GET /api/v1/platform/tenants supports q (name/subdomain literal search, max 255), page (1–1000000), and per_page (1–100, default 25). Response example:

```json
{"data":[{"id":"2","name":"Demo","slug":"demo","active":true}],"meta":{"current_page":1,"last_page":1,"total":1,"per_page":25},"selected":{"id":"1","name":"Home","slug":"home","active":true},"home_tenant_id":"1"}
```

POST /api/v1/platform/tenant-access with {"tenant_id":"2"} prepares the target and returns 204. The positive bigint ID must be at most 9223372036854775807; extra fields are rejected. Then send X-CaseLantern-Tenant: 2 alongside the original bearer on the home hostname for workspace operations. Omit the header to return home. Logout in any selected workspace revokes the original bearer. No new token is issued and expiry is unchanged.

Selection returns 401 for invalid/expired/revoked credentials, 403 for non-owners, 404 for an unknown target, 409 for an unprepared target, and 422 for invalid input. Login and password recovery reject selection headers with 403. Ordinary tenant hosts remain isolated and inactive tenant hosts return 404. Every selected request checks the source account's active state, administrator role, configured owner IDs and password fingerprint.

The owner is excluded from employee and assignee lists. A hidden non-login attribution record in each visited tenant preserves foreign keys and audit history, linked to the original owner. These records cannot be managed as employees and do not count toward the last local administrator rule. Existing validation, optimistic concurrency and audit rules still apply.

## Owner user view

GET /api/v1/platform/users?tenant_id=2 returns active, nondeleted employees as {data:[{id:"42",name:"Jordan Parker",role:"technician"}],meta:{current_page:1,last_page:1,total:1,per_page:25}}. q searches names (max 255); page is 1–1000000; per_page is 1–100 (default 25). Owner and hidden attribution identities are excluded. Owner authorization is required; omit X-CaseLantern-User for this endpoint. Unknown tenants return 404; malformed or extra inputs return 422; missing credentials return 401; non-owner views return 403.

Send X-CaseLantern-User: 42 with the original home-host bearer and X-CaseLantern-Tenant: 2 to act as that employee. Omitting the tenant header selects the home tenant. The selected user must be active and nondeleted in that tenant, and must not be the owner or an internal attribution account. Malformed IDs return 422; unavailable or cross-tenant users return 404. Ordinary accounts cannot select a user (403). Login/password recovery reject either selection header.

The server applies the selected user's capabilities, ownership checks and My tickets filtering; user view does not inherit owner permissions. GET /me returns the effective user plus platform_owner:true for the original owner session, while /capabilities returns only effective permissions. Owner switching controls use separate requests without the user header. Logout revokes the original bearer; no employee token or password is used. User activation, deletion and role changes are checked on each request.

Successful non-read requests retain the effective employee in existing database audit history and emit a structured server log with the original owner ID, tenant, effective user ID, method, path and response status. Request bodies and credentials are not logged.
