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
changed. Login obtains an opaque bearer token, then capabilities. Tokens and
comment drafts stay in memory; refreshing requires login again. Logout revokes
the token; 401 clears the protected workspace. No token enters URLs or storage.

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

## Boundaries and follow-up work

This is the first ticket-workspace slice, not the entire V1 frontend. Client/
contact editing and lifecycle administration, employee/settings screens, recovery/setup, ticket content
editing, comment editing/revisions/moderation, unassignment and deleted-ticket
restoration still need UI. They are not represented by dead navigation links.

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

The collection API returns IDs rather than display names. The workspace resolves
at most 25 distinct clients for each ticket page and reads the first 100 active
assignee names. Unavailable/inactive employee names use explicit Employee #ID
labels; the assignment picker itself supports all pages. A future bounded name
lookup/API enrichment can improve attribution and remove extra client requests.
The UI does not request administrator-only employee data for technicians.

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
