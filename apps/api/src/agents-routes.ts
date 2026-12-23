import { theFive } from "@arch-desk/architecture";
import { METHOD } from "@arch-desk/assurance";
import { modelIdFor } from "@arch-desk/engine";
import { agentScore, allScores, doesOf, modelName, type ScoreView, titleOf } from "./accuracy.ts";
import type { Db } from "./db.ts";
import { modelChoice } from "./model-choice.ts";
import { repo } from "./repo.ts";
import type { On } from "./work-routes.ts";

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
}

export interface TeamView {
  id: "architecture" | "assurance" | "portfolio";
  name: string;
  does: string;
  /** on: its agents are listed. off: switched off here. not-built: there's nothing to switch on. */
  state: "on" | "off" | "not-built";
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

export function agentsRoutes(on: On, deps: { db: Db; goLiveModel: string }) {
  on("GET", "/agents", "agents.read", async (c) => {
    const { orgId } = c.get("worker");
    const [choice, scores, features] = await Promise.all([
      modelChoice(deps.db, orgId),
      allScores(deps.db, orgId),
      repo(deps.db).features(orgId),
    ]);
    const assurance = features.includes("assurance-team");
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
          };
        }),
      },
      {
        id: "assurance",
        name: "Assurance Team",
        does: "Tests what was built",
        state: assurance ? "on" : "off",
        // The go-live agents all run on the one model in the server's settings. The accuracy tests
        // are for designs, so these have no score.
        agents: assurance
          ? METHOD.cards.map((card) => ({
              name: card.id,
              title: card.name,
              does: card.job,
              version: card.version,
              ...released(card.changelog),
              model: { id: deps.goLiveModel, name: modelName(deps.goLiveModel) },
              score: null,
            }))
          : [],
      },
      {
        id: "portfolio",
        name: "Portfolio Team",
        does: "Plans across every system",
        state: "not-built",
        agents: [],
      },
    ];
    return c.json({ teams });
  });
}
