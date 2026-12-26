import { Button, Dialog } from "@arch-desk/ui";
import type { Team } from "../../api";
import { readinessOf } from "./readiness";

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
const isAre = (n: number) => (n === 1 ? "is" : "are");

/** What happens to work that's under way, from how each team's own code treats being off. */
const WORK: Record<string, (active: number) => string> = {
  "architecture-team": (n) =>
    n
      ? `${count(n, "review")} ${isAre(n)} waiting or running, and will finish. Nobody can sign ${n === 1 ? "it" : "them"} until this is on again.`
      : "No review is running. Drafts wait, and can't be signed until this is on again.",
  "assurance-team": (n) =>
    n
      ? `${count(n, "go-live review")} ${isAre(n)} waiting or running, so this can't go off yet.`
      : "No go-live review is running.",
  "portfolio-team": (n) =>
    n
      ? `${count(n, "plan")} ${isAre(n)} under way. A waiting one stops, and one that's running finishes.`
      : "No plan is running.",
};

const RECORDS: Record<string, string> = {
  "architecture-team":
    "Designs, findings and signed decisions are kept, and people can still read them.",
};
const KEPT = "Everything is kept. Its pages can't be opened until this is on again.";

/** Asks before a team goes on or off, alone or with its phase, and says what changes. The audit log keeps who did it. */
export function SwitchDialog({
  name,
  on,
  phase,
  id,
  team,
  busy,
  onSwitch,
  onClose,
}: {
  /** What's switched: the team, or its phase. */
  name: string;
  on: boolean;
  /** The whole phase goes, with every feature in it. */
  phase: boolean;
  /** The team's id. */
  id: string;
  team: Team;
  busy: boolean;
  onSwitch: () => void;
  onClose: () => void;
}) {
  const facts = on
    ? [
        ...(phase
          ? [
              {
                label: "Its features",
                says: "All of them go off. Each goes back to its own setting when this is on again.",
              },
            ]
          : []),
        { label: "Work under way", says: WORK[id]?.(team.active) ?? "" },
        {
          label: "New work",
          says: "The server refuses it. It isn't only taken off the menus.",
        },
        {
          label: "Scheduled jobs",
          says: "Alerts, backups and deleting old designs carry on. They aren't part of a team.",
        },
        {
          label: "Permissions",
          says: "Nobody's roles change. What they allow here is refused while this is off.",
        },
        { label: "Records", says: RECORDS[id] ?? KEPT },
      ]
    : [
        {
          label: "What it adds",
          says: "Its pages join the menus, for the roles that can open them.",
        },
        {
          label: "How ready it is",
          says: `${readinessOf(team).says} Switching it on doesn't change that.`,
        },
        { label: "Permissions", says: "Nobody's roles change." },
      ];
  return (
    <Dialog
      title={`${on ? "Disable" : "Enable"} ${name}?`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onSwitch} disabled={busy}>
            {on ? "Disable it" : "Enable it"}
          </Button>
          <Button variant="secondary" onClick={onClose} data-autofocus>
            Cancel
          </Button>
        </>
      }
    >
      <dl className="team-effects">
        {facts.map(({ label, says }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small">This goes in the audit log with your name.</p>
    </Dialog>
  );
}
