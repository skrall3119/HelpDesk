import { test, expect } from "@playwright/test";
const token = "a".repeat(64);
const link = `/tests/ui/index.html#reset-password=${token}&email=admin%40example.test`;

test("forgot password uses a generic acknowledgement and unauthenticated API", async ({
    page,
}) => {
    await page.route("**/api/v1/password/forgot", async (route) => {
        expect(route.request().postDataJSON()).toEqual({
            email: "admin@example.test",
        });
        expect(route.request().headers().authorization).toBeUndefined();
        await route.fulfill({
            status: 202,
            json: {
                message:
                    "If an eligible administrator account exists, a password reset email will be sent.",
            },
        });
    });
    await page.goto("/tests/ui/index.html");
    await page
        .getByRole("button", {
            name: "Forgot password? (Administrators)",
            exact: true,
        })
        .click();
    await expect(
        page.getByText(
            "Administrator accounts only. Other employees should contact their administrator.",
        ),
    ).toBeVisible();
    await page.getByLabel("Administrator email").fill("admin@example.test");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText(
        "If an eligible administrator account exists",
    );
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
});

test("reset strips the fragment, uses the token only in POST, clears cached login and returns to sign in", async ({
    page,
}) => {
    await page.addInitScript(() =>
        sessionStorage.setItem(
            "caselantern.session.v1",
            JSON.stringify({
                token: "old-bearer-token",
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
            }),
        ),
    );
    const paths: string[] = [];
    await page.route("**/api/v1/**", async (route) => {
        paths.push(new URL(route.request().url()).pathname);
        expect(route.request().url()).not.toContain(token);
        expect(route.request().headers().authorization).toBeUndefined();
        expect(route.request().postDataJSON()).toEqual({
            email: "admin@example.test",
            token,
            password: "Replacement password",
            password_confirmation: "Replacement password",
        });
        await route.fulfill({
            json: {
                message: "Password reset. Sign in with your new password.",
            },
        });
    });
    await page.goto(link);
    await expect(
        page.getByRole("heading", { name: "Reset administrator password" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/tests\/ui\/index.html$/);
    await page
        .getByLabel("New password", { exact: true })
        .fill("Replacement password");
    await page
        .getByLabel("Confirm new password", { exact: true })
        .fill("Replacement password");
    await page
        .getByRole("button", { name: "Reset password", exact: true })
        .click();
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByText("Password reset. Sign in with your new password."),
    ).toBeVisible();
    expect(paths).toEqual(["/api/v1/password/reset"]);
    expect(
        await page.evaluate(() => [sessionStorage.length, localStorage.length]),
    ).toEqual([0, 0]);
});

test("mismatched passwords do not submit; expired links preserve the form and show server error", async ({
    page,
}, testInfo) => {
    let requests = 0;
    await page.route("**/api/v1/password/reset", async (route) => {
        requests++;
        await route.fulfill({
            status: 422,
            json: {
                code: "validation_failed",
                message:
                    "This reset link is invalid or expired. Request a new link.",
            },
        });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(link);
    await page
        .getByLabel("New password", { exact: true })
        .fill("Replacement password");
    await page
        .getByLabel("Confirm new password", { exact: true })
        .fill("Different password");
    await page
        .getByRole("button", { name: "Reset password", exact: true })
        .click();
    await expect(page.getByRole("alert")).toContainText("Passwords must match");
    expect(requests).toBe(0);
    await page
        .getByLabel("Confirm new password", { exact: true })
        .fill("Replacement password");
    await page
        .getByRole("button", { name: "Reset password", exact: true })
        .click();
    await expect(page.getByRole("alert")).toContainText("invalid or expired");
    expect(requests).toBe(1);
    await expect(page.getByLabel("New password", { exact: true })).toHaveValue(
        "Replacement password",
    );
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
    await page.screenshot({
        path: testInfo.outputPath("reset-mobile.png"),
        fullPage: true,
    });
});

test("malformed reset links cannot submit and do not persist secrets", async ({
    page,
}) => {
    await page.goto("/tests/ui/index.html#reset-password=bad");
    await expect(page.getByRole("alert")).toContainText(
        "incomplete or invalid",
    );
    await expect(
        page.getByRole("button", { name: "Reset password", exact: true }),
    ).toHaveCount(0);
    await expect(page).toHaveURL(/\/tests\/ui\/index.html$/);
    expect(
        await page.evaluate(() => [sessionStorage.length, localStorage.length]),
    ).toEqual([0, 0]);
});

test("rate-limited recovery displays the retry interval", async ({ page }) => {
    await page.route("**/api/v1/password/forgot", (route) =>
        route.fulfill({
            status: 429,
            headers: { "Retry-After": "60" },
            json: { code: "rate_limited", message: "Too Many Attempts." },
        }),
    );
    await page.goto("/tests/ui/index.html");
    await page
        .getByRole("button", { name: "Forgot password? (Administrators)" })
        .click();
    await page.getByLabel("Administrator email").fill("admin@example.test");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("alert")).toContainText("Wait 60 seconds");
});
