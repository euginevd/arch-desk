import { Badge, Button, ButtonLink, Meter, Panel, type Tone } from "@arch-desk/ui";
import { ArrowRight, CircleCheck, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Alert, Home } from "../../api";
import { type Work, WorkRows } from "../../components/WorkRows";
import { href } from "../../route";
import { ago, day, when } from "../../when";
import { AlertDialog } from "./AlertDialog";
import { usd } from "../settings/money";
import "./overview.css";

type Facts = NonNullable<Home["administrator"]>;

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

/** "Under an hour", "14 hours" or "4 days". */
function long(hours: number): string {
  if (hours < 1) return "Under an hour";
  return hours < 48 ? count(Math.round(hours), "hour") : count(Math.round(hours / 24), "day");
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
    ...{
      key: `${id} ${title}`,
      href: section === "rules" ? href("connections") : href("settings", section),
      id,
      title,
      sub,
      why,
      by,
    },
    badge: { tone: "warn", says },
  });
  const inModel = "Settings, AI model";
  const inRules = "Standards, Connection";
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
              ? "One model isn't checked yet"
              : `${String(untested.length)} models aren't checked yet`,
            untested.length === 1
              ? "Nobody can switch to it until it is"
              : "Nobody can switch to one until it is",
            "Run the accuracy checks",
            inModel,
            "Check",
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
        ? `Running, ${model.practice ? "on built-in checks" : "with a model"}${up}`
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
      detail: `${model.practice ? "No AI model is connected. Set to " : ""}${model.names.join(", ")}`,
      ...(model.practice
        ? { tone: "neutral", says: "Not connected" }
        : model.tested
          ? { tone: "good", says: "Accuracy checked" }
          : { tone: "warn", says: "Not checked" }),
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
        : "No daily backup has been checked yet",
      ...(backups.late
        ? { tone: "warn", says: backups.checkedAt ? "Late" : "None yet" }
        : { tone: "good", says: "Working" }),
    },
  ];
}

/** The one thing to do next, in the words of the row it came from. */
function Standing({ next, facts }: { next: Work | undefined; facts: Facts }) {
  // Models nobody uses yet can wait. Anything else stops work, or someone should know about it.
  const fine = !next || next.id === "AI model";
  const { accuracy, inUse } = facts;
  const passes =
    accuracy.scored < accuracy.agents
      ? "Not every AI reviewer has an evaluation score yet."
      : accuracy.above === accuracy.agents
        ? "Every AI reviewer meets its quality threshold."
        : `${String(accuracy.above)} of ${String(accuracy.agents)} AI reviewers meet their quality threshold.`;
  const Icon = fine ? CircleCheck : TriangleAlert;
  return (
    <section className={fine ? "ov-standing fine" : "ov-standing"} aria-label="How things stand">
      <Icon size={30} strokeWidth={1.5} aria-hidden="true" />
      <div>
        <h2>{fine ? "Everything is running." : `${next.title}.`}</h2>
        <p>
          {fine
            ? `${passes}${inUse ? ` Reviews use rules version ${String(inUse.number)}.` : ""}`
            : `${next.sub}. Next: ${lower(next.why)}.`}
        </p>
      </div>
      {next &&
        (next.href ? (
          <ButtonLink variant={fine ? "secondary" : "primary"} href={next.href}>
            {next.badge.says === "Check"
              ? "Check a model"
              : next.href.startsWith("#/connections")
                ? "Open Connections"
                : "Open AI model"}
            <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
          </ButtonLink>
        ) : (
          <Button onClick={next.onOpen}>
            Take a look
            <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
          </Button>
        ))}
    </section>
  );
}
const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

interface Measure {
  label: string;
  n: string;
  says: string;
  to?: string;
  hot?: boolean;
  meter?: { value: number; max: number };
}

/** Six figures from arch-desk's own records. One with too little to go on says what it needs. */
function measuresOf({ speed, uptime, people, signIn, budget, queue, alerts }: Facts): Measure[] {
  const { signed, needs, days } = speed;
  const cap = budget.monthlyUsd;
  return [
    signed.averageHours === null
      ? {
          label: "Submitted to signed",
          n: "Not yet",
          says: `${String(signed.count)} of the ${String(needs)} it needs`,
        }
      : {
          label: "Submitted to signed",
          n: long(signed.averageHours),
          says: `on average, ${String(days)} days`,
        },
    {
      label: "In the queue",
      n: String(queue.waiting),
      says: queue.running ? `${String(queue.running)} running now` : "nothing running",
      hot: alerts.some((alert) => alert.kind === "queue"),
    },
    {
      label: "Spend this month",
      n: usd(budget.spentUsd),
      says: cap === null ? "no monthly limit" : `of ${usd(cap)}`,
      to: href("agents", "cost"),
      hot: budget.state === "near" || budget.state === "reached",
      ...(cap === null ? {} : { meter: { value: budget.spentUsd, max: cap } }),
    },
    {
      label: "Failed sign-ins",
      n: String(signIn.failedToday),
      says: "in the last day",
      to: href("security"),
      hot: alerts.some((alert) => alert.kind === "sign-ins"),
    },
    uptime.percent === null
      ? { label: "Time up", n: "Not yet", says: "needs a day of running" }
      : {
          label: "Time up",
          n: `${String(uptime.percent)}%`,
          says:
            uptime.since && Date.now() - Date.parse(uptime.since) > (uptime.days - 1) * 86_400_000
              ? `in the last ${String(uptime.days)} days`
              : `since ${day(uptime.since ?? "")}`,
        },
    {
      label: "People",
      n: String(people),
      says: "with access",
      to: href("settings", "people"),
    },
  ];
}

function Measures({ facts }: { facts: Facts }) {
  return (
    <ul className="ov-measures" aria-label="How arch-desk is running">
      {measuresOf(facts).map(({ label, n, says, to, hot, meter }) => {
        const inside = (
          <>
            <span>{label}</span>
            <b>{n}</b>
            {meter && <Meter label={`${label}, of the limit`} {...meter} />}
            <small>{says}</small>
          </>
        );
        return (
          <li key={label} className={hot ? "hot" : undefined}>
            {to ? <a href={to}>{inside}</a> : <div>{inside}</div>}
          </li>
        );
      })}
    </ul>
  );
}

interface RunningProps {
  facts: Facts;
  /** Marks an alert as handled, and brings the page up to date. */
  onHandled: (id: string) => Promise<unknown>;
  /** The team at work, between how things stand and the figures. */
  children?: ReactNode;
}

/** How arch-desk is running, from its own records. It shows no designs. */
export function Running({ facts, onHandled, children }: RunningProps) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const look = needsALook(facts, setAlert);
  const checks = healthOf(facts);
  const well = checks.filter((each) => each.tone === "good").length;
  return (
    <>
      <Standing next={look[0]} facts={facts} />
      {look.length > 1 && (
        <details className="ov-more">
          <summary>{count(look.length - 1, "more thing")} to look at</summary>
          <WorkRows label="Needs a look" rows={look.slice(1)} />
        </details>
      )}
      <div className="ov-team">
        {children}
        <Panel
          title="Health"
          className="ov-health"
          note={`${String(well)} of ${String(checks.length)} working`}
        >
          <ul aria-label="Health">
            {checks.map(({ name, detail, tone, says }) => (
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
      </div>
      <Measures facts={facts} />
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
