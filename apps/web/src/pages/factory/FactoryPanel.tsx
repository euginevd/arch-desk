import { Badge, Button, ErrorNotice, Loading, Panel } from "@arch-desk/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { evidenceUrl, type FactoryApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import { Progress } from "./Progress";
import { nowOf, STATUS } from "./words";

/** Software Factory on a request: its delivery lead starts a build here, and everyone can watch it. */
export function FactoryPanel({
  api,
  request,
  onReleased,
}: {
  api: FactoryApi;
  request: string;
  /** Its tests are on the request now, so the rest of the page is out of date. */
  onReleased: () => void;
}) {
  const load = useCallback(() => api.forRequest(request), [api, request]);
  const { data, error, set, reload } = useLoaded(load);
  const change = useChange();
  const [stopping, setStopping] = useState(false);
  const build = data?.build;
  usePoll(
    reload,
    build?.status === "working" ||
      build?.status === "look" ||
      build?.status === "approval" ||
      build?.status === "held",
  );
  const was = useRef(build?.status);
  useEffect(() => {
    if (was.current && was.current !== "released" && build?.status === "released") onReleased();
    was.current = build?.status;
  }, [build?.status, onReleased]);
  const act = (work: () => Promise<unknown>) =>
    change.run(async () => {
      await work();
      await reload();
      setStopping(false);
    });
  const starts = data && data.whyNot === null;
  return (
    <Panel
      title="Software Factory"
      note={build && <Badge tone={STATUS[build.status].tone}>{STATUS[build.status].says}</Badge>}
      as="article"
      className="factory"
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the build…</Loading>}
      {build ? (
        <p role="status">{nowOf(build)}</p>
      ) : (
        data && (
          <p>
            AI agents write this as a small web app, from the signed design and its must-haves.
            Every change goes through the security gate, and a security reviewer approves the
            release.
          </p>
        )
      )}
      {data && !build && !starts && <p className="muted small">{data.whyNot}</p>}
      {build && <Progress build={build} />}
      <div className="factory-actions">
        {starts && (
          <Button
            variant="primary"
            disabled={change.busy}
            onClick={() => {
              void change.run(async () => {
                set(await api.start(request));
              });
            }}
          >
            {build ? "Build it again" : "Build"}
          </Button>
        )}
        {build?.can.again && (
          <Button
            variant="primary"
            disabled={change.busy}
            onClick={() => void act(() => api.again(build.id))}
          >
            Try again
          </Button>
        )}
        {build?.can.stop &&
          (stopping ? (
            <>
              <span>Stop it for good? Nothing from it will be released.</span>
              <Button
                variant="primary"
                disabled={change.busy}
                onClick={() => void act(() => api.stop(build.id))}
              >
                Stop the build
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setStopping(false);
                }}
              >
                Keep building
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                setStopping(true);
              }}
            >
              Stop
            </Button>
          ))}
        {build && (build.status === "approval" || build.status === "released") && (
          <>
            <a href={evidenceUrl(build.id)}>Evidence pack</a>
            <a href={evidenceUrl(build.id, "sbom")}>Software bill of materials</a>
          </>
        )}
      </div>
    </Panel>
  );
}
