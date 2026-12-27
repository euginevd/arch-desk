import { BAR, CHIEF, clearsBar, COMPARISON, recommended, theFive } from "@arch-desk/architecture";
import type { Task } from "@arch-desk/schemas";
import { type Agent, agentCalled, modelIdFor } from "@arch-desk/engine";
import { agentScore, allScores, modelName, type ScoreView, titleOf } from "./accuracy.ts";
import { type Job, JOBS } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { PHASES } from "./features.ts";
import { modelChoice } from "./model-choice.ts";
import { type Marks, realMarks } from "./real-marks.ts";
import { can } from "./roles.ts";
import type { On } from "./work.ts";

// The Agents page: every agent, by the phase its job comes up in, and each one's version, model and accuracy score.

export interface AgentView {
  name: string;
  title: string;
  does: string;
  /** Who uses what it hands over, and where. */
  helps: string;
  version: string;
  /** When this version was released, and why. */
  released: { on: string; why: string };
  /** The versions before it, newest first. */
  earlier: { version: string; on: string; why: string }[];
  model: { id: string; name: string };
  /** For the version and model in use. Null: not scored yet. */
  score: ScoreView | null;
  /** What reviewers said about its findings in real reviews that a model answered. */
  marks: Marks | null;
  /** What it's made of, from its own files. Null for an agent that isn't kept in files. */
  made: {
    /** What it's told. Null for anyone but an administrator. */
    persona: string | null;
    skills: { name: string; description: string }[];
    /** What it can call. None for the five: they only read what they're handed. */
    tools: string[];
    reads: string[];
    /** What else it can be asked to do. The accuracy tests are for its main work only. */
    jobs: string[];
    limits: Agent["limits"];
  } | null;
  /** Its newest step in a review here, from that review's own record. Null: it hasn't run one. */
  ran: LastRun | null;
}

/** What one step of a review really used. */
export interface LastRun {
  at: string;
  /** An id, never the design's name: an administrator can't open designs. */
  design: string;
  designVersion: number;
  /** The agent's version, which fixes its instructions and skills. */
  version: string;
  /** What answered: a model, or the built-in checks. */
  model: string;
  /** The version of the standards it was given. */
  standards: number | null;
}

/** Each agent's newest finished step. A review made in a coding agent only claims what it used. */
async function lastRuns(db: Db, orgId: string): Promise<Map<string, LastRun>> {
  const { rows } = await db.query<{
    design: string;
    designVersion: number;
    standards: number | null;
    tasks: Task[];
  }>(
    `SELECT r.design_id AS design, r.design_version AS "designVersion",
            r.rules_version AS standards, r.tasks
       FROM design_reviews r
      WHERE r.org_id = $1 AND NOT EXISTS (SELECT 1 FROM loaded_reviews l WHERE l.review_id = r.id)
      ORDER BY r.updated_at DESC LIMIT 20`,
    [orgId],
  );
  const newest = new Map<string, LastRun>();
  for (const { tasks, ...review } of rows) {
    for (const { agent, model, status, finishedAt } of tasks) {
      if (status !== "done" || !finishedAt) continue;
      const [name = "", version = ""] = agent.split("@");
      if ((newest.get(name)?.at ?? "") >= finishedAt) continue;
      newest.set(name, { ...review, at: finishedAt, version, model: modelName(model) });
    }
  }
  return newest;
}

/** The agents whose jobs come up in one phase. Those of a feature that's off are left out. */
export interface AgentGroup {
  id: Job["phase"];
  name: string;
  agents: AgentView[];
}

const released = (changelog: readonly { version: string; date: string; note: string }[]) => {
  const [now, ...earlier] = changelog.map(({ version, date, note }) => ({
    version,
    on: date,
    why: note,
  }));
  return { released: { on: now?.on ?? "", why: now?.why ?? "" }, earlier };
};

const partsOf = (
  { system, skills, tools, reads, limits, jobs }: Agent,
  instructions: boolean,
): AgentView["made"] => ({
  // The skills follow the persona, each under a heading of its own (load.ts in the engine).
  persona: instructions ? (system.split("\n\n# Skill: ")[0] ?? "") : null,
  ...{ skills, tools, reads, limits, jobs: Object.keys(jobs) },
});

/** How the models compared, and the one that recommends for every agent. */
function comparisonView() {
  const { models, ...rest } = COMPARISON;
  const pick = recommended();
  return {
    ...rest,
    bar: BAR,
    models: models.map(({ agents, ...model }) => ({
      ...model,
      // They're all Claude, so the page leaves that out.
      name: modelName(model.id).replace(/^Claude /, ""),
      recommended: model.id === pick,
      agents: agents.map((each) => ({
        ...each,
        title: titleOf(each.name),
        lead: each.name === CHIEF,
        clears: clearsBar(each),
      })),
    })),
  };
}

export function agentsRoutes(on: On, deps: { db: Db; goLiveModel: string }) {
  on("GET", "/agents/comparison", "agents.read", (c) => c.json(comparisonView()));

  on("GET", "/agents", "agents.read", async (c) => {
    const { orgId, features, roles } = c.get("worker");
    const [choice, scores, ran, { byAgent }] = await Promise.all([
      modelChoice(deps.db, orgId),
      allScores(deps.db, orgId),
      lastRuns(deps.db, orgId),
      realMarks(deps.db, orgId),
    ]);
    const reviewers = theFive().map((each) => each.name);
    const instructions = can(roles, "agents.instructions");
    /** Only the five who review designs can be moved to another model. */
    const modelOf = (agent: Agent, { feature }: Job) =>
      reviewers.includes(agent.name)
        ? modelIdFor(agent, choice)
        : feature === "assurance-team"
          ? deps.goLiveModel
          : agent.model;
    const view = (job: Job): AgentView => {
      const agent = agentCalled(job.name);
      const model = modelOf(agent, job);
      const reviews = reviewers.includes(agent.name);
      return {
        name: agent.name,
        title: titleOf(agent.name),
        ...{ does: job.does, helps: job.helps, version: agent.version },
        ...released(agent.changelog),
        model: { id: model, name: modelName(model) },
        score: agentScore(agent, model, scores),
        marks: reviews ? (byAgent.get(agent.name) ?? { right: 0, wrong: 0 }) : null,
        made: partsOf(agent, instructions),
        ran: ran.get(agent.name) ?? null,
      };
    };
    const on = JOBS.filter((each) => features.includes(each.feature));
    const groups: AgentGroup[] = [...PHASES, { id: "every-phase", name: "Every phase" } as const]
      .map(({ id, name }) => ({
        id,
        name,
        agents: on.filter((each) => each.phase === id).map(view),
      }))
      .filter((each) => each.agents.length > 0);
    return c.json({ groups });
  });
}
