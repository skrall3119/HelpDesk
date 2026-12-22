import { inbox, recover } from "./recovery.mjs";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { client, journey, password } from "./http.mjs";
import { load } from "../../scripts/performance/mixed.mjs";

assert.equal(process.env.APP_ENV, "testing");
assert.equal(process.env.DB_DATABASE, "caselantern_provisioning_test");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.ok(!process.env.DB_URL);
// PHPUnit advances the clock for expiry tests. Its file-backed throttle keys
// must not carry over to this independent, real-time application instance.
mkdirSync("test-results", { recursive: true });
const storage = mkdtempSync(resolve("test-results", "live-"));
for (const dir of [
    "framework/views",
    "framework/cache/data",
    "framework/sessions",
    "logs",
]) {
    mkdirSync(resolve(storage, dir), { recursive: true });
}
process.env.LARAVEL_STORAGE_PATH = storage;
// Laravel reads the storage override from $_ENV or $_SERVER. The PHP
// development server can omit process variables from both by default.
const phpOptions = ["-d", "variables_order=EGPCS"];
const { a, b } = JSON.parse(
    execFileSync("php", [...phpOptions, "tests/Support/live-fixtures.php"]),
);
const port = 18765;
const mail = await inbox();
const env = {
    ...process.env,
    PASSWORD_RESET_MAILER: "smtp",
    MAIL_SCHEME: "smtp",
    MAIL_HOST: "127.0.0.1",
    MAIL_PORT: String(mail.port),
    MAIL_URL: "null",
    MAIL_USERNAME: "null",
    MAIL_PASSWORD: "null",
    MAIL_FROM_ADDRESS: "sender@example.test",
    TENANT_BASE_DOMAIN: "localhost",
    APP_DEBUG: "false",
    PLATFORM_OWNER_TENANT_ID: a.tenant_id,
    PLATFORM_OWNER_USER_ID: a.user_id,
    DB_MIGRATION_USERNAME: "",
    DB_MIGRATION_PASSWORD: "",
    PGPASSWORD: "",
    PGUSER: "",
};
const servers = [];
async function serve(port) {
    const server = spawn(
        "php",
        [
            ...phpOptions,
            "-S",
            "127.0.0.1:" + port,
            "../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php",
        ],
        { cwd: "public", env, stdio: ["ignore", "ignore", "pipe"] },
    );
    servers.push(server);
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.once("exit", () => reject(Error("Server failed to start")));
        server.stderr.on("data", (data) => {
            if (data.toString().includes("started")) resolve();
        });
    });
}
let browser;
try {
    await serve(port);
    const health = await fetch("http://127.0.0.1:" + port + "/up", {
        headers: { Accept: "application/json" },
    });
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "up" });
    const first = await journey(a, port, b);
    if (env.CACHE_STORE === "file") {
        const entries = readdirSync(resolve(storage, "framework/cache/data"), {
            recursive: true,
            withFileTypes: true,
        });
        assert.ok(
            entries.some((entry) => entry.isFile()),
            "Expected login throttles in the live server's isolated cache",
        );
    }
    const second = await journey(b, port, a);
    await first.admin(second.path, "GET", undefined, 404);
    await second.admin(first.path, "GET", undefined, 404);
    await first.admin(
        "platform/tenant-access",
        "POST",
        { tenant_id: b.tenant_id },
        204,
    );
    const selected = client(a, port, first.tokens.administrator, {
        "X-CaseLantern-Tenant": b.tenant_id,
        "X-CaseLantern-User": second.people.technician.id,
    });
    await selected("admin/users", "GET", undefined, 403);
    await selected(
        second.path + "/comments",
        "POST",
        { body: "Owner view" },
        201,
    );
    console.log("Direct HTTP passed for both tenants and effective technician");
    browser = await chromium.launch({ args: ["--no-proxy-server"] });
    for (const tenant of [a, b]) await walkthrough(tenant);
    if (process.env.LIVE_LOAD === "1") {
        await Promise.all([1, 2, 3].map((i) => serve(port + i)));
        await load([first, second], port, client);
    }
    for (const run of [first, second]) await recover(browser, mail, run, port);
} finally {
    mail.close();
    for (const server of servers) server.kill();
    await browser?.close();
}

async function walkthrough(tenant) {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 990 },
    });
    page.setDefaultTimeout(15000);
    const origin = "http://" + tenant.slug + ".localhost:" + port;
    const calls = [],
        errors = [];
    const mutations = [];
    page.on("pageerror", (e) => errors.push(e.stack));
    page.on("response", (res) => {
        const req = res.request();
        if (!["fetch", "xhr"].includes(req.resourceType())) return;
        const url = new URL(req.url());
        const entry = req.method() + " " + url.pathname + " " + res.status();
        if (req.method() !== "GET") {
            mutations.push(
                req.method() +
                    " " +
                    url.pathname
                        .replace(/^\/api\/v1\//, "")
                        .replace(/\/\d+/g, "/:id"),
            );
        }
        if (
            url.origin !== origin ||
            !url.pathname.startsWith("/api/v1/") ||
            !res.ok()
        )
            errors.push(entry);
        calls.push(entry);
    });
    const button = (name, root = page) =>
        root.getByRole("button", { name, exact: typeof name === "string" });
    const nav = (name) =>
        button(name, page.getByRole("navigation", { name: "Main" })).click();
    const label = (name) => page.getByLabel(name, { exact: true });
    const dialog = page.getByRole("dialog");
    async function save() {
        await button("Save", dialog).click();
        await expect(dialog).toBeHidden();
    }
    async function choose(name, value) {
        await page.getByRole("combobox", { name, exact: true }).click();
        await page.getByRole("option", { name: value }).click();
    }
    async function login(email) {
        if (email === "shared") await page.goto(origin);
        await label("Email").fill(email + "@example.test");
        await label("Password").fill(password);
        await label("Password").press("Enter");
        await expect(button("All tickets")).toBeVisible();
    }
    const subject = "Browser repair";
    const open = () =>
        button(/CL-\d+ Browser repair/)
            .first()
            .click();
    try {
        await login("shared");
        await nav(/Settings/);
        await button("Edit display name").click();
        await dialog.getByLabel("Display name").fill("Browser " + tenant.slug);
        await save();
        await nav(/Employees/);
        for (const role of ["Technician", "Manager"]) {
            await button(/Add employee/).click();
            await dialog.getByLabel("Name").fill("Browser " + role);
            await dialog
                .getByLabel("Email")
                .fill("browser" + role.toLowerCase() + "@example.test");
            await dialog.getByLabel("Initial password").fill(password);
            if (role === "Manager") await choose(/Role/, role);
            await save();
        }
        await nav(/Clients/);
        await button(/Add client/).click();
        await label("Business name *").fill("Browser studio");
        await label("Contact name *").fill("Jamie Chen");
        await label("Contact phone").fill("555-0100");
        await button("Create client").click();
        await button(/Create ticket for this client/).click();
        await choose("Contact", /Jamie Chen/);
        await label("Subject").fill(subject);
        await label("Description").fill("Network unavailable");
        await button("Create ticket").click();
        await button("Edit ticket").click();
        await dialog.getByLabel("Description").fill("Network offline");
        await save();
        await button("Sign out").click();
        await login("browsertechnician");
        for (const name of [
            "My tickets",
            "Unassigned",
            "All tickets",
            "Inbox",
            "Board",
            "Table",
        ]) {
            const tab = button(new RegExp(name));
            await tab.click();
            await expect(tab).toHaveAttribute("aria-pressed", "true");
        }
        await open();
        await button("Claim ticket").click();
        await expect(button("Claim ticket")).toBeHidden();
        await label("Add internal comment").fill("Initial note");
        await button("Save comment").click();
        await button("Edit comment").click();
        await dialog.getByLabel("Comment").fill("Corrected note");
        await save();
        await button("Revision history").click();
        await expect(dialog).toContainText("Initial note");
        await page.keyboard.press("Escape");
        for (const status of ["Closed", "In progress"]) {
            await choose("Change status", new RegExp(status, "i"));
            await page.locator("#status-reason").fill("Test reason");
            await button("Update status").click();
            await expect(page.locator("#status-reason")).toBeHidden();
        }
        await button("Sign out").click();
        await login("browsermanager");
        await open();
        await choose("Assignee", /Browser Manager/);
        await button("Assign ticket").click();
        await expect(page.getByText("Saved successfully.")).toBeVisible();
        await button("Activity").click();
        await expect(page.locator(".timeline article").first()).toBeVisible();
        await button("Delete ticket").click();
        await button("Delete ticket", dialog).click();
        await expect(dialog).toBeHidden();
        await nav(/Clients/);
        await button("Browser studio").click();
        await button("View deleted tickets").click();
        await button(/CL-\d+/).click();
        await button("Restore ticket").click();
        await button("Restore ticket", dialog).click();
        await expect(page.getByText("No records found.")).toBeVisible();
        await button("Sign out").click();
        await expect(label("Email")).toBeVisible();
        if (tenant === a) {
            await login("shared");
            await button("Change view").click();
            await choose("Tenant", new RegExp(b.slug));
            await choose("User", /HTTP technician/);
            const switched = page.waitForResponse(
                (r) =>
                    new URL(r.url()).pathname === "/api/v1/tickets" &&
                    r.request().headers()["x-caselantern-user"],
            );
            await button("Apply view").click();
            const response = await switched;
            assert.equal(
                response.request().headers()["x-caselantern-tenant"],
                b.tenant_id,
            );
            await expect(button(/Employees/)).toHaveCount(0);
            await button("Sign out").click();
            await expect(label("Email")).toBeVisible();
        }
        assert.deepEqual(errors, []);
        const expected = [
            "POST login",
            "PATCH admin/settings",
            "POST admin/users",
            "POST admin/users",
            "POST clients",
            "POST tickets",
            "PATCH tickets/:id",
            "POST logout",
            "POST login",
            "POST tickets/:id/claim",
            "POST tickets/:id/comments",
            "PATCH tickets/:id/comments/:id",
            "POST tickets/:id/status",
            "POST tickets/:id/status",
            "POST logout",
            "POST login",
            "POST tickets/:id/assignment",
            "DELETE tickets/:id",
            "POST tickets/:id/restore",
            "POST logout",
        ];
        if (tenant === a)
            expected.push(
                "POST login",
                "POST platform/tenant-access",
                "POST logout",
            );
        assert.deepEqual(mutations, expected);
        console.log(
            "Browser HTTP",
            calls.length,
            [
                ...new Set(
                    calls.map((c) => c.replace(/\/\d+(?=\/| )/g, "/:id")),
                ),
            ].sort(),
        );
    } catch (err) {
        console.error(errors, calls.slice(-5), "Browser journey failed");
        throw err;
    } finally {
        await page.close();
    }
}
