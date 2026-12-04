import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { findOrg, ORGS, type Person, testAccounts } from "./accounts.js";
import { catalogueView, FEATURES } from "./catalogue.js";
import { type Audience, AUDIENCES } from "./audiences.js";
import type { Config } from "./config.js";
import { readSession, signSession } from "./session.js";
import { createStore, type Store } from "./store.js";

interface Env {
  Variables: { person: Person };
}

const TestSignInSchema = z.object({ account: z.string().min(1).max(64) });

const FlagChangeSchema = z.object({
  on: z.boolean(),
  reason: z.string().trim().min(3, "Say why, in a few words.").max(300),
});

/** What the web app gets about the signed-in person, and the organisations they can open. */
function me(person: Person) {
  return {
    name: person.name,
    email: person.email,
    architect: person.architect,
    memberships: person.memberships.flatMap(({ orgId, role }) => {
      const org = findOrg(orgId);
      return org ? [{ org: { id: org.id, name: org.name }, role }] : [];
    }),
  };
}

/**
 * The one gate in front of every signed-in route: a valid session for this audience, held by
 * someone this audience admits. The web app hiding things is never the control.
 */
export function gate(audience: Audience, config: Config): MiddlewareHandler<Env> {
  return async (c, next) => {
    const person = await readSession(getCookie(c, audience.cookie), audience, config);
    if (!person) return c.json({ error: "Sign in to continue." }, 401);
    if (!audience.admits(person)) {
      return c.json({ error: "Your account can't open this." }, 403);
    }
    c.set("person", person);
    await next();
  };
}

/** The organisation a demo account is shown under on the sign-in page. */
function firstOrgName(person: Person): string | null {
  const first = person.memberships[0];
  return first ? (findOrg(first.orgId)?.name ?? null) : null;
}

function audienceRoutes(audience: Audience, config: Config, store: Store): Hono<Env> {
  const routes = new Hono<Env>();

  const startSession = async (person: Person) => {
    const token = await signSession(person, audience, config);
    return {
      token,
      options: {
        httpOnly: true,
        secure: config.COOKIE_SECURE,
        sameSite: "Strict" as const,
        path: audience.prefix,
        maxAge: audience.ttl,
      },
    };
  };

  // Demo accounts: only registered when local sign-in is on, which config allows only locally.
  if (config.LOCAL_SIGN_IN) {
    routes.get("/test-accounts", (c) =>
      c.json(
        testAccounts(audience).map(({ key, label, person }) => ({
          key,
          label,
          name: person.name,
          org: firstOrgName(person),
        })),
      ),
    );

    routes.post("/test-sign-in", async (c) => {
      const body = TestSignInSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Pick a demo account." }, 400);
      const account = testAccounts(audience).find((each) => each.key === body.data.account);
      if (!account) return c.json({ error: "That demo account doesn't exist." }, 404);
      const { token, options } = await startSession(account.person);
      setCookie(c, audience.cookie, token, options);
      return c.json(me(account.person));
    });
  }

  routes.post("/sign-out", (c) => {
    deleteCookie(c, audience.cookie, { path: audience.prefix, secure: config.COOKIE_SECURE });
    return c.body(null, 204);
  });

  routes.use("/*", gate(audience, config));
  routes.get("/me", (c) => c.json(me(c.get("person"))));
  // What can be switched on, and the site package each module belongs to.
  routes.get("/modules", (c) => c.json(catalogueView()));

  // One organisation's switched-on features, for a member of it. Anyone else gets the same
  // answer whether the organisation exists or not, so ids can't be probed.
  if (audience.id === "app") {
    routes.get("/orgs/:org", (c) => {
      const person = c.get("person");
      const membership = person.memberships.find((each) => each.orgId === c.req.param("org"));
      const org = membership && findOrg(membership.orgId);
      if (!membership || !org)
        return c.json({ error: "You're not a member of that organisation." }, 403);
      return c.json({
        org: { id: org.id, name: org.name },
        role: membership.role,
        features: store.features(org.id) ?? [],
      });
    });
  }

  // The architect's view of every customer, and the module switches. Every change needs a
  // reason and is logged with who made it.
  if (audience.id === "desk") {
    routes.get("/customers", (c) =>
      c.json({
        features: FEATURES,
        customers: ORGS.map((org) => ({
          id: org.id,
          name: org.name,
          features: store.features(org.id) ?? [],
        })),
      }),
    );

    routes.put("/customers/:org/features/:feature", async (c) => {
      const org = findOrg(c.req.param("org"));
      if (!org) return c.json({ error: "No such customer." }, 404);
      const feature = FEATURES.find((each) => each === c.req.param("feature"));
      if (!feature) return c.json({ error: "No such module." }, 404);
      const body = FlagChangeSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Say why, in a few words." }, 400);
      }
      const change = store.setFeature({
        orgId: org.id,
        feature,
        on: body.data.on,
        reason: body.data.reason,
        by: c.get("person").name,
      });
      console.log("Module switch", JSON.stringify(change));
      return c.json(change);
    });

    routes.get("/changes", (c) => c.json(store.changes()));
  }

  return routes;
}

export function createApp(config: Config, store: Store = createStore()): Hono<Env> {
  const app = new Hono<Env>();
  app.use("*", secureHeaders());
  // A state-changing request must come from the web app's own origin.
  app.use("/api/*", csrf({ origin: config.WEB_ORIGINS }));
  // Nothing the API returns is cached: it's all about one signed-in person.
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/health", (c) => c.json({ ok: true }));
  for (const audience of AUDIENCES)
    app.route(audience.prefix, audienceRoutes(audience, config, store));
  app.notFound((c) => c.json({ error: "Not found." }, 404));
  app.onError((error, c) => {
    // A refusal the middleware raised (such as a cross-site post) keeps its own status.
    if (error instanceof HTTPException) return error.getResponse();
    console.error("Request failed", error);
    return c.json({ error: "Something went wrong." }, 500);
  });
  return app;
}
