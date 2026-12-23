import {
  Badge,
  Drawer,
  EmptyState,
  ErrorNotice,
  LinkButton,
  Loading,
  StatusBadge,
} from "@arch-desk/ui";
import { useCallback, useState } from "react";
import { type GoLiveReview, type ReviewEvent, stepIn, type TestingApi } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { useLoaded } from "../../use-loaded";
import { Markdown } from "../design/Markdown";
import { agentLabel } from "../design/words";
import { Walk } from "./Walk";
import { OUTCOME } from "./words";

const isLive = ({ status }: GoLiveReview) => status === "queued" || status === "running";

/** Who did what, step by step. The picture plays it through, and follows it live. */
export function AgentsTab({
  api,
  review,
  events,
}: {
  api: TestingApi;
  review: GoLiveReview;
  events: readonly ReviewEvent[];
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const live = isLive(review);
  const done = events.filter((each) => each.kind !== "status");
  const agents = [
    ...new Set(done.flatMap(({ agent }) => (agent ? [`${agent.id}@${agent.version}`] : []))),
  ];
  const last = done.findLast((each) => each.agent)?.agent;
  if (!done.length) {
    return (
      <EmptyState
        title={live ? "The analysts are about to start." : "The analysts haven't started."}
      >
        What each one does shows here, step by step.
      </EmptyState>
    );
  }
  return (
    <>
      <Walk events={done} live={live} />
      <ul className="agents" aria-label="The agents' work">
        {agents.map((ref) => {
          const [id = ""] = ref.split("@");
          const steps = done.flatMap((each) =>
            `${each.agent?.id ?? ""}@${each.agent?.version ?? ""}` === ref
              ? [{ seq: each.seq, step: stepIn(each) }]
              : [],
          );
          const took = steps.flatMap(({ seq, step }) => (step ? [{ seq, step }] : []));
          return (
            <li key={ref} className="agent">
              <AgentIcon agent={id} />
              <div>
                <h3>
                  <LinkButton
                    title={ref}
                    onClick={() => {
                      setOpened(ref);
                    }}
                  >
                    {agentLabel(id)}
                  </LinkButton>
                </h3>
                <details>
                  <summary>{took.length === 1 ? "1 step" : `${String(took.length)} steps`}</summary>
                  <ol className="gl-steps">
                    {took.map(({ seq, step }) => {
                      const known = OUTCOME[step.outcome ?? ""];
                      return (
                        <li key={seq}>
                          <b>{step.title}</b>
                          {known && <StatusBadge status={known.status}>{known.says}</StatusBadge>}
                          <small>{step.result}</small>
                        </li>
                      );
                    })}
                  </ol>
                </details>
              </div>
              {live && last?.id === id ? (
                <Badge tone="info">
                  <span className="dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  Working
                </Badge>
              ) : (
                <StatusBadge status="done" />
              )}
            </li>
          );
        })}
      </ul>
      {opened && (
        <AgentDrawer
          api={api}
          agent={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </>
  );
}

/** One agent as it was when it worked on this, even one that's been replaced since. */
function AgentDrawer({
  api,
  agent: ref,
  onClose,
}: {
  api: TestingApi;
  agent: string;
  onClose: () => void;
}) {
  const load = useCallback(() => api.agent(ref), [api, ref]);
  const { data: agent, error } = useLoaded(load);
  const [id = "", version = ""] = ref.split("@");
  return (
    <Drawer title={agentLabel(id)} mark={<AgentIcon agent={id} />} onClose={onClose}>
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !agent ? (
        <Loading>Opening it…</Loading>
      ) : (
        <div className="finding">
          <div className="chips">
            <Badge>Version {version}</Badge>
            {agent.retired && <Badge tone="warn">Retired</Badge>}
          </div>
          <p>{agent.does}</p>
          <details>
            <summary>Its instructions</summary>
            <Markdown text={agent.persona} />
          </details>
        </div>
      )}
    </Drawer>
  );
}
