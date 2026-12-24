import { Panel } from "@arch-desk/ui";
import { useState } from "react";
import type { Alert } from "../../api";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { ago } from "../../when";
import { AlertDialog } from "./AlertDialog";
import { Health } from "./Health";
import { NeedsYou, platformNeeds, workNeeds } from "./Needs";
import { type Facts, Figures, healthOf, type Measure, measuresOf, Standing, toDo } from "./Running";
import { SystemIcon } from "./TeamAtWork";
import "./overview.css";

/** What changed on the platform lately, and who did it. */
export function PlatformChanges({ facts: { platform } }: { facts: Facts }) {
  return (
    <Panel title="Recent platform changes">
      {platform.length ? (
        <ul className="ov-feed" aria-label="Recent platform changes">
          {platform.map(({ id, by, what, at }) => (
            <li key={id}>
              {by ? <PersonIcon /> : <SystemIcon />}
              <span>
                <b>{by ?? "arch-desk"}</b>
                <small>{what}</small>
              </span>
              <time dateTime={at}>{ago(at)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          Nothing yet. Changes to people, settings, connections and rules show here.
        </p>
      )}
    </Panel>
  );
}

interface PlatformAdminProps {
  facts: Facts;
  reach: (to: string) => string | undefined;
  onHandled: (id: string) => Promise<unknown>;
}

/** An admin's Overview: is anything broken, what to do about it, and what changed on the platform. */
export function PlatformAdmin({ facts, reach, onHandled }: PlatformAdminProps) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const next = toDo(facts, setAlert).find((each) => each.blocks);
  const checks = healthOf(facts).map(({ to, ...each }) => ({ ...each, to: to && reach(to) }));
  const needs = [...workNeeds(facts, reach, setAlert), ...platformNeeds(facts, reach)];
  const all = measuresOf(facts).map(({ to, ...each }) => ({ ...each, to: to && reach(to) }));
  const pick = (label: string) => all.filter((each) => each.label === label);
  const { away } = facts;
  const idle: Measure = {
    label: "Not active lately",
    n: String(away.count),
    says: `For ${String(away.days)} days or more`,
    to: reach(href("settings", "people")),
    hot: away.count > 0,
  };
  return (
    <>
      <Standing
        next={next && { ...next, href: next.href && reach(next.href) }}
        facts={facts}
        checks={checks}
        reach={reach}
      />
      <Figures
        label="How arch-desk is running"
        of={[...pick("Users with access"), idle, ...pick("Failed sign-ins"), ...pick("Uptime")]}
      />
      <div className="ov-team ov-platform">
        <NeedsYou needs={needs} />
        <Health checks={checks} />
        <PlatformChanges facts={facts} />
      </div>
      {alert && (
        <AlertDialog
          alert={alert}
          reach={reach}
          onHandled={() => onHandled(alert.id)}
          onClose={() => {
            setAlert(null);
          }}
        />
      )}
    </>
  );
}
