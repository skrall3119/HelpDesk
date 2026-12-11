# Synthetic-data performance baseline — December 10, 2026

The original measurements below are preserved. See the [post-optimization comparison](PERFORMANCE_COMPARISON.md) for the deployed fixes and repeated results.

## Outcome

The existing dataset is intact and ordinary reads are bounded. The measured priorities are full-text search and client-name request fan-out. This is a development baseline, not a production capacity certification or an agreed latency SLA. No application queries, indexes, schema or business records were changed for this assessment.

## Environment and method

- Development checkout: `a322e52` (shared searchable selectors). Merged GitHub main: `09e97e6`; its [CI run](https://github.com/skrall3119/HelpDesk/actions/runs/48239069965) passed. Merging did not advance the inspected dev checkout automatically. A local Git comparison confirms identical tracked trees at those two revisions, so this is also the merged feature code.
- Existing Fedora host: 1 vCPU / approximately 2 GiB RAM; PHP 8.5.12 and PostgreSQL 18 deployment. HTTP measurements originate on the server through its normal HTTPS hostname/Nginx/PHP path; browser measurements originate from the Windows workstation using Chromium at 1440×1000.
- Temporary platform-owner bearer with selected synthetic tenant. The My tickets scenario uses an effective technician. Ordinary employee logins, authentication writes, and all mutation throughput are outside this baseline.
- Inventory checks and three default queue reads for each of ten tenants. Detailed scenarios use Beacon IT: one warm-up plus ten measured sequential GETs each, with 75 ms pacing. Results include body download and exclude JSON parsing. Bytes are decoded response-body bytes, not compressed wire traffic.
- Short mixed-load check: four workers, forty total GETs, 100 ms worker pacing; active queue, full-text search, clients and deep pagination. This is a small concurrency probe, not a saturation/soak test.
- Separate CLI HTTP-kernel profiling uses the existing non-owner runtime connection with `default_transaction_read_only=on` and a five-second SQL timeout. Query counts include tenant/auth/context reads; EXPLAIN instrumentation is excluded from counts/timings. Plans use `EXPLAIN (ANALYZE, BUFFERS)` in the request's tenant context. These one-sample SQL times are diagnostic, not HTTP percentiles.
- Three fresh-page browser samples per layout. First-ticket time ends when a ticket button is visible; settled time includes Playwright's 500 ms network-idle window and therefore is not a Web Vital. Browser and SQL profiling followed the HTTP load run rather than competing with it.
- Nearest-rank p95 from ten samples equals that scenario's maximum; treat tail estimates as preliminary. Warm caches, brief fictional text and this host constrain generalization. No cache flushing, write load, long comment-history fixture or production user data was used.

## Verified dataset

All ten tenants contain 100 clients, 150 contacts, six visible employees, 10,000 tickets, 2,000 comments and 18,950 activity records. Every client has 1–2 contacts and exactly 100 tickets. Each tenant has 2,000 tickets in each of the five states, including soft-deleted rows. There are 9,500 live and 500 deleted tickets per tenant; the active default queue contains 5,700 tickets.

Totals: **1,000 clients, 1,500 contacts, 60 visible employees, 100,000 tickets, 20,000 comments and 189,500 activities**. Hidden owner attribution accounts are excluded from employee counts.

| Tenant | Default queue median (ms), n=3 | Maximum (ms) |
| --- | ---: | ---: |
| Beacon IT | 116.35 | 222.61 |
| Cedar Support | 102.28 | 106.43 |
| Harbor Systems | 100.28 | 108.12 |
| Juniper Services | 107.92 | 109.27 |
| Maple Technology | 108.33 | 129.89 |
| Northstar Helpdesk | 106.82 | 109.14 |
| Orchard Networks | 100.17 | 106.9 |
| Pioneer Solutions | 107.37 | 118.52 |
| Summit Support | 92.32 | 125.94 |
| Willow IT | 124.81 | 132.32 |

## Sequential HTTPS results

Every measured response returned HTTP 200. There were no timeouts or errors in the completed runs. Collection totals, response sizes and query counts were inspected; successful responses alone do not establish all authorization correctness.

| Scenario | Median ms | p95/max ms | Body bytes | SQL queries | Diagnostic SQL ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| active queue | 103.09 | 114.99 | 7912 | 14 | 49.47 |
| all statuses | 98.6 | 109.74 | 8061 | 14 | 22.68 |
| deep page | 113.75 | 133.36 | 8048 | 14 | 39.8 |
| maximum page | 126.84 | 169.87 | 31808 | 14 | 30.36 |
| unassigned | 91.66 | 102.63 | 7819 | 14 | 9.43 |
| my tickets | 94.69 | 107.82 | 7684 | 14 | 6.88 |
| combined filters | 84.15 | 115.16 | 7875 | 14 | 6.67 |
| exact ticket number | 73.88 | 92.74 | 397 | 14 | 6.27 |
| full-text search | 887.68 | 1095.42 | 8019 | 14 | 879.12 |
| no-match search | 472.37 | 572.63 | 75 | 13 | 390.77 |
| client tickets | 86.82 | 91.56 | 7993 | 14 | 7.02 |
| client search | 74.56 | 88.15 | 435 | 14 | 8.38 |
| contact lookup | 74.77 | 95.99 | 632 | 15 | 7.33 |
| employee search | 74.85 | 79.61 | 128 | 14 | 7.65 |
| ticket detail | 77.83 | 85.9 | 814 | 15 | 7.79 |
| ticket comments | 68.88 | 95.89 | 75 | 14 | 6.74 |
| ticket activity | 73 | 90.06 | 2015 | 15 | 8.47 |
| client deleted tickets | 77.1 | 84.65 | 1880 | 15 | 8.22 |
| employee directory | 71.51 | 76.61 | 1387 | 14 | 7.39 |

Deep page is page 380 of 9,500 live rows at 25 per page. Maximum-page testing uses 100 records. Exact-number search returns one ticket; VPN search returns 285 active tickets; the no-match query returns zero. The sampled comments response is empty; activity has two entries. These are not large-history stress measurements.

Four-worker mixed load: median **819.4 ms**, p95 **2829.97 ms**, maximum **2994.4 ms**, 40 requests in 13.66 seconds (approximately 2.93 requests/second including pacing), **zero errors**. This mix includes the expensive search query; it does not isolate the cause of every concurrent request's latency.

## Browser results

| Layout | Median first-ticket ms | Median settled ms | API requests per load | Client-detail requests |
| --- | ---: | ---: | ---: | ---: |
| table | 1304 | 3572 | 30 | 25 |
| inbox | 1265 | 3484 | 30 | 25 |
| board | 1270 | 3441 | 30 | 25 |

All nine page loads completed with no API response errors. Each fetched 25 client detail records to display the names of 25 distinct clients in the first ticket page. The ticket rows appear before those lookups finish. All three layouts share this behavior; it is not a Board-specific problem.

## Evidence and prioritized follow-up

1. **Full-text search: highest priority.** The runtime plans use a tenant bitmap scan through `tickets_contact_idx`, then evaluate `to_tsvector` as a row filter, rather than using the existing `tickets_search_idx` GIN index. The matching search executes both count and page queries (separate EXPLAIN executions around 354 and 299 ms); the no-match count alone takes about 507 ms in its diagnostic run. Confirmed live index definition matches the search expression. Investigate planner/RLS restrictions and a safe indexable search design with the restricted identity; do not bypass RLS, label functions leakproof speculatively, or add an identical index. Retest tenant isolation and measure the same cases after a targeted fix.
2. **Client display names: next priority.** `App.tsx` performs one client-detail GET per distinct client after ticket loading. The measured 25 extra requests add avoidable HTTP/auth overhead even though each endpoint's SQL query count is bounded. Consider tenant-safe list enrichment or a bounded name lookup, with API/OpenAPI documentation and tests if its contract changes. Preserve inactive historical labels and technician permissions.
3. **Deep pagination/order: lower priority.** The page-380 plan sorts 9,500 rows with an external merge. The observed endpoint is still around 114 ms median; investigate an order-compatible tenant/live index only if subsequent load measurements justify it. Do not globally increase database memory or replace pagination without evidence and a separate scoped change.
4. **Broaden acceptance after the first fixes.** Repeat with an ordinary technician/admin, realistic concurrent tenant mix, longer comments/activity, mobile network conditions and a longer load duration. Agree performance targets before declaring a release pass.

The host retained approximately 1.1 GiB available memory after testing and swap usage stayed at 31 MiB. Load average rose during testing; these point-in-time readings do not replace continuous CPU/I/O monitoring. No server configuration was changed.

## Reproduction and handling

The helpers in [scripts/performance](../scripts/performance/) use explicit private input/output files and do not provision data or log credentials. Keep session files, raw query plans and tenant/user identifiers in an ignored/private directory. Revoke the temporary bearer after every run, including failures. Use a separately authorized benchmark session and only synthetic tenants; server-specific commands belong in the private runbook.

Configuration shape (replace placeholders; all tenants must match the established fixture sizes):

```json
{"base":"https://owner-host.example.com","environment":"release and host description","tenants":[{"id":"SYNTHETIC_TENANT_ID","name":"Synthetic organization"}]}
```

Session input contains `access_token` and `expires_at`. Never commit it. Run the HTTP benchmark from the measurement origin, then query profiling on the application host and the browser helper from the workstation. Do not overlap the runs. Helpers stop on non-200 responses; browser results also record API errors. The HTTP helper deliberately requires the established 100-client/9,500-live/500-deleted fixture counts.

```text
node scripts/performance/read-baseline.mjs <config.json> <session.json> <http-results.json>
php scripts/performance/profile-queries.php <app-root> <config.json> <session.json> <http-results.json> <query-results.json>
node scripts/performance/browser-baseline.mjs <config.json> <session.json> <browser-results.json>
```

No optimization has been applied by this report. The original 100,000-ticket fixture and account credentials remain unchanged.

## Validation and cleanup

The HTTP benchmark, query profiler and all three browser layouts completed successfully. Generalized CLI argument handling was checked with a second query-profile/browser run; request fan-out remained 30 total / 25 client-detail reads per layout. Node syntax/format checks, server PHP syntax/Pint, and Git whitespace checks passed. The temporary owner token was revoked and its local copy removed. The deployed checkout remained clean and unchanged.
