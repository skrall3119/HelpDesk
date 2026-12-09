# Administrator password recovery

Tenant-host base: `/api/v1`. These endpoints are unauthenticated and do not use
cookies. They work only within an existing active tenant subdomain. The same email
in another tenant represents a different account. See [OpenAPI](../openapi/password-recovery.json).

Owner decision: only active, nondeleted **administrators** can use Forgot password.
Managers and technicians receive no reset email. Employee creation retains manual
administrator-entered initial passwords; no invitation/setup flow is introduced.

## POST /password/forgot

JSON request (no additional fields):

```json
{"email":"admin@example.com"}
```

Email is required, RFC-valid, maximum 254 characters and matched case-insensitively.
Valid input returns **202** with the same body for eligible, missing, non-admin,
inactive and deleted accounts:

```json
{"message":"If an eligible administrator account exists, a password reset email will be sent."}
```

The email contains an HTTPS link to the validated tenant host. The token and email
are placed in the URL fragment, never a query string. The frontend removes the
fragment immediately and holds it only in memory. Return to the original email
link if the reset form is refreshed. Links expire after one hour, are single-use,
and are replaced by a newer request. Account edits (including role, email,
activation and password changes) invalidate previously issued links.

Request limits: 5/minute and 10/hour per tenant/email, 30/minute per IP. Limits
apply equally to known and unknown accounts. A 429 includes `Retry-After`.

Mail is sent after the HTTP response and successful database commit, never during
the transaction. Delivery failure logs only a generic event and tenant ID, not
the recipient, token, message or transport exception. A 202 acknowledges the
request, not delivery. No durable mail queue is introduced; a process failure can
lose the delivery, in which case request another link. Operational monitoring of
delivery failures and a durable queue remain production considerations.

## POST /password/reset

```json
{
  "email":"admin@example.com",
  "token":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "password":"A new synthetic password",
  "password_confirmation":"A new synthetic password"
}
```

All four fields are required; unknown fields are rejected. Token: 64 lowercase
hexadecimal characters. Password: at least 8 characters, maximum 72 UTF-8 bytes,
with matching confirmation. Ordinary password whitespace is not trimmed.

Success **200**:

```json
{"message":"Password reset. Sign in with your new password."}
```

No bearer token is issued. Account and token locks serialize redemption, so only
one concurrent submission can succeed. Consumption, password hashing/update and
revocation of all that employee's bearer tokens occur in the same transaction.
The browser clears its cached login after success and returns to sign-in.

Invalid, expired, used, replaced, wrong-tenant, or now-ineligible links return
**422** with the same message:

```json
{"code":"validation_failed","message":"This reset link is invalid or expired. Request a new link."}
```

Reset submissions are limited to 10/minute per IP. Requests never accept role,
tenant, activation or employee identity changes.

## Errors and infrastructure

Both endpoints: 404 for invalid/inactive tenant hosts; 413 for JSON bodies over
128 KiB; 422 for validation; 429 with Retry-After; generic 500 for internal errors.
Errors use `code`, `message`, optional `errors`, except pre-route tenant 404s keep
the established shape. Responses use `Cache-Control: no-store`.

`PASSWORD_RESET_MAILER` defaults to `smtp`. Recovery refuses log/array/failover
mailers (503, generic `server_error`) uniformly before account lookup to prevent
reset links from being logged. Configure the selected transport and sender. For
development, set `PASSWORD_RESET_MAILER=mailpit` to use the separate loopback-only
transport without changing other mail settings. The private inbox must bind SMTP and UI to loopback
only, with no relaying. Access its UI over an SSH tunnel. Never expose the inbox
through the tenant website or show reset links in normal API responses.

Migration `2026_12_07_000001_add_administrator_password_resets` creates a table
with hashed tokens, a tenant/user key, one-hour expiry constraint, account-version
binding, and forced tenant RLS. It grants only SELECT/INSERT/UPDATE to the runtime
role. It requires the dedicated migration connection before deployment.

Hidden owner attribution records cannot log in or reset passwords; the owner uses the original home-tenant account. Selection headers are rejected on recovery endpoints.
