import assert from "node:assert/strict";
import http from "node:http";

export const password = "Synthetic fixture password only";
export function client(tenant, port, token, extra = {}) {
    return async (path, method = "GET", data, status = 200) => {
        const body = data && JSON.stringify(data);
        const res = await new Promise((resolve, reject) => {
            const request = http.request(
                {
                    hostname: "127.0.0.1",
                    port,
                    path: "/api/v1/" + path,
                    method,
                    headers: {
                        Host: tenant.slug + ".localhost:" + port,
                        Accept: "application/json",
                        ...(token ? { Authorization: "Bearer " + token } : {}),
                        ...(body
                            ? {
                                  "Content-Type": "application/json",
                                  "Content-Length": Buffer.byteLength(body),
                              }
                            : {}),
                        ...extra,
                    },
                    signal: AbortSignal.timeout(15000),
                },
                resolve,
            );
            request.on("error", reject);
            request.end(body);
        });
        let raw = "";
        res.setEncoding("utf8");
        for await (const part of res) raw += part;
        assert.equal(
            res.statusCode,
            status,
            method + " " + path + " returned " + res.statusCode,
        );
        assert.match(res.headers["cache-control"] ?? "", /no-store/);
        if (status === 204) return;
        assert.match(res.headers["content-type"], /application\/json/);
        return JSON.parse(raw);
    };
}

export async function journey(tenant, port, other) {
    const login = async (email) =>
        (await client(tenant, port)("login", "POST", { email, password }))
            .access_token;
    const adminToken = await login("shared@example.test");
    const admin = client(tenant, port, adminToken);
    await client(other, port, adminToken)("me", "GET", undefined, 401);
    const settings = (await admin("admin/settings")).data;
    await admin("admin/settings", "PATCH", {
        name: "HTTP " + tenant.slug,
        updated_at: settings.updated_at,
    });
    const people = {};
    const tokens = { administrator: adminToken };
    for (const role of ["technician", "manager"]) {
        const email = role + "@example.test";
        people[role] = (
            await admin(
                "admin/users",
                "POST",
                { name: "HTTP " + role, email, password, role },
                201,
            )
        ).data;
        tokens[role] = await login(email);
    }
    const tech = client(tenant, port, tokens.technician);
    const manager = client(tenant, port, tokens.manager);
    await tech("admin/users", "GET", undefined, 403);
    const customer = (
        await admin(
            "clients",
            "POST",
            {
                name: "HTTP client",
                client_type: "business",
                primary_contact: { name: "Primary", phone: "555-0100" },
            },
            201,
        )
    ).data;
    const contact = (await admin("clients/" + customer.id + "/contacts"))
        .data[0];
    assert.ok(contact.is_primary);
    let ticket = (
        await admin(
            "tickets",
            "POST",
            {
                client_id: customer.id,
                contact_id: contact.id,
                subject: "HTTP repair",
                description: "Intermittent connection",
            },
            201,
        )
    ).data;
    const path = "tickets/" + ticket.id;
    const version = () => ({ updated_at: ticket.updated_at });
    const initial = version();
    ticket = (
        await tech(path, "PATCH", {
            ...initial,
            description: "Updated connection",
        })
    ).data;
    await tech(path, "PATCH", { ...initial, subject: "Stale" }, 409);
    ticket = (await tech(path + "/claim", "POST")).data;
    assert.equal(ticket.assigned_user_id, people.technician.id);
    const comment = (
        await tech(path + "/comments", "POST", { body: "First note" }, 201)
    ).data;
    const note = path + "/comments/" + comment.id;
    await tech(note, "PATCH", {
        body: "Second note",
        updated_at: comment.updated_at,
    });
    assert.equal((await tech(note + "/revisions")).data[0].body, "First note");
    for (const status of ["closed", "in_progress"]) {
        ticket = (
            await tech(path + "/status", "POST", {
                ...version(),
                status,
                reason: "Synthetic check",
            })
        ).data;
        assert.equal(ticket.status, status);
    }
    ticket = (
        await manager(path + "/assignment", "POST", {
            ...version(),
            assigned_user_id: people.manager.id,
        })
    ).data;
    assert.equal(ticket.assigned_user_id, people.manager.id);
    await manager(path, "DELETE", version(), 204);
    await tech(path, "GET", undefined, 404);
    ticket = (await manager("deleted-" + path)).data;
    ticket = (await manager(path + "/restore", "POST", version())).data;
    assert.equal(ticket.deleted_at, null);
    assert.ok((await manager(path + "/activity")).meta.total >= 7);
    return { tenant, tokens, path, admin, people };
}
