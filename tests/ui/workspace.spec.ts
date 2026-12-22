import { selectChoice } from "./select-choice";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const stamp = "2026-12-07T12:00:00.123456Z";
const user = {
    id: "7",
    name: "Alex Rivera",
    email: "alex@example.test",
    role: "technician",
};
const ticket = {
    id: "142",
    ticket_number: "142",
    client_id: "42",
    client_name: "Northstar",
    contact_id: "43",
    assigned_user_id: "7",
    created_by_user_id: "7",
    subject: "VPN connection drops",
    status: "in_progress",
    priority: "high",
    created_at: stamp,
    updated_at: stamp,
    closed_at: null,
};
const collection = (data: unknown[]) => ({
    data,
    meta: { current_page: 1, per_page: 25, total: data.length, last_page: 1 },
});

async function setup(page: Page, admin = false) {
    const mutations: { path: string; body: Record<string, unknown> }[] = [];
    let conflict = false,
        expired = false;
    const tickets = [
        ticket,
        {
            ...ticket,
            id: "141",
            ticket_number: "141",
            subject: "Printer offline",
            status: "open",
            priority: "normal",
            assigned_user_id: null,
        },
        {
            ...ticket,
            id: "140",
            ticket_number: "140",
            subject: "Email sync delayed",
            status: "waiting_on_client",
            priority: "normal",
        },
    ];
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
                access_token: "synthetic-token",
                expires_at: new Date(
                    Date.now() + 48 * 60 * 60 * 1000,
                ).toISOString(),
                user: { ...user, role: admin ? "administrator" : "technician" },
            });
        expect(request.headers().authorization).toBe("Bearer synthetic-token");
        if (expired) return reply({ message: "Unauthenticated." }, 401);
        if (path === "/capabilities")
            return reply({
                data: [
                    "tickets.read",
                    "tickets.write",
                    "tickets.claim",
                    "tickets.status",
                    "comments.write",
                    ...(admin ? ["tickets.assign"] : []),
                ],
            });
        if (request.method() !== "GET") {
            mutations.push({ path, body: request.postDataJSON() || {} });
            if (conflict)
                return reply(
                    { code: "conflict", message: "Stale ticket" },
                    409,
                );
            if (path === "/logout") return route.fulfill({ status: 204 });
            if (path.endsWith("/status"))
                Object.assign(tickets[0], {
                    status: request.postDataJSON().status,
                    updated_at: "2026-12-07T13:00:00.654321Z",
                });
            if (path === "/tickets")
                return reply({ data: { ...ticket, id: "143" } }, 201);
            return reply({ data: tickets[0] });
        }
        if (path === "/assignees") return reply(collection([user]));
        if (path === "/clients")
            return reply(
                collection([
                    { id: "42", name: "Northstar" },
                    { id: "44", name: "Cedar Studio" },
                ]),
            );
        if (/\/clients\/\d+\/contacts$/.test(path))
            return reply(
                collection([
                    {
                        id: path.includes("/42/") ? "43" : "45",
                        name: "Taylor Reed",
                    },
                ]),
            );
        if (/\/clients\/\d+$/.test(path))
            return reply({
                data: { id: "42", name: "Northstar", active: true },
            });
        if (path === "/tickets") {
            let rows = tickets.filter((t) =>
                !url.searchParams.get("status")
                    ? !["on_hold", "closed"].includes(t.status)
                    : url.searchParams.get("status") === "all" ||
                      t.status === url.searchParams.get("status"),
            );
            if (url.searchParams.get("priority"))
                rows = rows.filter(
                    (t) => t.priority === url.searchParams.get("priority"),
                );
            if (url.searchParams.get("view") === "unassigned")
                rows = rows.filter((t) => !t.assigned_user_id);
            if (url.searchParams.get("view") === "my")
                rows = rows.filter((t) => t.assigned_user_id === user.id);
            if (url.searchParams.get("q"))
                rows = rows.filter((t) =>
                    t.subject
                        .toLowerCase()
                        .includes(url.searchParams.get("q")!.toLowerCase()),
                );
            return reply(collection(rows));
        }
        if (/\/tickets\/\d+\/comments$/.test(path))
            return reply(
                collection([
                    {
                        id: "1",
                        user_id: "7",
                        body: "<img src=x onerror=alert(1)> Internal notes only.",
                        created_at: stamp,
                    },
                ]),
            );
        if (/\/tickets\/\d+\/activity$/.test(path))
            return reply(collection([]));
        if (/\/tickets\/\d+$/.test(path))
            return reply({
                data: {
                    ...(tickets.find((t) => t.id === path.split("/").pop()) ||
                        ticket),
                    description: "The VPN connection drops during remote work.",
                    client: { id: "42", name: "Northstar", active: true },
                    contact: {
                        id: "43",
                        name: "Taylor Reed",
                        email: "taylor@example.test",
                        phone: "555-0100",
                        active: true,
                    },
                },
            });
        throw new Error(`Unexpected API request: ${request.method()} ${path}`);
    });
    await page.goto("/tests/ui/index.html");
    await page.getByLabel("Email", { exact: true }).fill("alex@example.test");
    await page
        .getByLabel("Password", { exact: true })
        .fill("Synthetic password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("3 matching tickets")).toBeVisible();
    return {
        mutations,
        conflict: () => {
            conflict = true;
        },
        expire: () => {
            expired = true;
        },
    };
}

test("Table, Inbox and Board share filters and preserve browser navigation", async ({
    page,
}) => {
    await setup(page);
    await selectChoice(page.getByLabel("Priority", { exact: true }), "high");
    await expect(page.getByText("1 matching tickets")).toBeVisible();
    await page.getByRole("button", { name: "Inbox", exact: false }).click();
    await expect(page.locator(".inbox-queue .ticket-card")).toHaveCount(1);
    await page.getByRole("button", { name: "Board", exact: false }).click();
    await expect(page.locator(".board-column")).toHaveCount(3);
    await expect(page).toHaveURL(/priority=high/);
    await page.goBack();
    await expect(page.locator(".inbox")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByRole("button", { name: "Board", exact: false }).click();
    await selectChoice(page.getByLabel("Status", { exact: true }), "all");
    await expect(page.locator(".board-column")).toHaveCount(5);
});

test("returning from a ticket restores keyboard focus in each layout", async ({
    page,
}) => {
    await setup(page);
    for (const layout of ["Table", "Board", "Inbox"]) {
        await page.getByRole("button", { name: layout, exact: false }).click();
        const ticket = page.getByRole("button", { name: /CL-000142 VPN/ });
        await ticket.focus();
        await ticket.press("Enter");
        await expect(page.locator("#workspace-content")).toBeFocused();
        await page.getByRole("button", { name: /Back to tickets/ }).click();
        await expect(ticket).toBeFocused();
    }
});

test("technician reads escaped comments and retains draft across layouts", async ({
    page,
}) => {
    await setup(page);
    await page.getByRole("button", { name: "Inbox", exact: false }).click();
    await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
    await expect(
        page.getByRole("heading", { name: "VPN connection drops" }),
    ).toBeVisible();
    await expect(
        page.getByText("<img src=x onerror=alert(1)> Internal notes only."),
    ).toBeVisible();
    await expect(page.locator(".timeline img")).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Assign ticket", exact: true }),
    ).toHaveCount(0);
    await page
        .getByLabel("Add internal comment")
        .fill("Investigating intermittent DNS.");
    await page.getByRole("button", { name: "Table", exact: false }).click();
    await expect(page.getByLabel("Add internal comment")).toHaveValue(
        "Investigating intermittent DNS.",
    );
    await page.getByRole("button", { name: "Inbox", exact: false }).click();
    await expect(page.getByLabel("Add internal comment")).toHaveValue(
        "Investigating intermittent DNS.",
    );
});

test("conflicts preserve reason and never automatically replay a status mutation", async ({
    page,
}) => {
    const state = await setup(page);
    state.conflict();
    await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
    await selectChoice(page.getByLabel("Change status"), "closed");
    await page.getByLabel("Closure note").fill("Replaced the gateway.");
    await page.getByRole("button", { name: "Update status" }).click();
    await expect(page.getByRole("alert")).toContainText("Stale ticket");
    await expect(page.getByLabel("Closure note")).toHaveValue(
        "Replaced the gateway.",
    );
    await expect(
        page.getByRole("button", { name: "Update status" }),
    ).toBeDisabled();
    expect(state.mutations).toEqual([
        {
            path: "/tickets/142/status",
            body: {
                status: "closed",
                reason: "Replaced the gateway.",
                updated_at: stamp,
            },
        },
    ]);
});

test("admin assignment uses current version and preserves an unsaved comment", async ({
    page,
}) => {
    const state = await setup(page, true);
    await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
    await page.getByLabel("Add internal comment").fill("Still investigating.");
    await selectChoice(page.getByLabel("Assignee", { exact: true }), "7");
    await page
        .getByRole("button", { name: "Assign ticket", exact: true })
        .click();
    await expect(page.getByText("Saved successfully.")).toBeVisible();
    expect(state.mutations[0]).toEqual({
        path: "/tickets/142/assignment",
        body: { assigned_user_id: "7", updated_at: stamp },
    });
    await expect(page.getByLabel("Add internal comment")).toHaveValue(
        "Still investigating.",
    );
});

test("ticket creation resets dependent contact and submits documented fields only", async ({
    page,
}) => {
    const state = await setup(page);
    await page
        .getByRole("button", { name: "New ticket", exact: false })
        .click();
    await selectChoice(page.getByLabel("Client", { exact: true }), "42");
    await selectChoice(page.getByLabel("Contact", { exact: true }), "43");
    await selectChoice(page.getByLabel("Client", { exact: true }), "44");
    await expect(page.getByLabel("Contact", { exact: true })).toHaveValue(
        "Select contact",
    );
    await selectChoice(page.getByLabel("Contact", { exact: true }), "45");
    await page.getByLabel("Subject", { exact: true }).fill("New issue");
    await page.getByLabel("Description", { exact: true }).fill("Issue details");
    await selectChoice(page.locator("#priority"), "high");
    await page
        .getByRole("button", { name: "Create ticket", exact: true })
        .click();
    await expect(
        page.getByRole("heading", { name: "VPN connection drops" }),
    ).toBeVisible();
    expect(state.mutations[0]).toEqual({
        path: "/tickets",
        body: {
            client_id: "44",
            contact_id: "45",
            subject: "New issue",
            description: "Issue details",
            priority: "high",
        },
    });
});

test("expired session clears protected workspace and stores no credentials", async ({
    page,
}) => {
    const state = await setup(page);
    state.expire();
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByText("Your session ended. Please sign in again."),
    ).toBeVisible();
    expect(
        await page.evaluate(() => [localStorage.length, sessionStorage.length]),
    ).toEqual([0, 0]);
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toHaveCount(0);
});

test("mobile layouts stay within viewport and inbox offers a return path", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    for (const name of ["Table", "Inbox", "Board"]) {
        await page.getByRole("button", { name, exact: false }).click();
        expect(
            await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
            ),
        ).toBe(true);
    }
    await page.getByRole("button", { name: "Inbox", exact: false }).click();
    await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
    await expect(page.locator(".inbox-queue")).toBeHidden();
    await page
        .getByRole("button", { name: "Back to tickets", exact: false })
        .click();
    await expect(page.locator(".inbox-queue")).toBeVisible();
});

test("capture the three implemented views for visual review", async ({
    page,
}, testInfo) => {
    await setup(page);
    for (const name of ["Table", "Inbox", "Board"]) {
        await page.getByRole("button", { name, exact: false }).click();
        if (name === "Inbox")
            await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
        if (name === "Board") {
            const back = page.getByRole("button", {
                name: "Back to tickets",
                exact: false,
            });
            if (await back.count()) await back.click();
        }
        await expect(
            page.getByText("Northstar", { exact: true }).first(),
        ).toBeVisible();
        await page.screenshot({
            path: testInfo.outputPath(`${name.toLowerCase()}.png`),
            fullPage: true,
        });
    }
});

test("client and contact selectors search and paginate without losing dependency rules", async ({
    page,
}) => {
    await setup(page);
    const queries: string[] = [];
    await page.route("**/api/v1/clients?**", (route) => {
        const u = new URL(route.request().url());
        queries.push(u.search);
        const second = u.searchParams.get("page") === "2";
        return route.fulfill({
            json: {
                data: second
                    ? [{ id: "44", name: "Cedar Studio" }]
                    : [{ id: "42", name: "Northstar" }],
                meta: {
                    current_page: second ? 2 : 1,
                    last_page: 2,
                    total: 51,
                    per_page: 50,
                },
            },
        });
    });
    await page.route("**/api/v1/clients/44/contacts?**", (route) => {
        queries.push(new URL(route.request().url()).search);
        return route.fulfill({
            json: collection([{ id: "45", name: "Taylor Reed" }]),
        });
    });
    await page
        .getByRole("button", { name: "New ticket", exact: false })
        .click();
    await page.getByRole("combobox", { name: "Client", exact: true }).click();
    await page.getByRole("button", { name: "Next client page" }).click();
    await page
        .getByRole("option", { name: "Cedar Studio", exact: true })
        .click();
    await expect(
        page.getByRole("combobox", { name: "Client", exact: true }),
    ).toHaveValue("Cedar Studio");
    const contact = page.getByRole("combobox", {
        name: "Contact",
        exact: true,
    });
    await contact.fill("Taylor");
    await expect(
        page.getByRole("option", { name: "Taylor Reed", exact: true }),
    ).toBeVisible();
    await contact.press("ArrowDown");
    await contact.press("Enter");
    await expect(contact).toHaveValue("Taylor Reed");
    expect(queries.some((q) => q.includes("page=2"))).toBe(true);
    expect(
        queries.some((q) => q.includes("q=Taylor") && q.includes("active=1")),
    ).toBe(true);
});

test("employee lookup searches beyond loaded assignees and typing does not change selection", async ({
    page,
}) => {
    const state = await setup(page, true);
    const searches: string[] = [];
    await page.route("**/api/v1/assignees?**", (route) => {
        const q = new URL(route.request().url()).searchParams.get("q") || "";
        searches.push(q);
        return route.fulfill({
            json: collection(
                q === "Remote"
                    ? [
                          {
                              id: "88",
                              name: "Remote Employee",
                              role: "technician",
                          },
                      ]
                    : q
                      ? []
                      : [user],
            ),
        });
    });
    await page.getByRole("button", { name: /CL-000142 VPN/ }).click();
    const field = page.getByRole("combobox", { name: "Assignee", exact: true });
    await field.fill("Remote");
    await page.getByRole("option", { name: /Remote Employee/ }).click();
    await field.fill("No such employee");
    await expect(page.getByText("No matching options.")).toBeVisible();
    await field.press("Escape");
    await expect(field).toHaveValue("Remote Employee");
    await page
        .getByRole("button", { name: "Assign ticket", exact: true })
        .click();
    await expect(page.getByText("Saved successfully.")).toBeVisible();
    expect(state.mutations[0].body.assigned_user_id).toBe("88");
    expect(searches).toContain("Remote");
});

test("ticket layouts use collection client names without client-detail requests", async ({
    page,
}) => {
    const requests: string[] = [];
    page.on("request", (request) => {
        if (/\/api\/v1\/clients\/\d+$/.test(new URL(request.url()).pathname))
            requests.push(request.url());
    });
    await setup(page);
    for (const name of ["Table", "Inbox", "Board"]) {
        await page.getByRole("button", { name, exact: false }).click();
        await expect(
            page.getByText("Northstar", { exact: true }).first(),
        ).toBeVisible();
    }
    expect(requests).toEqual([]);
});
