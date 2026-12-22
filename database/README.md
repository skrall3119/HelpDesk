# CaseLantern database

CaseLantern uses PostgreSQL 18. Organizations share a database, and each
organization has its own employees, clients, contacts and tickets.

## Tenant isolation

The API looks up the organization by subdomain before sign-in. Employee email
addresses are case-insensitive and unique within an organization, so the same
address can belong to accounts in different organizations.

The application sets `app.tenant_id` and `app.user_id` for each transaction.
These settings expire when the transaction ends. Without a tenant, the runtime
role cannot read or write tenant records. Composite foreign keys also prevent
links between organizations and keep each ticket’s contact tied to its client.

The runtime role does not own the tables and cannot bypass row-level security.
Migrations and platform provisioning use separate database roles. The API checks
what each employee can do and who can see deleted records.

## Clients and tickets

The app creates a client and its primary contact together. Each contact needs
an email address or phone number. Only one active contact per client can be
primary. Tickets show current contact details, even when the contact is inactive.

Ticket numbers start at 1 for each organization. PostgreSQL assigns them
atomically, and the app displays them as `CL-000001`. Search supports exact
ticket numbers and full-text matches on the subject and description.

New tickets start open. The default queue includes open tickets, work in
progress and tickets waiting on the client. Use the status filter to see work
on hold or closed. Managers and administrators can find deleted tickets on the
client’s page.

Closing a ticket requires an assignee. PostgreSQL records the closing time and
clears it when the ticket reopens to In Progress. Putting work on hold, closing
it or reopening it requires a reason. The activity log records who made each
change, when it happened and what changed. Editing a comment preserves its
earlier text.

## Authentication

The database stores hashes of bearer tokens and password reset tokens.
Bearer tokens expire after 48 hours. Administrator reset links expire after
one hour and work once. Resetting the password signs the administrator out of
all sessions.

## Reference

- [Schema and migrations](migrations/) and [database roles and grants](setup/)
- [SQL checks](tests/) and [application integration tests](../tests/Feature/)
- [Ticket workflow](../docs/api/status.md), [assignment](../docs/api/assignment.md) and [history](../docs/api/history.md)
