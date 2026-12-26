// Every feature on, then each one off in turn: the server refuses what's only for that one, and
// nothing else changes. The web app's side is in apps/web/src/features.test.tsx.
import { allAgents } from "@arch-desk/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workDeps } from "./app.ts";
import { JOBS } from "./catalogue.ts";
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
import { can, ROLES, ROLE_SWITCH } from "./roles.ts";
import { testDb } from "./testing.ts";
import { workApp } from "./testing-work.ts";
import type { Method } from "./work.ts";
import { workRoutes } from "./work-routes.ts";

const ORG = "financial-group";
const JORDAN = "p-jordan";
const PEOPLE = {
  requester: "p-maeve",
  sponsor: "p-ruth",
  analyst: "p-bridget",
  project_manager: "p-petra",
  delivery_lead: "p-ravi",
  project_team: "p-tom",
  named_architect: "p-alex",
  lead_reviewer: "p-grace",
  administrator: JORDAN,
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
  it("only names routes there are", () => {
    const routes = listed().map(({ method, path }) => `${method} ${path}`);
    for (const { id, routes: own } of FEATURE_LIST) {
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
      const needsIt = FEATURE_LIST.filter((each) => each.with === id).map((each) => each.id);
      const other = FEATURES.filter((each) => each !== id && !needsIt.some((one) => one === each));
      await setFeature(db, { orgId: ORG, feature: id, on: false, byId: JORDAN });
      for (const { method, path, action } of own) {
        // A role that has a switch of its own goes too, so that's what it's refused for.
        const role = ROLES.find((each) => can([each], action));
        const own = role && ROLE_SWITCH[role];
        const gone = own && !other.includes(own) ? { status: 403 } : refused;
        expect(await ask(method, path, action), path).toMatchObject(gone);
      }
      // Only this one went, and whatever can't work without it.
      expect(await featuresOn(db, ORG)).toEqual(other);
    },
  );
});

describe("the Features page's routes", () => {
  interface View {
    id: string;
    on: boolean;
    locked: boolean;
    phaseOff: boolean;
    team: Record<string, unknown> | null;
  }
  const view = async (app: ReturnType<typeof workApp>) =>
    (await app.call<{ features: View[] }>(JORDAN, "GET", "/settings/features")).body.features;
  const flip = (app: ReturnType<typeof workApp>, id: string, on: boolean) =>
    app.call(JORDAN, "PUT", `/settings/features/${id}`, { on });

  it("lists every feature a real install has, with how ready each team is", async () => {
    const all = await view(workApp(db));
    expect(all.map(({ id }) => id)).toEqual(FEATURES.filter((each) => each !== "tests-on-plan"));
    // Being on says nothing about being ready, so each says what's built and evaluated.
    expect(all.find(({ id }) => id === "assurance-team")?.team).toMatchObject({
      built: { got: 3, of: 3 },
      evaluated: { got: 0, of: 3 },
      active: 0,
    });
  });

  it("lets Requests run alone, and won't let it go too", async () => {
    const app = workApp(db);
    for (const phase of ["design", "transition", "operate"]) {
      expect((await flip(app, phase, false)).status).toBe(200);
    }
    expect((await flip(app, "initiate", false)).status).toBe(409);
    expect((await flip(app, "requests", false)).status).toBe(409);
    expect(await featuresOn(db, ORG)).toContain("requests");
  });

  it("keeps one team on, and logs each change by name", async () => {
    const app = workApp(db);
    await flip(app, "requests", false);
    expect((await flip(app, "assurance-team", false)).status).toBe(200);
    expect((await flip(app, "architecture-team", false)).status).toBe(409);
    await flip(app, "portfolio-team", true);
    expect((await flip(app, "architecture-team", false)).status).toBe(200);
    // Architecture off: nothing new, and what's there can still be read.
    expect((await app.call("p-tom", "POST", "/designs", {})).status).toBe(409);
    expect((await app.call("p-tom", "GET", "/designs")).status).toBe(200);
    await flip(app, "threat-models", false);
    const log = await app.call<{ entries: { by: string; what: string }[] }>(
      ...(["p-grace", "GET", "/audit"] as const),
    );
    expect(log.body.entries[0]).toMatchObject({
      by: "Jordan",
      what: "Turned Threats off",
    });
    expect((await flip(app, "sign-off", false)).status).toBe(404);
  });

  it("turns a phase off with everything in it, and gives each choice back after", async () => {
    const app = workApp(db);
    await flip(app, "requests", false);
    await flip(app, "threat-models", false);
    const before = await featuresOn(db, ORG);
    // Building needs a signed design, so it goes too.
    const inDesign = FEATURE_LIST.filter(
      ({ id, group }) => group === "design" || id === "delivery-lead",
    ).map(({ id }) => id);
    expect((await flip(app, "design", false)).status).toBe(200);
    expect(await featuresOn(db, ORG)).toEqual(before.filter((each) => !inDesign.includes(each)));
    expect((await view(app)).find(({ id }) => id === "private-check")).toMatchObject({
      on: true,
      phaseOff: true,
    });
    expect((await app.call("p-tom", "POST", "/designs", {})).status).toBe(409);
    // It takes the last team with it, so it can't go.
    expect((await flip(app, "transition", false)).status).toBe(409);
    const log = await app.call<{ entries: { what: string }[] }>("p-grace", "GET", "/audit");
    expect(log.body.entries[0]?.what).toBe("Turned the Design phase off");

    await flip(app, "design", true);
    expect(await featuresOn(db, ORG)).toEqual(before);
  });

  it("keeps on what the settings file fixes on, with its phase off", async () => {
    const app = workApp(db);
    await lockFeatures(db, { FEATURES_ON: ["portfolio-team"], FEATURES_OFF: [] });
    expect((await flip(app, "operate", false)).status).toBe(200);
    expect(await featuresOn(db, ORG)).toContain("portfolio-team");
  });

  it("follows the settings file over the page, and gives the choice back after", async () => {
    const app = workApp(db);
    await lockFeatures(db, { FEATURES_ON: ["portfolio-team"], FEATURES_OFF: ["threat-models"] });
    const on = await featuresOn(db, ORG);
    expect(on).toContain("portfolio-team");
    expect(on).not.toContain("threat-models");
    expect((await view(app)).filter((each) => each.locked).map(({ id }) => id)).toEqual([
      "threat-models",
      "portfolio-team",
    ]);
    expect((await flip(app, "threat-models", true)).status).toBe(409);
    await lockFeatures(db, { FEATURES_ON: [], FEATURES_OFF: [] });
    expect(await featuresOn(db, ORG)).toContain("threat-models");
  });

  it("goes when the settings file says so, and the features stay as they were", async () => {
    const app = workApp(db, null, "", { FEATURES_PAGE: "false" });
    expect((await flip(app, "threat-models", false)).status).toBe(404);
    expect((await app.call(JORDAN, "GET", "/me")).body).toMatchObject({ featuresPage: false });
    expect(await featuresOn(db, ORG)).toContain("threat-models");
  });
});

describe("the settings file", () => {
  it("refuses a name that isn't a feature, one that's both, and the plan outside a demo", () => {
    expect(loadConfig({ ...env, FEATURES_OFF: "threat-models, emails" }).FEATURES_OFF).toEqual([
      "threat-models",
      "emails",
    ]);
    expect(() => loadConfig({ ...env, FEATURES_OFF: "sign-off" })).toThrow(/isn't a feature/);
    expect(() =>
      loadConfig({ ...env, FEATURES_ON: "threat-models", FEATURES_OFF: "threat-models" }),
    ).toThrow(/can't be in both/);
    expect(() => loadConfig({ ...env, FEATURES_ON: "tests-on-plan" })).toThrow(/only for a demo/);
  });
});

it("lists every agent once, with a phase and a feature it runs in", () => {
  expect(JOBS.map((each) => each.name).sort()).toEqual([...allAgents().agents.keys()].sort());
});
