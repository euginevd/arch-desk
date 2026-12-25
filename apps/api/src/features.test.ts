// Every feature on, then each one off in turn: the server refuses what's only for that one, and
// nothing else changes. The web app's side is in apps/web/src/features.test.tsx.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workDeps } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import {
  FEATURE_LIST,
  featureFor,
  FEATURES,
  featuresOn,
  lockFeatures,
  setFeature,
} from "./features.ts";
import { memoryStore } from "./files.ts";
import { can, ROLES } from "./roles.ts";
import { testDb } from "./testing.ts";
import { workApp } from "./testing-work.ts";
import type { Method } from "./work.ts";
import { workRoutes } from "./work-routes.ts";

const ORG = "health-assist";
const JORDAN = "p-jordan";
const PEOPLE = {
  project_team: "p-tom",
  reviewer: "p-noah",
  named_architect: "p-alex",
  lead_reviewer: "p-grace",
  chief_architect: "p-chief",
  rules_owner: "p-mei",
  risk_audit: "p-nia",
  administrator: JORDAN,
  operator: "p-omar",
} as const;
const env = {
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
};

let db: Db;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

const everythingOn = async () => {
  for (const feature of FEATURES) {
    await setFeature(db, { orgId: ORG, feature, on: true, byId: JORDAN });
  }
};
const listed = () => {
  const config = loadConfig(env);
  return workRoutes(config, workDeps(config, db, null, null, memoryStore())).listed;
};

describe("the list of features", () => {
  it("only names routes there are, and needs only features there are", () => {
    const routes = listed().map(({ method, path }) => `${method} ${path}`);
    for (const { id, routes: own, needs } of FEATURE_LIST) {
      if (needs) expect(FEATURES, id).toContain(needs);
      for (const route of own === "team" ? [] : own) {
        const there = route.endsWith("*")
          ? routes.some((each) => each.startsWith(route.slice(0, -1)))
          : routes.includes(route);
        expect(there, `${id}: ${route}`).toBe(true);
      }
    }
  });

  it("starts with everything but the two later teams and the plan", async () => {
    await db.query("DELETE FROM org_features WHERE org_id = $1", [ORG]);
    const off = FEATURES.filter((each) => !FEATURE_LIST.find(({ id }) => id === each)?.starts);
    expect(off).toEqual(["assurance-team", "portfolio-team", "tests-on-plan"]);
    expect(await featuresOn(db, ORG)).toEqual(FEATURES.filter((each) => !off.includes(each)));
  });
});

describe("each feature on the server", () => {
  it.each(FEATURE_LIST.filter(({ routes }) => routes.length > 0 && routes !== "team"))(
    "$id: its routes answer while it's on, and are refused while it's off",
    async ({ id, name }) => {
      await everythingOn();
      const app = workApp(db);
      const own = listed().filter(({ method, path }) => featureFor(method, path)?.id === id);
      expect(own.length).toBeGreaterThan(0);
      const ask = (method: Method, pattern: string, action: (typeof own)[number]["action"]) => {
        const role = ROLES.find((each) => can([each], action));
        if (!role) throw new Error(`Nobody can ${action}`);
        const path = pattern.replace(":number", "1").replace(/:\w+/g, "x-1");
        return app.call(PEOPLE[role], method, path, method === "GET" ? undefined : {});
      };
      const refused = { status: 409, body: { error: `${name} is switched off.` } };
      for (const { method, path, action } of own) {
        expect(await ask(method, path, action), path).not.toMatchObject(refused);
      }
      const other = FEATURES.filter((each) => each !== id);
      await setFeature(db, { orgId: ORG, feature: id, on: false, byId: JORDAN });
      for (const { method, path, action } of own) {
        expect(await ask(method, path, action), path).toMatchObject(refused);
      }
      // Only this one went, and whatever can't work without it.
      const on = await featuresOn(db, ORG);
      expect(on).toEqual(
        other.filter((each) => FEATURE_LIST.find((one) => one.id === each)?.needs !== id),
      );
    },
  );
});

describe("the Features page's routes", () => {
  interface View {
    id: string;
    on: boolean;
    locked: boolean;
    waitsFor: string | null;
    team: Record<string, unknown> | null;
  }
  const view = async (app: ReturnType<typeof workApp>) =>
    (await app.call<View[]>(JORDAN, "GET", "/settings/features")).body;
  const flip = (app: ReturnType<typeof workApp>, id: string, on: boolean) =>
    app.call(JORDAN, "PUT", `/settings/features/${id}`, { on });

  it("lists every feature a real install has, with how ready each team is", async () => {
    const all = await view(workApp(db));
    expect(all.map(({ id }) => id)).toEqual(FEATURES.filter((each) => each !== "tests-on-plan"));
    // Being on says nothing about being ready, so each says what's built and evaluated.
    expect(all.find(({ id }) => id === "assurance-team")?.team).toMatchObject({
      built: { got: 5, of: 5 },
      evaluated: { got: 0, of: 5 },
      active: 0,
    });
  });

  it("keeps one team on, and logs each change by name", async () => {
    const app = workApp(db);
    expect((await flip(app, "assurance-team", false)).status).toBe(200);
    expect((await flip(app, "architecture-team", false)).status).toBe(409);
    await flip(app, "portfolio-team", true);
    expect((await flip(app, "architecture-team", false)).status).toBe(200);
    // Architecture off: nothing new, and what's there can still be read.
    expect((await app.call("p-tom", "POST", "/designs", {})).status).toBe(409);
    expect((await app.call("p-tom", "GET", "/designs")).status).toBe(200);
    await flip(app, "comments", false);
    const log = await app.call<{ entries: { by: string; what: string }[] }>(
      ...(["p-grace", "GET", "/audit"] as const),
    );
    expect(log.body.entries[0]).toMatchObject({
      by: "Jordan Lee",
      what: "Turned Comments on a design off",
    });
    expect((await flip(app, "sign-off", false)).status).toBe(404);
  });

  it("turns off what needs another one, and brings it back with it", async () => {
    const app = workApp(db);
    await flip(app, "templates", false);
    const copy = async () => (await view(app)).find(({ id }) => id === "copy-prompt");
    expect(await copy()).toMatchObject({ on: true, waitsFor: "Design templates" });
    expect(await featuresOn(db, ORG)).not.toContain("copy-prompt");
    await flip(app, "templates", true);
    expect(await copy()).toMatchObject({ waitsFor: null });
    expect(await featuresOn(db, ORG)).toContain("copy-prompt");
  });

  it("follows the settings file over the page, and gives the choice back after", async () => {
    const app = workApp(db);
    await lockFeatures(db, { FEATURES_ON: ["portfolio-team"], FEATURES_OFF: ["comments"] });
    const on = await featuresOn(db, ORG);
    expect(on).toContain("portfolio-team");
    expect(on).not.toContain("comments");
    expect((await view(app)).filter((each) => each.locked).map(({ id }) => id)).toEqual([
      "comments",
      "portfolio-team",
    ]);
    expect((await flip(app, "comments", true)).status).toBe(409);
    await lockFeatures(db, { FEATURES_ON: [], FEATURES_OFF: [] });
    expect(await featuresOn(db, ORG)).toContain("comments");
  });

  it("goes when the settings file says so, and the features stay as they were", async () => {
    const app = workApp(db, null, "", { FEATURES_PAGE: "false" });
    expect((await flip(app, "comments", false)).status).toBe(404);
    expect((await app.call(JORDAN, "GET", "/me")).body).toMatchObject({ featuresPage: false });
    expect(await featuresOn(db, ORG)).toContain("comments");
  });
});

describe("the settings file", () => {
  it("refuses a name that isn't a feature, one that's both, and the plan outside a demo", () => {
    expect(loadConfig({ ...env, FEATURES_OFF: "comments, templates" }).FEATURES_OFF).toEqual([
      "comments",
      "templates",
    ]);
    expect(() => loadConfig({ ...env, FEATURES_OFF: "sign-off" })).toThrow(/isn't a feature/);
    expect(() => loadConfig({ ...env, FEATURES_ON: "comments", FEATURES_OFF: "comments" })).toThrow(
      /can't be in both/,
    );
    expect(() => loadConfig({ ...env, FEATURES_ON: "tests-on-plan" })).toThrow(/only for a demo/);
  });
});
