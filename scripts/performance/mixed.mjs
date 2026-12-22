import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

function statements() {
    if (process.env.LIVE_SQL_STATS !== "1") return null;
    return Number(
        execFileSync("psql", [
            "-XAt",
            "-d",
            "caselantern_provisioning_test",
            "-c",
            "select coalesce(sum(calls),0) from pg_stat_statements where userid='caselantern_app'::regrole and dbid=(select oid from pg_database where datname=current_database())",
        ]),
    );
}

export async function load(runs, port, client) {
    for (const run of runs) {
        const first = (await run.admin("tickets?sort=oldest&per_page=1"))
            .data[0];
        run.path = "tickets/" + first.id;
        assert.equal((await run.admin(run.path + "/activity")).meta.total, 101);
        assert.equal((await run.admin(run.path + "/comments")).meta.total, 100);
    }
    const before = statements();
    const results = [];
    const start = performance.now();
    const duration = 60000;
    await Promise.all(
        runs.flatMap(({ tenant, tokens, path }, index) =>
            Object.values(tokens).map(async (token, role) => {
                const get = client(
                    tenant,
                    port + ((3 * index + role) % 4),
                    token,
                );
                const paths = [
                    "tickets",
                    "tickets?view=my",
                    "tickets?view=unassigned",
                    "tickets?status=all&q=network",
                    "tickets?status=all&page=380",
                    path,
                    path + "/activity?page=4",
                    path + "/comments?page=3",
                ];
                let i = role;
                while (performance.now() - start < duration) {
                    const route = paths[i++ % paths.length];
                    const t = performance.now();
                    let error = false;
                    try {
                        await get(route);
                    } catch {
                        error = true;
                    }
                    results.push({ ms: performance.now() - t, error });
                }
            }),
        ),
    );
    const elapsed = (performance.now() - start) / 1000;
    results.sort((a, b) => a.ms - b.ms);
    const percentile = (p) =>
        results[Math.ceil(p * results.length) - 1].ms.toFixed(1);
    const errors = results.filter((r) => r.error).length;
    console.log({
        statements: before === null ? null : statements() - before,
        elapsed,
        requests: results.length,
        rps: results.length / elapsed,
        errors,
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
    });
    if (errors) throw Error("Load errors");
}
