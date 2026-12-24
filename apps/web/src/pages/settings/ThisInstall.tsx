import { ErrorNotice, Loading, Panel } from "@arch-desk/ui";
import type { HomeApi, Me } from "../../api";
import { useLoaded } from "../../use-loaded";
import { when } from "../../when";

/** What a support call asks first: the version, the last good backup and how it has been running. */
export function ThisInstall({ api, me }: { api: HomeApi; me: Me }) {
  const { data, error } = useLoaded(api.get);
  const facts = data?.administrator;
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!facts) return data ? null : <Loading>Checking this install…</Loading>;
  const { backups, uptime, inUse } = facts;
  const rows = [
    ["Version", me.version ? `arch-desk ${me.version}` : "Not known"],
    [
      "Last good backup",
      backups.checkedAt
        ? `${when(backups.checkedAt)}${backups.late ? ", and the next one is late" : ""}`
        : "None checked yet",
    ],
    ["Uptime", uptime.percent === null ? "Needs a day of running" : `${String(uptime.percent)}%`],
    ["Standards in use", inUse ? `Version ${String(inUse.number)}` : "None published"],
  ] as const;
  return (
    <Panel title="This install">
      <dl className="this-install">
        {rows.map(([name, says]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
