// Where each go-live tool sits in the method, the lifecycle and the teams (PLAN.md,
// "Steps (the method)"). The reviewer records each trace step with these, and the desk can label
// steps with the same words, so the two never disagree. Type imports only: no runtime deps.
import type { Method, Stage, Sub, Team } from "./trace.ts";

export type StepMeta = { method: Method; sub: Sub; stage: Stage; team: Team; agent: string };

export const GOLIVE_STEPS = {
  describe_target: {
    method: "assess",
    sub: "scope",
    stage: "scope",
    team: "white",
    agent: "reviewer",
  },
  describe_repo: {
    method: "assess",
    sub: "scope",
    stage: "scope",
    team: "white",
    agent: "design-reviewer",
  },
  read_repo: {
    method: "assess",
    sub: "scope",
    stage: "scope",
    team: "white",
    agent: "mapper",
  },
  publish_map: {
    method: "assess",
    sub: "scope",
    stage: "scope",
    team: "white",
    agent: "mapper",
  },
  describe_system: {
    method: "assess",
    sub: "threat-model",
    stage: "design",
    team: "white",
    agent: "threat-modeller",
  },
  publish_threats: {
    method: "assess",
    sub: "threat-model",
    stage: "design",
    team: "white",
    agent: "threat-modeller",
  },
  run_test: { method: "assess", sub: "test", stage: "test", team: "red", agent: "reviewer" },
  run_engine: { method: "assess", sub: "test", stage: "test", team: "red", agent: "reviewer" },
  propose_fix: { method: "fix", sub: "fix", stage: "build", team: "green", agent: "fixer" },
  propose_guardrail: {
    method: "prevent",
    sub: "guardrail",
    stage: "build",
    team: "green",
    agent: "fixer",
  },
  apply_fix: { method: "fix", sub: "fix", stage: "build", team: "green", agent: "architect" },
  apply_guardrail: {
    method: "prevent",
    sub: "guardrail",
    stage: "build",
    team: "green",
    agent: "architect",
  },
  retest: { method: "prove", sub: "retest", stage: "test", team: "purple", agent: "retester" },
  map_control: {
    method: "prove",
    sub: "map-controls",
    stage: "approve",
    team: "white",
    agent: "compliance-mapper",
  },
  publish_decision: {
    method: "prove",
    sub: "sign-off",
    stage: "approve",
    team: "white",
    agent: "reviewer",
  },
} as const satisfies Record<string, StepMeta>;

export type GoliveTool = keyof typeof GOLIVE_STEPS;

export const METHOD_LABEL: Record<Method, string> = {
  assess: "Assess",
  fix: "Fix",
  prevent: "Prevent",
  prove: "Prove",
};

export const SUB_LABEL: Record<Sub, string> = {
  scope: "Scope",
  "threat-model": "Threat model",
  test: "Test",
  fix: "Fix",
  guardrail: "Guardrail",
  retest: "Retest",
  "map-controls": "Map controls",
  "sign-off": "Sign off",
};

export const DECISION_LABEL = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
} as const;
