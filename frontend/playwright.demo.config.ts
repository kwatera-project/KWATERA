import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import config from "./playwright.config";

export default defineConfig({
    ...config,
    testIgnore: [],
    testMatch: "**/*.demo.spec.ts",
    outputDir: join(tmpdir(), "kwatera-pages-demo-tests"),
    use: { ...config.use, baseURL: "http://127.0.0.1:4174/KWATERA/" },
    webServer: {
        command: "node tests/serve-pages-demo.mjs",
        url: "http://127.0.0.1:4174/KWATERA/",
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
