import { expect, it } from "vitest";
import { type StatusKey, statusOf } from "../../api/src/board";
import { badgeOf, needingYou, stagesOf } from "./design-words";
import { aDesign, noDiagram, running, signed } from "./test-utils/designs";

const steps = (key: StatusKey) =>
  stagesOf({ key })
    .map(({ name, state }) => `${name}: ${state}`)
    .join(", ");

it("never shows a stage as done before it is", () => {
  expect(steps("incomplete")).toBe(
    "Submitted: stopped, AI review: next, Human decision: next, Signed: next",
  );
  for (const key of ["waiting", "queued", "reviewing"] as const)
    expect(steps(key)).toBe("Submitted: done, AI review: now, Human decision: next, Signed: next");
  expect(steps("stopped")).toContain("AI review: stopped");
  expect(steps("decision")).toContain("AI review: done, Human decision: now, Signed: next");
  // Back with the team: a stage of its own, whether or not a person has decided.
  for (const key of ["findings", "changes"] as const)
    expect(steps(key)).toContain("AI review: done, Your response: now, Human decision: next");
  expect(steps("signed")).not.toMatch(/now|next/);
});

it("says the same status everywhere, and whose turn it is", () => {
  expect(badgeOf(statusOf([], "drafted", 2))).toEqual({
    tone: "warn",
    says: "Findings to address",
  });
  expect(badgeOf(statusOf([], "drafted", 0))).toEqual({ tone: "info", says: "Awaiting decision" });
  expect(badgeOf(statusOf([], "drafted", 2), true).says).toBe("Awaiting your decision");
  expect(statusOf(["diagram"], undefined, 0).says).toBe("Information needed");
  expect(statusOf([], undefined, 0).says).toBe("Waiting for standards");
  expect(statusOf([], "stopped", 0).says).toBe("Review interrupted");
  expect(statusOf([], "sent-back", 1).says).toBe("Changes requested");
  expect(statusOf([], "signed", 0, true).says).toBe("Approved with conditions");
});

it("counts a design once, for a task or an unread message, with tasks first", () => {
  const task = {
    kind: "add-parts" as const,
    design: { id: noDiagram.id, name: noDiagram.name },
    from: "Intake check",
    since: "2026-12-20T01:00:00.000Z",
    days: 1,
    title: "Add a diagram",
    detail: "",
  };
  const message = {
    id: "m-1",
    design: { id: running.id, name: running.name },
    by: "Alex Reid",
    words: "Who owns it?",
    finding: null,
    comment: null,
    at: "2026-12-20T01:00:00.000Z",
  };
  const team = { waiting: [task], designs: [aDesign(), running, noDiagram, signed] };
  expect(
    needingYou(team, [message, { ...message, design: task.design }]).map(({ design }) => design.id),
  ).toEqual([noDiagram.id, running.id]);
  expect(needingYou(null, [])).toEqual([]);
});
