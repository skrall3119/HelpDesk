import { defineConfig } from "@playwright/test";
export default defineConfig({
    testDir: "./tests/ui",
    testMatch: "**/*.spec.ts",
    fullyParallel: true,
    use: {
        baseURL: "http://127.0.0.1:5178",
        viewport: { width: 1600, height: 1050 },
        screenshot: "only-on-failure",
        trace: "retain-on-failure",
    },
    webServer: {
        command:
            "node node_modules/vite/bin/vite.js --config vite.ui.config.ts",
        url: "http://127.0.0.1:5178/tests/ui/index.html",
        reuseExistingServer: false,
    },
});
