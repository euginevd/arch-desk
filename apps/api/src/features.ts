import type { Db } from "./db.ts";
import type { Method } from "./work.ts";

// Every feature that can be switched on or off, in one list, by the phase of delivery it belongs to.
// Platform, Features shows it, the server refuses the routes of one that's off (work-routes.ts), and
// the web app leaves it off its pages. To add a feature, add it here. A test turns each one off and
// checks that its routes go.
//
// A feature has a switch only if an organisation could have a real reason to turn it off: it runs AI
// and costs money, it sends something out, it trusts work done outside arch-desk, or it's a whole
// team. The rest are always there. So are signing in, roles, the audit log, the checks on what's sent
// in, and a person signing every decision.

/** The phases with something to switch, in order. Each has a switch over all its features. */
export const PHASES = [
  { id: "initiate", name: "Initiate" },
  { id: "business-case", name: "Business case" },
  { id: "mobilise", name: "Mobilise" },
  { id: "design", name: "Design" },
  { id: "build", name: "Build and test" },
  { id: "transition", name: "Transition" },
  { id: "operate", name: "Operate" },
] as const;
export type Phase = (typeof PHASES)[number]["id"];
export const isPhase = (value: string): value is Phase => PHASES.some(({ id }) => id === value);

/** The last two aren't phases, so they have no switch of their own. */
export type Group = Phase | "every-phase" | "ai-and-testing";

interface Definition {
  id: string;
  name: string;
  does: string;
  group: Group;
  /** Before anyone has touched its switch. */
  starts: boolean;
  /** It only works while this other one does. */
  with?: string;
  /** Only a demo has it. */
  demo?: true;
  /** The routes only it uses. A path that ends in * is everything under it. */
  routes: readonly `${Method} ${string}`[] | "team";
}

const LIST = [
  {
    id: "requests",
    name: "Requester and Sponsor",
    does: "One raises a request and the other backs it, so they go on and off together.",
    group: "initiate",
    starts: true,
    routes: [
      "GET /requests",
      "GET /requests/*",
      "POST /requests",
      "POST /requests/*",
      "PUT /requests/*",
    ],
  },
  {
    id: "analyst",
    name: "Business analyst",
    does: "Writes the business case and its requirements. While it's off, the sponsor does.",
    group: "business-case",
    starts: true,
    with: "requests",
    // The role goes with it (workers.ts), and every route it uses is a sponsor's too.
    routes: [],
  },
  {
    id: "project-manager",
    name: "Project manager",
    does: "Names the team and records the plan. While it's off, design starts once the money is approved.",
    group: "mobilise",
    starts: true,
    with: "requests",
    // As with the analyst, the role goes with it.
    routes: [],
  },
  // The three teams. Architecture's designs can still be read while it's off, so its routes are
  // refused by what they do (roles.ts).
  {
    id: "architecture-team",
    name: "Solution architect and Reviewer",
    does: "One sends designs in and the other decides, so they go on and off together.",
    group: "design",
    starts: true,
    routes: "team",
  },
  {
    id: "threat-models",
    name: "Threats",
    does: "The security reviewer lists what could go wrong with a design.",
    group: "design",
    starts: true,
    routes: [
      "POST /designs/:id/threat-model",
      "GET /designs/:id/versions/:number/threat-model",
      "PUT /designs/:id/threat-models/:model/threats/:threat",
      "POST /designs/:id/threat-models/:model/threats",
      "POST /designs/:id/threat-models/:model/sign",
      "GET /security-risks",
    ],
  },
  {
    id: "private-check",
    name: "Precheck",
    does: "Solution architects see what the reviewers may raise before they submit.",
    group: "design",
    starts: true,
    routes: ["POST /drafts/:id/check"],
  },
  {
    id: "copy-prompt",
    name: "Prompt",
    does: "Puts the template on the clipboard, for an AI tool your company approves.",
    group: "design",
    starts: true,
    // It's one field of GET /templates.
    routes: [],
  },
  {
    id: "saved-reviews",
    name: "Import",
    does: "Brings in a review that a coding agent finished outside arch-desk.",
    group: "design",
    starts: true,
    routes: ["POST /saved-reviews", "POST /saved-reviews/check"],
  },
  {
    id: "delivery-lead",
    name: "Delivery lead",
    does: "Builds the signed design, shows each condition is met and puts it live.",
    group: "build",
    starts: true,
    with: "architecture-team",
    routes: [],
  },
  {
    id: "software-factory",
    name: "Software Factory",
    does: "AI agents build a small web app from its signed design. A security reviewer approves the release.",
    group: "build",
    starts: false,
    with: "delivery-lead",
    routes: ["GET /factory/*", "POST /factory/*"],
  },
  {
    id: "assurance-team",
    name: "AI testing",
    does: "A light first test of an AI system before go-live. Your own security testing still decides.",
    group: "transition",
    starts: false,
    routes: ["GET /testing/*", "POST /testing/*", "PUT /testing/*", "DELETE /testing/*"],
  },
  {
    id: "systems",
    name: "Systems",
    does: "Lists what's live, when each system ends, what it's for and what's coming.",
    group: "operate",
    starts: true,
    routes: ["GET /systems", "GET /systems/ai-inventory"],
  },
  {
    id: "portfolio-team",
    name: "Portfolio",
    does: "Plans the enterprise and its future state.",
    group: "operate",
    starts: false,
    routes: ["GET /portfolio", "GET /portfolio/*", "POST /portfolio/*"],
  },
  {
    id: "ask-the-desk",
    name: "Assistant",
    does: "Answers questions about designs and standards.",
    group: "every-phase",
    starts: true,
    routes: ["GET /desk", "GET /desk/*", "POST /desk/*"],
  },
  {
    id: "emails",
    name: "Email",
    does: "Emails people when a design needs them, or something is said or decided about it.",
    group: "every-phase",
    starts: true,
    routes: ["GET /settings/emails", "PUT /own/emails"],
  },
  {
    id: "tests-on-plan",
    name: "Subscription",
    does: "Runs everything on your own Claude subscription, and nothing on the API key.",
    group: "ai-and-testing",
    starts: false,
    demo: true,
    // It changes what every agent runs on, and no route is only its own. Its id is from when it was
    // for test runs alone.
    routes: [],
  },
] as const satisfies readonly Definition[];

export type Feature = (typeof LIST)[number]["id"];
export const FEATURE_LIST: readonly (Definition & { id: Feature })[] = LIST;
export const FEATURES: readonly Feature[] = LIST.map((each) => each.id);

export const isFeature = (value: string): value is Feature =>
  FEATURES.some((each) => each === value);
export const featureOf = (id: Feature) => {
  const found = FEATURE_LIST.find((each) => each.id === id);
  if (!found) throw new Error(`${id} isn't on the list of features`);
  return found;
};

/** The feature a route belongs to, or undefined when it's always there. */
export const featureFor = (method: Method, path: string) =>
  FEATURE_LIST.find(
    ({ routes }) =>
      routes !== "team" &&
      routes.some((each) => {
        const route = `${method} ${path}`;
        return each.endsWith("*") ? route.startsWith(each.slice(0, -1)) : route === each;
      }),
  );

/** Anything with a switch. A phase's is kept beside the features', and no two share an id. */
export type Switchable = Feature | Phase;

/** One switch, as it's set. A feature's phase is counted in `isWorking`. */
export interface SwitchState {
  on: boolean;
  /** Set for the whole install in its settings file, so nobody can change it in the app. */
  locked: boolean;
}

export async function featureStates(
  db: Db,
  orgId: string,
): Promise<ReadonlyMap<Switchable, SwitchState>> {
  const { rows } = await db.query<{ feature: string; is_on: boolean; locked: boolean }>(
    `SELECT feature, is_on, false AS locked FROM org_features WHERE org_id = $1
     UNION ALL SELECT feature, is_on, true FROM feature_locks`,
    [orgId],
  );
  // A phase starts on, so what a new install has comes down to its features.
  const switches = [...PHASES.map(({ id }) => ({ id, starts: true })), ...FEATURE_LIST];
  return new Map(
    switches.map(({ id, starts }): [Switchable, SwitchState] => {
      const lock = rows.find((row) => row.locked && row.feature === id);
      const own = rows.find((row) => !row.locked && row.feature === id);
      return [id, { on: (lock ?? own)?.is_on ?? starts, locked: !!lock }];
    }),
  );
}

type States = ReadonlyMap<Switchable, SwitchState>;

/** Its phase is off, and takes it along. One the settings file fixes stays as the file says. */
export const phaseIsOff = (states: States, id: Feature): boolean => {
  const { group } = featureOf(id);
  return isPhase(group) && !states.get(group)?.on && !states.get(id)?.locked;
};
const isOn = (states: States, id: Feature): boolean =>
  states.get(id)?.on === true && !phaseIsOff(states, id);
/** The one it can't work without, by name, while that one is off. */
export const waitsFor = (states: States, id: Feature): string | null => {
  const other = FEATURE_LIST.find((each) => each.id === featureOf(id).with);
  return other && !isOn(states, other.id) ? other.name : null;
};

/** What's on, once each one's phase is counted. */
export const onFrom = (states: States): Feature[] =>
  FEATURES.filter((id) => isOn(states, id) && !waitsFor(states, id));
export const featuresOn = async (db: Db, orgId: string) => onFrom(await featureStates(db, orgId));
export const hasFeature = async (db: Db, orgId: string, feature: Feature) =>
  (await featuresOn(db, orgId)).includes(feature);

/** Everything runs on the owner's own Claude plan. Only a demo can have it on. */
export const ON_SUBSCRIPTION = "tests-on-plan" satisfies Feature;
export const onSubscription = (worker: { features: readonly Feature[] }) =>
  worker.features.includes(ON_SUBSCRIPTION);

/** The same, in SQL, for the organisation the query gives. */
export const subscriptionFor = (org: string) => `COALESCE(
  (SELECT is_on FROM feature_locks WHERE feature = '${ON_SUBSCRIPTION}'),
  (SELECT is_on FROM org_features WHERE feature = '${ON_SUBSCRIPTION}' AND org_id = ${org}),
  false)`;

/** The same for the engine, which serves the whole install. A demo has one organisation. */
export async function subscriptionOn(db: Db): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM organisations o WHERE ${subscriptionFor("o.id")} LIMIT 1`,
  );
  return rows.length > 0;
}

/** Switches a feature or a phase on or off, and logs it. Nothing happens when it's already that way. */
export async function setFeature(
  db: Db,
  change: { orgId: string; feature: Switchable; on: boolean; byId: string },
): Promise<void> {
  const { orgId, feature, on, byId } = change;
  await db.transaction(async (tx) => {
    // Two people at once each see what the other did.
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
    if ((await featureStates(tx, orgId)).get(feature)?.on === on) return;
    await tx.query(
      `INSERT INTO org_features (org_id, feature, is_on) VALUES ($1, $2, $3)
       ON CONFLICT (org_id, feature) DO UPDATE SET is_on = $3`,
      [orgId, feature, on],
    );
    await tx.query(
      `INSERT INTO audit_log (actor_id, org_id, action, detail)
       VALUES ($1, $2, 'module.switch', $3::jsonb)`,
      [byId, orgId, JSON.stringify({ feature, on })],
    );
  });
}

/**
 * Puts the settings file's locks where the server and the engine both read them. It runs as the
 * server starts. Taking a lock away brings back whatever each organisation had chosen.
 */
export async function lockFeatures(
  db: Db,
  {
    FEATURES_ON,
    FEATURES_OFF,
  }: { FEATURES_ON: readonly Feature[]; FEATURES_OFF: readonly Feature[] },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("DELETE FROM feature_locks");
    for (const [ids, on] of [
      [FEATURES_ON, true],
      [FEATURES_OFF, false],
    ] as const) {
      for (const id of ids) {
        await tx.query("INSERT INTO feature_locks (feature, is_on) VALUES ($1, $2)", [id, on]);
      }
    }
  });
}
