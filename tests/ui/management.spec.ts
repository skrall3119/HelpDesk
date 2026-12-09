import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const stamp = "2026-12-07T12:00:00.123456Z";
const nextStamp = "2026-12-07T13:00:00.654321Z";
const collection = (data: unknown[], page = 1, last = 1) => ({
    data,
    meta: {
        current_page: page,
        last_page: last,
        per_page: 25,
        total: data.length,
    },
});
type Row = Record<string, any>;
async function setup(page: Page, role = "administrator") {
    const calls: { path: string; method: string; body: Row }[] = [],
        reads: string[] = [];
    const actor = {
        id: "7",
        name: "Alex",
        email: "alex@example.test",
        role,
        active: true,
        updated_at: stamp,
        deleted_at: null,
    };
    const employees: Row[] = [
        actor,
        {
            ...actor,
            id: "8",
            name: "Morgan",
            email: "morgan@example.test",
            role: "technician",
        },
    ];
    const client: Row = {
        id: "42",
        name: "Northstar",
        client_type: "business",
        email: null,
        phone: null,
        active: true,
        updated_at: stamp,
        address_line_1: null,
        address_line_2: null,
        city: null,
        state: null,
        postal_code: null,
        country: null,
    };
    const contacts: Row[] = [
        {
            id: "43",
            name: "Taylor",
            email: "taylor@example.test",
            phone: null,
            job_title: null,
            active: true,
            is_primary: true,
            updated_at: stamp,
        },
        {
            id: "44",
            name: "Jordan",
            email: null,
            phone: "555-0100",
            job_title: null,
            active: true,
            is_primary: false,
            updated_at: stamp,
        },
    ];
    const ticket: Row = {
        id: "142",
        ticket_number: "142",
        client_id: "42",
        contact_id: "43",
        subject: "VPN issue",
        description: "Original description",
        status: "closed",
        priority: "high",
        assigned_user_id: "7",
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
    };
    const comments: Row[] = [
        {
            id: "50",
            user_id: "7",
            body: "Original comment",
            created_at: stamp,
            updated_at: stamp,
            deleted_at: null,
        },
        {
            id: "51",
            user_id: "8",
            body: "Other employee comment",
            created_at: stamp,
            updated_at: stamp,
            deleted_at: null,
        },
    ];
    const settings: Row = {
        id: "1",
        name: "Support organization",
        updated_at: stamp,
    };
    let conflict = "",
        reject = "",
        deny = "";
    const caps = [
        "tickets.read",
        "tickets.write",
        "tickets.claim",
        "tickets.status",
        "comments.write",
        "clients.write",
        ...(role !== "technician"
            ? [
                  "tickets.assign",
                  "tickets.delete",
                  "tickets.restore",
                  "clients.lifecycle",
                  "comments.moderate",
              ]
            : []),
        ...(role === "administrator"
            ? ["users.manage", "settings.manage", "comments.edit_any"]
            : []),
    ];
    await page.route("**/api/v1/**", async (route) => {
        const req = route.request(),
            url = new URL(req.url()),
            path = url.pathname.replace("/api/v1", ""),
            method = req.method();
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
                user: actor,
            });
        expect(req.headers().authorization).toBe("Bearer synthetic-token");
        if (path === "/capabilities") return reply({ data: caps });
        if (path === "/me") return reply({ user: actor });
        if (path === deny) return reply({ message: "Forbidden." }, 403);
        if (method === "GET") reads.push(`${path}${url.search}`);
        if (method !== "GET") {
            const body = req.postDataJSON() || {};
            calls.push({ path, method, body });
            if (path === conflict) {
                conflict = "";
                ticket.description = "Concurrent description";
                ticket.updated_at = nextStamp;
                return reply({ message: "Record changed." }, 409);
            }
            if (path === reject)
                return reply(
                    {
                        message: "Validation failed.",
                        errors: { email: ["Email already used."] },
                    },
                    422,
                );
            if (method === "PATCH") {
                const row =
                    path === "/admin/settings"
                        ? settings
                        : path === "/clients/42"
                          ? client
                          : path === "/tickets/142"
                            ? ticket
                            : path.startsWith("/admin/users/")
                              ? employees.find((r) => path.endsWith(`/${r.id}`))
                              : path.includes("/contacts/")
                                ? contacts.find((r) =>
                                      path.endsWith(`/${r.id}`),
                                  )
                                : comments.find((r) =>
                                      path.endsWith(`/${r.id}`),
                                  );
                expect(body.updated_at).toBe(row!.updated_at);
                Object.assign(row!, body, { updated_at: nextStamp });
                return reply({ data: row });
            }
            if (path === "/admin/users") {
                const { password, ...fields } = body;
                const row = {
                    ...fields,
                    id: "9",
                    active: true,
                    deleted_at: null,
                    updated_at: stamp,
                };
                employees.push(row);
                return reply({ data: row }, 201);
            }
            if (path === "/clients/42/contacts") {
                const row = {
                    ...body,
                    id: "45",
                    active: true,
                    is_primary: false,
                    updated_at: stamp,
                };
                contacts.push(row);
                return reply({ data: row }, 201);
            }
            if (path.endsWith("/primary")) {
                expect(body.client_updated_at).toBe(client.updated_at);
                contacts.forEach(
                    (r) => (r.is_primary = path.includes(`/${r.id}/`)),
                );
                client.updated_at = nextStamp;
                return reply({ data: contacts.find((r) => r.is_primary) });
            }
            if (path.endsWith("/unassign")) {
                expect(body.reopen_reason).toBeTruthy();
                Object.assign(ticket, {
                    assigned_user_id: null,
                    status: "in_progress",
                    updated_at: nextStamp,
                });
                return reply({ data: ticket });
            }
            const row = path.startsWith("/admin/users/")
                ? employees.find(
                      (r) =>
                          path === `/admin/users/${r.id}` ||
                          path.startsWith(`/admin/users/${r.id}/`),
                  )
                : path.includes("/contacts/")
                  ? contacts.find((r) =>
                        path.startsWith(`/clients/42/contacts/${r.id}/`),
                    )
                  : path.includes("/comments/")
                    ? comments.find(
                          (r) => path === `/tickets/142/comments/${r.id}`,
                      )
                    : path.startsWith("/clients/")
                      ? client
                      : ticket;
            expect(row).toBeTruthy();
            expect(body.updated_at).toBe(row!.updated_at);
            if (method === "DELETE") {
                row!.deleted_at = nextStamp;
                return route.fulfill({ status: 204 });
            }
            if (path.endsWith("/deactivate")) row!.active = false;
            if (path.endsWith("/activate")) row!.active = true;
            if (path.endsWith("/restore")) {
                row!.deleted_at = null;
                row!.active = path.startsWith("/admin") ? false : true;
            }
            row!.updated_at = nextStamp;
            return reply({ data: row });
        }
        if (path === "/admin/settings") return reply({ data: settings });
        if (path === "/admin/users") {
            const filtered = employees.filter((r) => {
                const deleted =
                    url.searchParams.get("deleted") === "1"
                        ? Boolean(r.deleted_at)
                        : !r.deleted_at;
                const active =
                    !url.searchParams.has("active") ||
                    r.active === (url.searchParams.get("active") === "1");
                const matches =
                    !url.searchParams.get("q") ||
                    r.name.includes(url.searchParams.get("q"));
                return deleted && active && matches;
            });
            return reply(collection(filtered));
        }
        if (path.startsWith("/admin/users/"))
            return reply({
                data: employees.find((r) => path.endsWith(`/${r.id}`)),
            });
        if (path === "/assignees") return reply(collection(employees));
        if (path === "/clients") return reply(collection([client]));
        if (path === "/clients/42") return reply({ data: client });
        if (path === "/clients/42/contacts")
            return reply(
                collection(
                    contacts.filter(
                        (r) =>
                            !url.searchParams.has("active") ||
                            r.active ===
                                (url.searchParams.get("active") === "1"),
                    ),
                ),
            );
        if (path.startsWith("/clients/42/contacts/"))
            return reply({
                data: contacts.find((r) => path.endsWith(`/${r.id}`)),
            });
        if (path === "/tickets")
            return reply(collection(ticket.deleted_at ? [] : [ticket]));
        if (path === "/deleted-tickets") {
            expect(
                new URL(route.request().url()).searchParams.get("client_id"),
            ).toBe("42");
            return reply(collection(ticket.deleted_at ? [ticket] : []));
        }
        if (path === "/tickets/142" || path === "/deleted-tickets/142")
            return reply({ data: { ...ticket, client, contact: contacts[0] } });
        if (path.endsWith("/activity")) return reply(collection([]));
        if (path.endsWith("/revisions"))
            return reply(
                collection(
                    [
                        {
                            id: "60",
                            editor_user_id: "7",
                            body: "<script>old text</script>",
                            created_at: stamp,
                        },
                    ],
                    Number(url.searchParams.get("page") || 1),
                    2,
                ),
            );
        if (path === "/tickets/142/comments")
            return reply(
                collection(
                    comments.filter((r) =>
                        url.searchParams.get("deleted") === "1"
                            ? Boolean(r.deleted_at)
                            : !r.deleted_at,
                    ),
                ),
            );
        if (path.startsWith("/tickets/142/comments/"))
            return reply({
                data: comments.find((r) => path.endsWith(`/${r.id}`)),
            });
        throw new Error(`Unexpected ${method} ${path}`);
    });
    await page.goto("/tests/ui/index.html");
    await page.getByLabel("Email", { exact: true }).fill(actor.email);
    await page
        .getByLabel("Password", { exact: true })
        .fill("Synthetic password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
        page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    return {
        calls,
        reads,
        ticket,
        actor,
        client,
        contacts,
        conflict: (path: string) => (conflict = path),
        reject: (path: string) => (reject = path),
        deny: (path: string) => (deny = path),
    };
}
const nav = (page: Page, label: string) =>
    page
        .getByRole("navigation", { name: "Main" })
        .getByRole("button", { name: label, exact: false })
        .click();
async function openTicket(page: Page) {
    await page
        .getByRole("button", { name: /CL-000142/ })
        .first()
        .click();
    await expect(
        page.getByRole("heading", { name: "VPN issue" }),
    ).toBeVisible();
}
async function confirm(page: Page, title: string) {
    const dialog = page.getByRole("dialog", { name: title, exact: true });
    await dialog.getByRole("button", { name: title, exact: true }).click();
    await expect(dialog).not.toBeVisible();
}

test("ticket edits preserve drafts and only reapply intended fields after a stale conflict", async ({
    page,
}) => {
    const state = await setup(page);
    state.client.active = false;
    state.contacts[0].active = false;
    await openTicket(page);
    await page
        .getByRole("button", { name: "Edit ticket", exact: true })
        .click();
    const dialog = page.getByRole("dialog", { name: "Edit ticket" });
    await dialog.getByLabel("Subject").fill("Updated subject");
    state.conflict("/tickets/142");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Record changed");
    await expect(dialog.getByLabel("Subject")).toHaveValue("Updated subject");
    await expect(
        dialog.getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "Reload current record" }).click();
    await expect(dialog.getByLabel("Description")).toHaveValue(
        "Concurrent description",
    );
    await dialog
        .getByRole("button", { name: "Keep my edits after review" })
        .click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(
        state.calls.filter((c) => c.method === "PATCH").map((c) => c.body),
    ).toEqual([
        { subject: "Updated subject", updated_at: stamp },
        { subject: "Updated subject", updated_at: nextStamp },
    ]);
});

test("ticket unassignment requires reopening reason and deleted view restores read-only history", async ({
    page,
}) => {
    const state = await setup(page);
    await openTicket(page);
    await page
        .getByRole("button", { name: "Unassign ticket", exact: true })
        .click();
    const unassign = page.getByRole("dialog");
    await expect(
        unassign.getByRole("button", { name: "Unassign ticket", exact: true }),
    ).toBeDisabled();
    await unassign.getByLabel("Reopening reason").fill("Further investigation");
    await confirm(page, "Unassign ticket");
    await expect(
        page.getByText("Unassigned", { exact: true }).last(),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Delete ticket", exact: true })
        .click();
    await confirm(page, "Delete ticket");
    await expect(
        page.getByRole("button", { name: "Live tickets", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Deleted", exact: true }),
    ).toHaveCount(0);
    await nav(page, "Clients");
    await page.getByRole("button", { name: "Northstar", exact: true }).click();
    await page
        .getByRole("button", { name: "View deleted tickets", exact: true })
        .click();
    await page.getByRole("button", { name: /CL-000142/ }).click();
    await expect(
        page.getByRole("button", { name: "Edit ticket", exact: true }),
    ).not.toBeVisible();
    await expect(page.getByLabel("Add internal comment")).not.toBeVisible();
    await expect(
        page.getByText("Original comment", { exact: true }),
    ).toBeVisible();
    expect(state.reads.some((p) => p.includes("deleted_ticket=1"))).toBe(true);
    await page
        .getByRole("button", { name: "Restore ticket", exact: true })
        .click();
    await confirm(page, "Restore ticket");
    await expect(page.getByText("No records found.")).toBeVisible();
    expect(state.ticket.deleted_at).toBeNull();
    await page
        .getByRole("button", { name: "Back to client details", exact: true })
        .click();
    await expect(
        page.getByRole("button", { name: "View deleted tickets", exact: true }),
    ).toBeFocused();
});

test("comment edits, revisions pagination and moderation use their distinct endpoints", async ({
    page,
}) => {
    const state = await setup(page);
    await openTicket(page);
    const card = page
        .locator(".timeline article")
        .filter({ hasText: "Other employee comment" });
    await card.getByRole("button", { name: "Edit comment" }).click();
    await page
        .getByRole("dialog")
        .getByLabel("Comment")
        .fill("Corrected comment");
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save", exact: true })
        .click();
    const updated = page
        .locator(".timeline article")
        .filter({ hasText: "Corrected comment" });
    await updated.getByRole("button", { name: "Revision history" }).click();
    await expect(
        page
            .getByRole("dialog")
            .getByText("<script>old text</script>", { exact: true }),
    ).toBeVisible();
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Next", exact: true })
        .click();
    await expect(
        page.getByRole("dialog").getByText(/Page 2 of 2/),
    ).toBeVisible();
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Close", exact: true })
        .click();
    await updated.getByRole("button", { name: "Delete comment" }).click();
    await confirm(page, "Delete comment");
    await page
        .getByRole("button", { name: "Deleted comments", exact: true })
        .click();
    await expect(
        page.getByText("Corrected comment", { exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Delete comment", exact: true }),
    ).not.toBeVisible();
    await page.getByRole("button", { name: "Revision history" }).click();
    await expect(
        page
            .getByRole("dialog")
            .getByText("<script>old text</script>", { exact: true }),
    ).toBeVisible();
    expect(state.reads.some((r) => r.includes("/revisions?deleted=1"))).toBe(
        true,
    );
    expect(
        state.calls.some(
            (c) =>
                c.method === "PATCH" && c.path === "/tickets/142/comments/51",
        ),
    ).toBe(true);
});

test("client and contacts can be edited, primary replaced, deactivated and reactivated", async ({
    page,
}) => {
    const state = await setup(page);
    await nav(page, "Clients");
    await page.getByRole("button", { name: "Northstar", exact: true }).click();
    await page
        .getByRole("button", { name: "Edit client", exact: true })
        .click();
    await page.getByRole("dialog").getByLabel("General phone").fill("555-0200");
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save", exact: true })
        .click();
    await expect(page.getByText("555-0200", { exact: true })).toBeVisible();
    await page
        .getByRole("button", { name: "Add contact", exact: true })
        .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: false }).fill("Sam");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText(
        "email address or phone",
    );
    await dialog.getByLabel("Phone", { exact: true }).fill("555-0300");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const sam = page.locator(".contact-card").filter({ hasText: "Sam" });
    await sam
        .getByRole("button", { name: "Edit contact", exact: true })
        .click();
    await page.getByRole("dialog").getByLabel("Job title").fill("Coordinator");
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save", exact: true })
        .click();
    const taylor = page.locator(".contact-card").filter({ hasText: "Taylor" });
    await expect(
        taylor.getByRole("button", { name: "Deactivate contact" }),
    ).toBeDisabled();
    await sam.getByRole("button", { name: "Make primary contact" }).click();
    await confirm(page, "Make primary contact");
    await taylor.getByRole("button", { name: "Deactivate contact" }).click();
    await confirm(page, "Deactivate contact");
    await page.getByLabel("Contact status").selectOption("0");
    await expect(taylor).toBeVisible();
    await expect(sam).not.toBeVisible();
    await taylor.getByRole("button", { name: "Reactivate contact" }).click();
    await confirm(page, "Reactivate contact");
    await page
        .getByRole("button", { name: "Deactivate client", exact: true })
        .click();
    await confirm(page, "Deactivate client");
    await expect(
        page.getByRole("button", { name: "Create ticket for this client" }),
    ).not.toBeVisible();
    await page
        .getByRole("button", { name: "Reactivate client", exact: true })
        .click();
    await confirm(page, "Reactivate client");
    expect(state.calls.find((c) => c.path.endsWith("/primary"))?.body).toEqual({
        updated_at: nextStamp,
        client_updated_at: nextStamp,
    });
});

test("employee administration supports validation, roles and lifecycle including separate activation after restore", async ({
    page,
}) => {
    const state = await setup(page);
    await nav(page, "Employees");
    await page.getByRole("button", { name: "Add employee" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: false }).fill("Casey");
    await dialog
        .getByLabel("Email", { exact: false })
        .fill("casey@example.test");
    await dialog.getByLabel("Initial password").fill("InitialPassword1");
    state.reject("/admin/users");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByText("email: Email already used.")).toBeVisible();
    await expect(dialog.getByLabel("Name", { exact: false })).toHaveValue(
        "Casey",
    );
    state.reject("");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const card = page.locator(".management-card").filter({
        has: page.getByRole("heading", { name: "Casey", exact: true }),
    });
    await card.getByRole("button", { name: "Edit employee" }).click();
    await page.getByRole("dialog").getByLabel("Role").selectOption("manager");
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save", exact: true })
        .click();
    await expect(card.getByText("manager", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Deactivate employee" }).click();
    await confirm(page, "Deactivate employee");
    await page.getByRole("button", { name: "Inactive", exact: true }).click();
    await card.getByRole("button", { name: "Activate employee" }).click();
    await confirm(page, "Activate employee");
    await page.getByRole("button", { name: "Active", exact: true }).click();
    await card.getByRole("button", { name: "Delete employee" }).click();
    await confirm(page, "Delete employee");
    await page.getByRole("button", { name: "Deleted", exact: true }).click();
    await card.getByRole("button", { name: "Restore employee" }).click();
    await confirm(page, "Restore employee");
    await page.getByRole("button", { name: "Inactive", exact: true }).click();
    await expect(
        card.getByRole("button", { name: "Activate employee" }),
    ).toBeVisible();
    expect(
        state.calls.find(
            (c) => c.method === "PATCH" && c.path === "/admin/users/9",
        )?.body,
    ).toEqual({ role: "manager", updated_at: stamp });
    expect(
        state.calls
            .filter((c) => c.path !== "/admin/users")
            .every((c) => !("password" in c.body)),
    ).toBe(true);
});

test("settings load and save display name; forbidden read offers retry", async ({
    page,
}) => {
    const state = await setup(page);
    state.deny("/admin/settings");
    await nav(page, "Settings");
    await expect(page.getByRole("alert")).toContainText("Forbidden");
    state.deny("");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(
        page.getByText("Support organization", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Edit display name" }).click();
    await page
        .getByRole("dialog")
        .getByLabel("Display name")
        .fill("CaseLantern Support");
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save", exact: true })
        .click();
    await expect(
        page.getByText("CaseLantern Support", { exact: true }),
    ).toBeVisible();
    expect(state.calls.at(-1)?.body).toEqual({
        name: "CaseLantern Support",
        updated_at: stamp,
    });
});

test("technician permissions hide administration, lifecycle, moderation and other authors' edits", async ({
    page,
}) => {
    const state = await setup(page, "technician");
    await openTicket(page);
    await expect(
        page.getByRole("button", { name: "Employees", exact: true }),
    ).not.toBeVisible();
    await expect(
        page.getByRole("button", { name: "Settings", exact: true }),
    ).not.toBeVisible();
    await expect(
        page.getByRole("button", { name: "Delete ticket", exact: true }),
    ).not.toBeVisible();
    await expect(
        page.getByRole("button", { name: "Deleted", exact: true }),
    ).not.toBeVisible();
    await expect(
        page
            .locator(".timeline article")
            .filter({ hasText: "Other employee comment" })
            .getByRole("button", { name: "Edit comment" }),
    ).not.toBeVisible();
    await expect(
        page
            .locator(".timeline article")
            .filter({ hasText: "Original comment" })
            .getByRole("button", { name: "Edit comment" }),
    ).toBeVisible();
    await nav(page, "Clients");
    await page.getByRole("button", { name: "Northstar", exact: true }).click();
    await expect(
        page.getByRole("button", { name: "View deleted tickets", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Edit client", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Deactivate client", exact: true }),
    ).not.toBeVisible();
    await page.evaluate(() => {
        history.pushState({}, "", "?area=employees");
        dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.getByRole("alert")).toContainText("administrator access");
    expect(state.reads.some((p) => p.startsWith("/admin/"))).toBe(false);
});

test("mobile editor traps focus and protects unsaved input", async ({
    page,
}, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    await nav(page, "Employees");
    await page.getByRole("button", { name: "Add employee" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: false }).fill("Unsaved name");
    page.once("dialog", (d) => d.dismiss());
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Name", { exact: false })).toHaveValue(
        "Unsaved name",
    );
    await page.keyboard.press("Tab");
    expect(
        await page.evaluate(() =>
            Boolean(document.activeElement?.closest("dialog")),
        ),
    ).toBe(true);
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
    await page.screenshot({
        path: testInfo.outputPath("employee-mobile.png"),
        fullPage: true,
    });
    page.once("dialog", (d) => d.accept());
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
});

test("changing ticket client requires a new contact and sends the pair together", async ({
    page,
}) => {
    const state = await setup(page);
    await page.route("**/api/v1/clients/52", (route) =>
        route.fulfill({ json: { data: { id: "52", name: "Southstar" } } }),
    );
    await page.route("**/api/v1/clients?**", (route) =>
        route.fulfill({
            json: collection([
                { id: "42", name: "Northstar" },
                { id: "52", name: "Southstar" },
            ]),
        }),
    );
    await page.route("**/api/v1/clients/52/contacts?**", (route) =>
        route.fulfill({
            json: collection([{ id: "53", name: "New contact" }]),
        }),
    );
    await openTicket(page);
    await page
        .getByRole("button", { name: "Edit ticket", exact: true })
        .click();
    const dialog = page.getByRole("dialog");
    await expect(
        dialog
            .getByLabel("Client", { exact: true })
            .locator("option", { hasText: "Southstar" }),
    ).toBeAttached();
    await dialog.getByLabel("Client", { exact: true }).selectOption("52");
    await expect(dialog.getByLabel("Contact", { exact: true })).toHaveValue("");
    await expect(
        dialog.getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    await expect(
        dialog
            .getByLabel("Contact", { exact: true })
            .locator("option", { hasText: "New contact" }),
    ).toBeAttached();
    await dialog.getByLabel("Contact", { exact: true }).selectOption("53");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(state.calls.at(-1)?.body).toEqual({
        client_id: "52",
        contact_id: "53",
        updated_at: stamp,
    });
});

test("manager can moderate another author's comment but cannot edit it or administer users", async ({
    page,
}) => {
    await setup(page, "manager");
    await openTicket(page);
    const other = page
        .locator(".timeline article")
        .filter({ hasText: "Other employee comment" });
    await expect(
        other.getByRole("button", { name: "Edit comment" }),
    ).not.toBeVisible();
    await expect(
        other.getByRole("button", { name: "Delete comment" }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Delete ticket", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Employees", exact: true }),
    ).not.toBeVisible();
});

test("management desktop screens render without overflow", async ({
    page,
}, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const state = await setup(page);
    await nav(page, "Employees");
    await expect(
        page.getByRole("heading", { name: "Morgan", exact: true }),
    ).toBeVisible();
    await page.screenshot({
        path: testInfo.outputPath("employees-desktop.png"),
        fullPage: true,
    });
    await nav(page, "Clients");
    await page.getByRole("button", { name: "Northstar", exact: true }).click();
    await expect(page.getByText("Jordan", { exact: true })).toBeVisible();
    await page.screenshot({
        path: testInfo.outputPath("client-management-desktop.png"),
        fullPage: true,
    });
    state.ticket.deleted_at = stamp;
    await page
        .getByRole("button", { name: "View deleted tickets", exact: true })
        .click();
    await page.getByRole("button", { name: /CL-000142/ }).click();
    await expect(
        page.getByRole("button", { name: "Restore ticket", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByText("Original comment", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
        path: testInfo.outputPath("deleted-ticket-desktop.png"),
        fullPage: true,
    });
    expect(
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
});
