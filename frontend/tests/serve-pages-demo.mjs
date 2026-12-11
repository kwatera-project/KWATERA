import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";

const basePath = "/KWATERA/";
const tempPrefix = resolve(tmpdir(), "kwatera-pages-");
const dist = mkdtempSync(tempPrefix);
if (!resolve(dist).startsWith(tempPrefix)) throw new Error("Invalid demo build directory");
process.on("exit", () => rmSync(dist, { recursive: true, force: true }));
process.on("SIGTERM", () => process.exit());

const env = { ...process.env, VITE_DEMO_MODE: "true", VITE_BASE_PATH: basePath };
for (const args of [
    ["node_modules/typescript/bin/tsc", "-b"],
    ["node_modules/vite/bin/vite.js", "build", "--outDir", dist, "--emptyOutDir"],
]) {
    const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
}
copyFileSync(join(dist, "index.html"), join(dist, "404.html"));
writeFileSync(join(dist, ".nojekyll"), "");

const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
};

createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://127.0.0.1").pathname;
    if (!pathname.startsWith(basePath)) {
        response.writeHead(404).end();
        return;
    }

    const filename = resolve(dist, pathname.slice(basePath.length) || "index.html");
    if (!filename.startsWith(dist + sep)) {
        response.writeHead(404).end();
        return;
    }

    try {
        const content = await readFile(filename);
        response.writeHead(200, { "Content-Type": contentTypes[extname(filename)] ?? "application/octet-stream" }).end(content);
    } catch {
        // Pages serves the custom 404 body at the requested URL with status 404.
        response.writeHead(404, { "Content-Type": contentTypes[".html"] }).end(await readFile(join(dist, "404.html")));
    }
}).listen(4174, "127.0.0.1");
