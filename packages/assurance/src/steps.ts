// Where each go-live tool sits in the method, the lifecycle and the teams (trace.ts).
// The reviewer records each trace step with these, and the web app can label
// steps with the same words, so the two never disagree. Type imports only: no runtime deps.
import type { Method, Stage, Sub, Team } from "./trace.ts";

export type StepMeta = { method: Method; sub: Sub; stage: Stage; team: Team; agent: string };

export const GOLIVE_STEPS = {
  map_system: {
    method: "assess",
    sub: "scope",
    stage: "scope",
    team: "white",
    agent: "lead-analyst",
  },
  compare_design: {
    method: "assess",
    sub: "scope",
    stage: "design",
    team: "white",
    agent: "lead-analyst",
  },
  choose_tests: {
    method: "assess",
    sub: "threat-model",
    stage: "design",
    team: "red",
    agent: "test-analyst",
  },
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
  run_test: { method: "assess", sub: "test", stage: "test", team: "red", agent: "test-analyst" },
  run_engine: { method: "assess", sub: "test", stage: "test", team: "red", agent: "test-analyst" },
  propose_fix: {
    method: "fix",
    sub: "fix",
    stage: "build",
    team: "green",
    agent: "remediation-analyst",
  },
  propose_guardrail: {
    method: "prevent",
    sub: "guardrail",
    stage: "build",
    team: "green",
    agent: "remediation-analyst",
  },
  apply_fix: { method: "fix", sub: "fix", stage: "build", team: "green", agent: "architect" },
  apply_guardrail: {
    method: "prevent",
    sub: "guardrail",
    stage: "build",
    team: "green",
    agent: "architect",
  },
  // The project team says an approved change is made.
  make_fix: { method: "fix", sub: "fix", stage: "build", team: "green", agent: "project-team" },
  make_guardrail: {
    method: "prevent",
    sub: "guardrail",
    stage: "build",
    team: "green",
    agent: "project-team",
  },
  draft_decision: {
    method: "prove",
    sub: "sign-off",
    stage: "approve",
    team: "white",
    agent: "lead-analyst",
  },
  retest: { method: "prove", sub: "retest", stage: "test", team: "purple", agent: "test-analyst" },
  map_control: {
    method: "prove",
    sub: "map-controls",
    stage: "approve",
    team: "white",
    agent: "control-matcher",
  },
  check_supplier: {
    method: "prove",
    sub: "check-suppliers",
    stage: "approve",
    team: "white",
    agent: "supplier-checker",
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
  "check-suppliers": "Check suppliers",
  "sign-off": "Sign off",
};

export const DECISION_LABEL = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
} as const;
