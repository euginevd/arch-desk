import { Badge, Panel, type Tone } from "@arch-desk/ui";
import { useState } from "react";
import type { Alert, Home } from "../../api";
import { ListHead, type Work, WorkRows } from "../../components/WorkRows";
import { href } from "../../route";
import { ago, day, when } from "../../when";
import { AlertDialog } from "./AlertDialog";
import { type Figure, Figures } from "./Figures";

type Facts = NonNullable<Home["administrator"]>;

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

/** "Under an hour", "14 hours" or "4 days". */
function long(hours: number): string {
  if (hours < 1) return "Under an hour";
  return hours < 48 ? count(Math.round(hours), "hour") : count(Math.round(hours / 24), "day");
}

/** Speed, accuracy, uptime and people. One with too little to go on says what it's waiting for. */
function figuresFor({ speed, accuracy, uptime, people }: Facts): Figure[] {
  const { signed, needs, days } = speed;
  return [
    signed.averageHours === null
      ? {
          n: "Not yet",
          says: `from submitted to signed. It needs ${String(needs)} signed in ${String(days)} days, and has ${String(signed.count)}`,
        }
      : { n: long(signed.averageHours), says: "from submitted to signed, on average" },
    {
      ...(accuracy.scored
        ? {
            n: `${String(accuracy.above)} of ${String(accuracy.agents)}`,
            says: "agents above their accuracy target",
          }
        : {
            n: "Not yet",
            says: "agents above their accuracy target. None is scored on this model",
          }),
      to: href("agents"),
      hot: accuracy.above < accuracy.agents,
    },
    uptime.percent === null
      ? { n: "Not yet", says: "time up. It needs a day of running to measure" }
      : {
          n: `${String(uptime.percent)}%`,
          says:
            uptime.since && Date.now() - Date.parse(uptime.since) > (uptime.days - 1) * 86_400_000
              ? `up in the last ${String(uptime.days)} days`
              : `up since ${day(uptime.since ?? "")}`,
        },
    {
      n: people,
      says: people === 1 ? "person with access" : "people with access",
      to: href("settings", "people"),
    },
  ];
}

const LABEL: Record<Alert["kind"], string> = {
  queue: "Queue",
  review: "Review",
  findings: "Findings",
  "sign-ins": "Sign-ins",
  budget: "Budget",
};

/** What stops reviews first, then the alerts, then what can wait. */
function needsALook(
  { engine, rules, inUse, alerts, model }: Facts,
  open: (alert: Alert) => void,
): Work[] {
  const row = (
    id: string,
    section: string,
    title: string,
    sub: string,
    why: string,
    by: string,
    says: string,
  ): Work => ({
    ...{ key: `${id} ${title}`, href: href("settings", section), id, title, sub, why, by },
    badge: { tone: "warn", says },
  });
  const inModel = "Settings, AI model";
  const inRules = "Settings, Rules connection";
  const { untested } = model;
  return [
    ...(rules
      ? []
      : [
          row(
            "Rules",
            "rules",
            "No rules repo is connected",
            "Reviews check designs against its rules",
            "Connect the repo",
            inRules,
            "Connect",
          ),
        ]),
    ...(rules && !inUse
      ? [
          row(
            "Rules",
            "rules",
            "No rules are published yet",
            "No review can start without them",
            "Sync, then a rules owner publishes",
            inRules,
            "Publish",
          ),
        ]
      : []),
    ...(engine.hasModel
      ? []
      : [
          row(
            "Engine",
            "model",
            engine.running
              ? "The review engine has no model key"
              : "The review engine isn't running",
            "New reviews wait until it's fixed",
            engine.running ? "Add the key on the server" : "Start it on the server",
            "On the server",
            "Fix",
          ),
        ]),
    ...alerts.map((alert): Work => ({
      key: alert.id,
      onOpen: () => {
        open(alert);
      },
      id: LABEL[alert.kind],
      title: alert.title,
      sub: alert.detail,
      why: alert.todo,
      by: ago(alert.openedAt),
      badge: { tone: "warn", says: "Look" },
    })),
    ...(untested.length
      ? [
          row(
            "AI model",
            "model",
            untested.length === 1
              ? "One model isn't tested yet"
              : `${String(untested.length)} models aren't tested yet`,
            untested.length === 1
              ? "Nobody can switch to it until it is"
              : "Nobody can switch to one until it is",
            "Run the accuracy tests",
            inModel,
            "Test",
          ),
        ]
      : []),
  ];
}

interface Check {
  name: string;
  detail: string;
  tone: Tone;
  says: string;
}

/** Each part of the app, from what it last said about itself. */
function healthOf({ engine, model, rules, inUse, speed, signIn, backups, alerts }: Facts): Check[] {
  const { drafts, needs } = speed;
  const up = engine.uptime.percent === null ? "" : `. Up ${String(engine.uptime.percent)}%`;
  return [
    {
      name: "Review engine",
      detail: engine.hasModel
        ? `Running, with a model${up}`
        : engine.running
          ? "Running, with no model key"
          : "It hasn't checked in",
      ...(engine.hasModel
        ? { tone: "good", says: "Working" }
        : { tone: "warn", says: engine.running ? "No key" : "Not running" }),
    },
    {
      name: "Drafts",
      ...(drafts.averageMinutes === null
        ? {
            detail: `Not enough yet: ${count(drafts.count, "draft")}, and it needs ${String(needs)}`,
            tone: "neutral",
            says: "Not yet",
          }
        : {
            detail: `Ready in ${count(Math.max(1, Math.round(drafts.averageMinutes)), "minute")} on average. ${String(drafts.inTime)} of ${String(drafts.count)} within ${String(drafts.target)}`,
            ...(drafts.averageMinutes <= drafts.target
              ? { tone: "good" as const, says: "On time" }
              : { tone: "warn" as const, says: "Slow" }),
          }),
    },
    {
      name: "AI model",
      detail: model.names.join(", "),
      ...(model.tested
        ? { tone: "good", says: "Accuracy tested" }
        : { tone: "warn", says: "Not tested" }),
    },
    {
      name: "Rules connection",
      detail: rules
        ? [
            rules.lastSyncedAt ? `Last synced ${when(rules.lastSyncedAt)}` : "Not synced yet",
            inUse ? `Version ${String(inUse.number)} in use` : "None published",
          ].join(". ")
        : "No repo yet",
      ...(rules ? { tone: "good", says: "Connected" } : { tone: "warn", says: "Not connected" }),
    },
    {
      name: "Sign-in",
      detail: signIn.failedToday
        ? `${String(signIn.failedToday)} failed in the last day`
        : "None failed in the last day",
      ...(alerts.some((alert) => alert.kind === "sign-ins")
        ? { tone: "warn", says: "Look" }
        : { tone: "good", says: "Working" }),
    },
    {
      name: "Backups",
      detail: backups.checkedAt
        ? `Last one restored cleanly ${when(backups.checkedAt)}`
        : "No daily backup has been tested yet",
      ...(backups.late
        ? { tone: "warn", says: backups.checkedAt ? "Late" : "None yet" }
        : { tone: "good", says: "Working" }),
    },
  ];
}

/** How it's going in a few words, for when the part is folded. */
export function runningNow(facts: Facts): string {
  const n = needsALook(facts, () => undefined).length;
  if (!n) return "nothing needs a look";
  return n === 1 ? "1 thing needs a look" : `${String(n)} things need a look`;
}

interface RunningProps {
  facts: Facts;
  /** Marks an alert as handled, and brings Home up to date. */
  onHandled: (id: string) => Promise<unknown>;
}

/** An administrator's Home: how arch-desk is running, from its own records. It shows no designs. */
export function Running({ facts, onHandled }: RunningProps) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const look = needsALook(facts, setAlert);
  const { changes } = facts;
  return (
    <>
      <Figures label="How arch-desk is running" items={figuresFor(facts)} />
      <ListHead title="Needs a look" waiting={look.length} />
      {look.length ? (
        <WorkRows label="Needs a look" rows={look} />
      ) : (
        <p className="home-none">Nothing needs a look.</p>
      )}
      <div className="home-panels">
        <Panel title="Health">
          <ul className="rows" aria-label="Health">
            {healthOf(facts).map(({ name, detail, tone, says }) => (
              <li key={name}>
                <span>
                  {name}
                  <small>{detail}</small>
                </span>
                <Badge tone={tone}>{says}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          title="Latest changes"
          actions={
            <a className="small" href={href("settings", "audit")}>
              Audit log
            </a>
          }
        >
          {changes.length ? (
            <ul className="rows" aria-label="Latest changes">
              {changes.map(({ id, at, by, what }) => (
                <li key={id}>
                  <span>
                    {what}
                    <small>
                      {by ?? "arch-desk"}, {when(at)}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No changes yet.</p>
          )}
        </Panel>
      </div>
      {alert && (
        <AlertDialog
          alert={alert}
          onHandled={() => onHandled(alert.id)}
          onClose={() => {
            setAlert(null);
          }}
        />
      )}
    </>
  );
}
