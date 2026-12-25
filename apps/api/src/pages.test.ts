import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { PAGE_HEADERS, pages } from "./pages.ts";

const folder = mkdtempSync(join(tmpdir(), "pages-"));
mkdirSync(join(folder, "app/assets"), { recursive: true });
writeFileSync(join(folder, "index.html"), "<h1>The project</h1>");
writeFileSync(join(folder, "app.js"), "1;");
writeFileSync(join(folder, "app/index.html"), "<h1>The portals</h1>");
writeFileSync(join(folder, "app/assets/main.js"), "2;");
const api = new Hono()
  .get("/api/health", (c) => c.text("the server"))
  .get("/metrics", (c) => c.text("the server"))
  .get("/api/work/me", (c) => c.text("the server"));
const site = pages(api, folder);

describe("the pages", () => {
  it.each([
    ["/", "The project"],
    ["/app.js", "1;"],
    ["/requester", "The portals"],
    ["/reviewer", "The portals"],
    ["/admin/", "The portals"],
    ["/sign-in", "The portals"],
    ["/app/assets/main.js", "2;"],
    ["/api/work/me", "the server"],
  ])("has %s", async (path, says) => {
    const response = await site.request(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(says);
  });

  it("keeps the server's own addresses to itself", async () => {
    for (const path of ["/api/health", "/api/ready", "/api/", "/metrics"]) {
      expect(await (await site.request(path)).text()).not.toContain("the server");
    }
    expect((await site.request("/api/health")).status).toBe(404);
  });

  it.each([
    ["/app/", "/"],
    ["/designs", "/"],
    ["/%2e%2e/%2e%2e/etc/passwd", "/"],
  ])("sends %s to %s", async (from, to) => {
    const response = await site.request(from);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(to);
  });

  it("puts the headers on every page and file, and leaves the server's answers as they are", async () => {
    for (const path of ["/", "/admin", "/app/assets/main.js", "/api/health", "/nowhere"]) {
      const { headers } = await site.request(path);
      for (const [name, value] of Object.entries(PAGE_HEADERS)) {
        expect(headers.get(name)).toBe(value);
      }
    }
    expect((await site.request("/api/work/me")).headers.get("Cache-Control")).toBeNull();
  });

  it("says when a file hasn't changed, and sends part of one", async () => {
    const tag = (await site.request("/app.js")).headers.get("ETag") ?? "";
    const again = await site.request("/app.js", { headers: { "If-None-Match": tag } });
    expect(again.status).toBe(304);
    const part = await site.request("/index.html", { headers: { Range: "bytes=0-3" } });
    expect(part.status).toBe(206);
    expect(await part.text()).toBe("<h1>");
  });
});
