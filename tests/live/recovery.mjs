import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { once } from "node:events";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { client } from "./http.mjs";

// In-memory SMTP capture only. No external provider or delivery claims.
export async function inbox() {
    const messages = [];
    const server = createServer((socket) => {
        let body = null;
        socket.write("220 localhost ready\r\n");
        createInterface({ input: socket, crlfDelay: Infinity }).on(
            "line",
            (line) => {
                if (body !== null) {
                    if (line !== ".") {
                        body.push(line);
                        return;
                    }
                    messages.push(
                        body
                            .join("\n")
                            .replace(/=\n/g, "")
                            .replace(/=3D/g, "="),
                    );
                    body = null;
                } else if (line === "DATA") {
                    body = [];
                    socket.write("354 Continue\r\n");
                    return;
                } else if (line === "QUIT") {
                    socket.end("221 Goodbye\r\n");
                    return;
                }
                socket.write("250 OK\r\n");
            },
        );
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return {
        messages,
        port: server.address().port,
        close: () => server.close(),
    };
}

export async function recover(browser, mail, run, port) {
    const { tenant, admin } = run;
    const page = await browser.newPage();
    const host = tenant.slug + ".localhost";
    const origin = "http://" + host + ":" + port;
    const email = "shared@example.test";
    const password = "Replaced synthetic password";
    const api = client(tenant, port);
    try {
        await page.goto(origin);
        await page.getByRole("button", { name: /Forgot password/ }).click();
        await page.getByLabel("Administrator email").fill(email);
        await page.getByRole("button", { name: "Send reset link" }).click();
        await expect(page.getByRole("status")).toContainText(
            "If an eligible administrator",
        );
        await expect.poll(() => mail.messages.length).toBe(1);
        const message = mail.messages.shift();
        assert.ok(message.includes("To: " + email));
        const link = message.match(
            /https:\/\/[a-z0-9.-]+\/#reset-password=([a-f0-9]{64})&email=shared%40example\.test/,
        );
        assert.ok(
            link && new URL(link[0]).hostname === host,
            "Invalid tenant reset link",
        );
        // Keep the HTTPS link assertion above. Only the local harness uses HTTP.
        await page.goto(origin + "/" + new URL(link[0]).hash);
        await page.reload();
        await page.getByLabel("New password", { exact: true }).fill(password);
        await page.getByLabel("Confirm new password").fill(password);
        await page.getByRole("button", { name: "Reset password" }).click();
        await expect(
            page.getByText("Password reset. Sign in with your new password."),
        ).toBeVisible();
        assert.equal(new URL(page.url()).hash, "");
        await admin("me", "GET", undefined, 401);
        await api(
            "password/reset",
            "POST",
            {
                email,
                password,
                password_confirmation: password,
                token: link[1],
            },
            422,
        );
        const token = (await api("login", "POST", { email, password }))
            .access_token;
        await client(tenant, port, token)("logout", "POST", undefined, 204);
        console.log(
            "Local SMTP capture, browser reset, revocation and rejection of replay passed",
        );
    } finally {
        await page.close();
    }
}
