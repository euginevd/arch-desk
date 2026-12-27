import { z } from "zod";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import {
  type Feature,
  FEATURE_LIST,
  featureStates,
  type Group,
  isPhase,
  onFrom,
  type Phase,
  phaseIsOff,
  PHASES,
  setFeature,
  waitsFor,
} from "./features.ts";
import { type TeamView, teamViews } from "./products.ts";
import { check, json, type On, param, type WorkContext } from "./work.ts";

// Platform, Features: every switch in one place, by phase.

const SwitchSchema = z.strictObject({ on: z.boolean() });

export interface FeatureView {
  id: Feature;
  name: string;
  does: string;
  group: Group;
  /** Its own switch. */
  on: boolean;
  /** Fixed in the install's settings file. */
  locked: boolean;
  /** Its phase is off, so this is off too, whatever its own switch says. */
  phaseOff: boolean;
  /** Another one it can't work without is off: that one's name. */
  waitsFor: string | null;
  /** Why it can't be switched on yet, or null. */
  cant: string | null;
  /** For a team: its agents, how ready it is, and its work under way. */
  team: TeamView | null;
}
export interface FeaturesView {
  phases: { id: Phase; name: string; on: boolean }[];
  features: FeatureView[];
}

export function featureRoutes(on: On, db: Db, config: Pick<Config, "DEMO" | "PLAN_READY">): void {
  const org = (c: WorkContext) => c.get("worker").orgId;
  const list = FEATURE_LIST.filter((each) => !each.demo || config.DEMO);

  async function view(orgId: string): Promise<FeaturesView> {
    const [states, teams] = await Promise.all([featureStates(db, orgId), teamViews(db, orgId)]);
    return {
      phases: PHASES.map(({ id, name }) => ({ id, name, on: states.get(id)?.on ?? false })),
      features: list.map(({ id, name, does, group }) => ({
        ...{ id, name, does, group },
        on: states.get(id)?.on ?? false,
        locked: states.get(id)?.locked ?? false,
        phaseOff: phaseIsOff(states, id),
        waitsFor: waitsFor(states, id),
        cant:
          id === "tests-on-plan" && !config.PLAN_READY
            ? "Run claude setup-token, put the result in .env as CLAUDE_CODE_OAUTH_TOKEN, and start arch-desk again."
            : null,
        team: teams.find((each) => each.id === id) ?? null,
      })),
    };
  }

  on("GET", "/settings/features", "teams.manage", async (c) => c.json(await view(org(c))));

  // A phase is switched the same way as a feature, by its id.
  on("PUT", "/settings/features/:feature", "teams.manage", async (c) => {
    const wanted = param(c, "feature");
    const { features } = await view(org(c));
    const feature = features.find((each) => each.id === wanted);
    const id = isPhase(wanted) ? wanted : feature?.id;
    if (!id) return c.json({ error: "No such feature." }, 404);
    const body = check(SwitchSchema, await json(c));
    const refuse = (error: string) => c.json({ error }, 409);
    if (feature?.locked) {
      return refuse(
        `${feature.name} is set in this install's settings file, so it can't change here.`,
      );
    }
    if (body.on && feature?.cant) return refuse(feature.cant);
    if (!body.on) {
      const states = await featureStates(db, org(c));
      const before = onFrom(states);
      const after = onFrom(new Map(states).set(id, { on: false, locked: false }));
      const teams = features.filter((each) => each.team);
      const goes = teams.filter((each) => before.includes(each.id) && !after.includes(each.id));
      // Requests is enough by itself, so one phase can be tried alone.
      const main = features.filter((each) => each.team ?? each.id === "requests");
      if (
        main.some((each) => before.includes(each.id)) &&
        !main.some((each) => after.includes(each.id))
      ) {
        return refuse(
          "This is the last one on, so it has to stay on. Turn on another phase first.",
        );
      }
      // With the team off nobody could stop a test that's running, so it has to end first.
      if (goes.some((each) => each.id === "assurance-team" && each.team?.active)) {
        return refuse("A go-live review is running. Wait for it, or ask a reviewer to stop it.");
      }
    }
    await setFeature(db, { orgId: org(c), feature: id, on: body.on, byId: c.get("worker").id });
    return c.json(await view(org(c)));
  });
}
