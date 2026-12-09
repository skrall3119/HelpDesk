import { selectChoice } from "./select-choice";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const meta = { current_page: 1, last_page: 1, per_page: 25, total: 0 };
const baseClient = {
    id: "42",
    name: "Northstar",
    client_type: "business",
    email: null,
    phone: null,
    address_line_1: null,
    address_line_2: null,
    city: null,
    state: null,
    postal_code: null,
    country: null,
    active: true,
};
async function setup(page: Page, writable = true) {
    const posts: Record<string, unknown>[] = [],
        reads: string[] = [];
    let failure = false;
    const clients = [{ ...baseClient }];
    let contact = {
        id: "43",
        name: "Taylor Reed",
        email: "taylor@example.test",
        phone: null,
        is_primary: true,
        active: true,
        job_title: null,
    };
    await page.route("**/api/v1/**", async (route) => {
        const request = route.request(),
            url = new URL(request.url()),
            path = url.pathname.replace("/api/v1", "");
        const reply = (body: unknown, status = 200) =>
            route.fulfill({
                status,
                contentType: "application/json",
                body: JSON.stringify(body),
            });
        if (path === "/login")
            return reply({
                access_token: "test-token",
                expires_at: new Date(
                    Date.now() + 48 * 60 * 60 * 1000,
                ).toISOString(),
                user: { id: "7", name: "Alex", role: "technician" },
            });
        expect(request.headers().authorization).toBe("Bearer test-token");
        if (path === "/capabilities")
            return reply({
                data: [
                    "tickets.read",
                    "tickets.write",
                    ...(writable ? ["clients.write"] : []),
                ],
            });
        if (path === "/tickets" || path === "/assignees")
            return reply({ data: [], meta });
        if (path === "/clients" && request.method() === "POST") {
            const body = request.postDataJSON();
            posts.push(body);
            if (failure)
                return reply(
                    {
                        message: "The given data was invalid.",
                        errors: {
                            "primary_contact.email": ["This email is invalid."],
                            country: ["Select a supported country."],
                        },
                    },
                    422,
                );
            const { primary_contact, ...clientFields } = body;
            const created = {
                ...baseClient,
                ...clientFields,
                id: "9007199254740993",
            };
            clients.push(created);
            contact = { ...contact, ...primary_contact };
            return reply({ data: created }, 201);
        }
        if (/^\/clients\/\d+$/.test(path))
            return reply({
                data: clients.find((c) => c.id === path.split("/").at(-1)),
            });
        if (path === "/clients") {
            reads.push(url.search);
            const q = url.searchParams.get("q") || "";
            const data = clients.filter((c) =>
                c.name.toLowerCase().includes(q.toLowerCase()),
            );
            return reply({ data, meta: { ...meta, total: data.length } });
        }
        if (/\/clients\/\d+\/contacts$/.test(path))
            return reply({ data: [contact], meta: { ...meta, total: 1 } });
        throw new Error(`Unexpected request ${path}`);
    });
    await page.goto("/tests/ui/index.html");
    await page.getByLabel("Email", { exact: true }).fill("alex@example.test");
    await page
        .getByLabel("Password", { exact: true })
        .fill("Synthetic password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("button", { name: "Clients", exact: false })
        .click();
    await expect(
        page.getByRole("heading", { name: "Clients", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Northstar", exact: true }),
    ).toBeVisible();
    return {
        posts,
        reads,
        reject: () => {
            failure = true;
        },
    };
}

test("technician creates client and phone-only primary contact atomically, then opens a ticket", async ({
    page,
}) => {
    const state = await setup(page);
    await page
        .getByRole("button", { name: "Add client", exact: false })
        .click();
    await page
        .getByLabel("Business name *", { exact: true })
        .fill(" Cedar Studio ");
    await page.getByLabel("Contact name *", { exact: true }).fill("Jamie Chen");
    await page
        .getByLabel("Contact phone", { exact: true })
        .fill("+1 (555) 012-3456");
    await page
        .getByRole("button", { name: "Create client", exact: true })
        .click();
    await expect(
        page.getByText("Client and primary contact created successfully."),
    ).toBeVisible();
    await expect(page.getByText("Jamie Chen", { exact: true })).toBeVisible();
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0]).toMatchObject({
        name: "Cedar Studio",
        client_type: "business",
        primary_contact: {
            name: "Jamie Chen",
            email: null,
            phone: "+1 (555) 012-3456",
        },
    });
    expect(state.posts[0]).not.toHaveProperty("tenant_id");
    await page
        .getByRole("button", { name: "Create ticket for this client" })
        .click();
    await expect(
        page.getByRole("heading", { name: "New ticket", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Client", { exact: true })).toHaveValue(
        "Cedar Studio",
    );
    await selectChoice(page.getByLabel("Contact", { exact: true }), "43");
});

test("requires a reachable primary contact before submitting", async ({
    page,
}) => {
    const state = await setup(page);
    await page
        .getByRole("button", { name: "Add client", exact: false })
        .click();
    await selectChoice(
        page.getByLabel("Client type *", { exact: true }),
        "individual",
    );
    await page.getByLabel("Client name *", { exact: true }).fill("Robin Smith");
    await page
        .getByLabel("Contact name *", { exact: true })
        .fill("Robin Smith");
    await page
        .getByRole("button", { name: "Create client", exact: true })
        .click();
    await expect(page.locator(".client-error-summary")).toContainText(
        "Provide an email address or phone number",
    );
    await expect(page.locator(".client-error-summary")).toBeFocused();
    expect(state.posts).toHaveLength(0);
    await expect(page.getByLabel("Client name *", { exact: true })).toHaveValue(
        "Robin Smith",
    );
});

test("server validation preserves fields and reveals optional field errors", async ({
    page,
}) => {
    const state = await setup(page);
    state.reject();
    await page
        .getByRole("button", { name: "Add client", exact: false })
        .click();
    await page
        .getByLabel("Business name *", { exact: true })
        .fill("Example LLC");
    await page.getByLabel("Contact name *", { exact: true }).fill("Morgan");
    await page
        .getByLabel("Contact email", { exact: true })
        .fill("morgan@example.test");
    await page
        .getByRole("button", { name: "Create client", exact: true })
        .click();
    await expect(
        page.getByLabel("Country code", { exact: true }),
    ).toBeVisible();
    await expect(
        page.getByLabel("Contact email", { exact: true }),
    ).toHaveAttribute("aria-invalid", "true");
    await expect(
        page.getByLabel("Business name *", { exact: true }),
    ).toHaveValue("Example LLC");
    expect(state.posts).toHaveLength(1);
    await expect(
        page.getByRole("button", { name: "Create client", exact: true }),
    ).toBeEnabled();
});

test("directory filters use the API and draft survives navigation between sections", async ({
    page,
}) => {
    const state = await setup(page);
    await page.getByLabel("Search clients", { exact: true }).fill("North");
    await selectChoice(page.getByLabel("Filter client type"), "business");
    await expect
        .poll(() =>
            state.reads.some(
                (q) =>
                    q.includes("q=North") && q.includes("client_type=business"),
            ),
        )
        .toBe(true);
    await page
        .getByRole("button", { name: "Add client", exact: false })
        .click();
    await page
        .getByLabel("Business name *", { exact: true })
        .fill("Keep this draft");
    await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("button", { name: "Tickets", exact: false })
        .click();
    await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("button", { name: "Clients", exact: false })
        .click();
    await expect(
        page.getByLabel("Business name *", { exact: true }),
    ).toHaveValue("Keep this draft");
});

test("creation controls follow capabilities", async ({ page }) => {
    await setup(page, false);
    await expect(
        page.getByRole("button", { name: "Add client", exact: false }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Northstar", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Client details" }),
    ).toBeVisible();
});

test("client creation is usable on mobile and produces review screenshots", async ({
    page,
}, testInfo) => {
    await setup(page);
    await page.screenshot({
        path: testInfo.outputPath("clients.png"),
        fullPage: true,
    });
    await page
        .getByRole("button", { name: "Add client", exact: false })
        .click();
    await page.screenshot({
        path: testInfo.outputPath("add-client.png"),
        fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
    await page
        .getByLabel("Business name *", { exact: true })
        .fill("Mobile client");
    await page.screenshot({
        path: testInfo.outputPath("add-client-mobile.png"),
        fullPage: true,
    });
});
