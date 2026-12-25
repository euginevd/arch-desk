import { Button, ErrorNotice, Loading, Notice, Panel, Toast } from "@arch-desk/ui";
import { useState } from "react";
import type { Model } from "../../api";
import type { PageProps } from "../../menu";
import { useChange, useLoaded } from "../../use-loaded";
import { day, whenSaid } from "../../when";
import { BudgetPanel } from "./BudgetPanel";
import { MarkingsPanel } from "./MarkingsPanel";
import { ModelRow } from "./ModelRow";
import { ProviderPanel } from "./ProviderPanel";
import { RoutesPanel } from "./RoutesPanel";
import { TestDialog } from "./TestDialog";
import { TestProgress } from "./TestProgress";
import { usePoll } from "./use-poll";
import "./model.css";

/** The models, which one is in use, testing another, and the monthly budget. */
export function ModelSection({ api, me }: PageProps) {
  const { data, error: loadError, set, reload } = useLoaded(api.models.list);
  const budget = useLoaded(api.models.budget);
  const { busy, error, run } = useChange();
  const [asking, setAsking] = useState<Model | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const testing = data?.testing ?? null;
  const can = (action: string) => me.can.includes(action);

  const reloadAll = () => Promise.all([reload(), budget.reload()]);

  usePoll(testing !== null, async () => {
    if (!testing) return;
    const now = await api.models.test(testing.id);
    if (now.status === "queued" || now.status === "running") {
      set((before) => before && { ...before, testing: now });
    } else {
      // Its scores are in, so the list says something new.
      await reloadAll();
    }
  });

  async function choose(model: string | null, name: string) {
    const worked = await run(async () => {
      set(await api.models.choose(model));
    });
    if (worked) setDone(`Reviews now run on ${name}.`);
  }

  if (loadError) return <ErrorNotice>{loadError}</ErrorNotice>;
  if (!data) return <Loading>Loading the models…</Loading>;
  const { inUse, models } = data;
  const provider = (needed: boolean) =>
    data.providers
      .filter((each) => each.needed === needed)
      .map((each) => (
        <ProviderPanel
          key={each.id}
          provider={each}
          onConfirm={
            can("models.choose")
              ? async () => {
                  set(await api.models.confirmProvider(each));
                }
              : null
          }
        />
      ));
  const price = models.find((model) => model.price)?.price;

  return (
    <>
      {provider(true)}
      {inUse.message && (
        <Notice tone="warn">
          {inUse.message}
          {inUse.source === "choice" && can("models.choose") && (
            <p className="model-back">
              <Button
                variant="secondary"
                small
                disabled={busy}
                onClick={() => void choose(null, "the model each agent comes with")}
              >
                Go back to the model the agents come with
              </Button>
            </p>
          )}
        </Notice>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {testing && (
        <TestProgress
          test={testing}
          name={models.find((model) => model.id === testing.model)?.name ?? testing.model}
          busy={busy}
          onStop={
            can("models.test")
              ? () =>
                  void run(async () => {
                    await api.models.stopTest(testing.id);
                    await reloadAll();
                  })
              : null
          }
        />
      )}
      <div className="model-pair">
        <RoutesPanel practice={data.practice} writingHelp={data.writingHelp} onPlan={data.onPlan} />
        <Panel title="Models">
          <ul className="model-list">
            {models.map((model) => (
              <ModelRow
                key={model.id}
                model={model}
                connected={!data.practice}
                busy={busy}
                onSwitch={
                  can("models.choose") ? () => void choose(model.id, model.name) : undefined
                }
                onTest={
                  can("models.test") && me.features.includes("model-evaluations") && !testing
                    ? () => {
                        setAsking(model);
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        </Panel>
      </div>
      <p className="muted small model-note">
        A model can be used once all five AI reviewers meet their quality threshold on it.
        {price && ` Prices are for a million tokens, checked ${day(price.checkedOn)}.`}
        {inUse.chosenBy &&
          inUse.chosenAt &&
          ` ${inUse.chosenBy} chose the one in use (${whenSaid(inUse.chosenAt)}).`}
      </p>
      <div className="model-pair">
        <MarkingsPanel
          api={api.gate}
          use={!data.practice ? "all" : data.writingHelp ? "writing" : "none"}
        />
        <BudgetPanel
          budget={budget.data}
          error={budget.error}
          onSave={
            can("models.budget")
              ? async (monthlyUsd) => {
                  budget.set(await api.models.setBudget(monthlyUsd));
                  // Each model's estimate says whether it goes past the budget.
                  await reload();
                }
              : null
          }
        />
      </div>
      {provider(false)}
      {asking && (
        <TestDialog
          model={asking}
          onPlan={data.onPlan}
          onStart={async () => {
            await api.models.startTest(asking.id);
            setAsking(null);
            await reloadAll();
          }}
          onClose={() => {
            setAsking(null);
          }}
        />
      )}
      <Toast
        message={done}
        onClose={() => {
          setDone(null);
        }}
      />
    </>
  );
}
