// Read-only benchmark. Inputs/results may contain private tenant IDs: keep them outside Git.
// node read-baseline.mjs <config.json> <session.json> <output.json>
import fs from "node:fs";
import { performance } from "node:perf_hooks";
const [configPath, sessionPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw Error("Expected config, session and output paths");
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const session = JSON.parse(fs.readFileSync(sessionPath, "utf8"));
const base = new URL(config.base);
if (base.protocol !== "https:") throw Error("HTTPS required");
const results = {
    measuredAt: new Date().toISOString(),
    environment: config.environment,
    inventory: [],
    scenarios: [],
    concurrency: null,
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function stats(samples) {
    const values = samples.map((s) => s.ms).sort((a, b) => a - b);
    const percentile = (p) =>
        +values[Math.ceil(p * values.length) - 1].toFixed(2);
    return {
        requests: samples.length,
        medianMs: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: percentile(1),
        meanBytes: Math.round(
            samples.reduce((n, s) => n + s.bytes, 0) / samples.length,
        ),
        errors: samples.filter((s) => s.status !== 200).length,
    };
}
async function get(path, tenant, user) {
    if (!path.startsWith("/") || path.startsWith("//"))
        throw Error("Relative API path required");
    const started = performance.now();
    const response = await fetch(new URL("/api/v1" + path, base), {
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
            Accept: "application/json",
            Authorization: "Bearer " + session.access_token,
            "X-CaseLantern-Tenant": String(tenant),
            ...(user ? { "X-CaseLantern-User": String(user) } : {}),
        },
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const ms = performance.now() - started;
    if (response.status !== 200)
        throw Error(`GET failed: ${response.status} for ${path.split("?")[0]}`);
    return {
        ms,
        bytes: bytes.length,
        status: response.status,
        body: JSON.parse(new TextDecoder().decode(bytes)),
    };
}
for (const tenant of config.tenants) {
    const clients = await get("/clients?per_page=1", tenant.id);
    const tickets = await get("/tickets?status=all&per_page=1", tenant.id);
    const deleted = await get("/deleted-tickets?per_page=1", tenant.id);
    if (
        clients.body.meta.total !== 100 ||
        tickets.body.meta.total !== 9500 ||
        deleted.body.meta.total !== 500
    )
        throw Error("Synthetic inventory differs; stop and inspect");
    const samples = [];
    for (let i = 0; i < 3; i++) {
        samples.push(await get("/tickets", tenant.id));
        await sleep(75);
    }
    results.inventory.push({
        tenant: tenant.name,
        clients: clients.body.meta.total,
        liveTickets: tickets.body.meta.total,
        deletedTickets: deleted.body.meta.total,
        ...stats(samples),
    });
}
const tenant = config.tenants[0];
const list = (await get("/tickets?status=all", tenant.id)).body;
const ticket = list.data[0];
const client = (await get("/clients?active=1", tenant.id)).body.data[0];
const employee = (await get("/assignees", tenant.id)).body.data.find(
    (x) => x.role === "technician",
);
const scenarios = [
    ["active queue", "/tickets"],
    ["all statuses", "/tickets?status=all"],
    ["deep page", "/tickets?status=all&page=380"],
    ["maximum page", "/tickets?status=all&per_page=100"],
    ["unassigned", "/tickets?view=unassigned"],
    ["my tickets", "/tickets?view=my", employee.id],
    ["combined filters", "/tickets?status=in_progress&priority=high"],
    ["exact ticket number", "/tickets?q=" + ticket.ticket_number],
    ["full-text search", "/tickets?q=VPN"],
    ["no-match search", "/tickets?q=zzznomatchzz"],
    ["client tickets", "/tickets?status=all&client_id=" + client.id],
    ["client search", "/clients?q=" + encodeURIComponent(client.name)],
    ["contact lookup", `/clients/${client.id}/contacts?active=1`],
    ["employee search", "/assignees?q=" + encodeURIComponent(employee.name)],
    ["ticket detail", `/tickets/${ticket.id}`],
    ["ticket comments", `/tickets/${ticket.id}/comments`],
    ["ticket activity", `/tickets/${ticket.id}/activity`],
    ["client deleted tickets", "/deleted-tickets?client_id=" + client.id],
    ["employee directory", "/admin/users"],
];
results.profileCases = scenarios.map(([name, path, user]) => ({
    name,
    path,
    tenant: String(tenant.id),
    ...(user ? { user: String(user) } : {}),
}));
for (const [name, path, user] of scenarios) {
    await get(path, tenant.id, user);
    const samples = [];
    for (let i = 0; i < 10; i++) {
        samples.push(await get(path, tenant.id, user));
        await sleep(75);
    }
    results.scenarios.push({
        name,
        ...stats(samples),
        total: samples[0].body.meta?.total ?? null,
    });
    console.log(name + ": " + JSON.stringify(results.scenarios.at(-1)));
}
const samples = [];
let cursor = 0;
const started = performance.now();
await Promise.all(
    Array.from({ length: 4 }, async () => {
        while (cursor < 40) {
            const index = cursor++;
            samples.push(
                await get(
                    [
                        "/tickets",
                        "/tickets?q=VPN",
                        "/clients?per_page=25",
                        "/tickets?status=all&page=380",
                    ][index % 4],
                    tenant.id,
                ),
            );
            await sleep(100);
        }
    }),
);
results.concurrency = {
    workers: 4,
    ...stats(samples),
    durationSeconds: +((performance.now() - started) / 1000).toFixed(2),
};
fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), { mode: 0o600 });
console.log(
    "Completed " +
        results.scenarios.length +
        " scenarios; concurrency: " +
        JSON.stringify(results.concurrency),
);
