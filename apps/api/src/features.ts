import type { Db } from "./db.ts";
import type { Method } from "./work.ts";

// Every feature that can be switched on or off, in one list. Platform, Features shows it, the server
// refuses the routes of one that's off (work-routes.ts), and the web app leaves it off its pages.
// To add a feature, add it here. A test turns each one off and checks that its routes go.
//
// What can't be switched off isn't here: signing in, roles, the audit log, the checks on what's sent
// in, and a person signing every decision.

export type Group = "architecture" | "assurance" | "portfolio" | "shared" | "ai" | "testing";

interface Definition {
  id: string;
  name: string;
  does: string;
  group: Group;
  /** Before anyone has touched its switch. */
  starts: boolean;
  /** One it can't work without. While that's off, so is this. */
  needs?: string;
  /** Only a demo has it. */
  demo?: true;
  /** The routes only it uses. A path that ends in * is everything under it. */
  routes: readonly `${Method} ${string}`[] | "team";
}

const LIST = [
  // The three teams. Architecture's designs can still be read while it's off, so its routes are
  // refused by what they do (roles.ts).
  {
    id: "architecture-team",
    name: "Architecture Team",
    does: "Reviews designs against enterprise standards.",
    group: "architecture",
    starts: true,
    routes: "team",
  },
  {
    id: "threat-models",
    name: "Threat models",
    does: "The security reviewer lists what could go wrong with a design.",
    group: "architecture",
    starts: true,
    routes: ["POST /designs/:id/threat-model", "GET /designs/:id/versions/:number/threat-model"],
  },
  {
    id: "private-check",
    name: "Private check",
    does: "Requesters see what the reviewers may raise before they submit.",
    group: "architecture",
    starts: true,
    routes: ["POST /drafts/:id/check"],
  },
  {
    id: "comments",
    name: "Comments on a design",
    does: "People comment on the exact words. Messages stay either way.",
    group: "architecture",
    starts: true,
    routes: [
      "GET /designs/:id/comments",
      "POST /designs/:id/comments",
      "POST /designs/:id/comments/read",
      "POST /designs/:id/comments/:comment/replies",
      "PUT /designs/:id/comments/:comment/resolved",
    ],
  },
  {
    id: "templates",
    name: "Design templates",
    does: "Blank designs to download as Word or Markdown.",
    group: "architecture",
    starts: true,
    routes: ["GET /templates", "GET /templates/:id/markdown", "GET /templates/:id/word"],
  },
  {
    id: "copy-prompt",
    name: "Copy the template's prompt",
    does: "Puts the template on the clipboard, for an AI tool your company approves.",
    group: "architecture",
    starts: true,
    needs: "templates",
    // It's one field of GET /templates.
    routes: [],
  },
  {
    id: "saved-reviews",
    name: "Import a completed review",
    does: "Brings in a review that a coding agent finished outside arch-desk.",
    group: "architecture",
    starts: true,
    routes: ["POST /saved-reviews", "POST /saved-reviews/check"],
  },
  {
    id: "auditor-pack",
    name: "Auditor's pack",
    does: "One download with the evidence for every decision in a period.",
    group: "architecture",
    starts: true,
    routes: ["GET /decisions/auditor-pack"],
  },
  {
    id: "assurance-team",
    name: "Assurance Team",
    does: "Checks what was built is ready to go live.",
    group: "assurance",
    starts: false,
    routes: ["GET /testing/*", "POST /testing/*", "PUT /testing/*", "DELETE /testing/*"],
  },
  {
    id: "portfolio-team",
    name: "Portfolio Team",
    does: "Plans the enterprise and its future state.",
    group: "portfolio",
    starts: false,
    routes: ["GET /portfolio", "GET /portfolio/*", "POST /portfolio/*"],
  },
  {
    id: "ask-the-desk",
    name: "Ask the desk",
    does: "The assistant that answers questions about designs and standards.",
    group: "shared",
    starts: true,
    routes: ["GET /desk", "GET /desk/*", "POST /desk/*"],
  },
  {
    id: "emails",
    name: "Email notifications",
    does: "Emails people when a design needs them, or something is said or decided about it.",
    group: "shared",
    starts: true,
    routes: ["GET /settings/emails", "PUT /own/emails"],
  },
  {
    id: "design-search",
    name: "Search inside designs",
    does: "Search looks at a design's words, not only its name.",
    group: "shared",
    starts: true,
    routes: ["POST /designs/search"],
  },
  {
    id: "model-evaluations",
    name: "Model evaluations",
    does: "Admins test an AI model from the app before they switch to it.",
    group: "ai",
    starts: true,
    routes: ["POST /models/:model/test"],
  },
  {
    id: "model-choice",
    name: "Model choice",
    does: "Compares the AI models in Evaluations, and says which one suits every AI reviewer.",
    group: "ai",
    starts: true,
    routes: ["GET /agents/comparison"],
  },
  {
    id: "tests-on-plan",
    name: "Use my Claude subscription for everything",
    does: "Reviews, writing help, Ask the desk, portfolio plans and evaluations all run on it. They count towards its limits, and nothing uses the API key.",
    group: "testing",
    starts: false,
    demo: true,
    // It changes what every agent runs on, and no route is only its own. Its id is from when it was
    // for test runs alone.
    routes: [],
  },
] as const satisfies readonly Definition[];

export type Feature = (typeof LIST)[number]["id"];
export const FEATURE_LIST: readonly (Definition & { id: Feature; needs?: Feature })[] = LIST;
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

/** One feature's own switch. What it needs is counted in `featuresOn`. */
export interface FeatureState {
  on: boolean;
  /** Set for the whole install in its settings file, so nobody can change it in the app. */
  locked: boolean;
}

export async function featureStates(
  db: Db,
  orgId: string,
): Promise<ReadonlyMap<Feature, FeatureState>> {
  const { rows } = await db.query<{ feature: string; is_on: boolean; locked: boolean }>(
    `SELECT feature, is_on, false AS locked FROM org_features WHERE org_id = $1
     UNION ALL SELECT feature, is_on, true FROM feature_locks`,
    [orgId],
  );
  return new Map(
    FEATURE_LIST.map(({ id, starts }) => {
      const lock = rows.find((row) => row.locked && row.feature === id);
      const own = rows.find((row) => !row.locked && row.feature === id);
      return [id, { on: (lock ?? own)?.is_on ?? starts, locked: !!lock }];
    }),
  );
}

/** What's on, once what each one needs is counted. */
export const onFrom = (states: ReadonlyMap<Feature, FeatureState>): Feature[] => {
  const on = (id: Feature): boolean => {
    const { needs } = featureOf(id);
    return (states.get(id)?.on ?? false) && (!needs || on(needs));
  };
  return FEATURES.filter(on);
};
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

/** Switches a feature on or off, and logs it. Nothing happens when it's already that way. */
export async function setFeature(
  db: Db,
  change: { orgId: string; feature: Feature; on: boolean; byId: string },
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
