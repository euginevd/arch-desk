import { Panel } from "@arch-desk/ui";
import { PersonIcon } from "../../components/PersonIcon";
import { ago } from "../../when";
import type { Facts } from "./Running";
import { SystemIcon } from "./TeamAtWork";

/** The audit log has the rest. */
const SHOWN = 2;

/** What changed on the platform lately, and who did it. */
export function PlatformChanges({ facts: { platform } }: { facts: Facts }) {
  return (
    <Panel title="Recent platform changes">
      {platform.length ? (
        <ul className="ov-feed" aria-label="Recent platform changes">
          {platform.slice(0, SHOWN).map(({ id, by, what, at }) => (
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
