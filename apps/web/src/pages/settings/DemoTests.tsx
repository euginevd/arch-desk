import { ErrorNotice, Panel, Switch } from "@arch-desk/ui";
import type { Api } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

/** Whether a demo's test runs use the owner's own Claude subscription. Reviews never do. */
export function DemoTests({ api }: { api: Api["settings"] }) {
  const { data, error: loadError, set } = useLoaded(api.demoTests);
  const { busy, error, run } = useChange();
  const problem = error ?? loadError;
  return (
    <Panel
      className="demo-tests"
      title="Use my Claude subscription for test runs"
      actions={
        data && (
          <Switch
            label="Use my Claude subscription for test runs"
            checked={data.onPlan}
            disabled={busy || (!data.ready && !data.onPlan)}
            onClick={() =>
              void run(async () => {
                set(await api.setDemoTests(!data.onPlan));
              })
            }
          />
        )
      }
    >
      <p>
        Evaluations then count towards your Claude plan&apos;s limits, and use no API credit. They
        stop if the plan reaches its limit. Design reviews never use it.
      </p>
      {data && !data.ready && (
        <p className="muted small">
          To turn it on, run <code>claude setup-token</code>, put the result in <code>.env</code> as{" "}
          <code>CLAUDE_CODE_OAUTH_TOKEN</code>, and start arch-desk again.
        </p>
      )}
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
    </Panel>
  );
}
