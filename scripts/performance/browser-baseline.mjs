import fs from "node:fs";
import { chromium, expect } from "@playwright/test";
// node browser-baseline.mjs <config.json> <session.json> <output.json>
const [configPath, sessionPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw Error("Expected config, session and output paths");
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
if (new URL(config.base).protocol !== "https:") throw Error("HTTPS required");
const s = JSON.parse(fs.readFileSync(sessionPath, "utf8"));
const browser = await chromium.launch();
const output = [];
try {
    for (const layout of ["table", "inbox", "board"]) {
        for (let n = 0; n < 3; n++) {
            const page = await browser.newPage({
                viewport: { width: 1440, height: 1000 },
            });
            const requests = [];
            const errors = [];
            page.on("response", (r) => {
                if (r.url().includes("/api/v1/")) {
                    requests.push(new URL(r.url()).pathname);
                    if (r.status() >= 400) errors.push(r.status());
                }
            });
            await page.addInitScript(
                ({ s, tenant }) => {
                    sessionStorage.setItem(
                        "caselantern.session.v1",
                        JSON.stringify({
                            token: s.access_token,
                            expiresAt: s.expires_at,
                        }),
                    );
                    sessionStorage.setItem(
                        "caselantern.owner-tenant.v1",
                        String(tenant),
                    );
                },
                { s, tenant: config.tenants[0].id },
            );
            const start = performance.now();
            await page.goto(new URL("/?layout=" + layout, config.base).href);
            await expect(
                page.getByRole("button", { name: /CL-\d+/ }).first(),
            ).toBeVisible();
            const firstTicketsMs = performance.now() - start;
            await page.waitForLoadState("networkidle");
            const settledMs = performance.now() - start;
            output.push({
                layout,
                sample: n + 1,
                firstTicketsMs: Math.round(firstTicketsMs),
                settledMs: Math.round(settledMs),
                apiRequests: requests.length,
                clientDetailRequests: requests.filter((p) =>
                    /^\/api\/v1\/clients\/\d+$/.test(p),
                ).length,
                errors,
            });
            await page.close();
        }
    }
    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
    console.log(JSON.stringify(output));
} finally {
    await browser.close();
}
