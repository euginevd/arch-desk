import type { Db } from "./db.ts";

// The three teams, what each agent does, and each one's switch. The wording is the
// mock-up's.

/** What an organisation can switch on. A row in org_features means it's on. */
export const FEATURES = ["architecture-team", "assurance-team", "portfolio-team"] as const;
export type Feature = (typeof FEATURES)[number];

export const isFeature = (value: string): value is Feature =>
  FEATURES.some((each) => each === value);

export interface Team {
  id: string;
  name: string;
  does: string;
  /** Its switch. At least one of the three stays on. */
  feature: Feature;
  /** What to know before switching it on. */
  note: string | null;
  /** `planned`: it has a place in the team, and no code yet. */
  agents: readonly { name: string; does: string; planned?: true }[];
}

export const TEAMS: readonly Team[] = [
  {
    id: "architecture-team",
    name: "Architecture Team",
    does: "Reviews designs against enterprise standards.",
    feature: "architecture-team",
    note: null,
    agents: [
      { name: "Enterprise reviewer", does: "Goals, principles and what already exists." },
      { name: "Domain reviewer", does: "Business, data, application and technology standards." },
      { name: "Solution reviewer", does: "Requirements, trade-offs and cost." },
      { name: "Security reviewer", does: "Threat modelling, trust boundaries and controls." },
      { name: "Chief reviewer", does: "Joins the four answers into one draft decision." },
    ],
  },
  {
    id: "assurance-team",
    name: "Assurance Team",
    does: "Assesses implementation evidence and readiness for go-live.",
    feature: "assurance-team",
    note: "The risk analyst is planned. Until it's built, every go-live decision says nobody checked the suppliers.",
    agents: [
      {
        name: "Lead analyst",
        does: "Compares the build with the design, and drafts the go-live decision.",
      },
      {
        name: "Test analyst",
        does: "Tests against the design's threats, and again after each fix.",
      },
      { name: "Remediation analyst", does: "Works out a fix for each confirmed finding." },
      { name: "Compliance analyst", does: "Matches each finding to the controls it affects." },
      { name: "Risk analyst", does: "Checks the third-party suppliers.", planned: true },
    ],
  },
  {
    id: "portfolio-team",
    name: "Portfolio Team",
    does: "Plans the enterprise and its future state.",
    feature: "portfolio-team",
    note: "The enterprise reviewer then checks each new design against your list of systems. Its evaluation didn't use the list, and the planners haven't been evaluated yet.",
    agents: [
      { name: "Lead planner", does: "Joins the answers into one draft plan." },
      { name: "Application planner", does: "Every application, its owner and any double-ups." },
      { name: "Technology planner", does: "Technical debt and what is reaching end of life." },
      { name: "Cost planner", does: "What each system costs to run and change." },
      { name: "Roadmap planner", does: "The order of change across projects." },
    ],
  },
];

export async function hasFeature(db: Db, orgId: string, feature: Feature): Promise<boolean> {
  const { rows } = await db.query("SELECT 1 FROM org_features WHERE org_id = $1 AND feature = $2", [
    orgId,
    feature,
  ]);
  return rows.length > 0;
}

/** Switches a team on or off, and logs it. Nothing happens when it's already that way. */
export async function setFeature(
  db: Db,
  change: { orgId: string; feature: Feature; on: boolean; byId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const { rows } = change.on
      ? await tx.query(
          `INSERT INTO org_features (org_id, feature) VALUES ($1, $2)
           ON CONFLICT DO NOTHING RETURNING feature`,
          [change.orgId, change.feature],
        )
      : await tx.query(
          "DELETE FROM org_features WHERE org_id = $1 AND feature = $2 RETURNING feature",
          [change.orgId, change.feature],
        );
    if (rows.length === 0) return;
    await tx.query(
      `INSERT INTO audit_log (actor_id, org_id, action, detail)
       VALUES ($1, $2, 'module.switch', $3::jsonb)`,
      [change.byId, change.orgId, JSON.stringify({ feature: change.feature, on: change.on })],
    );
  });
}
