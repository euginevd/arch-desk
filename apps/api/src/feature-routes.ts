import { z } from "zod";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import {
  type Feature,
  FEATURE_LIST,
  featureStates,
  type Group,
  isFeature,
  onFrom,
  setFeature,
} from "./features.ts";
import { type TeamView, teamViews } from "./products.ts";
import { check, json, type On, param, type WorkContext } from "./work.ts";

// Platform, Features: every switch in one place.

const SwitchSchema = z.strictObject({ on: z.boolean() });

export interface FeatureView {
  id: Feature;
  name: string;
  does: string;
  group: Group;
  on: boolean;
  /** Fixed in the install's settings file. */
  locked: boolean;
  /** The name of one it needs that's off, so this is off too. */
  waitsFor: string | null;
  /** Why it can't be switched on yet, or null. */
  cant: string | null;
  /** For a team: its agents, how ready it is, and its work under way. */
  team: TeamView | null;
}

export function featureRoutes(on: On, db: Db, config: Pick<Config, "DEMO" | "PLAN_READY">): void {
  const org = (c: WorkContext) => c.get("worker").orgId;
  const list = FEATURE_LIST.filter((each) => !each.demo || config.DEMO);
  const nameOf = (id: Feature) => list.find((each) => each.id === id)?.name ?? id;

  async function views(orgId: string): Promise<FeatureView[]> {
    const [states, teams] = await Promise.all([featureStates(db, orgId), teamViews(db, orgId)]);
    const working = onFrom(states);
    return list.map(({ id, name, does, group, needs }) => ({
      ...{ id, name, does, group },
      on: states.get(id)?.on ?? false,
      locked: states.get(id)?.locked ?? false,
      waitsFor: needs && !working.includes(needs) ? nameOf(needs) : null,
      cant:
        id === "tests-on-plan" && !config.PLAN_READY
          ? "Run claude setup-token, put the result in .env as CLAUDE_CODE_OAUTH_TOKEN, and start arch-desk again."
          : null,
      team: teams.find((each) => each.id === id) ?? null,
    }));
  }

  on("GET", "/settings/features", "teams.manage", async (c) => c.json(await views(org(c))));

  on("PUT", "/settings/features/:feature", "teams.manage", async (c) => {
    const id = param(c, "feature");
    const now = await views(org(c));
    const feature = now.find((each) => each.id === id);
    if (!feature || !isFeature(id)) return c.json({ error: "No such feature." }, 404);
    const body = check(SwitchSchema, await json(c));
    const refuse = (error: string) => c.json({ error }, 409);
    if (feature.locked) {
      return refuse(
        `${feature.name} is set in this install's settings file, so it can't change here.`,
      );
    }
    if (body.on && feature.cant) return refuse(feature.cant);
    if (!body.on && feature.team) {
      if (!now.some((each) => each.team && each.on && each.id !== id)) {
        return refuse("One team has to stay on. Turn on another one first.");
      }
      // With the team off nobody could stop a test that's running, so it has to end first.
      if (id === "assurance-team" && feature.team.active > 0) {
        return refuse("A go-live review is running. Wait for it, or ask a reviewer to stop it.");
      }
    }
    await setFeature(db, { orgId: org(c), feature: id, on: body.on, byId: c.get("worker").id });
    return c.json(await views(org(c)));
  });
}
