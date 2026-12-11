# CaseLantern ticket workspace

## Approved direction

Owner selection, December 7, 2026: React + TypeScript, Tailwind CSS and Vite;
Night Operations colors; Table, Inbox and Board available to all employee roles.
The views share the same tickets, filters and capability-controlled actions.

- **Table:** scan and compare a paginated queue.
- **Inbox:** retain a queue beside ticket details; on smaller screens, open a
  ticket then use Back to tickets to return to the queue.
- **Board:** group the current page by status. Column counts explicitly refer to
  that page, not global totals. Open a card to use accessible status controls.
  No drag-only interaction or bulk mutation is introduced.

## Implemented slice

The root Blade page serves only static shell/assets. React loads all business
data through the existing same-origin `/api/v1` endpoints. No API contracts are
changed. Login obtains an opaque bearer token, then capabilities. The token and
original expiry are cached in per-tab `sessionStorage` so refreshes retain login.
Restoration revalidates `/me` and `/capabilities` before rendering protected UI.
Logout revokes the token; successful logout, 401 and absolute expiry clear the
cache and workspace. No password or permissions enter storage, and tokens never
enter URLs, logs or `localStorage`. Comment drafts remain in memory.

Search, scope, status, priority, sort, page, layout and selected ticket are URL
state. Invalid values are discarded before API requests. Layout/selection are
never sent as API collection fields. Search is debounced; stale reads are aborted.
Active work hides On Hold and Closed. Choosing All statuses or a specific status
explicitly includes them. Deleted tickets remain outside these views.

Ticket detail loads current client/contact information, paginated internal
plain-text comments and activity. Comment drafts survive layout and ticket
switches within the signed-in workspace. Create a ticket using searchable,
paginated client/contact lookups; changing client clears the contact selection.
Claim, status changes with required reasons, manager/admin assignment and comment
creation use their documented endpoints. Conflict errors retain form input and
require reloading/reviewing the current version. Mutations are never auto-retried.

Accessibility includes semantic tables, labeled controls, 44px minimum control
height, visible focus, skip navigation, status text alongside color, and error/
loading announcements. Board columns stack on mobile; the table scrolls within
its container. UI permission hints do not replace server authorization.

## Endpoint UI coverage

The remaining implemented endpoint families have UI workflows. These use the
existing contracts without API or database changes. Owner selection: deleted tickets are accessed from a selected client; deleted employees remain in Employees. There is no shared Trash section.

| API family | UI |
| --- | --- |
| Authentication/current user/capabilities | Sign in/out, current identity, permission-controlled navigation/actions; refresh identity and capabilities after editing the signed-in employee |
| Clients | Search/filter/paginate, create with primary contact, edit general details/address, deactivate/reactivate |
| Contacts | Paginated active/inactive/all list, add/edit, explicit primary replacement, deactivate/reactivate |
| Tickets/assignment/status | Shared Table/Inbox/Board, create, edit content/priority/client/contact, claim/assign/unassign, status/reasons |
| Comments/revisions | Add/edit, paginated revision history, moderator deletion and Deleted comments tab; author edits plus administrator edit-any permission |
| History/deleted tickets | Activity timeline, confirmed soft deletion; Clients → select client → View deleted tickets for that client, with pagination, read-only detail/comments/activity, and restore. Managers/administrators only; no Live tickets/Deleted tabs on Tickets. |
| Employees | Administrator directory/search, Active/Inactive/All/Deleted views, creation with initial password, name/email/role editing, activate/deactivate/delete/restore |
| Organization settings | Administrator display-name read/edit |

Modal forms load a fresh record/version, preserve drafts after failed writes, and
submit only explicitly changed PATCH fields. A 409 blocks saving until an explicit
reload/review. Reload retains edited fields and refreshes untouched fields so a
concurrent unrelated change is not accidentally overwritten. Mutations are never
automatically retried. Cancel/Escape confirm before discarding dirty edits; browser
reload warns. Dialogs constrain keyboard focus and return focus to their opener.

Lifecycle actions show a confirmation using the current record and version.
Primary-contact replacement sends both contact and client versions. The primary
contact cannot be deactivated before choosing a replacement. Closed-ticket
unassignment requests a reopening reason. Restored employees remain inactive until
explicitly activated. Server validation, authorization and last-administrator
protection remain authoritative; their errors are displayed without losing input.

Deleted tickets expose no live editing, assignment, status or comment mutation
controls. Deleted comments retain revision access for authorized moderators; the
API has no comment restoration endpoint. No permanent deletion controls exist.

Forgot password is available for administrator accounts through tenant-scoped
email links. The link token is read from the fragment, immediately removed from
the address bar, and held only in memory until reset completes or is canceled.
Reset clears the cached login and returns to sign-in. Initial employee passwords
remain administrator-entered; invitation/setup flows are not included. Tenant provisioning also has an owner-only wizard. Slug changes and tenant activation remain controlled operational tasks.

## Client creation views

Clients navigation is available on desktop and mobile. The directory loads
paginated API results with name search, type and active/inactive filters.
`clients.write` controls the Add client action for all three employee roles.
The form creates a business or individual plus its required primary contact
with a single `POST /clients`. The contact must have a name and email or phone;
general email/phone and one address are optional. Empty optional fields become
null, while phone/postal formatting is preserved. Country codes use the existing
two-letter API contract. No endpoint or database changes are needed.

Validation failures preserve entered data, map nested primary-contact errors to
their inputs, expand optional fields when needed, and focus the error summary.
Requests are not automatically retried. Drafts survive switching between Clients
and Tickets; canceling a dirty form asks before discarding it, and a browser
reload warns about unsaved client input.

After creation, a confirmation page shows client details and its paginated
contacts. Create ticket for this client opens the ticket form with the client
selected; its contact options still load through the dependent picker API.
Browser regressions cover phone-only contacts, missing contact methods, server
validation, capabilities, filters, preserved drafts, mobile and ticket handoff.

Ticket collection items include the current tenant-scoped `client_name`, including inactive historical clients. Table, Inbox and Board render that value directly and make no per-client detail requests for list labels. Names refresh with each collection read; an unavailable name has an explicit Client #ID fallback. The workspace still reads the first 100 active assignee names; unknown/inactive employees use Employee #ID labels and the assignment picker supports every page. No administrator-only employee data is requested for technicians.

The Board is paginated with the shared collection, not an unbounded load of all
tenant tickets. Drafts do not survive sign-out, expiry or reload. Form changes
other than internal comment drafts are local to their current screen.

## Verification

- `npm run build`: strict TypeScript check and production assets.
- `npm test`: API-client, bigint/URL state and workflow regressions.
- `npx playwright install chromium`, then `npm run test:browser`: real-browser
  tests with synthetic HTTP fixtures for shared views/filters, role controls,
  conflict handling, dependent contacts, escaped text, drafts, expiry and mobile.
- Existing Laravel/Pint/PostgreSQL checks remain required in CI. The shell smoke
  test disables Vite asset lookup so it can run before the CI asset build.

Browser tests verify the HTTP boundary against documented fixtures. They do not
replace integration/UAT against a live tenant and PostgreSQL. Their fixture HTML
is under `tests/ui`, outside Laravel's public document root.

Management regressions additionally exercise intended-field conflict resolution,
client/contact lifecycle and primary replacement, employee lifecycle and validation,
read-only deleted tickets, comment revisions/moderation, settings, unauthorized
navigation, unsaved input, and mobile modal focus/layout.

Session regressions cover refresh restoration with fresh identity/permissions,
unchanged expiry, logout/revocation, malformed/expired caches, retry after temporary
server failure, blocked storage, independent tabs and idle absolute expiry.

The platform owner opens a Change view modal from the bottom-left sidebar button. Single-field searchable, paginated tenant and active-user comboboxes apply together using Apply view. My owner view restores full access; Cancel leaves the workspace unchanged. The Change view button sits directly above Sign out; tenant/user status labels are omitted from the sidebar. Selection stays on the home origin and is cached only in sessionStorage. Switching prepares access, verifies identity and capabilities, clears workspace filters and remounts the workspace. Failed switching leaves the current selection intact. Open forms prompt before switching. Logout clears bearer and selection.

Selected user IDs are cached only in sessionStorage alongside tenant selection. Restoring rechecks identity and permissions; invalid selections offer a return to the home owner view. User view keeps the Change view control while hiding controls outside the effective user’s permissions.

Change view selectors combine typing and choosing in one field. Arrow keys navigate results, Enter selects, and Escape dismisses suggestions while retaining the selected value. Typing alone does not change the applied selection.

All entity pickers and fixed-option dropdowns share SearchableSelect.tsx. Remote client, contact and employee searches are applied server-side before pagination; contacts remain scoped to the chosen client and are reset when it changes. Existing selected clients/contacts resolve their display names independently of the current result page. Static status, priority, role, type and sorting options filter locally. Typed text is not a selection; required fields remain invalid until an option is chosen.
