import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

async function setup(page: Page, owner = true, fail = false) {
    const tenants = [
        { id: "1", name: "Home", slug: "home", active: true },
        { id: "2", name: "Demo tenant", slug: "demo", active: false },
    ];
    const requests: { path: string; tenant: string }[] = [];
    await page.addInitScript(() => {
        if (!sessionStorage.getItem("caselantern.session.v1"))
            sessionStorage.setItem(
                "caselantern.session.v1",
                JSON.stringify({
                    token: "owner-session",
                    expiresAt: new Date(Date.now() + 3600000).toISOString(),
                }),
            );
    });
    await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        const tenant = route.request().headers()["x-caselantern-tenant"] || "1";
        requests.push({ path, tenant });
        if (path.endsWith("/me"))
            return route.fulfill({
                json: {
                    user: {
                        id: tenant,
                        name: "Owner",
                        email: "owner@example.test",
                        role: "administrator",
                    },
                },
            });
        if (path.endsWith("/capabilities"))
            return route.fulfill({
                json: {
                    data: owner
                        ? ["platform.tenants.switch", "tickets.read"]
                        : ["tickets.read"],
                },
            });
        if (path.endsWith("/platform/tenants"))
            return route.fulfill({
                json: {
                    data: tenants,
                    selected: tenants.find((t) => t.id === tenant),
                    home_tenant_id: "1",
                    meta: { current_page: 1, last_page: 1 },
                },
            });
        if (path.endsWith("/platform/tenant-access"))
            return route.fulfill(
                fail
                    ? {
                          status: 503,
                          json: { message: "Tenant access unavailable" },
                      }
                    : { status: 204 },
            );
        if (path.endsWith("/logout")) return route.fulfill({ status: 204 });
        return route.fulfill({
            json: {
                data: [],
                meta: { current_page: 1, last_page: 1, total: 0, per_page: 25 },
            },
        });
    });
    await page.goto("/tests/ui/index.html");
    return requests;
}

test("owner switches, refreshes and returns home with the correct request context", async ({
    page,
}) => {
    const requests = await setup(page);
    await expect(page.getByLabel("Viewing tenant")).toHaveValue("1");
    await page.getByLabel("Viewing tenant").selectOption("2");
    await expect(page.getByLabel("Viewing tenant")).toHaveValue("2");
    await expect
        .poll(() =>
            requests.some(
                (r) => r.path.endsWith("/tickets") && r.tenant === "2",
            ),
        )
        .toBe(true);
    await page.reload();
    await expect(page.getByLabel("Viewing tenant")).toHaveValue("2");
    await page.getByRole("button", { name: "Return to home tenant" }).click();
    await expect(page.getByLabel("Viewing tenant")).toHaveValue("1");
});

test("failed switch keeps the previous workspace and selection", async ({
    page,
}) => {
    await setup(page, true, true);
    await page.getByLabel("Viewing tenant").selectOption("2");
    await expect(page.getByText("Tenant access unavailable")).toBeVisible();
    await expect(page.getByLabel("Viewing tenant")).toHaveValue("1");
    expect(
        await page.evaluate(() =>
            sessionStorage.getItem("caselantern.owner-tenant.v1"),
        ),
    ).toBeNull();
});

test("ordinary administrators have no tenant switcher", async ({ page }) => {
    await setup(page, false);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByLabel("Viewing tenant")).toHaveCount(0);
});
