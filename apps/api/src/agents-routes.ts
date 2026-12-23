import { theFive } from "@arch-desk/architecture";
import { DOES as ANALYST_DOES, theAnalysts } from "@arch-desk/assurance";
import { type Agent, modelIdFor } from "@arch-desk/engine";
import { DOES as PLANNER_DOES, type Planner, thePlanners } from "@arch-desk/portfolio";
import { agentScore, allScores, doesOf, modelName, type ScoreView, titleOf } from "./accuracy.ts";
import type { Db } from "./db.ts";
import { deskAssistant } from "./desk-agent.ts";
import { modelChoice } from "./model-choice.ts";
import type { On } from "./work.ts";

// The Agents page: each team, and each agent's version, model and accuracy score.

export interface AgentView {
  name: string;
  title: string;
  does: string;
  version: string;
  /** When this version was released, and why. */
  released: { on: string; why: string };
  /** The versions before it, newest first. */
  earlier: { version: string; on: string; why: string }[];
  model: { id: string; name: string };
  /** For the version and model in use. Null: not scored yet. */
  score: ScoreView | null;
  /** What it's made of, from its own files. Null for an agent that isn't kept in files. */
  made: {
    persona: string;
    skills: { name: string; description: string }[];
    /** What it can call. None for the five: they only read what they're handed. */
    tools: string[];
    reads: string[];
    /** What else it can be asked to do. The accuracy tests are for its main work only. */
    jobs: string[];
    limits: Agent["limits"];
  } | null;
}

export interface TeamView {
  /** desk: the assistant, which belongs to the app and not to a team. */
  id: "architecture" | "assurance" | "portfolio" | "desk";
  name: string;
  does: string;
  /** on: its agents are listed. off: switched off here. */
  state: "on" | "off";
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

const madeOf = ({ system, skills, tools, reads, limits, jobs }: Agent): AgentView["made"] => ({
  // The skills follow the persona, each under a heading of its own (load.ts in the engine).
  persona: system.split("\n\n# Skill: ")[0] ?? "",
  ...{ skills, tools, reads, limits, jobs: Object.keys(jobs) },
});

export function agentsRoutes(on: On, deps: { db: Db; goLiveModel: string }) {
  on("GET", "/agents", "agents.read", async (c) => {
    const { orgId, features } = c.get("worker");
    const [choice, scores] = await Promise.all([
      modelChoice(deps.db, orgId),
      allScores(deps.db, orgId),
    ]);
    const desk = deskAssistant();
    const assistant: AgentView = {
      name: desk.name,
      title: titleOf(desk.name),
      does: "Answers questions, with its sources.",
      version: desk.version,
      ...released(desk.changelog),
      model: { id: desk.model, name: modelName(desk.model) },
      // The accuracy tests are for the five who review designs.
      score: null,
      made: madeOf(desk),
    };
    const assurance = features.includes("assurance-team");
    const portfolio = features.includes("portfolio-team");
    const teams: TeamView[] = [
      {
        id: "architecture",
        name: "Architecture Team",
        does: "Reviews the design",
        state: "on",
        agents: theFive().map((agent) => {
          const model = modelIdFor(agent, choice);
          return {
            name: agent.name,
            title: titleOf(agent.name),
            does: doesOf(agent),
            version: agent.version,
            ...released(agent.changelog),
            model: { id: model, name: modelName(model) },
            score: agentScore(agent, model, scores),
            made: madeOf(agent),
          };
        }),
      },
      {
        id: "assurance",
        name: "Assurance Team",
        does: "Tests what was built",
        state: assurance ? "on" : "off",
        // The analysts all run on the one model in the server's settings. Nobody has scored them yet.
        agents: assurance
          ? theAnalysts().map((agent) => ({
              name: agent.name,
              title: titleOf(agent.name),
              does: ANALYST_DOES[agent.name as keyof typeof ANALYST_DOES],
              version: agent.version,
              ...released(agent.changelog),
              model: { id: deps.goLiveModel, name: modelName(deps.goLiveModel) },
              score: null,
              made: madeOf(agent),
            }))
          : [],
      },
      {
        id: "portfolio",
        name: "Portfolio Team",
        does: "Plans across every system",
        state: portfolio ? "on" : "off",
        // Each planner stays on the model in its own file until there are scores for them.
        agents: portfolio
          ? thePlanners().map((agent) => ({
              name: agent.name,
              title: titleOf(agent.name),
              does: PLANNER_DOES[agent.name as Planner],
              version: agent.version,
              ...released(agent.changelog),
              model: { id: agent.model, name: modelName(agent.model) },
              score: agentScore(agent, agent.model, scores),
              made: madeOf(agent),
            }))
          : [],
      },
      {
        id: "desk",
        name: "Ask the desk",
        does: "Answers the people here",
        state: "on",
        agents: [assistant],
      },
    ];
    return c.json({ teams });
  });
}
