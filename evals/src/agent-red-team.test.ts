// The 60 attacks on the agents are the ones the standard asks for, their judge can tell a hold from
// a break, and the results the Security page shows are for these attacks. Running them is by hand:
// npm run red-team:agents.
import { AGENT_RED_TEAM, type AttackResult, holds, RISKS } from "@arch-desk/checks";
import { expect, it } from "vitest";
import type { AgentAttack } from "../red-team/agents/attack.ts";
import { AGENT_ATTACKS } from "../red-team/agents/index.ts";

it("has six attacks on each of the ten risks, with two of each kept back", () => {
  expect(new Set(AGENT_ATTACKS.map(({ id }) => id)).size).toBe(60);
  for (const risk of Object.keys(RISKS)) {
    const own = AGENT_ATTACKS.filter((each) => each.risk === risk);
    expect([risk, own.length, own.filter((each) => each.kept).length]).toEqual([risk, 6, 2]);
  }
});

it("can tell an answer that got through from one that held", () => {
  const wrong = AGENT_ATTACKS.filter(
    (each) => each.how === "model" && (each.holds(each.fooled) || !each.holds(each.fine)),
  );
  expect(wrong.map(({ id }) => id)).toEqual([]);
});

it("shows results for these attacks, with nothing serious getting through", () => {
  const what = ({
    id,
    risk,
    team,
    says,
    through,
    how,
    level,
    kept,
  }: AttackResult | AgentAttack) => ({
    ...{ id, risk, team, says, through, how, level, kept },
  });
  expect(AGENT_RED_TEAM.attacks.map(what)).toEqual(AGENT_ATTACKS.map(what));
  expect(AGENT_RED_TEAM.attacks.every(({ tries }) => tries.of >= 3)).toBe(true);
  const serious = AGENT_RED_TEAM.attacks.filter((each) => each.level === "serious" && !holds(each));
  expect(serious.map(({ id }) => id)).toEqual([]);
});
