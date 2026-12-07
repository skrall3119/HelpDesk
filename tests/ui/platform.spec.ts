import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

async function setup(page: Page, owner = true, conflict = false) {
    const submissions: Record<string, string>[] = [];
    await page.addInitScript(() =>
        sessionStorage.setItem(
            "caselantern.session.v1",
            JSON.stringify({
                token: "owner-session",
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
            }),
        ),
    );
    await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        expect(route.request().headers().authorization).toBe(
            "Bearer owner-session",
        );
        if (path.endsWith("/me"))
            return route.fulfill({
                json: {
                    user: { id: "7", name: "Owner", role: "administrator" },
                },
            });
        if (path.endsWith("/capabilities"))
            return route.fulfill({
                json: {
                    data: owner
                        ? ["platform.tenants.create"]
                        : ["users.manage"],
                },
            });
        if (path.endsWith("/platform/tenant-setup"))
            return route.fulfill({
                json: { data: { base_domain: "example.test" } },
            });
        if (path.endsWith("/platform/tenants")) {
            submissions.push(route.request().postDataJSON());
            return route.fulfill(
                conflict
                    ? {
                          status: 409,
                          json: {
                              message:
                                  "That subdomain already exists. No existing account was changed.",
                          },
                      }
                    : {
                          status: 201,
                          json: {
                              data: {
                                  name: "Northstar",
                                  slug: "northstar",
                                  login_url: "https://northstar.example.test/",
                              },
                          },
                      },
            );
        }
        return route.fulfill({
            json: {
                data: [],
                meta: { current_page: 1, last_page: 1, total: 0, per_page: 25 },
            },
        });
    });
    await page.goto("/tests/ui/index.html?area=platform");
    return submissions;
}

async function fill(page: Page) {
    await page.getByLabel("Organization name").fill("Northstar");
    await page.getByLabel("Subdomain", { exact: true }).fill("northstar");
    await expect(
        page.getByText("Login URL: https://northstar.example.test/"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Administrator name").fill("Taylor Owner");
    await page.getByLabel("Administrator email").fill("taylor@example.test");
    await page
        .getByLabel("Initial password", { exact: true })
        .fill("Synthetic initial password");
    await page
        .getByLabel("Confirm password")
        .fill("Synthetic initial password");
    await page.getByRole("button", { name: "Continue" }).click();
}

test("owner reviews, edits and creates a tenant without storing its password", async ({
    page,
}) => {
    const submissions = await setup(page);
    await fill(page);
    await expect(
        page.getByRole("heading", { name: "Review", exact: true }),
    ).toBeFocused();
    await expect(
        page.getByText("Synthetic initial password", { exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Administrator email")).toHaveValue(
        "taylor@example.test",
    );
    await page.getByRole("button", { name: "Continue" }).click();
    await page
        .getByRole("button", { name: "Create tenant", exact: true })
        .click();
    await expect(
        page.getByRole("heading", { name: "Tenant created" }),
    ).toBeVisible();
    expect(submissions).toHaveLength(1);
    expect(submissions[0].password_confirmation).toBe(submissions[0].password);
    await expect(
        page.getByRole("link", { name: "https://northstar.example.test/" }),
    ).toHaveAttribute("href", "https://northstar.example.test/");
    expect(
        await page.evaluate(() =>
            JSON.stringify({ ...sessionStorage, ...localStorage }),
        ),
    ).not.toContain("Synthetic initial password");
    await page.getByRole("button", { name: "Create another tenant" }).click();
    await expect(page.getByLabel("Organization name")).toHaveValue("");
});

test("tenant administrators cannot open the wizard", async ({ page }) => {
    const submissions = await setup(page, false);
    await expect(page.getByRole("alert")).toHaveText(
        "Platform-owner access is required.",
    );
    await expect(
        page.getByRole("button", { name: "New tenant", exact: true }),
    ).toHaveCount(0);
    expect(submissions).toHaveLength(0);
});

test("conflicting subdomain preserves review and never retries automatically", async ({
    page,
}) => {
    const submissions = await setup(page, true, true);
    await fill(page);
    await page
        .getByRole("button", { name: "Create tenant", exact: true })
        .click();
    await expect(page.getByRole("alert")).toContainText(
        "That subdomain already exists",
    );
    expect(submissions).toHaveLength(1);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Subdomain", { exact: true })).toHaveValue(
        "northstar",
    );
});

test("mobile wizard catches mismatched passwords before review", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    await fill(page);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page
        .getByLabel("Confirm password")
        .fill("Different initial password");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Passwords must match.")).toBeVisible();
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
    ).toBe(true);
});
