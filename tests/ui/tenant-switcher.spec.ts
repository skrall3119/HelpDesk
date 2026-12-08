import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

async function setup(page: Page, owner = true, fail = false) {
    const tenants = [
        { id: "1", name: "Home", slug: "home", active: true },
        { id: "2", name: "Demo tenant", slug: "demo", active: false },
    ];
    const requests: { path: string; tenant: string; user: string }[] = [];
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
        const user = route.request().headers()["x-caselantern-user"] || "";
        requests.push({ path, tenant, user });
        if (path.endsWith("/me"))
            return route.fulfill({
                json: {
                    platform_owner: owner,
                    user: {
                        id: user || tenant,
                        name: user ? "Jordan Parker" : "Owner",
                        email: "owner@example.test",
                        role: user ? "technician" : "administrator",
                    },
                },
            });
        if (path.endsWith("/capabilities"))
            return route.fulfill({
                json: {
                    data:
                        owner && !user
                            ? [
                                  "platform.tenants.switch",
                                  "tickets.read",
                                  "users.manage",
                              ]
                            : ["tickets.read"],
                },
            });
        if (path.endsWith("/platform/users"))
            return route.fulfill({
                json: {
                    data: [
                        { id: "20", name: "Jordan Parker", role: "technician" },
                    ],
                    meta: { current_page: 1, last_page: 1 },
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

test("owner applies user permissions, refreshes and returns to owner view", async ({
    page,
}) => {
    const requests = await setup(page);
    await expect(page.getByLabel("Tenant", { exact: true })).toHaveCount(0);
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(
        page.getByRole("dialog", { name: "Change view" }),
    ).toBeVisible();
    await page.getByLabel("Tenant", { exact: true }).selectOption("2");
    await page.getByLabel("User", { exact: true }).selectOption("20");
    expect(
        requests.some((r) => r.path.endsWith("/tickets") && r.tenant === "2"),
    ).toBe(false);
    await page.getByRole("button", { name: "Apply view" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Change view", exact: true }),
    ).toBeVisible();
    await expect
        .poll(() =>
            requests.some(
                (r) =>
                    r.path.endsWith("/tickets") &&
                    r.tenant === "2" &&
                    r.user === "20",
            ),
        )
        .toBe(true);
    await expect(
        page
            .getByRole("navigation", { name: "Main" })
            .getByRole("button", { name: "Employees" }),
    ).toHaveCount(0);
    await page.reload();
    await expect(
        page.getByRole("button", { name: "Change view", exact: true }),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(page.getByLabel("User", { exact: true })).toHaveValue("20");
    await page.getByLabel("User", { exact: true }).selectOption("");
    await page.getByRole("button", { name: "Apply view" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".sidebar-bottom > button")).toHaveText([
        "Change view",
        "Sign out",
    ]);
    await expect(
        page.locator(
            ".sidebar-bottom small, .sidebar-bottom strong, .sidebar-bottom .role",
        ),
    ).toHaveCount(0);
    await expect(
        page
            .getByRole("navigation", { name: "Main" })
            .getByRole("button", { name: "Employees" }),
    ).toBeVisible();
});
test("cancel and failed switching preserve the current context", async ({
    page,
}) => {
    await setup(page, true, true);
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await page.getByLabel("Tenant", { exact: true }).selectOption("2");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
        page.getByRole("button", { name: "Change view", exact: true }),
    ).toBeFocused();
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(page.getByLabel("Tenant", { exact: true })).toHaveValue("");
    await page.getByLabel("Tenant", { exact: true }).selectOption("2");
    await page.getByRole("button", { name: "Apply view" }).click();
    await expect(page.getByText("Tenant access unavailable")).toBeVisible();
    expect(
        await page.evaluate(() =>
            sessionStorage.getItem("caselantern.owner-tenant.v1"),
        ),
    ).toBeNull();
});
test("ordinary administrators have no change-view control", async ({
    page,
}) => {
    await setup(page, false);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Change view" })).toHaveCount(
        0,
    );
});
test("change-view modal fits mobile and escape returns focus", async ({
    page,
}) => {
    await setup(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(page.getByLabel("User", { exact: true })).toBeVisible();
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Change view", exact: true }),
    ).toBeFocused();
});
