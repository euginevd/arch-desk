import { Button, ButtonLink, Meter, type Tone } from "@arch-desk/ui";
import { ArrowRight, CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { Alert, Home } from "../../api";
import type { Work } from "../../components/WorkRows";
import { href } from "../../route";
import { ago, day, whenSaid } from "../../when";
import { usd } from "../settings/money";
import "./overview.css";

export type Facts = NonNullable<Home["administrator"]>;

export const count = (n: number, noun: string, several = `${noun}s`) =>
  `${String(n)} ${n === 1 ? noun : several}`;

const LABEL: Record<Alert["kind"], string> = {
  queue: "Queue",
  review: "Review",
  findings: "Findings",
  "sign-ins": "Sign-ins",
  "backup-admin": "Backup admin",
  budget: "Budget",
};

/** What answers a review when no AI model does. */
export const BUILT_IN = "Built-in rule checks";

/** Something to do. `blocks`: no review can run until it's done. */
export interface ToDo extends Work {
  blocks?: boolean;
}

/** What stops reviews first, then the alerts, then what can wait. */
export function toDo(
  { engine, rules, inUse, alerts, model }: Facts,
  open: (alert: Alert) => void,
): ToDo[] {
  const row = ({ says, ...each }: Omit<ToDo, "key" | "badge"> & { says: string }): ToDo => ({
    ...each,
    key: `${each.id} ${each.title}`,
    badge: { tone: "warn", says },
  });
  const [toModel, toRules] = [href("settings", "model"), href("connections")];
  const { untested } = model;
  const blocked: ToDo[] = [];
  if (!rules) {
    blocked.push(
      row({
        ...{ id: "Standards", href: toRules, by: "Connections", says: "Connect", blocks: true },
        title: "No standards source is connected",
        sub: "Reviews check designs against its rules",
        why: "Connect your standards",
      }),
    );
  } else if (!inUse) {
    blocked.push(
      row({
        ...{ id: "Standards", href: toRules, by: "Connections", says: "Publish", blocks: true },
        title: "No standards are published yet",
        sub: "No review can start without them",
        why: "Sync, then publish a version",
      }),
    );
  }
  if (!engine.running) {
    blocked.push(
      row({
        ...{ id: "Engine", by: "On the server", says: "Not running", blocks: true },
        title: "The review engine isn't running",
        sub: "New reviews wait until it is",
        why: "On the server, start the app container",
      }),
    );
  } else if (!engine.hasModel) {
    blocked.push(
      row({
        ...{ id: "AI model", href: toModel, by: "On the server", says: "Connect", blocks: true },
        title: "The AI model isn't connected",
        sub: "New reviews wait until it is",
        why: "Add its key on the server",
      }),
    );
  }
  return [
    ...blocked,
    ...alerts.map((alert): ToDo => ({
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
          row({
            ...{ id: "AI model", href: toModel, by: "AI model", says: "Not evaluated" },
            title: `${count(untested.length, "model")} not evaluated`,
            sub: `Nobody can switch to ${untested.length === 1 ? "it" : "one"} until it is`,
            why: "Run the evaluation",
          }),
        ]
      : []),
  ];
}

export interface Check {
  name: string;
  detail: string;
  tone: Tone;
  says: string;
  /** Where to look into it. */
  to?: string;
}

/** Each part of the platform, from what it last said about itself. What needs work comes first. */
export function healthOf({
  engine,
  model,
  rules,
  inUse,
  speed,
  signIn,
  backups,
  alerts,
}: Facts): Check[] {
  const { drafts, needs, days } = speed;
  const up = engine.uptime.percent === null ? "" : `. Up ${String(engine.uptime.percent)}%`;
  const names = model.names.join(", ");
  const checks: Check[] = [
    {
      name: "AI model",
      to: href("settings", "model"),
      ...(engine.running && model.practice && model.writingHelp
        ? {
            detail: `${model.writingHelp}, for writing only`,
            // Somebody chose this, and it works, so it's nothing to fix.
            ...{ tone: "neutral", says: "Writing help only" },
          }
        : (model.practice && !model.writingHelp) || (engine.running && !engine.hasModel)
          ? { detail: `Configured for ${names}`, tone: "warn", says: "Not connected" }
          : !engine.running
            ? { detail: `Configured for ${names}`, tone: "neutral", says: "Not known" }
            : {
                detail: `${names}, ${model.tested ? "evaluated" : "not evaluated"}`,
                ...(model.tested
                  ? { tone: "good", says: "Connected" }
                  : { tone: "warn", says: "Not evaluated" }),
              }),
    },
    {
      name: "Review engine",
      ...(engine.running
        ? engine.hasModel
          ? {
              detail: `${model.practice ? "Running built-in rule checks" : "Running model-powered reviews"}${up}`,
              tone: "good",
              says: "Running",
            }
          : { detail: `Running, with no model to use${up}`, tone: "warn", says: "Waiting" }
        : { detail: "It hasn't checked in", tone: "bad", says: "Not running" }),
    },
    {
      name: "Standards source",
      to: href("connections"),
      detail: rules
        ? [
            inUse ? `Version ${String(inUse.number)} in use` : "None published",
            rules.lastSyncedAt ? `synced ${whenSaid(rules.lastSyncedAt)}` : "not synced yet",
          ].join(", ")
        : "Nothing connected yet",
      ...(rules
        ? inUse
          ? rules.syncFailed
            ? { tone: "warn", says: "Last sync failed" }
            : { tone: "good", says: "Connected" }
          : { tone: "warn", says: "Nothing published" }
        : { tone: "warn", says: "Not connected" }),
    },
    {
      name: "Review turnaround",
      ...(drafts.averageMinutes === null
        ? {
            detail: `${count(drafts.count, "review")} in ${String(days)} days, and it needs ${String(needs)}`,
            tone: "neutral",
            says: "Not enough data",
          }
        : {
            detail: `${count(Math.max(1, Math.round(drafts.averageMinutes)), "minute")} on average. ${String(drafts.inTime)} of ${String(drafts.count)} within ${String(drafts.target)}`,
            ...(drafts.averageMinutes <= drafts.target
              ? { tone: "good" as const, says: "On time" }
              : { tone: "warn" as const, says: "Slow" }),
          }),
    },
    {
      name: "Sign-in",
      to: href("security"),
      detail: signIn.failedToday
        ? `${String(signIn.failedToday)} failed in the last 24 hours`
        : "None failed in the last 24 hours",
      ...(alerts.some((alert) => alert.kind === "sign-ins")
        ? { tone: "warn", says: "Check" }
        : { tone: "good", says: "Working" }),
    },
    {
      name: "Backups",
      detail: backups.checkedAt
        ? `Last restored cleanly ${whenSaid(backups.checkedAt)}`
        : "None restored and checked yet",
      ...(backups.late
        ? { tone: "warn", says: backups.checkedAt ? "Late" : "Not verified" }
        : { tone: "good", says: "Verified" }),
    },
  ];
  const first: readonly Tone[] = ["bad", "warn", "neutral", "good"];
  return checks.toSorted((a, b) => first.indexOf(a.tone) - first.indexOf(b.tone));
}

/** Where the platform stands, worked out from the health checks and what's waiting to be done. */
export function Standing({
  next,
  facts,
  checks,
  reach,
}: {
  /** An address when this person can open it. */
  reach: (to: string) => string | undefined;
  next: ToDo | undefined;
  facts: Facts;
  checks: Check[];
}) {
  const { model, inUse } = facts;
  const well = checks.filter((each) => each.tone === "good").length;
  // The model has its own words, so it isn't counted again.
  const others = checks.filter(
    ({ name, tone }) => (tone === "warn" || tone === "bad") && name !== "AI model",
  );
  // Built-in checks answering reviews while a model helps people write is a choice, not a fault.
  const chosen = model.practice && Boolean(model.writingHelp);
  const fine = !next?.blocks && (!model.practice || chosen) && others.length === 0;
  const Icon = next?.blocks ? TriangleAlert : fine ? CircleCheck : CircleAlert;
  const says = next?.blocks
    ? next.title
    : [
        "Platform operational",
        ...(model.practice && !chosen ? ["AI model not connected"] : []),
        ...others.map(({ name, says: state }) => `${name.toLowerCase()} ${state.toLowerCase()}`),
      ].join(" · ");
  const why = next?.blocks
    ? `${next.sub}. Next: ${lower(next.why)}.`
    : chosen
      ? `Built-in rule checks answer reviews, not an AI model. ${model.writingHelp ?? ""} helps people write their designs.`
      : model.practice
        ? "Built-in rule checks are answering reviews. Model-powered reviews are unavailable."
        : `Reviews are model-powered, on ${model.names.join(", ")}${inUse ? `, against standards version ${String(inUse.number)}` : ""}.`;
  return (
    <section
      className={`ov-standing ${next?.blocks ? "stopped" : fine ? "fine" : "partly"}`}
      aria-label="How things stand"
    >
      <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
      <div>
        <h2>{says}</h2>
        <p>
          {why} {well} of {chosen ? `${String(checks.length - 1)} other` : checks.length} health
          checks are good.
        </p>
      </div>
      {next?.blocks ? (
        next.href && (
          <ButtonLink href={next.href}>
            {next.href.startsWith("#/connections") ? "Open Connections" : "Open AI model"}
            <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
          </ButtonLink>
        )
      ) : model.practice && reach(href("settings", "model")) ? (
        <ButtonLink variant="secondary" href={href("settings", "model")}>
          Open AI model
          <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
        </ButtonLink>
      ) : (
        next?.onOpen && (
          <Button onClick={next.onOpen}>
            Take a look
            <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true" />
          </Button>
        )
      )}
    </section>
  );
}
const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

export interface Measure {
  label: string;
  /** Null: there isn't enough to work it out. That's never shown as a zero. */
  n: string | null;
  /** What to say when there's no number yet. */
  none?: string;
  /** When it's for, or what it still needs. */
  says: string;
  to?: string;
  hot?: boolean;
  meter?: { value: number; max: number };
}

/** How arch-desk is running, each with its own period. One with too little to go on says what it needs. */
export function measuresOf({ uptime, people, signIn, budget, alerts }: Facts): Measure[] {
  const cap = budget.monthlyUsd;
  return [
    uptime.percent === null
      ? { label: "Uptime", n: null, says: "It needs a day of running" }
      : {
          label: "Uptime",
          n: `${String(uptime.percent)}%`,
          says:
            uptime.since && Date.now() - Date.parse(uptime.since) > (uptime.days - 1) * 86_400_000
              ? `Last ${String(uptime.days)} days`
              : `Since ${day(uptime.since ?? "")}`,
        },
    {
      label: "Failed sign-ins",
      n: String(signIn.failedToday),
      says: "Last 24 hours",
      to: href("security"),
      hot: alerts.some((alert) => alert.kind === "sign-ins"),
    },
    {
      label: "Spend this month",
      n: usd(budget.spentUsd),
      says: cap === null ? "No limit is set" : `Of ${usd(cap)}`,
      to: href("agents", "cost"),
      hot: budget.state === "near" || budget.state === "reached",
      ...(cap === null ? {} : { meter: { value: budget.spentUsd, max: cap } }),
    },
    {
      label: "Users with access",
      n: String(people),
      says: "Now",
      to: href("settings", "people"),
    },
  ];
}

export function Figures({ label, of }: { label: string; of: Measure[] }) {
  return (
    <ul className="ink-figures" aria-label={label}>
      {of.map(({ label: name, n, none, says, to, hot, meter }) => {
        const inside = (
          <>
            <span>{name}</span>
            {n === null ? <b className="none">{none ?? "Not available"}</b> : <b>{n}</b>}
            {meter && <Meter label={`${name}, of the limit`} {...meter} />}
            <small>{says}</small>
          </>
        );
        return (
          <li key={name} className={hot ? "hot" : undefined}>
            {to ? <a href={to}>{inside}</a> : <div>{inside}</div>}
          </li>
        );
      })}
    </ul>
  );
}
