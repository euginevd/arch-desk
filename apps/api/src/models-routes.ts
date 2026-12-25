import { onSubscription } from "./features.ts";
import type { Worker } from "./roles.ts";
import {
  type Agent,
  costOf,
  modelIdFor,
  MODELS,
  PRICES,
  PRICES_CHECKED_ON,
} from "@arch-desk/engine";
import { type Score, theFive } from "@arch-desk/architecture";
import { z } from "zod";
import { allScores, modelName, standingOf } from "./accuracy.ts";
import { budgetOf, setBudget } from "./budget.ts";
import type { Db } from "./db.ts";
import { noEngine } from "./jobs.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import { chooseModel, chosenBy, modelChoice } from "./model-choice.ts";
import { modelTests, TestRefused, TYPICAL_TEST } from "./model-tests.ts";
import { fresh, type On, stale, type WorkContext } from "./work.ts";

// Settings, AI model: the models to pick from, testing one, and the monthly budget. Nobody can
// switch to a model until all five AI reviewers have passed on it (docs/architecture.md 6).

const ChooseSchema = z.strictObject({
  /** null goes back to the model in each agent's own file. */
  model: z.string().max(200).nullable(),
});
const ConfirmSchema = z.strictObject({ confirm: z.literal(true) });
const ProviderSchema = z.strictObject({
  /** The day the facts they read were checked. */
  checkedOn: z.iso.date(),
  agrees: z.literal(true),
});
const BudgetSchema = z.strictObject({
  monthlyUsd: z
    .number()
    .min(1)
    .max(1_000_000)
    .refine((usd) => Math.abs(usd * 100 - Math.round(usd * 100)) < 1e-6)
    .nullable(),
});

const NOT_TESTED = "Not every AI reviewer has met its quality threshold on it yet.";

const body = async <T>(c: WorkContext, schema: z.ZodType<T>): Promise<T | null> => {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
};

interface ModelsDeps {
  db: Db;
  terms: ProviderTerms;
  /**
   * Whether the demo answers with simple rules in code, so no model is called, and the model that
   * still writes in a draft then, by name, or null.
   */
  answersFor: (worker: Worker) => { practice: boolean; writing: string | null };
  /** A demo whose engine has a token for the owner's own Claude plan. */
  planReady: boolean;
}

export function modelsRoutes(on: On, { db, terms, answersFor, planReady }: ModelsDeps) {
  const tests = modelTests(db);
  const passed = (model: string, scores: readonly Score[]) =>
    standingOf(model, scores).state === "tested";
  /** Whether each of these agents' own model is tested. */
  const ownPassed = (agents: readonly Agent[], scores: readonly Score[]) =>
    [...new Set(agents.map((each) => each.model))].every((model) => passed(model, scores));

  const estimateFor = (model: string, budget: { monthlyUsd: number | null; spentUsd: number }) => {
    // Every prompt in the tests is far shorter than where a longer one costs more.
    const each = costOf(model, {
      input: TYPICAL_TEST.input / 100,
      output: TYPICAL_TEST.output / 100,
    });
    const usd = each === null ? null : Math.round(each * 100 * 100) / 100;
    return {
      reviews: TYPICAL_TEST.reviews,
      tokens: { input: TYPICAL_TEST.input, output: TYPICAL_TEST.output },
      usd,
      /** It would take this month past the budget. */
      overBudget:
        usd !== null && budget.monthlyUsd !== null && budget.spentUsd + usd > budget.monthlyUsd,
    };
  };

  async function view(worker: Worker) {
    const { orgId } = worker;
    const { practice, writing } = answersFor(worker);
    const [choice, chosen, scores, recent, budget, providers] = await Promise.all([
      modelChoice(db, orgId),
      chosenBy(db, orgId),
      allScores(db, orgId),
      tests.list(orgId),
      budgetOf(db, orgId),
      terms.list(orgId),
    ]);
    const agents = theFive();
    const used = new Set(agents.map((agent) => modelIdFor(agent, choice)));
    const own = new Set(agents.map((agent) => agent.model));
    const models = MODELS.map(({ id, name, keeps }) => {
      const { state, agents: scored } = standingOf(id, scores);
      const price = PRICES[id];
      return {
        id,
        name,
        /** What this one keeps, when it differs from its provider's others. */
        keeps: keeps ?? null,
        inUse: used.has(id),
        /** The model in the agents' own files. */
        isDefault: own.has(id),
        state,
        tested: state === "tested",
        agents: scored,
        price: price ? { ...price, checkedOn: PRICES_CHECKED_ON } : null,
        estimate: estimateFor(id, budget),
        lastTest: recent.find((test) => test.model === id) ?? null,
      };
    });
    const tested = [...used].every((id) => passed(id, scores));
    // The engine refuses a model that isn't the agent's own and has no passing score.
    const stops = !tested && [...used].some((id) => !own.has(id) && !passed(id, scores));
    return {
      inUse: {
        models: [...used].map((id) => ({ id, name: modelName(id) })),
        source: chosen ? "choice" : "default",
        chosenBy: chosen?.by ?? null,
        chosenAt: chosen?.at ?? null,
        tested,
        message: tested
          ? null
          : stops
            ? "This model isn't checked for the agents' versions now, so reviews stop until it is. Check it, or switch to one that's been checked."
            : "Not checked yet. It's the model the agents come with, so it stays in use until you switch.",
      },
      models,
      /** What each provider keeps, and who confirmed it. */
      providers,
      practice,
      writingHelp: writing,
      /** Everything uses the owner's own Claude plan, so it costs no money here. */
      onPlan: onSubscription(worker),
      testing: recent.find((test) => test.status === "queued" || test.status === "running") ?? null,
    };
  }

  on("GET", "/models", "models.read", async (c) => c.json(await view(c.get("worker"))));

  on("PUT", "/models/choice", "models.choose", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const asked = await body(c, ChooseSchema);
    if (!asked) return c.json({ error: "Say which model, or null for the agents' own." }, 400);
    const { model } = asked;
    const [choice, scores] = await Promise.all([modelChoice(db, orgId), allScores(db, orgId)]);
    if (model === null) {
      // The way back is open when the one in use has stopped being tested, so nobody is stuck.
      const used = theFive().map((agent) => modelIdFor(agent, choice));
      const working = used.every((each) => passed(each, scores));
      if (working && !ownPassed(theFive(), scores)) {
        return c.json({ error: NOT_TESTED, reason: "not-tested" }, 409);
      }
      await chooseModel(db, orgId, {}, byId);
      return c.json(await view(c.get("worker")));
    }
    if (!MODELS.some((each) => each.id === model)) {
      return c.json({ error: "That model isn't on the list." }, 404);
    }
    if (!passed(model, scores)) {
      return c.json(
        { error: `${NOT_TESTED} Check ${modelName(model)} first.`, reason: "not-tested" },
        409,
      );
    }
    await chooseModel(db, orgId, { all: model }, byId);
    return c.json(await view(c.get("worker")));
  });

  // Nothing is sent to a provider until an administrator has read what it keeps, and says it suits.
  on("POST", "/models/providers/:provider/confirm", "models.choose", async (c) => {
    if (!fresh(c)) return stale(c);
    const { orgId, id: byId } = c.get("worker");
    const read = await body(c, ProviderSchema);
    if (!read) return c.json({ error: "Read what the provider keeps, then confirm." }, 400);
    if (!(await terms.confirm(orgId, c.req.param("provider") ?? "", read.checkedOn, byId))) {
      return c.json({ error: "What this provider keeps has changed. Read it again." }, 409);
    }
    return c.json(await view(c.get("worker")));
  });

  // It spends money, so the person confirms the estimate first, and the server checks they did.
  on("POST", "/models/:model/test", "models.test", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const model = c.req.param("model") ?? "";
    if (!MODELS.some((each) => each.id === model)) {
      return c.json({ error: "That model isn't on the list." }, 404);
    }
    const budget = await budgetOf(db, orgId);
    const onPlan = onSubscription(c.get("worker"));
    if (!(await body(c, ConfirmSchema))) {
      return c.json(
        {
          error: "Checking a model costs money. Read the estimate, then confirm.",
          reason: "confirm",
          estimate: estimateFor(model, budget),
        },
        400,
      );
    }
    if (passed(model, await allScores(db, orgId))) {
      return c.json({ error: `${modelName(model)} is checked already.`, reason: "tested" }, 409);
    }
    if (onPlan && !planReady) {
      return c.json(
        { error: "There's no token for a Claude subscription here now.", reason: "no-plan" },
        409,
      );
    }
    if (answersFor(c.get("worker")).practice) {
      return c.json(
        {
          error:
            "This demo doesn't use an AI model for reviews. To run an evaluation, an admin can turn on the Claude subscription in Platform, Features.",
          reason: "practice",
        },
        409,
      );
    }
    // A plan has its own limits, and none of this budget pays for it.
    if (!onPlan && budget.state === "reached") {
      return c.json(
        { error: "This month's AI budget is used up. Raise it first.", reason: "budget" },
        409,
      );
    }
    const down = await noEngine(db, "The check can't run yet");
    if (down) return c.json({ error: down, reason: "no-engine" }, 503);
    try {
      const id = await tests.start(orgId, model, byId);
      return c.json(await tests.get(orgId, id), 202);
    } catch (error) {
      if (!(error instanceof TestRefused)) throw error;
      return c.json({ error: error.message, reason: "busy" }, 409);
    }
  });

  const noTest = (c: WorkContext) => c.json({ error: "No such check." }, 404);

  // One test, for a page that's watching it.
  on("GET", "/models/tests/:id", "models.read", async (c) => {
    const test = await tests.get(c.get("worker").orgId, c.req.param("id") ?? "");
    return test ? c.json(test) : noTest(c);
  });

  on("POST", "/models/tests/:id/stop", "models.test", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const id = c.req.param("id") ?? "";
    if (!(await tests.get(orgId, id))) return noTest(c);
    try {
      await tests.stop(orgId, id, byId);
    } catch (error) {
      if (!(error instanceof TestRefused)) throw error;
      return c.json({ error: error.message }, 409);
    }
    return c.json(await tests.get(orgId, id));
  });

  on("GET", "/models/budget", "models.read", async (c) =>
    c.json(await budgetOf(db, c.get("worker").orgId)),
  );

  on("PUT", "/models/budget", "models.budget", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const asked = await body(c, BudgetSchema);
    if (!asked) {
      return c.json(
        { error: "Give an amount in US dollars from 1 to 1,000,000, or null for no limit." },
        400,
      );
    }
    await setBudget(db, orgId, asked.monthlyUsd, byId);
    return c.json(await budgetOf(db, orgId));
  });
}
