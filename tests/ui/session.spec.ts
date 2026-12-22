import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
const key = "caselantern.session.v1";
async function setup(page: Page) {
    const state = {
        logins: 0,
        reads: 0,
        rejected: false,
        unavailable: false,
        admin: true,
        logoutFailed: false,
    };
    await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url()).pathname.replace(
            "/api/v1",
            "",
        );
        const reply = (body: unknown, status = 200) =>
            route.fulfill({ status, json: body });
        const user = {
            id: "7",
            name: state.admin ? "Admin name" : "Updated name",
            email: "alex@example.test",
            role: state.admin ? "administrator" : "technician",
        };
        if (path === "/login") {
            state.logins++;
            return reply({
                access_token: "test-tab-token",
                expires_at: new Date(
                    Date.now() + 48 * 60 * 60 * 1000,
                ).toISOString(),
                user,
            });
        }
        expect(route.request().headers().authorization).toBe(
            "Bearer test-tab-token",
        );
        // This fixture simulates revocation during session restoration. Do not
        // reject still-finishing workspace reads before the test's reload: that
        // clears the cache on the old page and bypasses restoration entirely.
        if (state.rejected && ["/me", "/capabilities"].includes(path))
            return reply({ message: "Unauthenticated." }, 401);
        if (state.unavailable)
            return reply({ message: "Service temporarily unavailable." }, 503);
        if (path === "/me") {
            state.reads++;
            return reply({ user });
        }
        if (path === "/capabilities")
            return reply({
                data: [
                    "tickets.read",
                    ...(state.admin ? ["users.manage", "settings.manage"] : []),
                ],
            });
        if (path === "/logout")
            return state.logoutFailed
                ? reply({ message: "Logout unavailable." }, 503)
                : route.fulfill({ status: 204 });
        if (path === "/tickets" || path === "/assignees")
            return reply({
                data: [],
                meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
            });
        throw new Error(`Unexpected route ${path}`);
    });
    await page.goto("/tests/ui/index.html");
    return state;
}
async function login(page: Page) {
    await page.getByLabel("Email", { exact: true }).fill("alex@example.test");
    await page
        .getByLabel("Password", { exact: true })
        .fill("Never store this password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
}
test("refresh revalidates identity and permissions without extending expiry", async ({
    page,
}) => {
    const state = await setup(page);
    await login(page);
    const before = await page.evaluate(
        (key) => sessionStorage.getItem(key),
        key,
    );
    expect(Object.keys(JSON.parse(before!)).sort()).toEqual([
        "expiresAt",
        "token",
    ]);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    state.admin = false;
    const restoredIdentity = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/v1/me",
    );
    await page.reload();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    expect((await (await restoredIdentity).json()).user).toMatchObject({
        name: "Updated name",
        role: "technician",
    });
    await expect(page.locator(".sidebar-bottom")).toHaveText("Sign out");
    await expect(
        page.getByRole("button", { name: "Employees", exact: true }),
    ).toHaveCount(0);
    expect(state.logins).toBe(1);
    expect(state.reads).toBe(1);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe(
        before,
    );
});
test("logout removes the cache and refresh stays signed out", async ({
    page,
}) => {
    await setup(page);
    await login(page);
    await page.getByRole("button", { name: "My tickets" }).click();
    await expect(page).toHaveURL(/view=my/);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    expect(
        await page.evaluate((key) => sessionStorage.getItem(key), key),
    ).toBeNull();
    expect(new URL(page.url()).search).toBe("");
    await page.reload();
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
});
test("revoked token is discarded on restoration", async ({ page }) => {
    const state = await setup(page);
    await login(page);
    await page.getByRole("button", { name: "My tickets" }).click();
    state.rejected = true;
    const rejected = page.waitForResponse(
        (response) =>
            ["/me", "/capabilities"].some((path) =>
                response.url().endsWith(path),
            ) && response.status() === 401,
    );
    await page.reload();
    await rejected;
    await expect(page).toHaveURL(/index\.html$/);
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByText("Your session ended. Please sign in again."),
    ).toBeVisible();
    expect(
        await page.evaluate((key) => sessionStorage.getItem(key), key),
    ).toBeNull();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toHaveCount(0);
});
test("temporary restoration failure retains the token and allows retry", async ({
    page,
}) => {
    const state = await setup(page);
    await login(page);
    state.unavailable = true;
    await page.reload();
    await expect(page.getByRole("alert")).toContainText(
        "Service temporarily unavailable",
    );
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toHaveCount(0);
    expect(
        await page.evaluate((key) => sessionStorage.getItem(key), key),
    ).not.toBeNull();
    state.unavailable = false;
    await page.getByRole("button", { name: "Retry session check" }).click();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    expect(state.logins).toBe(1);
});
test("expired and corrupt entries are removed before authentication requests", async ({
    page,
}) => {
    const state = await setup(page);
    for (const value of [
        "not-json",
        JSON.stringify({ token: "test-tab-token", expiresAt: "invalid" }),
        JSON.stringify({
            token: "test-tab-token",
            expiresAt: "2000-01-01T00:00:00Z",
        }),
    ]) {
        await page.evaluate(
            ({ key, value }) => sessionStorage.setItem(key, value),
            { key, value },
        );
        await page.reload();
        await expect(
            page.getByRole("heading", { name: "Sign in", exact: true }),
        ).toBeVisible();
        expect(
            await page.evaluate((key) => sessionStorage.getItem(key), key),
        ).toBeNull();
    }
    expect(state.reads).toBe(0);
});
test("blocked browser storage does not break login", async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(window, "sessionStorage", {
            get() {
                throw new DOMException("Disabled", "SecurityError");
            },
        });
    });
    await setup(page);
    await login(page);
    await expect(
        page.getByText(
            "Login could not be saved in this tab. Refreshing will require signing in again.",
        ),
    ).toBeVisible();
});
test("independent tabs do not inherit login; failed logout preserves the session", async ({
    page,
    context,
}) => {
    const state = await setup(page);
    await login(page);
    const other = await context.newPage();
    await setup(other);
    await expect(
        other.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    state.logoutFailed = true;
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Logout unavailable");
    await page.reload();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
});
test("absolute expiry clears an idle session", async ({ page }) => {
    await page.clock.install();
    await setup(page);
    await login(page);
    await page.clock.fastForward(48 * 60 * 60 * 1000 + 1000);
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    expect(
        await page.evaluate((key) => sessionStorage.getItem(key), key),
    ).toBeNull();
});
