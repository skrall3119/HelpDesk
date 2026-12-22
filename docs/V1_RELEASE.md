# CaseLantern V1 release evidence

**NO-GO for production.** Review candidate v1.0.0-rc.2 is local. No deployment, external email, customer data, production approval or owner acceptance is implied.

## Evidence identity

All entries below are dated 2026-12-22. Candidate C is `4d815cab8a04c3899ccffc2001a1f3919e61d08c` on `release/v1-verification`. Subsequent documentation commits leave C unchanged. Source archive SHA-256 `C17179562D695B87B8DF437FF3FD405B251812EF1B4001CCCCF918ECD963027C` excludes installed dependencies, environment files, compiled assets and the private runbook. Rebuild for the selected target and review that artifact separately.

Baseline B is GitHub main `867ef8abf87b22f38e22bd6253c5e63abaa743c1`, PR #33, [push CI success](https://github.com/skrall3119/HelpDesk/actions/runs/48678979152). No changes followed that merge at initial fetch. [Project plan](PROJECT_PLAN.md) §§2 and 14–19 and [sprint days 31–45](SPRINT_SCHEDULE.md) govern these checks. M0–M6 were implemented. Prior [development comparison](PERFORMANCE_COMPARISON.md) covers ten tenants and 100,000 tickets at 5bd1cd5. Existing developer HTTPS, mail capture and asset deployment checks are historical development evidence only.

## Completion ledger

Each pass is confined to its stated environment and scope. Keep the same row and append a dated result and commit when repeating a gate.

| Day / scope | Status | Evidence and next action |
|---|---|---|
| 31 · contracts and authorization | PASS local C | Route parity in both directions, local OpenAPI references and restriction of non-API routes to shell and health. Unused framework signed local storage routes disabled. PostgreSQL tests cover active accounts and tenants, forged identifiers, roles, platform identity, logout, absolute expiry, last administrator, tenant context and rollback. |
| 31 · concurrent writes | PASS local C | Separate process tests cover claims, closure vs unassignment, primary contacts, admin demotions and single-use reset. Rejected ticket write leaves no extra activity. See Assignment, Contacts, Employees, History and PasswordRecovery PostgreSQL tests. |
| 32 · real API and browser | PASS local C | Two provisioned tenants sharing email addresses. Direct HTTP and built Chromium UI cover login, settings, employees, client and primary contact, ticket creation/edit, claim, comments/revisions, close/reopen, assignment, activity, delete and restore. Browser checks same-origin API responses and exact mutation sequence. Owner switches to effective technician, direct checks include permission denial. Operator and effective actor checked in PHP tests and local JSON logs. |
| 32–33 · usability and error recovery | PASS automated C | Fixed inherited URL selection on logout/expiry and deleted detail crash from missing client object. Browser regressions exercise keyboard selectors, dialog focus, drafts, layout changes, combined filtering, pagination, mobile overflow, denied/expired sessions, stale writes and validation. See tests/ui and tests/frontend. |
| 32–33 · human review | UNVERIFIED C | Verify real mobile hardware, assistive technology, time zones including DST, empty/loading behavior on slow connections and throttling copy during owner walkthrough. No accessibility conformance claim. |
| 33 · performance | UNVERIFIED target | Local measurements below. Require owner workload, p95/p99 and error budgets and a sustained run on the chosen infrastructure. |
| 34–35 · isolated staging | BLOCKED C | Owner has not selected hosting, region, budget, domains, DNS/TLS operator, staging access or production topology. Verify wildcard certificate renewal, rejection of unknown hosts, HTTPS, runtime secrets, network restrictions, storage permissions and debug off. |
| 35 · recovery | PASS local C / BLOCKED external | In-memory SMTP captures tenant-specific HTTPS fragment links. Browser uses the fragment over loopback HTTP. Both resets revoke old bearers, deny replay and accept the new password. PHP covers expiry, generic responses, eligibility and failure redaction. Require sender/provider, authenticated DNS, approved inboxes, real delivery, bounces and alert evidence. |
| 36 · backups | PASS local rehearsal / BLOCKED staging | Local drill below. Verify scheduled encryption, off-host access, separate key recovery, retention expiry, measured loss and end-to-end service recovery on staging. |
| 37 · resilience | PASS local probes / BLOCKED staging | Database-aware /up, redacted HTML/JSON failure tests, SQL binding suppression, structured daily channel and local PostgreSQL restart. Verify log expiry, access controls, production log sinks, service restart/reboot, alert routing and recovery notifications for HTTP, authentication, mail, storage, database and backup failure. Queue is synchronous here. |
| 38 · installation and repair | PASS local rehearsal / BLOCKED staging | Fresh checkout results below. Forced migration failure and compatible code switch rehearsed locally. Repeat using locked deployment and prior deployed schema on isolated staging. |
| 39–40 · owner review | BLOCKED C | Owner responsible for support, incidents and UAT. Private runbook updated. Walkthrough and defect disposition pending. |
| 41 · security and data lifecycle | PASS local checks / BLOCKED policy | Dependency advisories addressed. Tracked filename/key-pattern review found no private key or selected cloud/GitHub token matches. Verify target secret handling and least privilege. Confirm authorized erasure, export and cancellation procedure before customer data. |
| 42–43 · reviewed artifact | UNVERIFIED C | Local source candidate and evidence prepared. Require independent review, hosted candidate CI, target build identity, isolated staging deployment and repeat acceptance against the final artifact. |
| 44–45 · production | BLOCKED C | No production authorization. After other gates, obtain explicit approval naming the artifact. Only then publish, smoke test tenant isolation, observe error rates and keep rollback ready. |

## Owner decisions and walkthrough

Owner retains customer records indefinitely unless explicitly requested otherwise. Backup retention is 30 days. Daily encryption, maximum 24 hours of data loss and four hours to restore service remain proposals. Decide who can request removal, which related history must be preserved, how identity is verified, export format and access cutoff. Keep restored records offline until approved erasures and access changes are reconciled.

For each approved staging tenant use the same employee email addresses and different synthetic ticket content. Record date, artifact, browser/device, result and defect reference per step. Keep tokens, reset URLs and raw customer content out of evidence.

1. As operator provision once. Check host selection and denied access from the other host. Switch to an employee, confirm restricted permissions and verify operator attribution.
2. As administrator update display name, create both roles, create a client with a reachable primary contact and submit a ticket. Verify recovery in a real inbox and rejection of the previous session.
3. As technician find the ticket through search, scope and each layout, claim it, edit a note and inspect the revision. Close with a reason and reopen. Confirm management controls are absent.
4. As manager reassign and review the timeline. Test a stale edit in another tab. Delete, inspect via the client, restore and verify assignment and history.
5. Deactivate an employee and client, confirm historical references and access denial, check mobile and keyboard behavior, then sign out. Record owner acceptance or defects separately from publication approval.

## Repeatability

The CI workflow prepares a disposable local PostgreSQL database, built assets and Chromium. The live suite commits synthetic audit history and must never target shared data. Discard that database after verification. LIVE_LOAD=1 additionally seeds only the newly created tenants and runs the mixed read benchmark. LIVE_SQL_STATS=1 requires pg_stat_statements in the same isolated database and a local statistics reader. Counts include all runtime-role statements during the measurement interval. Use fresh file cache storage for independent runs because time-travel tests can leave future-dated throttle entries.

## Test record and resume notes

Windows loopback only. The clean clone at 6cedd3c passed Composer validation, locked installation, platform requirements, npm ci, TypeScript and production asset build. Locked audits moved from 83 Composer advisories in 14 packages and one critical npm advisory to zero in both. PHP 8.5.12, PostgreSQL 18.6 and Node 22.24.0 were used. Distinct application, migration and provisioning identities were created. Both Bash syntax checks, schema, upgrade, search backfill, Pint, 87 PHPUnit tests with 2,412 assertions and no skips, seven frontend tests and 50 Playwright tests passed. Local Chromium installation was used on Windows. Linux runner package setup and hosted CI are unverified.

The first clean combined run hit HTTP 429 from a file cache shared with time-travel tests. Candidate C changes only tests/live/run.mjs since 6cedd3c. It creates fresh storage for each live run while retaining real throttles. No production files, other tests or dependency locks changed. The application code is identical across the two source candidates. Do not release rc.1.

Compiled asset SHA-256 values from that build

- main-DC7Yj3lM.js — 1D99D2AB4578FD58832E3FA2FE878AC14FAFF02B7946B879DDCC10B641379949
- app-BaRqBCyr.css — 40983C8FBF43B8E5CB7D20110BDAA2ADCF78299A23AB11C4D8747F1AC41578F6

Mobile screenshots of employee editing and invalid reset feedback showed visible focus, labels, required field cues and text feedback. The browser tests use simulated viewport sizes.

### Local operations

With the application code in C, a database shutdown changed the readiness JSON from HTTP 200 up to HTTP 500 down. The rotating JSON channel recorded Database unavailable without driver details. With two predated synthetic files and a two-file test cap the oldest file expired. This validates the channel locally. Deployed hosts must select the channel and verify rotation on disk.

On a separate disposable 001 schema, the actual 002 migration followed by a forced division-by-zero in one transaction failed as expected. The previous name field and forced RLS survived rollback. Reapplying 002 as the migration role restored the new name field with forced RLS. Independent SQL tests checked populated backfills and history. No shared schema was touched.

### Final live run and recovery

On C the previously failing combined run passed. Direct HTTP exercised the two independent tenant workflows and refused cross-tenant tokens and ticket IDs. Chromium observed 100 and 82 same-origin API responses in the respective workspaces, including exactly 23 and 20 mutations. Separate reset journeys passed with local SMTP capture, replacement password login, rejection of replay and old bearer revocation. Network evidence records method, normalized path and status only.

Six closed-loop users across two fresh synthetic tenants used the administrator, manager and technician accounts against four independent local PHP servers. Each tenant started with 9,500 generated tickets plus the workflow tickets. The oldest ticket had 101 activity entries and 100 comments. Requests rotated through default, My and Unassigned lists, full text, page 380, detail, activity page 4 and comments page 3. This measures shared APIs behind Table, Inbox and Board. Layout switching was checked separately in Chromium. The fixture distribution, test hardware and request mix differ from development. These numbers do not establish staging capacity or a speedup over the prior baseline.

| Duration | HTTP reads | Runtime SQL calls | Reads/s | p50 | p95 | p99 | Errors |
|---|---|---|---|---|---|---|---|
| 60.115 s | 2,485 | 58,860 | 41.34 | 155.6 ms | 261.1 ms | 306.8 ms | 0 |

After writes stopped, the disposable cluster contained 38,009 tickets including earlier synthetic runs. A custom PostgreSQL dump was encrypted in memory using AES-256-GCM. The ciphertext was read from disk, authenticated and decrypted before restoring to a newly created database in a single transaction. Encryption and backup took 680 ms. Database creation through fingerprint and RLS verification took 7.218 seconds. All 11 public tables matched by count and row fingerprints. No missing rows at the snapshot point. With no concurrent writes or scheduled interval this cannot measure actual production data loss. The key was ephemeral. This drill verifies a local round trip only.

Using the restored database, C → B → C application-kernel smoke checks each passed inventory, login, wrong-host bearer denial and logout. No live server activation, environment rollback or production cutover was performed.

The local evidence pack includes the sanitized network summary, compiler, SQL and test outputs, screenshots, outage check, restore measurements and rollback results. The screenshots come from the intercepted UI suite. Keep private operating instructions in the ignored internal runbook. Resume at day 34 with the hosting and mail choices, then verify external controls and obtain explicit owner acceptance.
