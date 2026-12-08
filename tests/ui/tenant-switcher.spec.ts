import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

async function choose(page: Page, label: string, name: string) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name, exact: false }).click();
}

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
        const query =
            new URL(route.request().url()).searchParams
                .get("q")
                ?.toLowerCase() || "";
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
                    ].filter((u) => u.name.toLowerCase().includes(query)),
                    meta: { current_page: 1, last_page: 1 },
                },
            });
        if (path.endsWith("/platform/tenants"))
            return route.fulfill({
                json: {
                    data: tenants.filter((t) =>
                        t.name.toLowerCase().includes(query),
                    ),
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
    await choose(page, "Tenant", "Demo tenant");
    await choose(page, "User", "Jordan Parker");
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
    await expect(page.getByLabel("User", { exact: true })).toHaveValue(
        /Jordan Parker/,
    );
    await choose(page, "User", "My owner view");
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
    await choose(page, "Tenant", "Demo tenant");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
        page.getByRole("button", { name: "Change view", exact: true }),
    ).toBeFocused();
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(page.getByLabel("Tenant", { exact: true })).toHaveValue(
        "Home tenant",
    );
    await choose(page, "Tenant", "Demo tenant");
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

test("search and selection share one keyboard-accessible field", async ({
    page,
}) => {
    await setup(page);
    await page
        .getByRole("button", { name: "Change view", exact: true })
        .click();
    await expect(page.getByRole("dialog").getByRole("combobox")).toHaveCount(2);
    await expect(
        page.locator('dialog input[type="search"], dialog select'),
    ).toHaveCount(0);
    await choose(page, "Tenant", "Demo tenant");
    const user = page.getByRole("combobox", { name: "User", exact: true });
    await user.fill("Jordan");
    await expect(
        page.getByRole("option", { name: /Jordan Parker/ }),
    ).toBeVisible();
    await user.press("ArrowDown");
    await user.press("Enter");
    await expect(user).toHaveValue(/Jordan Parker/);
    await expect(user).toHaveAttribute("aria-expanded", "false");
    await user.click();
    await user.fill("Uncommitted query");
    await expect(page.getByText("No matching options.")).toBeVisible();
    await user.press("Escape");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(user).toHaveValue(/Jordan Parker/);
    await page.getByRole("button", { name: "Apply view" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
        await page.evaluate(() =>
            sessionStorage.getItem("caselantern.owner-user.v1"),
        ),
    ).toBe("20");
});
