import {
  Badge,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
  TabPanel,
  Tabs,
  Toast,
} from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { PlanStep, Portfolio, PortfolioApi, PortfolioPlan, PortfolioSystem } from "../api";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import "./design/design.css";
import { StepPanel, SystemPanel } from "./portfolio/Panels";
import { PlanDecision } from "./portfolio/PlanDecision";
import { PlanFindings, Planners, Plans, Systems, ThePlan } from "./portfolio/PlanParts";
import "./portfolio/portfolio.css";
import { isMoving, STATUS, totalSays } from "./portfolio/words";

type Tab = "plan" | "systems" | "findings" | "planners" | "history";
const LINE = "Every system you run, and the plan for what changes next.";

/** Every system, and the plan. #/portfolio is the newest plan, and #/portfolio/PP-0001 is that one. */
export function PortfolioPage({ api, me, path }: PageProps) {
  const { data: portfolio, error, reload } = useLoaded(api.portfolio.get);
  const id = path[0] ?? portfolio?.plans[0]?.id ?? null;
  if (!portfolio) {
    return (
      <>
        <PageHeader title="Portfolio" line={LINE} />
        {error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : (
          <>
            <Loading>Loading your systems…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }
  const given = { api: api.portfolio, me, portfolio, reload };
  return id ? <WithPlan key={id} id={id} {...given} /> : <OnePlan plan={null} {...given} />;
}

interface Given {
  api: PortfolioApi;
  me: PageProps["me"];
  portfolio: Portfolio;
  /** Reads the list of systems and plans again. */
  reload: () => Promise<void>;
}

function WithPlan({ id, ...given }: Given & { id: string }) {
  const { api, reload } = given;
  const load = useCallback(() => api.plan(id), [api, id]);
  const { data: plan, error, reload: again, set } = useLoaded(load);
  const look = useCallback(async () => {
    await Promise.all([again(), reload()]);
  }, [again, reload]);
  usePoll(look, isMoving(plan?.status));
  if (!plan) {
    return (
      <>
        <PageHeader title="Portfolio" line={LINE} />
        {error ? (
          <EmptyState
            title="We can't open that plan."
            action={<a href={href("portfolio")}>See the newest one</a>}
          >
            {error}
          </EmptyState>
        ) : (
          <>
            <Loading>Opening the plan…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }
  return <OnePlan {...given} plan={plan} onPlan={set} reload={look} />;
}

function OnePlan({
  api,
  me,
  portfolio,
  reload,
  plan,
  onPlan,
}: Given & { plan: PortfolioPlan | null; onPlan?: (plan: PortfolioPlan) => void }) {
  const [picked, setPicked] = useState<Tab | null>(null);
  const [step, setStep] = useState<PlanStep | null>(null);
  const [system, setSystem] = useState<PortfolioSystem | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const { plans } = portfolio;
  const draft = plan?.draft ?? null;
  const newest = !plan || plans[0]?.id === plan.id;
  // An older plan keeps the list it was made from.
  const systems = newest ? portfolio.systems : plan.systems;
  const names = new Map(
    [...systems, ...(plan?.systems ?? [])].map((each) => [each.code, each.name]),
  );
  const rules = (newest ? null : plan.rules) ?? portfolio.rules;
  const running = systems.filter((each) => each.lifecycle !== "retired");
  const tabs: { id: Tab; label: string; count?: number }[] = [
    ...(draft ? [{ id: "plan" as const, label: "The plan" }] : []),
    ...(plan && !draft ? [{ id: "planners" as const, label: "The planners" }] : []),
    { id: "systems", label: "Systems", count: systems.length },
    ...(draft
      ? [
          { id: "findings" as const, label: "Findings", count: draft.findings.length },
          { id: "planners" as const, label: "The planners" },
        ]
      : []),
    ...(plans.length > 1 ? [{ id: "history" as const, label: "Earlier plans" }] : []),
  ];
  const tab = tabs.find((each) => each.id === picked)?.id ?? tabs[0]?.id ?? "systems";
  const can = (action: string) => me.can.includes(action);

  return (
    <>
      <div className="design-grid">
        <div className="design-main">
          <PageHeader
            title="Portfolio"
            line={LINE}
            actions={
              plan && (
                <span className="design-now">
                  <Badge tone={STATUS[plan.status].tone}>{STATUS[plan.status].says}</Badge>
                </span>
              )
            }
          />
          <dl className="design-facts plan-facts">
            {plan && (
              <div>
                <dt>Plan</dt>
                <dd>{plan.id}</dd>
              </div>
            )}
            <div>
              <dt>Systems running</dt>
              <dd>{running.length}</dd>
            </div>
            {draft && (
              <>
                <div>
                  <dt>Cost a year</dt>
                  <dd>{totalSays(draft.costs.now)}</dd>
                </div>
                <div>
                  <dt>After the plan</dt>
                  <dd>{totalSays(draft.costs.after)}</dd>
                </div>
              </>
            )}
            {rules && (
              <div>
                <dt>List from</dt>
                <dd>
                  {rules.source}
                  {rules.version !== null && `, version ${String(rules.version)}`}
                </dd>
              </div>
            )}
          </dl>
          {!newest && (
            <Notice tone="info">
              This is {plan.id}, kept as it was. <a href={href("portfolio")}>See the newest plan</a>
              .
            </Notice>
          )}
          <div className="design-evidence plan-evidence">
            <Tabs label="The portfolio" tabs={tabs} current={tab} onChange={setPicked} />
            <TabPanel id={tab}>
              {tab === "plan" && draft && <ThePlan draft={draft} onStep={setStep} />}
              {tab === "systems" && (
                <Systems
                  systems={systems}
                  problems={newest ? portfolio.problems : []}
                  draft={draft}
                  onOpen={setSystem}
                />
              )}
              {tab === "findings" && draft && (
                <PlanFindings findings={draft.findings} names={names} rules={can("rules.read")} />
              )}
              {tab === "planners" && plan && <Planners plan={plan} />}
              {tab === "history" && plan && <Plans plans={plans} open={plan.id} />}
            </TabPanel>
          </div>
        </div>
        <PlanDecision
          plan={plan}
          newest={newest}
          may={{ plan: can("portfolio.plan"), decide: can("portfolio.decide") }}
          name={me.name}
          ready={running.length > 0}
          notNow={portfolio.notNow}
          onAsk={async () => {
            await api.ask();
            go("portfolio");
            await reload();
          }}
          onCarryOn={async () => {
            if (plan) await api.carryOn(plan.id);
            await reload();
            setSaid("The plan carries on");
          }}
          onDecide={async (decision) => {
            if (!plan) return;
            onPlan?.(await api.decide(plan.id, decision));
            setSaid(decision.result === "sign" ? `Signed ${plan.id}` : `Sent ${plan.id} back`);
            await reload();
            // The form has gone, so focus goes to what was decided.
            document.getElementById("verdict")?.focus();
          }}
        />
      </div>
      {step && draft && (
        <StepPanel
          step={step}
          draft={draft}
          names={names}
          onClose={() => {
            setStep(null);
          }}
        />
      )}
      {system && (
        <SystemPanel
          system={system}
          draft={draft}
          names={names}
          onClose={() => {
            setSystem(null);
          }}
        />
      )}
      <Toast
        message={said}
        onClose={() => {
          setSaid(null);
        }}
      />
    </>
  );
}
