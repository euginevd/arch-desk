// Runs a list of steps and saves each result the moment it's done, so a crash loses one step and
// not the whole run. It holds no database: the caller hands it a store. How a step fails is
// docs/ai-reviewers.md 2.3: try once more, then stop and name what's missing.

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface StepContext {
  /**
   * Results of the stages before this one, by step name. Steps running side by side never see
   * each other's, even after a restart, so a disagreement between them is a real one.
   */
  results: Readonly<Record<string, Json>>;
  /** Aborted when the step runs out of time or the whole run is stopped. */
  signal: AbortSignal;
}

export interface WorkflowStep {
  /** Unique in the workflow. The result is saved under it, so renaming one runs it again. */
  name: string;
  /** Throws, or comes back with null, to fail. A result is anything JSON can hold. */
  run(context: StepContext): Promise<Json>;
  /** Overrides the workflow's own limit for each try, in milliseconds. */
  timeoutMs?: number;
}

/** One step, or several that run side by side. */
export type Stage = WorkflowStep | { parallel: WorkflowStep[] };

export interface StepStore {
  /** Every result saved so far, by step name. */
  load(): Promise<Record<string, Json>>;
  /** Saves one result. A throw ends the run: work that can't be saved isn't worth paying for. */
  save(step: string, result: Json, attempts: number): Promise<void>;
}

export type WorkflowEvent =
  | { kind: "started"; step: string; attempt: number }
  | { kind: "saved"; step: string }
  | { kind: "retrying" | "failed"; step: string; reason: string };

/** A step that failed twice, and why. Nothing is guessed to fill it. */
export interface Gap {
  step: string;
  reason: string;
}

export type WorkflowOutcome =
  | { status: "done"; results: Record<string, Json> }
  | { status: "gap"; gaps: Gap[]; results: Record<string, Json> }
  /** The caller's signal stopped it. What was saved stays saved. */
  | { status: "stopped"; results: Record<string, Json> };

export interface WorkflowOptions {
  steps: Stage[];
  store: StepStore;
  signal?: AbortSignal;
  /** Awaited, so an event can be saved before the run moves on. */
  onEvent?: (event: WorkflowEvent) => void | Promise<void>;
  /** The time each try of a step gets, unless the step says otherwise. Default 10 minutes. */
  timeoutMs?: number;
}

const TRIES = 2;
const TIMEOUT_MS = 10 * 60_000;

const stepsOf = (stage: Stage) => ("parallel" in stage ? stage.parallel : [stage]);

/** Settles with the work, or rejects as soon as the signal aborts, even if the work ignores it. */
function orAborted<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      reject(signal.reason instanceof Error ? signal.reason : new Error("Stopped."));
    };
    if (signal.aborted) {
      stop();
      return;
    }
    signal.addEventListener("abort", stop, { once: true });
    Promise.resolve()
      .then(work)
      .then(resolve, reject)
      .finally(() => {
        signal.removeEventListener("abort", stop);
      });
  });
}

/** Runs what isn't saved yet, in order. Throws only when the store or onEvent does. */
export async function runWorkflow(opts: WorkflowOptions): Promise<WorkflowOutcome> {
  const names = opts.steps.flatMap(stepsOf).map((step) => step.name);
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice !== undefined) throw new Error(`Two steps are called ${twice}`);

  const saved = await opts.store.load();
  // Broken: a sibling couldn't save, so the rest of its group stops as well.
  const broken = new AbortController();
  const outer = AbortSignal.any([broken.signal, ...(opts.signal ? [opts.signal] : [])]);
  const stopped = () => outer.aborted;
  const say = async (event: WorkflowEvent) => {
    await opts.onEvent?.(event);
  };

  /** null once saved or stopped, or the gap it leaves. */
  async function runStep(
    step: WorkflowStep,
    results: Readonly<Record<string, Json>>,
  ): Promise<Gap | null> {
    const limit = step.timeoutMs ?? opts.timeoutMs ?? TIMEOUT_MS;
    for (let attempt = 1; ; attempt++) {
      if (stopped()) return null;
      await say({ kind: "started", step: step.name, attempt });
      const late = new AbortController();
      const timer = setTimeout(() => {
        late.abort(new Error(`It ran out of time after ${String(limit / 1000)} seconds.`));
      }, limit);
      let result: Json;
      try {
        const signal = AbortSignal.any([outer, late.signal]);
        const raw: unknown = await orAborted(() => step.run({ results, signal }), signal);
        // Through JSON now, so a later step reads the same thing whether or not there's a restart.
        const text = JSON.stringify(raw) as string | undefined;
        if (text === undefined || text === "null") throw new Error("It came back with nothing.");
        result = JSON.parse(text) as Json;
      } catch (error) {
        // Stopped from outside isn't the step's failure, so it isn't a gap.
        if (stopped()) return null;
        const reason = error instanceof Error ? error.message : String(error);
        if (attempt < TRIES) {
          await say({ kind: "retrying", step: step.name, reason });
          continue;
        }
        await say({ kind: "failed", step: step.name, reason });
        return { step: step.name, reason };
      } finally {
        clearTimeout(timer);
      }
      await opts.store.save(step.name, result, attempt);
      saved[step.name] = result;
      await say({ kind: "saved", step: step.name });
      return null;
    }
  }

  const before: Record<string, Json> = {};
  for (const stage of opts.steps) {
    const steps = stepsOf(stage);
    const results = Object.freeze({ ...before });
    const todo = steps.filter((step) => !Object.hasOwn(saved, step.name));
    // Every sibling finishes and saves, even when one of them fails.
    const ends = await Promise.allSettled(
      todo.map((step) =>
        runStep(step, results).catch((error: unknown) => {
          broken.abort();
          throw error;
        }),
      ),
    );
    for (const end of ends) if (end.status === "rejected") throw end.reason;
    const gaps = ends.flatMap((end) => (end.status === "fulfilled" && end.value ? end.value : []));
    if (gaps.length) return { status: "gap", gaps, results: saved };
    for (const step of steps) {
      const result = saved[step.name];
      if (result === undefined) return { status: "stopped", results: saved };
      before[step.name] = result;
    }
  }
  return { status: "done", results: saved };
}
