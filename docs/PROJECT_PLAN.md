# CaseLantern — Project Plan

Last updated: 2026-12-10 (completion inventory and verified performance improvements)

**Status reconciliation:** V1 application features through M6 are implemented and merged. Release acceptance is not complete. The current status and outstanding gates below supersede historical milestone wording. PRs [#20–#30](https://github.com/skrall3119/HelpDesk/pull/30) are merged into `main`; each was CI-green before merge. The merged stack ends at `09e97e6`. Development performance fixes were subsequently activated at `5bd1cd5` and verified; PR #33 remains separate from the merged stack. Do not equate development verification with production approval.

**Owner update (2026-12-07, authentication):** keep administrator-entered initial
passwords for employee setup. Add Forgot password for active administrators only;
managers and technicians are ineligible for self-service recovery. Use one-hour,
single-use, tenant-scoped email reset links and a private development mail inbox.
This replaces the earlier planned initial-password setup-email workflow.

**Owner update (2026-12-07):** build the frontend with React, TypeScript, Tailwind
and Vite. Use Theme C (Night Operations: navy/slate surfaces and teal accents).
Table, Inbox and Board are three switchable views of the same ticket workspace,
available to technicians, managers and administrators. Actions remain capability
controlled. Preserve filters and selected ticket across layout switches. See
[frontend workspace](FRONTEND.md) for the implemented slice and remaining work.
This authorizes frontend work after the previous API-only implementation phase.

**Owner update (2026-11-17):** implement all remaining V1 API families without frontend work,
one branch/PR per family with at most three dependency layers. Preserve the existing
login/logout/current-user routes and contracts. Approve the working defaults for all-role
assignee eligibility, manager/admin unassignment and restoration, optimistic `updated_at`
conflicts, validation limits, and pagination (25, maximum 100). Defer recovery/setup APIs
and email delivery until frontend work. Employee creation uses an administrator-supplied
initial password with a minimum of eight characters. Eventual reset/setup expiry is one/24
hours respectively. See [API conventions](API.md) for this implementation's contracts.

**Owner update (2026-11-11):** authentication uses bearer tokens with an absolute 48-hour expiry and fresh login afterward. This supersedes cookie-session/CSRF defaults throughout this plan and the sprint schedule for the application's header-authenticated APIs. Preserve tenant subdomains and request-local PostgreSQL isolation. See [AUTHENTICATION.md](AUTHENTICATION.md) for the implemented endpoint contract. Server procedures are consolidated in the untracked local runbook. Login/logout/current-user, capability policies, administrator recovery and frontend authentication are now implemented and development-verified. A CI-gated development deployment workflow exists; verify its actual activation separately. See the untracked local runbook.

This is the authoritative product and implementation plan. The superseded early outline is retained in Git history. The PostgreSQL migration describes currently implemented database behavior; confirmed product decisions in this plan define the target behavior. Where they differ, the schema must be reconciled before affected application work. This plan also describes application behavior that has not been built yet.

**Decision labels:** **Confirmed** comes from prior discussion. **Implemented** describes existing repository artifacts, not a finished application. **Working default** is an engineering/product recommendation that allows planning to proceed and may be revised. **Pending answer** identifies a question currently with the owner. Working defaults are not retroactive user approvals.

## 1. Product and outcome

CaseLantern is a multi-tenant support application. A tenant is a support organization; its clients are businesses or individuals receiving support. Internal employees log in. Client contacts are customer-side people and do not have accounts in V1.

The first usable release lets an organization maintain clients/contacts, record issues, share responsibility, and preserve the investigation and change history. A technician sees all tickets in their tenant, claims unassigned work, records internal comments, and progresses issues to completion. Managers coordinate assignments. Administrators also manage employees and organization settings.

Success means a new organization can be provisioned, its administrator can add employees and clients, and a ticket can be created, claimed, investigated, closed, and reviewed without losing history or exposing another tenant's data.

## 2. Current repository status

Status reconciled December 10, 2026 against merged code, API/frontend documentation, CI and prior development verification. Implemented does not mean production-approved.

| Area | Completed work | Remaining boundary |
| --- | --- | --- |
| Database and tenancy | Forward migrations for names/workflow, bearer tokens, contact methods, comment revisions, admin resets, provisioning and owner access; forced RLS and separate runtime/migration/provisioning identities | Release-candidate upgrade and restore rehearsal |
| Authentication and authorization | Tenant-subdomain login/logout, fixed 48-hour bearer expiry, capabilities, active-account enforcement, sessionStorage refresh persistence, role and tenant isolation tests | Final release security review |
| Employee and organization management | Administrator-managed initial passwords; employee roles/lifecycle, last-admin protection, organization display name | No setup-email or public registration workflow is required |
| Clients and contacts | Atomic client/primary-contact creation, editing, search, pagination, primary replacement and lifecycle controls | Final owner acceptance walkthrough |
| Ticket workflows | Create/edit, claim, assign/unassign, status reasons, close/reopen, comments/revisions, audit history, optimistic conflicts, soft deletion/restoration | Final cross-role acceptance walkthrough |
| Frontend | React/TypeScript, Night Operations theme, Table/Inbox/Board, shared filters, All/My/Unassigned, responsive/accessibility handling, searchable entity and fixed-option selectors; decorative copy removed | Search/name-loading improvements deployed and measured; final accessibility/error-state review remains |
| Administrator recovery | Tenant-scoped one-hour single-use reset links, bearer revocation, private development mail inbox; live reset verified | Real outbound delivery and delivery-failure operations before production |
| Platform owner | Tenant/first-admin wizard, hidden cross-tenant administration, Change view tenant/user modal, effective employee permissions and operator attribution | Production operational/access review |
| Synthetic data | Ten tenants, 100 clients each, 1–2 contacts per client, 100 tickets per client in varied states; realistic fictional names/slugs and employee assignments | Read-only baseline completed December 10; never treat fixtures as customer data |
| Verification and integration | PostgreSQL/SQL, authorization/concurrency/API contracts, frontend tests and browser CI; latest feature baseline has 7 frontend and 49 browser tests; PRs #20–#30 merged | A final release candidate needs its own acceptance evidence |
| Development operations | Wildcard HTTPS/Nginx, restricted database access, health/asset checks, staged deployments, private mail capture and live verification | Isolated staging/production decisions, real mail, scheduled encrypted backups and measured restore, monitoring/restart/rollback evidence |

### Outstanding release work

1. Search and client-name improvements are deployed and remeasured: full-text search 888 → 102 ms median; each layout 30 → 5 API requests; mixed-load p95 2.83 → 0.46 seconds, with zero errors. See [comparison](PERFORMANCE_COMPARISON.md). Broaden load/role/history coverage and agree release performance targets.
2. Complete a consolidated administrator/manager/technician UAT and API/security/accessibility/error-state review against a release candidate. Existing automated and live checks are evidence, not automatic release signoff.
3. Confirm staging/production hosting, domain, sender/provider and budget; verify real administrator recovery delivery. Development HTTPS and mail capture are already complete.
4. Configure/verify encrypted scheduled backups and retention; restore into an isolated database and measure recovery against owner-approved targets.
5. Verify operational monitoring/alerts, log redaction/rotation, service restart/reboot, fresh environment installation, upgrade/deployment and compatible rollback/forward repair. Keep server-specific commands and secrets in the private runbook.
6. Decide retention, permanent erasure, offboarding, support ownership and recovery targets, then obtain explicit production release approval.

These operational gates are **not yet evidenced as complete in this plan**, not claims that no related configuration exists. No new V1 feature scope is implied.

## 3. Release scope

### V1 core

- **Confirmed: fully API-centric application.** Authentication, session/current-user loading, recovery/setup, every data read, and every form submission/mutation use documented HTTP APIs. The frontend is an API client; every application workflow is independently usable and testable without the UI.

- Tenant-aware employee login/logout and account recovery.
- Administrator employee management with fixed Administrator, Manager, and Technician roles.
- Clients of type individual or business, one address per client, and multiple contacts.
- Required primary contact created atomically with each new client; every contact has a name and email or phone; required matching ticket contact and current contact information on ticket pages.
- Ticket creation/editing, editable descriptions, status/priority, assignment, and self-claim.
- Internal comments with author edits, retained revisions, manager/admin soft deletion, and ticket activity/history.
- Soft deletion of tickets by administrators/managers and a restricted restoration view.
- Dashboard views for all tickets, my tickets, and unassigned tickets; filters, search, and pagination.
- Minimal organization settings: display name; tenant slug changes reserved for controlled provisioning.
- Automated verification of tenant isolation, authorization, assignment races, and core workflows.

### Working default: later releases

**Confirmed:** categories are deferred beyond V1. No category management, ticket category field, category filters, or category schema is required in V1. Reports are excluded from V1, as previously agreed. Attachments, public registration, billing/subscriptions, client portals, email-to-ticket, outbound ticket notifications, SLAs, teams, custom roles, multiple addresses, AI features, integrations, and third-party API access/programs are outside V1. The application's own complete API is required in V1; this exclusion does not defer any frontend API.

Account-recovery email is infrastructure for authentication and is separate from deferred ticket email integration. If outbound email is unavailable in a development environment, use a local mail sink; production recovery must work before release.

## 4. Roles and capability model

**Confirmed:** one tenant per employee; three fixed roles; authorization should use capabilities so custom permissions can be introduced later.

Implement Laravel policies/gates with a centralized capability map. Controllers, actions, and UI consult the same capabilities. Hidden buttons never substitute for server-side checks. The initial schema uses `users.role`, not a roles table.

| Capability | Administrator | Manager | Technician |
| --- | --- | --- | --- |
| View all live tenant tickets and current client/contact details | Yes | Yes | Yes |
| Create/edit tickets and original descriptions | Yes | Yes | Yes |
| Add internal comments | Yes | Yes | Yes |
| Change status/priority; close assigned tickets | Yes | Yes | Yes; workflow rules below |
| Claim unassigned ticket for self | Yes | Yes | Yes |
| Assign/reassign to another eligible employee | Yes | Yes | No |
| Remove assignment from unfinished ticket | Working default: yes | Working default: yes | No |
| Soft-delete tickets | Yes | Yes | No |
| View deleted tickets and restore them | Working default: yes | Working default: yes | No |
| Create/edit clients and contacts | Yes | Yes | Yes |
| Deactivate/restore clients and contacts | Yes | Yes | No |
| Manage users/roles | Yes | No | No |
| Manage organization settings | Yes | No | No |
| Edit own comments / soft-delete comments | Yes / Yes | Own only / Yes | Own only / No |
| View reports if introduced | Yes | Yes | No by default |

Technical defaults: all three roles have the capability to work tickets and may self-claim. Assignment targets are active, nondeleted employees with that capability. If assignment must be limited strictly to the Technician role, adjust eligibility before the ticket-assignment milestone.

Users cannot change their own tenant, promote themselves through profile editing, or disable/demote the last active administrator. Last-administrator checks must serialize concurrent changes, not merely count before saving.

## 5. Confirmed business rules

- All records and relationships stay within one tenant. A valid ID from another tenant never grants access.
- Every technician can see all live tickets in their tenant. Assignment indicates responsibility, not visibility.
- Technicians can claim an unassigned ticket only for themselves. They cannot take another person's assigned ticket, reassign to someone else, or delete tickets.
- Managers/administrators may assign and reassign work within their tenant.
- Every closed ticket must have an assignee.
- A ticket requires a client and a contact belonging to that client and tenant.
- A client may have multiple contacts and one address. Client contact records have no V1 login.
- Ticket pages show current contact information; historical contact snapshots are not required.
- Technicians may correct the original description. Comments record investigation/work and are internal only.
- Assignment, completion, and permissions must be enforced on the server.

## 6. Workflow, assignment, and concurrency

### Confirmed status workflow

The applied forward migration `002_names_and_ticket_workflow.sql` implements these stored values. The unchanged historical baseline contains the former values; fresh installs apply both migrations.

| Stored status | Display label | Meaning |
| --- | --- | --- |
| `open` | Open | Newly reported issue |
| `in_progress` | In Progress | Investigation/work underway |
| `waiting_on_client` | Waiting on Client | Customer information/action needed |
| `on_hold` | On Hold | Work paused for a reason other than waiting on the client |
| `closed` | Closed | Work is finished |

Priorities are `low`, `normal`, `high`, and `critical`; default is `normal`. Priority and status are independent.

**Confirmed:** Resolved and Closed are combined into **Closed**; there is no separate resolution status or resolution timestamp. All three roles may change status on any live tenant ticket, subject to assignment permissions. Closing requires an assignee. Assignment does not itself change status, and status changes preserve the assignee. A same-status save creates no status-change event.

| Current status | Allowed next statuses |
| --- | --- |
| Open | In Progress, Waiting on Client, On Hold, Closed |
| In Progress | Waiting on Client, On Hold, Closed |
| Waiting on Client | In Progress, On Hold, Closed |
| On Hold | In Progress, Waiting on Client, Closed |
| Closed | In Progress |

New tickets start Open and never transition back to Open. Reopening returns Closed tickets to In Progress and records a reopening event. Require a short reason for On Hold and reopening, and a closure note explaining the fix or why the request ended.

The default dashboard hides On Hold, Closed, and soft-deleted tickets. Status filters can show On Hold and Closed; deleted tickets use a separate restricted view.

### Assignment operations

Use separate actions for claim, manager assignment, and unassignment; do not allow a generic ticket update to bypass these rules.

- Claim: derive actor/tenant from authentication, require a live unassigned ticket and active actor, and use one conditional UPDATE. Exactly one successful claimant; a loser receives a friendly conflict and the current assignee.
- Reassign: authorize manager/administrator, validate the target in the tenant, lock the ticket row, then save and audit in one transaction.
- Unassign: working default permits managers/administrators on unfinished tickets. For closed tickets, require reopening in the same authorized transaction before clearing assignment.
- Completion: lock/recheck the current ticket and assignee; do not trust values from an old browser form.
- Inactive/deleted assignees remain visible historically. Unfinished work should be reassigned by a manager; a deactivated user cannot log in or receive new assignments.

Use row locking or conditional updates against an expected version for concurrent writes. A working default for stale form submissions is an optimistic comparison against the originally loaded `updated_at`, performed atomically before changing the row. A conflict prompts reload rather than silently overwriting another employee's work.

### Completion timestamps

Implemented in the applied forward migration: closing sets `closed_at`; reopening clears it while retaining previous closures in ticket history. `resolved_at` has been removed from current tickets; historical audit snapshots remain readable with legacy fields. Application forms must not accept user-supplied completion timestamps, creator, tenant, identity, or ticket number.

## 7. Clients, contacts, and validation

Confirmed name model, implemented by the forward migration: users and contacts each have one required `name` field. People may include their full name in that field; separate first/last name fields are not required. The client/contact creation rules below are implemented in the APIs, forward migration and frontend.

| Entity | Required input | Optional input |
| --- | --- | --- |
| Tenant | Name, URL-safe unique slug during provisioning | None for initial setup |
| User | One nonblank `name`, tenant-unique email, role, secure password setup | Remember-me preference |
| Client | Name, type (`individual` or `business`), primary contact created in the same transaction | General email, phone, one address |
| Contact | Client, one nonblank `name`, nonblank email or phone | Job title, the other contact method |
| Ticket | Client, matching contact, subject, description | Assignee; status/priority have defaults |
| Comment | Ticket and nonblank body | None |

Validation trims ordinary surrounding whitespace, rejects blank required strings, validates supplied emails/country codes, and preserves phone/postal formatting. Require a reasonable request-size limit; initial application limits: names/subject 255 characters, email 254, phone 50, address fields 255, postal code 32, description 50,000, comment 20,000. These are working application limits, not existing SQL column limits. Store/render descriptions and comments as escaped plain text in V1.

Confirmed creation behavior: create the client and its primary contact together in one transaction; failure creates neither record. Each contact needs a name and at least one nonblank email or phone. Replace a client's primary contact before deactivating the existing primary; never silently select a replacement. Changing primary is transactional, and the existing partial unique index protects against multiple active primaries. The historical baseline enforced at most one primary; the contact-method forward migration and transactional application actions now enforce the remaining creation and lifecycle invariants.

New tickets and changed relationships may only select active, nondeleted clients/contacts. Existing tickets remain readable when their client/contact becomes inactive. Do not block an unrelated ticket edit merely because a preserved historical relationship is inactive. Existing contacts cannot be moved between clients; create the correct contact and explicitly change the ticket relationship instead. Changing a ticket's client requires selecting a valid contact for the new client in the same transaction.

## 8. Deletion, restoration, and history

**Owner decision, 2026-12-08:** remove the Live tickets/Deleted tabs from Tickets.
Managers and administrators access deleted tickets through Clients → select a
client → View deleted tickets. Filter by that client before pagination; retain
read-only deleted details/history and restoration. Technicians remain excluded.

**Implemented / working default:** use `deleted_at` for soft deletion. Normal queries exclude deleted records. Tickets retain their comments and activities when deleted. Deleted-ticket views and restoration require explicit capability checks; technicians cannot reach them through direct URLs.

- No ordinary UI permanently deletes tenants, users, clients, contacts, tickets, comments, or activity.
- Client/contact deactivation is preferred to removal. Existing references remain readable with an inactive label.
- User deactivation revokes further application access, preserves attribution, and does not erase assignments.
- Restoring a client/contact must revalidate primary-contact uniqueness. Restoring a user keeps its reserved email; administrator review controls activation.
- Tenant deactivation blocks all employee access without deleting data. Provisioning/operations control reactivation.
- Restored tickets retain their prior status and assignment unless an authorized user explicitly changes them.

The ticket audit trigger records creation and meaningful ticket updates, including before/after descriptions, assignment, status, priority, soft deletion, and restoration. It requires an active actor in the tenant. `created` and `updated` are stored activity types; the UI derives field-specific labels by comparing snapshots. Avoid recording duplicate application events for the same SQL-triggered change.

Previously accepted behavior: authors can edit their own comments; managers/administrators can soft-delete comments; preserve revision history. Administrators retain all tenant permissions. Comments remain internal. Comment-revision storage and authorized revision-aware actions are implemented by a forward migration and the comments API/UI. The later append-only working default did not override that earlier acceptance.

Activity is internal and contains potentially sensitive prior descriptions. Do not copy full snapshots or comment text into application logs. Activity update/delete triggers are safeguards, not a tamper-proof audit system against a privileged database operator or compromised application.

## 9. Database model and ownership

All primary keys are bigint identities generated by PostgreSQL. Timestamps are timezone-aware; store instants consistently and display them in the user's/browser's chosen timezone, using UTC as the fallback. The following summarizes the original seven domain tables. Applied forward migrations also add comment revisions, bearer-token/reset storage and provisioning/owner-access support; consult the migrations and database reference for the complete current schema. Never edit an already-applied baseline:

| Table | Main fields and responsibility |
| --- | --- |
| `tenants` | `id`, `name`, `slug`, `active`, `next_ticket_number`, timestamps |
| `users` | Tenant, single `name`, `email`, hashed `password`, fixed `role`, active flag, `remember_token`, timestamps/deletion |
| `clients` | Tenant, type/name, email/phone, address, active flag, timestamps/deletion |
| `contacts` | Tenant/client, single `name`, email/phone/job title, primary/active flags, timestamps/deletion |
| `tickets` | Tenant, generated tenant-specific number, client/contact, assignee/creator, status/priority, subject/description, `closed_at`, creation/update/deletion timestamps |
| `ticket_comments` | Tenant/ticket, author (`user_id`), body, timestamps/deletion |
| `ticket_activities` | Tenant/ticket, actor (`user_id`), `activity_type`, JSONB `old_values`/`new_values`, `status_reason`, creation time |

There is no `roles` or `categories` table and no `category_id` field in the initial schema. Categories are confirmed deferred beyond V1. There is no `password_hash` attribute; Laravel stores its secure hash in `password`. There are no historical contact snapshots.

```mermaid
erDiagram
    TENANT ||--o{ USER : contains
    TENANT ||--o{ CLIENT : serves
    CLIENT ||--o{ CONTACT : has
    CLIENT ||--o{ TICKET : receives
    CONTACT ||--o{ TICKET : reports
    USER o|--o{ TICKET : assigned
    USER ||--o{ TICKET : creates
    TICKET ||--o{ TICKET_COMMENT : contains
    USER ||--o{ TICKET_COMMENT : authors
    TICKET ||--o{ TICKET_ACTIVITY : records
    USER ||--o{ TICKET_ACTIVITY : performs
```

Every domain table is tenant-scoped, directly or through the tenant's own ID. Composite foreign keys enforce tenant/client consistency. Ticket numbers start at 1 per tenant; format as `CL-000001` in the UI as a working default, without storing the prefix/padding. Larger numbers expand naturally; never reset/reuse numbers. Number allocation serializes ticket creation per tenant; acceptable for the initial release, subject to measurement.

Tenant-first indexes cover filters, assignments, relationships, and timelines. The English full-text index searches ticket subjects/descriptions; it does not search comments or provide arbitrary substring matching. Search by an exact number should use the number index. Add indexes only when actual query plans justify them.

## 10. Application architecture

**Confirmed architecture (owner, 2026-11-03):** one Laravel application exposes a complete HTTP/JSON API consumed by the frontend. All authentication, data loading (including initial screen data, current user/capabilities, lookups, dependent pickers, lists, details, history, search, filters, and pagination), and form submissions/mutations cross this API boundary. Do not implement parallel browser controllers or Livewire actions that directly read domain data or invoke domain mutations outside the API.

Keep PostgreSQL, Laravel policies, server validation, Eloquent models, small domain action classes, and Tailwind. Blade may serve a static application shell and assets, but must not hydrate tenant/business data into pages. Pure presentation state stays local. A separate deployment or microservices are not required. The frontend uses React, TypeScript and Vite with one shared API client for bearer credentials, JSON parsing, errors and loading states.

The server has Laravel 13.39.0, PHP 8.5.12, Composer 2.10.3, Node 22.23.1, npm 10.9.8, and committed Composer/npm lockfiles. Platform checks and asset build passed. Livewire is not installed in the reviewed manifest and is no longer a planned dependency. Use PostgreSQL 18 for required integration/CI checks (18.6 is verified on the development server) and PHPUnit through Laravel's testing facilities.

Suggested responsibilities:

- Middleware resolves tenant context, authenticates, checks active status, and establishes transaction-local database context.
- Policies/gates answer capability questions; they do not perform writes.
- API controllers validate requests, invoke authorized domain actions, and return explicit JSON resources; they never serialize secrets or unrestricted models.
- Frontend components load all application data and submit all changes through the shared API client; UI capability hints never replace server authorization.
- Actions such as `CreateTicket`, `ClaimTicket`, `AssignTicket`, `ChangeTicketStatus`, `DeleteTicket`, `RestoreTicket`, and `SetPrimaryContact` own transactions and invariants.
- Models define tenant-scoped relationships, casts, and soft-delete scopes. Explicitly allowlist writable fields.
- Database constraints/triggers provide the final relationship/completion checks and ticket history.

Do not scatter role-name comparisons through controllers and templates. Do not accept model IDs without tenant-scoped resolution. Refresh trigger-modified fields after writes before displaying ticket numbers or timestamps.

### Migration integration

Adopt the existing SQL once through a versioned Laravel migration, removing its outer BEGIN/COMMIT if the migration runner manages the transaction. Do not also create Laravel's default users table. Preserve constraints, triggers, policies, and ALWAYS identity semantics. Document rollback as destructive and available only for disposable development databases; production changes use forward migrations.

Framework tables for sessions, password-reset tokens, jobs/cache, and migration tracking are additional infrastructure, not part of the seven-table domain model. Plan their tenant/credential handling before enabling features. Prefer file sessions/cache for single-instance local development; production session storage and scaling need explicit configuration.

## 11. Tenancy, authentication, and security implementation

### Tenant routing and bootstrap

**Owner decision, 2026-12-07:** add a private platform-owner-only browser wizard for
controlled tenant/first-administrator provisioning. This supersedes the CLI-only
restriction below; public signup remains excluded. Owner access is an explicit
server-configured tenant/user identity pair, not a permission inherited by ordinary
tenant administrators. Use the existing login and documented APIs, manually entered
initial passwords, atomic creation, and a separate execute-only provisioning database
identity. See [tenant wizard API/setup](api/platform-tenants.md). The controlled CLI
remains available for operations.

**Confirmed:** tenant routes use `{tenant_slug}.{base_domain}`, such as `acme.example.com`; there is no `/t/{tenant_slug}` prefix. The subdomain selects the tenant, and login uses that tenant's independent email/password account; the same email may exist in different tenants. Do not offer public tenant creation in V1. Provision tenants and their first administrator through the owner-only wizard or controlled CLI, with no default/shared passwords.

The current RLS design cannot resolve an unknown tenant ID from its slug through the ordinary tenant policy. Implement and test a narrowly scoped tenant lookup function returning only ID and active status for an exact slug. If using SECURITY DEFINER, use a dedicated least-privilege owner, fixed safe search path, qualified objects, restricted EXECUTE grants, and no general table-write/admin privileges. The migration or maintenance superuser must never be the web connection. The narrow tenant lookup function and its isolation tests are implemented.

Implemented host handling validates against the configured base domain and generates login/recovery URLs for the resolved tenant host. API authentication is header-only bearer; no session-cookie bootstrap is used. Local testing can use `acme.localhost:8000` through the existing SSH tunnel; verify hostname resolution on the user's browser. The production base domain and wildcard DNS/TLS remain deployment decisions. Subdomain selection never substitutes for tenant authorization or PostgreSQL context.

Provisioning implementation: the untracked local runbook documents `php artisan caselantern:provision-tenant`, its command-scoped migration credentials, password prompts, and disposable PostgreSQL checks. It reserves a tenant identity before establishing transaction-local context, so tenant/admin inserts satisfy forced RLS. Browser login and the owner-only provisioning API/wizard are now implemented; public signup remains excluded. The owner ran the command/real PostgreSQL tests successfully on the server (17 tests, 59 assertions), confirmed formatting, and provisioned an initial organization; no password is recorded here.

### Request sequence

1. Resolve the tenant slug from an exact single-label subdomain of the configured base domain, then resolve the tenant through the restricted lookup path; provide generic failures and rate limits to reduce tenant/account enumeration.
2. Start the domain transaction on the runtime connection; set `app.tenant_id` locally before fetching tenant/user/domain rows.
3. Authenticate/reload the session user inside that tenant. Verify active tenant, active/nondeleted user, and session tenant match. Bind authenticated identity to the session; switching the tenant subdomain must never change a logged-in user's tenant.
4. Set `app.user_id` from the authenticated user before any ticket write; perform policy checks before actions.
5. Commit only successful operations; roll back failures. Never stream/lazily load protected rows after the context transaction ends.

Ensure API route-model binding and all authenticated API requests run after context establishment. Reestablish context for every request and every job; never rely on connection state from a prior request. Keep outbound email/network calls outside transactions and dispatch only after commit.

### Authentication lifecycle

Use framework password hashing, cryptographically random bearer tokens stored only as hashes, an absolute 48-hour expiry, login/recovery rate limiting, HTTPS, generic invalid-credential responses, and current-token revocation on logout. Disable authentication for deactivated tenants/users on every request, not just at login; password changes invalidate prior tokens. Render API-provided text safely in the frontend and use parameterized database queries. Login, logout, current-user/capabilities and administrator recovery/reset use the API. Initial passwords are entered by administrators during employee creation. Expiry and deactivation return JSON authentication failures, not HTML redirects. Header-only bearer endpoints do not accept cookie authentication and do not require CSRF bootstrap.

Password recovery must be tenant-scoped. Default reset-token storage keyed only by email is insufficient when emails repeat across tenants; include tenant identity in token lookup/storage and reset links, expire/single-use tokens, and test cross-tenant token rejection. Only active administrators may use self-service recovery. Initial employee passwords remain manually entered by administrators; setup-email flows were superseded by the December 7 decision. Development recovery mail uses the private inbox.

### Database and application boundaries

Runtime uses a non-owner, non-superuser role without BYPASSRLS, DDL, TRUNCATE, or hard-delete grants. Forced RLS denies access when tenant context is missing. A separate provisioning/migration identity performs controlled setup/maintenance. Grant only the table, sequence, and function privileges needed; the current invoker audit trigger needs activity INSERT permission.

RLS enforces tenant boundaries; policies enforce capabilities, active-record eligibility, and field-level restrictions. Do not mass-assign `tenant_id`, IDs, ticket number, creator, role, timestamps, or password fields from a generic form. Tenant context is trusted server state, not a browser-controlled permission.

## 12. Screens and user journeys

| Screen | Required behavior and acceptance |
| --- | --- |
| Tenant login/recovery | Subdomain-scoped login; clear validation; generic authentication errors; safe redirects |
| Ticket dashboard | All/My/Unassigned views; hide On Hold/Closed/deleted by default; status filters, search, pagination, newest first |
| New ticket | Active client picker, dependent contact picker, subject/description, priority, authorized assignment |
| Ticket detail | Number, status, priority, current client/contact, assignee/creator, description, internal comments, activity |
| Edit ticket | Preserve input on validation errors; stale-write conflict; dependent client/contact validation |
| Clients | Search/list, create/edit as authorized, type/active status, client detail and ticket list |
| Contacts | Manage from client detail; required primary on client creation, safe replacement, email or phone required; no cross-client selection |
| User administration | Administrator-only create/update/deactivate; role validation; last-admin protection |
| Organization settings | Administrator-only name update; slug and counter are not editable here |
| Deleted tickets | Manager/admin-only list/detail/restore; no technician access |

Creation journey: employee chooses client → contact list updates → employee enters subject/description → save returns assigned ticket number and creation history. If no suitable contact exists, an authorized user adds one; the required-contact rule is never bypassed.

Work journey: technician opens unassigned queue → claims ticket → changes status → adds internal investigation comments → closes once assigned. Other technicians can still review and comment.

Dashboard filters combine with AND; tabs add their assignment condition. Default sort is creation descending with ID as a deterministic tie-breaker. Working default page size is 25, capped at 100. Preserve filters in the URL. Search recognizes a plain/formatted exact ticket number and otherwise searches subject/description. Use allowlisted sort/filter values and debounce interactive search.

Provide loading, empty, validation, forbidden/not-found, and conflict states; keyboard-accessible labels/focus, status text beyond color, and usable layouts on desktop/mobile. Show cross-tenant record lookups as not found without revealing ownership.

## 13. HTTP/API interface

**Confirmed:** the frontend uses the same documented API for every application operation. Working convention: tenant-scoped, same-origin `/api/v1` endpoints on each `{tenant_slug}.{base_domain}` host. Browser page routes serve only the application shell/assets. No business data, authentication submission, or mutation may bypass the API through a Blade form handler, Livewire action, or direct browser database access.

| Implemented API family (under /api/v1) | Responsibility |
| --- | --- |
| `/login`, `/logout`, `/me`, `/capabilities` | Bearer authentication, current user and capabilities |
| `/password/forgot`, `/password/reset` | Administrator-only tenant-scoped recovery |
| `/tickets`, `/tickets/{ticket}` | Paginated list/search/filter, create, detail, edit, soft delete |
| Ticket claim/assignment/status actions | Dedicated authorized mutations; generic edits cannot bypass them |
| Ticket comments, revisions, activity, restore, and deleted-ticket collection | Internal history, comment lifecycle, restricted restoration |
| `/clients`, `/clients/{client}`, nested contacts and primary/lifecycle actions | Full client/contact reads, lookup options, atomic creation and lifecycle |
| `/admin/users`, employee lifecycle actions | Administrator employee reads and management with manually entered initial passwords |
| `/admin/settings` | Organization settings read/update |

Maintain the implemented version-controlled OpenAPI contract and request/response examples alongside each endpoint change. Document every UI operation, query parameter, authentication requirement, capability, validation error, pagination shape, and conflict response. The authoritative exact paths and schemas are maintained in [OpenAPI](openapi.json) and the [API family guides](API.md), including platform-owner endpoints.

Use GET only for reads, POST for creation/actions, PATCH for updates, and DELETE for soft deletion. Successful data responses use an explicit `data` shape and paginated collections include bounded pagination metadata. Use consistent JSON errors with a stable code, safe message, and field errors where applicable: 401 unauthenticated, 403 forbidden, 404 missing/cross-tenant resource, 409 concurrency conflict, 422 invalid input, and 429 rate limited. Header-authenticated bearer APIs require no CSRF bootstrap; API failures must never fall through to HTML redirects/pages. Never expose password hashes, reset tokens, or internal exception details.

Implemented authentication: header-only opaque bearer tokens, stored hashed on the server, with absolute 48-hour expiry, revocation and rate limiting. The frontend caches only the token and expiry in tab-scoped sessionStorage and revalidates identity/capabilities after refresh. API-centric does not require JWTs or public third-party access. Document bootstrap and expired-session recovery in the API client; do not automatically replay non-idempotent submissions after authentication or network failures. Keep tenant identity derived from the validated host, and enforce policies, RLS context, validation, and active-user/tenant checks at every API boundary.

Domain actions remain reusable internally for the existing controlled provisioning CLI and background jobs; those are not alternative frontend access paths. Public registration, third-party credentials/integration programs, and public provisioning remain outside V1.

## 14. Test and validation plan

Use real PostgreSQL 18 for required database/feature/integration tests; SQLite cannot validate this RLS/trigger design. Exercise production-like non-owner credentials as well as a separate migration/test-maintenance identity. Keep test data synthetic.

| Area | Required evidence |
| --- | --- |
| Tenant isolation | A/B fixtures; direct URLs, lists, search, relationships, API requests, missing context, reused connection, and background jobs cannot leak data |
| API contract and frontend boundary | OpenAPI/request-response checks; JSON errors/statuses; every UI read and submission uses the API; complete workflows pass via HTTP without rendering the UI; no alternate business/auth web handlers |
| Authentication | Bearer/current-user/capabilities, JSON expiry failures, tenant-scoped duplicate emails, invalid credentials, deactivation, logout, token/tenant mismatch, recovery token isolation, refresh restoration |
| Roles | Every capability allowed/denied per matrix, including forged assignment/role/tenant fields and deleted-ticket access |
| Clients/contacts | Required fields, dependent picker, cross-client contact rejection, primary-contact race/restore conflict, current contact information on old tickets |
| Assignment | Self-claim only; no technician reassignment; manager reassignment; inactive target rejection; two concurrent claims yield one winner |
| Workflow | Every allowed transition and rejected transition, closure without assignee rejected, unassignment/completion race, reopen timestamps, inactive historical assignee behavior |
| History | Description before/after, actor, creation, reassignment, deletion/restoration; transaction rollback leaves no partial audit |
| Edits/comments | Blank input rejection, escaped output, no generic-field bypass, stale-write conflict, comment ownership, soft deletion, and revision preservation |
| Queries | All/My/Unassigned, combined filters, exact-number/full-text search, pagination, no deleted rows, deterministic ordering |
| Operations | Fresh install, controlled provision, migration failure, production-role grants, backup restore, tenant-disabled access |

Existing SQL checks remain an independent guard. Integration tests for races must use separate connections/processes and committed fixtures; a single test transaction is insufficient. Run browser smoke checks for the main creation/work/admin journeys and basic accessibility.

Definition of done for each implementation slice: documented API contracts and direct HTTP tests pass, frontend network checks prove all reads/submissions use those APIs, authorized behavior works, denial paths are tested, tenant context is correct, no unrelated scope is added, relevant checks pass, and setup/documentation reflect the result.

## 15. Development workflow and CI

Verified development setup: the existing native remote Fedora server with Laravel/PHP, PostgreSQL 18.6, built frontend assets, and Windows SSH forwarding. Keep this workflow; Docker Compose is optional portability work and is not a V1 prerequisite. Private development mail capture for administrator recovery is installed and verified. Bind local services appropriately; no committed credentials. The root README indexes project documentation. Operational commands for our server belong only in the untracked local runbook; endpoint usage belongs in the API reference. This is a private application, not a downloadable product with a public installation guide. Provide `.env.example` with safe placeholders and committed Composer/npm lockfiles.

CI should run on proposed changes: install locked dependencies, check formatting/static analysis, build frontend assets, create a fresh PostgreSQL database, migrate/provision fixtures, run SQL, API contract, and application tests, and exercise non-owner runtime credentials. Do not substitute a superuser connection for RLS assertions. Browser checks are now part of CI. Test migration from the last release before production database changes.

Use small commits tied to milestones. Keep migration changes versioned; once applied to shared environments, add follow-up migrations instead of editing history. No production data in fixtures or logs.

## 16. Delivery roadmap and acceptance gates

The development workflow and provisioning slice are established. The owner selected four focused hours per workday. [SPRINT_SCHEDULE.md](SPRINT_SCHEDULE.md) now provides a 45-workday forecast (180 hours including 20 hours of explicit contingency) through V1 release. Days are relative, not committed dates; the API-centric revision requires re-estimation after the first authentication/API slice rather than assuming the prior 180-hour forecast is validated. Reforecast after each sprint. Existing milestones below remain acceptance gates, not claims that all work in each milestone is already finished.

| Milestone | Deliverables | Exit condition |
| --- | --- | --- |
| M0: planning/schema baseline | Current plan, seven-table schema, documented assumptions | Existing SQL checks pass; product questions tracked |
| M1: runnable foundation | Laravel API and frontend shell scaffold, pinned dependencies, documented native development setup, migration adoption, README, CI skeleton | Fresh checkout boots; schema applies once; SQL tests pass on PostgreSQL |
| M2: tenant/auth/security foundation | Tenant lookup/provision CLI, runtime grants, context middleware, API contract/client foundation, login/logout/session/recovery APIs, policies, two-tenant fixtures | Non-owner isolation tests pass; inactive accounts/tenants blocked; reset flow tenant-safe |
| M3: employees and clients | Administrator user management, last-admin protection, client/contact APIs and API-backed forms, primary contact | Tenant A administrator creates employee/client/contact; tenant B cannot see them |
| M4: first ticket slice | Ticket create/list/detail/edit APIs and frontend, API contact dependency, numbering, displayed audit history | Authenticated user creates a ticket and sees its number/current contact/history |
| M5: work lifecycle | APIs and frontend for atomic self-claim, manager assignment, status/priority, comments, conflicts, soft-delete/restore | Concurrent claims yield one winner; complete/reopen/delete/restore flows pass role tests |
| M6: dashboard and usability | API-backed All/My/Unassigned, filters, number/full-text search, pagination, responsive states | Main browser journeys pass with realistic synthetic data and bounded queries |
| M7: release preparation | Staging deploy, mail/session config, monitoring, backup/restore, runbook | Release gates below pass; owner accepts staging workflow |

### Milestone status as of December 10, 2026

M0–M5 deliverables are implemented and covered by automated/development verification. M6 application views and realistic fixtures are implemented; the measured search/name-lookup bottlenecks are fixed and reverified; broader load and consolidated usability acceptance remain. M7 is partially complete in development (HTTPS, mail capture, staged deployments and health checks); the outstanding release work in section 2 remains open. The original 45-day schedule is historical, not a fresh estimate of remaining effort.

### Original M1 checklist (historical; use the daily schedule for remaining work)

1. Reconcile the SQL baseline, tests, and database documentation with the confirmed single `name` fields and Closed-only completion workflow (including On Hold, transition rules, and `closed_at` behavior); preserve data with forward migrations if already applied to a shared environment. Then confirm available PHP/Composer/Node/Docker tooling and pin a compatible application toolchain.
2. Scaffold the application without replacing the existing plan or database files.
3. Reconcile framework authentication/infrastructure tables with the domain schema before running default migrations.
4. Add a migration wrapper for the SQL baseline and a safe development provisioning path.
5. Boot the application and PostgreSQL; run the SQL suite on a disposable database.
6. Add the root README, example environment, reproducible commands, and initial CI job.
7. Open the initial browser page and verify the project can be started again from the documented steps.

The scaffold, migration adoption, SQL checks, asset build, browser access, CI and API/client foundation are complete. Do not repeat completed setup or provision the existing tenant again. Fresh-environment release reproduction remains an acceptance gate.

## 17. Deployment and operations

Working default deployment topology: one Laravel application instance and a backed-up PostgreSQL service. Provider/region/domain and budget are owner decisions before staging, not prerequisites for local development. Use separate development, staging, and production configurations and credentials.

Deployment sequence: build locked assets/dependencies → take/verify a pre-migration backup where warranted → run migrations with the migration identity → deploy app with runtime identity → health/smoke checks → observe errors. Do not leave the migration credential in the web process. Roll back application code only when compatible with the database; database recovery uses a reviewed forward fix or tested restore, never blind rollback of production tables.

Require HTTPS, secure bearer handling (and secure settings for any non-API cookies), debug disabled, secret management, application key protection, database access restricted to intended services, and redacted structured logs. Use a health check for application/database readiness that does not disclose tenant data. Monitor HTTP errors, failed jobs if queues are enabled, database availability/storage, failed backups, and unusual authentication failures.

Initial backup target recommendation: encrypted daily backups, 30-day retention, and restore verification before release; target recovery point of 24 hours and recovery time of 4 hours, subject to owner/provider confirmation. These are acceptance targets, not current guarantees. A single-database restore affects all tenants; tenant-specific recovery and data export need deliberate procedures.

Document provisioning/deactivation, recovery, failed migration, backup restoration, secret rotation, and reassignment after employee departure. Add a queue worker only when asynchronous work requires it; every job carries explicit tenant/actor identity and establishes fresh context. Data retention, permanent erasure, and customer offboarding requirements must be decided before accepting real customer data.

## 18. Release acceptance

V1 is ready when:

- All application workflows, including authentication/recovery, work through documented APIs without the UI; browser network checks confirm every data load and submission uses them.
- A fresh checkout starts using documented commands with no hidden manual database edits.
- A controlled operator provisions an organization and administrator without shared/default credentials.
- Administrator creates an employee; a client/contact and ticket are created; technician claims, comments, closes; manager reassigns and deletes/restores.
- The same workflows work independently for a second tenant with overlapping employee emails.
- Capability, RLS, recovery, concurrency, stale-write, and audit tests pass using production-like roles.
- Search/filter/pagination and inactive/deleted-record behavior match this plan.
- Staging mail, HTTPS/session handling, logging, health checks, backup restoration, and deployment runbook are verified.
- Owner reviews the pending product decisions, remaining limitations, and staging workflow before production publication.

## 19. Decisions requiring owner input

### Current product questions

| ID | Question | Recommended working default | Affected work |
| --- | --- | --- | --- |
| Q1 — confirmed | Can technicians create/edit clients and contacts? | Yes; only managers/admins deactivate/restore | M3 policies and controls |
| Q2 — confirmed | Who can close and reopen tickets? | All three internal roles; closure requires an assignee; enforce the transition matrix in section 6 | M5 policies/workflow |
| Q3 — confirmed scope | Include categories/reports/comment editing in first release? | No V1 categories or reports; internal comment author edits, manager/admin soft deletion, and revision retention per earlier accepted defaults | M3–M6 scope/schema |

Answers override the corresponding working defaults throughout this plan. Categories are outside V1. If introduced in a later release, define category management and access before adding schema/UI. Any later report scope requires measures, filters, and access rules.

### Defaults available for review; do not block scaffolding

Soft deletion with manager/admin restoration; required primary contact at client creation; contact email or phone required; general client contact details optional; names required; tenant-scoped case-insensitive user email; integer numbering displayed as `CL-000001`; current contact information; preserved inactive historical relationships; ticket snapshot history; eligible assignees include all ticket-working roles; confirmed bearer-token API authentication and React/TypeScript frontend tooling; no public registration or third-party API program. The fully API-centric architecture is confirmed, not a working default.

### Needed before production

Hosting/provider/budget/region/domain; outbound recovery mail; backup/recovery targets; retention/permanent-erasure obligations; operational owner and support process. Record decisions when made rather than presenting a recommendation as a confirmed requirement.

## 20. Confirmed decision record

| Source | Decision |
| --- | --- |
| Owner decision, 2026-10-26 | Product renamed to CaseLantern; machine-readable project name is `caselantern` |
| Prior product discussion | Tenant is a support organization; clients/contacts receive its services |
| Prior product discussion | Internal employees only; one tenant per employee; three fixed roles |
| Prior product discussion | Technicians see all tenant tickets and claim only unassigned tickets for themselves |
| Prior product discussion | Managers/admins may reassign; managers may delete tickets |
| Prior product discussion | An assignee is required before closure |
| Prior product discussion | Every ticket has a matching client/contact; show current contact data |
| Prior product discussion | One client address; editable original descriptions; internal-only separate comments |
| Prior product discussion | Technician report access disabled by default; future custom permissions possible |
| Owner answer, 2026-10-26 | Technicians may create/edit clients and contacts; only managers/admins deactivate or restore them |
| Owner decision, 2026-11-02 | Users and contacts use one required `name` field; no separate first/last fields |
| Owner decision, 2026-11-02 | Closed is the only completion status; remove Resolved and `resolved_at`, retain On Hold and the section 6 transition/reopening rules |
| Owner decision, 2026-11-02 | Categories deferred beyond V1 |
| Owner decision, 2026-11-02 | Tenant subdomains select independent tenant accounts; replace the proposed `/t/{tenant_slug}` routing |
| Schema work | PostgreSQL baseline/forward workflow migration applied and checks passed; Laravel scaffold exists, business application remains to be built |
| Verified on server, 2026-11-02 | Provisioning tests passed (17 tests, 59 assertions); initial tenant/admin creation verified; browser authentication was unbuilt at that historical date |
| Owner capacity, 2026-11-02 | Daily sprint schedule assumes four focused hours per workday; relative-day forecast includes explicit contingency |
| Owner decision, 2026-11-03 | Fully API-centric application: authentication/session/recovery, all data loading, and all forms/mutations use documented APIs; frontend is an API client. Supersedes server-rendered/Livewire business-handler defaults; Laravel/PostgreSQL and controlled CLI provisioning remain. |
| Git upload request | Baseline plan/schema/setup notes/tests uploaded to repository `main` in commit `7f46fd0` |

Additional product confirmations will be added here after the owner answers. Code existence and prior upload do not imply confirmation of every provisional product default.

## 21. Daily execution schedule

Use [SPRINT_SCHEDULE.md](SPRINT_SCHEDULE.md) for the completed-work inventory, all 45 daily tasks and exit conditions, contingency allocation, decision deadlines, and coverage of M0–M7. The next execution slice is broader release acceptance and operational hardening; the measured search/name-lookup bottlenecks are fixed; API/client foundation, tenant lookup/context and subdomain-aware authentication are implemented. No scheduled day is automatically authorized to publish production without owner release approval.

### Platform-owner access decision — December 8, 2026

The configured platform owner is a global administrator. A tenant dropdown selects any tenant for all existing read/write capabilities, including inactive tenants. This extends the earlier provisioning-only owner scope. The owner remains absent from employee/assignee lists; edits retain audit attribution through hidden non-login records. Ordinary administrators remain tenant-bound. Selection uses the original home-tenant bearer, validated on every request, with tab-only cached selection.

### Owner user view — December 8, 2026

The owner may select a tenant and active employee through a Change view modal, opened at the bottom left. Apply the selected employee’s permissions and ownership rules on the server as well as in the UI. My owner view restores full owner access. Switching controls remain available to the original owner, and audit records retain the effective employee plus operator attribution in server logs.

### Shared searchable selectors — December 8, 2026

Use the Change view searchable dropdown pattern throughout the app, including clients, contacts, employees and fixed-option controls. Preserve tenant/role restrictions, active-employee rules, dependent client/contact validation and pagination. Employee name search is supported on GET /assignees.
