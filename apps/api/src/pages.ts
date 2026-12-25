import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { WORK } from "./audiences.ts";

// What people reach: the All portals page at the top, each portal at its own address, and the
// routes behind them. It has a port of its own. The server's health and its metrics are on another, which only the
// organisation's own machines can reach.

/** Every portal is the one web app. /sign-in is for before it's known whose portal it is. */
const PORTALS = ["/requester", "/reviewer", "/admin", "/sign-in"];
const APP = "/app/index.html";

/** On every page and file. */
export const PAGE_HEADERS: Readonly<Record<string, string>> = {
  // The pages load only their own scripts, styles and fonts, and never run inside a frame. The one
  // form that leaves is Connect GitHub (github-app.ts).
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://github.com; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  // Once a browser has come here over https, it never comes back over http. Browsers ignore this on
  // a plain http address, such as localhost.
  "Strict-Transport-Security": "max-age=31536000",
  // Older browsers, and other sites' windows, get no hold on this one.
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  // The pages use none of these, so nothing that got into one could either.
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=()",
  // Check each file again on load (a 304 when it's the same), so a new version shows at once.
  "Cache-Control": "no-cache",
};

/** Every file in the folder, by its address, with a tag that changes when the file does. */
function tagsOf(folder: string): Map<string, string> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true });
  return new Map(
    files
      .filter((each) => each.isFile())
      .map((each) => {
        const path = join(each.parentPath, each.name);
        const print = createHash("sha256").update(readFileSync(path)).digest("base64url");
        return [`/${relative(folder, path).split(sep).join("/")}`, `"${print.slice(0, 22)}"`];
      }),
  );
}

export function pages(
  api: { fetch: Hono["fetch"] },
  folder: string,
): Hono<{ Bindings: HttpBindings }> {
  const tags = tagsOf(folder);
  const app = new Hono<{ Bindings: HttpBindings }>();
  app.all(`${WORK.prefix}/*`, (c) => api.fetch(c.req.raw, c.env));
  app.use("*", async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(PAGE_HEADERS)) c.header(name, value);
  });
  // Anything else under /api isn't for people to reach.
  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  app.get("*", async (c, next) => {
    const asked = c.req.path.endsWith("/") ? `${c.req.path}index.html` : c.req.path;
    // The page in a portal is after the #, so there's one file to serve. Any other address goes to
    // the All portals page.
    const portal = PORTALS.includes(c.req.path.replace(/\/$/, ""));
    const file = portal ? APP : asked !== APP && tags.has(asked) ? asked : null;
    const tag = file && tags.get(file);
    if (!file || !tag) return c.redirect("/");
    c.header("ETag", tag);
    if (c.req.header("If-None-Match")?.includes(tag)) return c.body(null, 304);
    return serveStatic<{ Bindings: HttpBindings }>({ root: folder, path: file })(c, next);
  });
  return app;
}
