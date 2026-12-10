# Ticket search and client-name performance comparison

Measured December 10, 2026. This report compares the original [baseline](PERFORMANCE_BASELINE.md) at `a322e52` with the final deployed implementation at **`5bd1cd5`**. [PR #33](https://github.com/skrall3119/HelpDesk/pull/33) contains the implementation and this report.

## Result

- Full-text search median: **887.68 → 102.21 ms**, approximately **8.7× faster** (88.5% lower latency).
- No-match search median: **472.37 → 85.91 ms**.
- Four-worker mixed-load p95: **2829.97 → 464.36 ms**.
- Each Table/Inbox/Board initial load: **30 → 5 API requests**, including **25 → 0 client-detail requests**.
- Median browser settled time: approximately **3.4–3.6 → 1.7 seconds**; first-ticket visibility is approximately unchanged. Settled time includes Playwright's 500 ms network-idle window and is not a Web Vital.
- **Zero HTTP errors/timeouts** in the completed benchmark; all ten tenant inventories and all scenario result counts match the baseline.

## Changes and verification

The forward migration stores the English search vector as an automatically maintained generated column and repoints the existing GIN index. It excludes the derived field from audit snapshots. The restricted-runtime plans still use tenant scans rather than the full-text GIN index; the measured gain comes from avoiding per-row text parsing, not from bypassing RLS. Forced RLS remains enabled, and no function was marked leakproof.

GET /tickets now includes current `client_name` values. Names are fetched in one tenant-scoped batch **after pagination**, only for clients referenced by the returned page, including inactive historical clients. The browser renders these names without separate detail requests. The collection explicitly reads only its public list fields, excluding unused descriptions and stored vectors.

An initial deployment used a correlated name subquery. Profiling caught 9,500 repeated name lookups on page 380 and about 138 ms median for that page. The final implementation replaces that with the bounded page lookup; the final deep-page median is 116 ms versus 114 ms originally. A dedicated integration regression now verifies that a later one-record page queries only its returned client.

The owner completed database backup/migration preparation. Activation verified the stored column, index, forced RLS, health endpoint and served assets. Full CI passed for the final application commit: [run 48676267470](https://github.com/skrall3119/HelpDesk/actions/runs/48676267470), including SQL upgrade/backfill/history checks, PostgreSQL/API tests, build, seven frontend tests and all 50 browser tests. Live checks verified the returned client names against client details in all ten tenants and confirmed internal search data is absent from list responses.

## Comparable method and scope

Same server (1 vCPU, approximately 2 GiB RAM), synthetic dataset, scripts, endpoint parameters, sample counts and pacing as the baseline. Detailed HTTPS scenarios use one warm-up and ten measured GETs. The short mixed load uses four workers and forty reads; browser checks use three fresh pages per layout from the same workstation. HTTPS, query profiling and browser runs are sequential, not concurrent with each other.

The final fixture remains **100,000 tickets, 1,000 clients, 1,500 contacts, 60 visible employees, 20,000 comments and 189,500 activity records** across ten tenants. Every tenant still has 9,500 live / 500 deleted tickets, 2,000 tickets per status, 100 tickets per client and 1–2 contacts per client. Counts and scenario totals were compared programmatically to the original results.

This is a brief warm-cache development comparison, not a production capacity test or SLA. Nearest-rank p95 at n=10 is the sample maximum. Server/network variability remains; not every ordinary endpoint improved. The all-status queue increased from 99 to 124 ms median in this run, while many other ordinary reads stayed near their prior values. Payloads now include client names (the 25-ticket active response grows from 7,912 to 8,766 decoded bytes) in exchange for eliminating 25 HTTP round trips. A populated list uses one extra bounded SQL query; an empty search does not issue a client-name query.

## HTTPS results

| Scenario | Before median ms | After median ms | Before p95 ms | After p95 ms | After body bytes | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| active queue | 103.09 | 107.83 | 114.99 | 139.9 | 8766 | 0 |
| all statuses | 98.6 | 124.21 | 109.74 | 169.54 | 8907 | 0 |
| deep page | 113.75 | 116.19 | 133.36 | 135.31 | 8897 | 0 |
| maximum page | 126.84 | 128.88 | 169.87 | 167.01 | 35211 | 0 |
| unassigned | 91.66 | 84.14 | 102.63 | 93.47 | 8674 | 0 |
| my tickets | 94.69 | 83.43 | 107.82 | 92.3 | 8546 | 0 |
| combined filters | 84.15 | 89.44 | 115.16 | 93.98 | 8733 | 0 |
| exact ticket number | 73.88 | 82.44 | 92.74 | 91.67 | 429 | 0 |
| full-text search | 887.68 | 102.21 | 1095.42 | 124.43 | 8884 | 0 |
| no-match search | 472.37 | 85.91 | 572.63 | 119.12 | 75 | 0 |
| client tickets | 86.82 | 77.09 | 91.56 | 95.04 | 8768 | 0 |
| client search | 74.56 | 74 | 88.15 | 90.73 | 435 | 0 |
| contact lookup | 74.77 | 70.26 | 95.99 | 77.11 | 632 | 0 |
| employee search | 74.85 | 72.53 | 79.61 | 81.07 | 128 | 0 |
| ticket detail | 77.83 | 70.1 | 85.9 | 76.4 | 814 | 0 |
| ticket comments | 68.88 | 68.92 | 95.89 | 87.55 | 75 | 0 |
| ticket activity | 73 | 77.03 | 90.06 | 84.98 | 2015 | 0 |
| client deleted tickets | 77.1 | 78.61 | 84.65 | 95.54 | 1880 | 0 |
| employee directory | 71.51 | 78.62 | 76.61 | 84.02 | 1387 | 0 |

Mixed load: median **819.40 → 364.65 ms**, p95 **2829.97 → 464.36 ms**, maximum **2994.40 → 506.03 ms**. Forty requests completed in **13.66 → 4.75 seconds**, including worker pacing (approximately 8.42 requests/second in the final run). This does not represent maximum sustainable throughput.

## Browser results

| Layout | First-ticket median before/after ms | Settled median before/after ms | Requests before/after | Client-detail requests before/after |
| --- | ---: | ---: | ---: | ---: |
| table | 1304 / 1291 | 3572 / 1735 | 30 / 5 | 25 / 0 |
| inbox | 1265 / 1375 | 3484 / 1729 | 30 / 5 | 25 / 0 |
| board | 1270 / 1346 | 3441 / 1712 | 30 / 5 | 25 / 0 |

All nine final page loads had zero API response errors. The intermediate deployment also consistently used five requests; the table above uses the final code rather than selecting the fastest browser run.

## Query-plan evidence

| Scenario | Before diagnostic SQL ms | After diagnostic SQL ms | After SQL statement count |
| --- | ---: | ---: | ---: |
| full-text search | 879.12 | 23.85 | 15 |
| no-match search | 390.77 | 13.25 | 13 |
| deep page | 39.8 | 32.68 | 15 |

These are separate one-sample CLI diagnostics, not HTTP percentiles. Counts include authentication and tenant-context SQL, exclude EXPLAIN instrumentation, and run with database writes disabled. The final full-text count/page plans execute in approximately 7.8/9.4 ms; the no-match count takes 8.8 ms. Deep-page count/page plans take approximately 9.6/19.8 ms. Client-name enrichment is one additional query on the returned page, not one per ticket or skipped row.

## Remaining work and cleanup

The requested bottlenecks are addressed at this dataset size. Broader acceptance still needs ordinary-role sessions, longer histories, sustained/mixed-tenant load, mobile networks and agreed latency targets; do not infer production readiness from these results. No further index or server tuning was applied.

The temporary owner benchmark token was revoked and its local copy removed. Business data and account passwords were not changed. The deployed checkout was clean at `5bd1cd5`; approximately 1.1 GiB memory remained available and swap stayed at 31 MiB after testing. Raw private benchmark files remain outside Git. Use the original report's reproduction instructions and helpers for future comparisons.
