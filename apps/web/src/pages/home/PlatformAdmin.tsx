import { Badge, LinkButton, Panel, type Tone } from "@arch-desk/ui";
import { type ReactNode, useState } from "react";
import type { Alert } from "../../api";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { ago, when } from "../../when";
import { AlertDialog } from "./AlertDialog";
import { Health } from "./Health";
import {
  count,
  type Facts,
  Figures,
  healthOf,
  type Measure,
  measuresOf,
  Standing,
  toDo,
} from "./Running";
import { SystemIcon } from "./TeamAtWork";
import "./overview.css";

interface Need {
  key: string;
  title: string;
  /** What it means, and what to do about it. */
  says: string;
  to?: string | undefined;
  onOpen?: (() => void) | undefined;
  tone: Tone;
  badge: string;
}

/** What an admin can put right, the most urgent first. A model is the operator's, so it isn't here. */
function needsOf(
  facts: Facts,
  reach: (to: string) => string | undefined,
  open: (alert: Alert) => void,
): Need[] {
  const { rules, backups, away } = facts;
  const reachable = toDo(facts, open).flatMap((each): Need[] => {
    const to = each.href && reach(each.href);
    if (!each.blocks && !each.onOpen && !to) return [];
    return [
      {
        ...{
          key: each.key,
          title: each.title,
          says: `${each.sub}. ${each.why}.`.replace("..", "."),
        },
        ...{ to, onOpen: each.onOpen },
        tone: each.blocks ? "bad" : "warn",
        badge: each.badge.says,
      },
    ];
  });
  return [
    ...reachable,
    ...(rules?.syncFailed
      ? [
          {
            key: "sync",
            title: "The last sync of your standards failed",
            says: "Reviews keep using the version they had. Open Connections to see why.",
            to: reach(href("connections")),
            tone: "warn" as const,
            badge: "Sync failed",
          },
        ]
      : []),
    ...(backups.late
      ? [
          {
            key: "backup",
            title: backups.checkedAt
              ? "The daily backup is late"
              : "No backup has been checked yet",
            says: backups.checkedAt
              ? `The last one that restored cleanly was ${when(backups.checkedAt)}. Check the database on the server.`
              : "The first one is checked within a day of installing.",
            tone: "warn" as const,
            badge: backups.checkedAt ? "Late" : "Not verified",
          },
        ]
      : []),
    ...(away.count
      ? [
          {
            key: "away",
            title: `${count(away.count, "person", "people")} not active for ${String(away.days)} days`,
            says: "Check they still need their access.",
            to: reach(href("settings", "people")),
            tone: "warn" as const,
            badge: "Review access",
          },
        ]
      : []),
  ];
}

const nameOf = ({ title, to, onOpen }: Need): ReactNode =>
  onOpen ? (
    <LinkButton onClick={onOpen}>{title}</LinkButton>
  ) : to ? (
    <a href={to}>{title}</a>
  ) : (
    title
  );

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
  const needs = needsOf(facts, reach, setAlert);
  const all = measuresOf(facts).map(({ to, ...each }) => ({ ...each, to: to && reach(to) }));
  const pick = (label: string) => all.filter((each) => each.label === label);
  const { away, platform } = facts;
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
        <Panel title="Needs you" note={needs.length || undefined}>
          {needs.length ? (
            <ul className="rows" aria-label="Needs you">
              {needs.map((need) => (
                <li key={need.key}>
                  <span>
                    {nameOf(need)}
                    <small>{need.says}</small>
                  </span>
                  <span className="row-end">
                    <Badge tone={need.tone}>{need.badge}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing right now.</p>
          )}
        </Panel>
        <Health checks={checks} />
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
