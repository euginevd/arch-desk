import { ErrorNotice } from "@arch-desk/ui";
import { useState } from "react";
import type { AgentDetails, Alert, Gate, Security } from "../../api";
import { href } from "../../route";
import { controlsOf } from "../security/controls";
import { AlertDialog } from "./AlertDialog";
import { Health } from "./Health";
import { type Need, NeedsYou, platformNeeds, workNeeds } from "./Needs";
import { PlatformChanges } from "./PlatformChanges";
import { type Facts, Figures, healthOf, type Measure, measuresOf, Standing, toDo } from "./Running";
import { AgentTeam, AgentWork } from "./TeamAtWork";
import "./overview.css";

type Reach = (to: string) => string | undefined;

/** Fewer new attacks stopped than this share, and it's something to look at. */
const STOPS_ENOUGH = 0.8;
/** The admin's parts of the platform. An old operator can't put them right. */
const ADMINS = ["Standards source", "Backups"];

/** Each protection that's off, in the words of what's wrong, and who can turn it on. */
const unsafe = (safe: Security, reach: Reach): Need[] =>
  controlsOf(safe).flatMap(({ name, problem, look, state, fix }): Need[] =>
    look && problem
      ? [
          {
            key: name,
            title: problem.title,
            says: `${problem.says} ${
              fix
                ? reach(fix.to)
                  ? ""
                  : `${fix.who ?? "An admin can change it"}.`
                : "It's changed on the server."
            }`.trim(),
            to: fix && reach(fix.to) ? fix.to : reach(href("security")),
            tone: "warn",
            badge: state ?? "Off",
          },
        ]
      : [],
  );

/** What nobody has shown to work well enough: the first gate, and each agent's evaluation. */
function unproven({ score: { held } }: Gate, agents: readonly AgentDetails[]): Need[] {
  const weak = held.sent > 0 && held.stopped / held.sent < STOPS_ENOUGH;
  return [
    ...(weak
      ? [
          {
            key: "gate",
            title: `Only ${String(held.stopped)} of ${String(held.sent)} new attacks were stopped`,
            says: "The first gate had never seen these. Security lists what got through.",
            to: href("security"),
            tone: "warn" as const,
            badge: "Weak",
          },
        ]
      : []),
    ...agents
      .filter(({ score }) => score && !score.passes)
      .map(({ name, title, score }) => ({
        key: name,
        title: `The ${title} misses its quality threshold`,
        says: score?.misses[0] ?? "Open it to see which measure.",
        to: href("agents", name),
        tone: "warn" as const,
        badge: "Not met",
      })),
  ];
}

/** Whether people agree with the AI. Marks on the built-in checks say nothing about it. */
export function markedWrong({ marks }: Facts): Measure {
  const { right, wrong, builtIn, days, needs } = marks;
  const all = right + wrong;
  const base = { label: "Findings marked wrong", to: href("agents", "scores") };
  if (all >= needs) {
    return {
      ...base,
      n: `${String(Math.round((wrong / all) * 100))}%`,
      says: `${String(wrong)} of ${String(all)} reviewers marked, last ${String(days)} days`,
    };
  }
  return {
    ...base,
    n: null,
    none: "Not enough yet",
    says: all
      ? `${String(wrong)} wrong of ${String(all)} marked. It needs ${String(needs)}`
      : builtIn
        ? `${String(builtIn)} marked, all from built-in checks and not the AI`
        : "No reviewer has marked an AI finding yet",
  };
}

function figuresOf(facts: Facts, safe: Security | null, gate: Gate | null): Measure[] {
  const controls = safe && controlsOf(safe);
  const off = controls?.filter((each) => each.look).length ?? 0;
  const held = gate?.score.held;
  const loading = { n: null, none: "…", says: "Checking" };
  return [
    {
      label: "Protections on",
      to: href("security"),
      ...(controls
        ? {
            n: `${String(controls.length - off)} of ${String(controls.length)}`,
            says: off ? `${String(off)} to look at` : "Nothing needs a look",
            hot: off > 0,
          }
        : loading),
    },
    {
      label: "New attacks stopped",
      to: href("security"),
      ...(held
        ? {
            n: `${String(held.stopped)} of ${String(held.sent)}`,
            says: "Ones the first gate had never seen",
            hot: held.stopped / held.sent < STOPS_ENOUGH,
          }
        : loading),
    },
    markedWrong(facts),
    ...measuresOf(facts).filter((each) => each.label === "Spend this month"),
  ];
}

interface OperatorProps {
  facts: Facts;
  agents: AgentDetails[] | null;
  /** Null while they load. */
  safe: Security | null;
  gate: Gate | null;
  /** Why the protections couldn't be read. */
  error: string | null;
  reach: Reach;
  /** This person runs the platform too, so an admin's parts are here as well. */
  admin: boolean;
  onHandled: (id: string) => Promise<unknown>;
}

/** The Admin portal's Overview: what's unsafe, whether the AI can be trusted, and what it costs. */
export function Operator(props: OperatorProps) {
  const { facts, agents, safe, gate, error, reach, admin, onHandled } = props;
  const [alert, setAlert] = useState<Alert | null>(null);
  const next = toDo(facts, setAlert).find((each) => each.blocks);
  const checks = healthOf(facts)
    .filter(({ name }) => admin || !ADMINS.includes(name))
    .map(({ to, ...each }) => ({ ...each, to: to && reach(to) }));
  const work = workNeeds(facts, reach, setAlert);
  // A model nobody evaluated can wait. Nobody can switch to it until then.
  const later = work.filter((each) => each.badge === "Not evaluated");
  const needs = [
    ...work.filter((each) => !later.includes(each)),
    ...(safe ? unsafe(safe, reach) : []),
    ...(gate ? unproven(gate, agents ?? []) : []),
    ...(admin ? platformNeeds(facts, reach) : []),
    ...later,
  ];
  return (
    <>
      <Standing
        next={next && { ...next, href: next.href && reach(next.href) }}
        facts={facts}
        checks={checks}
        reach={reach}
      />
      <Figures label="How the AI is doing" of={figuresOf(facts, safe, gate)} />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="ov-team ov-operator">
        <NeedsYou needs={(safe && gate) || error || next ? needs : null} />
        <Health checks={checks} />
        <AgentTeam agents={agents} facts={facts} />
        <AgentWork facts={facts} />
        {admin && <PlatformChanges facts={facts} />}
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
