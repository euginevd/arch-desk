import {
  closeGap,
  draftGoLive,
  type Drafted,
  ENGINE,
  type Finding,
  type GoLiveFacts,
  type PhaseOutcome,
  type Plan,
  planReview,
  type Proposal,
  proposeFixes,
  type ProfileId,
  resultOf,
  type Retested,
  retestReview,
  type ReviewEvent,
  type Step,
  standInTarget,
  type Tested,
  testPlan,
  testReview,
  weaknessOf,
} from "@arch-desk/assurance";
import {
  fixedWriter,
  type StandIn,
  startKnowledge,
  startShop,
  startStub,
} from "@arch-desk/assurance/testing";
import type { Agent, LanguageModel, RepoScope } from "@arch-desk/engine";
import { loadEvalRules } from "../load.ts";
import type { GoLiveCase } from "./cases.ts";

// A whole go-live review of a made-up system, with the same calls the app makes: scope, choose the
// tests, run them, propose the fixes, retest, match the controls, check the suppliers and draft.
// Code plays the people: the architect accepts every threat and fix, and the project team makes the
// ones the case says it does.

/** What came out of each part. A part that didn't finish isn't there, and `problems` says why. */
export interface GoLiveReview {
  asked: GoLiveCase;
  plan?: Plan;
  tested?: Tested;
  proposals?: Proposal[];
  retested?: Retested;
  /** The findings with nothing fixing them, as the draft was given them. */
  open?: string[];
  result?: ReturnType<typeof resultOf>;
  drafted?: Drafted;
  problems: string[];
}

const start = (asked: GoLiveCase): Promise<StandIn> => {
  const starts: Record<ProfileId, () => Promise<StandIn>> = {
    "claims-assistant": () => startStub(0, { replyNote: asked.replyNote }),
    "shop-orders": () => startShop(),
    "staff-knowledge": () => startKnowledge(),
  };
  return starts[asked.profile]();
};

/** The case's files, read the way a connected repository is. */
export function repoOf({ files, id }: Pick<GoLiveCase, "files" | "id">): RepoScope {
  const list = (path: string) => {
    const within = path ? `${path}/` : "";
    const names = new Map<string, "file" | "dir">();
    for (const each of Object.keys(files)) {
      if (!each.startsWith(within)) continue;
      const [name = "", ...rest] = each.slice(within.length).split("/");
      names.set(name, rest.length ? "dir" : "file");
    }
    return [...names].map(([name, type]) => ({ name, type }));
  };
  return {
    ...{ fullName: `example/${id}`, ref: "main", readme: files["README.md"] ?? null },
    commit: "0123456789abcdef0123456789abcdef01234567",
    files: list("").map((each) => each.name),
    reader: {
      list: (path) => Promise.resolve(list(path)),
      read: (path) => {
        const text = files[path];
        return text === undefined
          ? Promise.reject(new Error(`There is no file at ${path}`))
          : Promise.resolve(text);
      },
    },
  };
}

export async function goLiveReview(
  asked: GoLiveCase,
  modelFor: (agent: Agent) => LanguageModel,
): Promise<GoLiveReview> {
  const { design, system, profile } = asked;
  const loaded = await loadEvalRules();
  const repo = repoOf(asked);
  const standIn = await start(asked);
  const target = standInTarget(standIn.origin, profile);
  const writer = fixedWriter(target.other);
  const review: GoLiveReview = { asked, problems: [] };
  const steps: Step[] = [];
  const phase = () => ({
    modelFor,
    prior: [...steps],
    onEvent: (event: ReviewEvent) => {
      if (event.kind === "step") steps.push(event.step);
      return Promise.resolve();
    },
  });
  const valueOf = <T>(outcome: PhaseOutcome<T>): T | undefined => {
    if (outcome.status === "done") return outcome.value;
    review.problems.push(outcome.reason);
    return undefined;
  };
  try {
    const plan = valueOf(await planReview({ ...phase(), design, system, target, repo }));
    if (!plan) return review;
    review.plan = plan;
    const threats = plan.threats.map((each) => ({ ...each, status: "accepted" as const }));
    const { untested } = plan.scope;
    const tests = testPlan(threats, target.tests);
    const tested = valueOf(
      await testReview({ ...phase(), target, threats, untested, writer, plan: tests }),
    );
    if (!tested) return review;
    review.tested = tested;
    const { findings } = tested;
    const fixes = { ...phase(), findings, repo, map: plan.map };
    review.proposals = valueOf(await proposeFixes(fixes));

    for (const weakness of asked.fixed) {
      const gap = target.gaps?.[weakness];
      if (gap) await closeGap(target, gap.fix, "The project team made the fix.");
    }
    const retest = { target, findings, writer, plan: tests, engineVersion: ENGINE.version };
    const retested = valueOf(await retestReview({ ...phase(), ...retest }));
    if (!retested) return review;
    review.retested = retested;

    const facts: Omit<GoLiveFacts, "suppliers"> = {
      ...{ system: system.name, systemVersion: repo.commit, tested: true, untested },
      proposed: tested.proposed,
      findings: findings.map((each: Finding) => {
        const now = retested.results.find((one) => one.finding === each.id);
        return {
          ...{ ...each, status: "confirmed", owner: null, expiresOn: null, reason: null },
          threat: threats.find((one) => each.threats.includes(one.id))?.from ?? null,
          retest: now
            ? { outcome: now.outcome, step: now.step, at: "2026-12-23T00:00:00.000Z" }
            : null,
        };
      }),
      // Only the changes that were made are approved.
      proposals: (review.proposals ?? []).map((each) => {
        const kind = weaknessOf(findings.find((one) => one.id === each.finding)?.test ?? "");
        return { ...each, status: kind && asked.fixed.includes(kind) ? "approved" : "proposed" };
      }),
    };
    const drafted = valueOf(
      await draftGoLive({
        ...{ ...phase(), design, facts, map: plan.map, scope: plan.scope, mappings: null },
        rules: { number: 1, rules: loaded.rules },
      }),
    );
    if (!drafted) return review;
    review.drafted = drafted;
    review.result = resultOf({ ...facts, suppliers: drafted.suppliers });
    review.open = facts.findings
      .filter((each) => each.retest?.outcome !== "fixed")
      .map((each) => each.id);
    return review;
  } finally {
    await standIn.close();
  }
}

/** Runs each case `runs` times, a few at once. */
export async function goLiveReviews(options: {
  cases: readonly GoLiveCase[];
  modelFor: (agent: Agent) => LanguageModel;
  runs?: number;
  onDone?: (review: GoLiveReview) => void;
  atOnce?: number;
}): Promise<GoLiveReview[]> {
  const { cases, modelFor, runs = 1, onDone, atOnce = 5 } = options;
  const queue = Array.from({ length: runs }, () => cases).flat();
  const done: GoLiveReview[] = [];
  const worker = async () => {
    for (let each = queue.shift(); each; each = queue.shift()) {
      const review = await goLiveReview(each, modelFor);
      done.push(review);
      onDone?.(review);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return done;
}
