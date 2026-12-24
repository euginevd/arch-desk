import { Button, ButtonLink, ErrorNotice, Loading, Panel } from "@arch-desk/ui";
import { ArrowRight, Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Api, Home, Me } from "../../api";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { ChangesDrawer } from "../rules/ChangesDrawer";
import { connectAndLoad } from "../rules/connect";
import { ConnectForm } from "../rules/ConnectForm";
import { count } from "../rules/words";
import "../rules/rules.css";
import "../rules/connection.css";
import "./SetUp.css";

type Facts = NonNullable<Home["administrator"]>;

/** Whether anything has come in to review yet. Until then the first day isn't over. */
export const hasStarted = ({ model, week }: Facts) => Boolean(model.ran) || week.sentIn > 0;

interface StepProps {
  n: number;
  is: "done" | "now" | "later";
  title: string;
  says: ReactNode;
  children?: ReactNode;
}
const Step = ({ n, is, title, says, children }: StepProps) => (
  <li className={is} aria-current={is === "now" ? "step" : undefined}>
    <span className="set-up-mark" aria-hidden="true">
      {is === "done" ? <Check size={15} strokeWidth={2.5} /> : n}
    </span>
    <div>
      <h3>
        {title}
        {is === "done" && <span className="visually-hidden">, done</span>}
      </h3>
      <p>{says}</p>
      {children && <div className="set-up-do">{children}</div>}
    </div>
  </li>
);

interface SetUpProps {
  api: Api;
  me: Me;
  facts: Facts;
  /** Something changed, so what's around this is out of date. */
  onChanged: () => Promise<unknown>;
}

/** What an administrator does on the first day, in order, without leaving the page. */
export function SetUp({ api, me, facts, onChanged }: SetUpProps) {
  const { data, error, reload } = useLoaded(api.rules.setUp);
  const [checking, setChecking] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const load = useChange();
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the setup steps…</Loading>;

  const { connection, versions, inUse, installUrl, suggested } = data;
  const newest = versions[0];
  const refresh = () => Promise.all([reload(), onChanged()]);
  const { engine, model } = facts;
  const answers = !engine.running
    ? "The review engine isn't running. Start it on the server."
    : model.practice
      ? "Built-in checks answer for now. They cost nothing, and look for a few known problems."
      : engine.hasModel
        ? `${model.names.join(", ")} answers.`
        : "No model is connected. Add its key on the server.";

  return (
    <Panel title="Set up arch-desk" className="set-up">
      {!inUse && (
        <p className="muted">
          The Requester and Architect portals open once your standards are published.
        </p>
      )}
      <ol>
        <Step
          n={1}
          is={connection ? "done" : "now"}
          title="Connect your standards"
          says={
            connection
              ? `${connection.repo}, branch ${connection.branch}`
              : "The GitHub repo with your standards, principles and patterns. arch-desk only reads it."
          }
        >
          {!connection && (
            <ConnectForm
              now={null}
              suggested={suggested}
              installUrl={installUrl}
              onConnect={async (repo, branch) => {
                const { loaded, problem } = await connectAndLoad(api.rules, repo, branch);
                setTrouble(problem);
                await refresh();
                // Checking them is the next step, so it opens by itself.
                setChecking(loaded !== null);
              }}
              onCancel={null}
            />
          )}
        </Step>
        <Step
          n={2}
          is={inUse ? "done" : connection ? "now" : "later"}
          title="Check and publish them"
          says={
            inUse
              ? `Version ${String(inUse)} is in use.`
              : newest?.status === "broken"
                ? `${count(newest.problems.length, "problem")} to fix in Git first.`
                : newest
                  ? `${count(newest.ruleCount, "rule")} loaded. Reviews can start once you publish them.`
                  : "Reviews check every design against the version you publish."
          }
        >
          {connection && !inUse && (
            <>
              {(trouble ?? load.error) && <ErrorNotice>{load.error ?? trouble}</ErrorNotice>}
              {newest?.status === "broken" && (
                <ButtonLink small href={href("connections")}>
                  See the problems
                </ButtonLink>
              )}
              {newest?.status === "draft" ? (
                <Button
                  small
                  onClick={() => {
                    setChecking(true);
                  }}
                >
                  Check and publish
                </Button>
              ) : (
                <Button
                  small
                  variant="secondary"
                  disabled={load.busy}
                  onClick={() =>
                    void load.run(async () => {
                      setTrouble(null);
                      await api.rules.sync();
                      await refresh();
                    })
                  }
                >
                  {load.busy ? "Reading the rules…" : "Read the repo again"}
                </Button>
              )}
            </>
          )}
        </Step>
        <Step
          n={3}
          is={inUse ? "now" : "later"}
          title="Send in the first design"
          says={
            inUse
              ? "arch-desk is ready. A project team sends a design in from the Requester portal."
              : "A project team does this from the Requester portal, once the standards are published."
          }
        >
          {inUse && me.demo && (
            <ButtonLink small href={href("requester")}>
              Open the Requester portal
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </ButtonLink>
          )}
        </Step>
      </ol>
      <ul className="set-up-also" aria-label="Also here, when you want them">
        <li>
          <b>AI model.</b> {answers} <a href={href("settings", "model")}>Open AI model</a>
        </li>
        <li>
          <b>People.</b>{" "}
          {facts.people === 1 ? "1 person has" : `${String(facts.people)} people have`} access.{" "}
          <a href={href("settings", "people")}>Open People and roles</a>
        </li>
      </ul>
      {checking && newest?.status === "draft" && (
        <ChangesDrawer
          api={api.rules}
          version={newest.number}
          canPublish={me.can.includes("rules.publish")}
          onClose={() => {
            setChecking(false);
          }}
          onPublished={async () => {
            setChecking(false);
            await refresh();
          }}
        />
      )}
    </Panel>
  );
}
