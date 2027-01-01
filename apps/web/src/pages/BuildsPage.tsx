import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  Loading,
  Notice,
  PageHeader,
  Panel,
  Textarea,
} from "@arch-desk/ui";
import { ArrowLeft } from "lucide-react";
import { useCallback, useState } from "react";
import { evidenceUrl, type FactoryApi, type FactoryBuild } from "../api";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { when } from "../when";
import { Progress } from "./factory/Progress";
import { nowOf, STATUS } from "./factory/words";
import "./DecisionsPage.css";
import "./factory/factory.css";

/** What the agents are building, and what's waiting for a security reviewer. #/builds */
export function BuildsPage({ api, path: [id] }: PageProps) {
  return id ? <OneBuild key={id} api={api.factory} id={id} /> : <AllBuilds api={api.factory} />;
}

function AllBuilds({ api }: { api: FactoryApi }) {
  const { data, error, set, reload } = useLoaded(api.list);
  const change = useChange();
  const [why, setWhy] = useState<string | null>(null);
  usePoll(reload, true);
  return (
    <>
      <PageHeader
        title="Builds"
        line="What Software Factory is building, and what's waiting for a security reviewer."
        actions={
          data &&
          !data.hold &&
          why === null && (
            <Button
              variant="secondary"
              onClick={() => {
                setWhy("");
              }}
            >
              Stop everything
            </Button>
          )
        }
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the builds…</Loading>}
      {why !== null && (
        <Panel title="Stop every build">
          <form
            className="factory-form"
            onSubmit={(event) => {
              event.preventDefault();
              void change.run(async () => {
                set(await api.stopAll(why));
                setWhy(null);
              });
            }}
          >
            <p>Every agent stops now, and nothing is released until a security reviewer says so.</p>
            <Field label="Why">
              <Textarea
                rows={2}
                maxLength={500}
                required
                value={why}
                onChange={(event) => {
                  setWhy(event.target.value);
                }}
              />
            </Field>
            <div className="factory-actions">
              <Button type="submit" variant="primary" disabled={change.busy || !why.trim()}>
                Stop everything
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setWhy(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}
      {data?.hold && (
        <Notice tone="warn">
          <p>
            <b>Every build is stopped, and every release is held.</b> {data.hold.by} stopped them{" "}
            {when(data.hold.at)}: {data.hold.why}
          </p>
          {data.lifts && (
            <Button
              small
              disabled={change.busy}
              onClick={() => {
                void change.run(async () => {
                  set(await api.lift());
                });
              }}
            >
              Let them go on
            </Button>
          )}
        </Notice>
      )}
      {data && !data.builds.length && (
        <EmptyState title="No builds yet.">
          A delivery lead starts one from a signed design, on its request.
        </EmptyState>
      )}
      {data && data.builds.length > 0 && (
        <div className="table-card">
          <table className="rows-table" aria-label="Builds">
            <thead>
              <tr>
                <th scope="col">Build</th>
                <th scope="col">Started by</th>
                <th scope="col">Started</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.builds.map((each) => (
                <tr key={each.id}>
                  <th scope="row">
                    <a className="row-link" href={href("builds", each.id)}>
                      {each.design}
                    </a>
                    <small>
                      {each.id} · {each.request}
                    </small>
                  </th>
                  <td data-label="Started by">{each.startedBy}</td>
                  <td data-label="Started">{when(each.startedAt)}</td>
                  <td>
                    <Badge tone={STATUS[each.status].tone}>
                      {each.mine ? "Waiting for you" : STATUS[each.status].says}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function OneBuild({ api, id }: { api: FactoryApi; id: string }) {
  const load = useCallback(() => api.open(id), [api, id]);
  const { data: build, error, set, reload } = useLoaded(load);
  usePoll(reload, build?.status === "working");
  return (
    <>
      <PageHeader
        eyebrow={
          <a href={href("builds")}>
            <ArrowLeft size={14} aria-hidden /> Builds
          </a>
        }
        title={build?.design.name ?? "Build"}
        line={
          build &&
          `${build.id} · ${build.startedBy} started it · ${when(build.startedAt)} · Decision ${build.design.decision}`
        }
        actions={
          build && <Badge tone={STATUS[build.status].tone}>{STATUS[build.status].says}</Badge>
        }
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!build && !error && <Loading>Loading the build…</Loading>}
      {build && (
        <div className="factory-page">
          <Panel title="Issues and gates" className="factory">
            <Progress build={build} />
          </Panel>
          <div className="factory-side">
            <Panel title={build.can.approve ? "Yours to decide" : "Where it's up to"}>
              <p role="status">{nowOf(build)}</p>
              {build.can.approve && <Decide api={api} build={build} onChange={set} />}
              {(build.status === "approval" || build.status === "released") && (
                <div className="factory-actions">
                  <a href={evidenceUrl(build.id)}>Evidence pack</a>
                  <a href={evidenceUrl(build.id, "sbom")}>Software bill of materials</a>
                </div>
              )}
            </Panel>
            <Panel title="What it must do">
              <ol className="factory-musts">
                {build.musts.map((each) => (
                  <li key={each.n}>
                    <span>{each.text}</span>{" "}
                    {each.shown ? (
                      <Badge tone="good">Test passed</Badge>
                    ) : (
                      <Badge>Not shown yet</Badge>
                    )}
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

/** Approves the exact commit on the page, or sends it back with what to fix. */
function Decide({
  api,
  build,
  onChange,
}: {
  api: FactoryApi;
  build: FactoryBuild;
  onChange: (build: FactoryBuild) => void;
}) {
  const change = useChange();
  const [said, setSaid] = useState<string | null>(null);
  const release = build.status === "approval";
  const looked = build.issues.find(({ status }) => status === "look");
  const commit = release ? build.release.commit : looked?.tries.at(-1)?.commit;
  if (!commit) return null;
  const { missing } = build.release;
  const act = (work: () => Promise<FactoryBuild>) => {
    void change.run(async () => {
      onChange(await work());
      setSaid(null);
    });
  };
  return (
    <>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {release && missing.length > 0 && <Notice tone="warn">{missing.join(" ")}</Notice>}
      <p className="muted small">At commit {commit.slice(0, 12)}.</p>
      {said === null ? (
        <div className="factory-actions">
          <Button
            variant="primary"
            disabled={change.busy || (release && missing.length > 0)}
            onClick={() => {
              act(() => api.approve(build.id, commit));
            }}
          >
            {release ? "Approve the release" : "Approve this change"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setSaid("");
            }}
          >
            Send back
          </Button>
        </div>
      ) : (
        <form
          className="factory-form"
          onSubmit={(event) => {
            event.preventDefault();
            act(() => api.sendBack(build.id, commit, said));
          }}
        >
          <Field label="What should the agents fix?">
            <Textarea
              rows={4}
              maxLength={2000}
              required
              value={said}
              onChange={(event) => {
                setSaid(event.target.value);
              }}
            />
          </Field>
          <div className="factory-actions">
            <Button type="submit" variant="primary" disabled={change.busy || !said.trim()}>
              Send back
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setSaid(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
