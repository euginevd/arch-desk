import { Badge, LinkButton, Loading, Panel, type Tone } from "@arch-desk/ui";
import type { ReactNode } from "react";
import type { Alert } from "../../api";
import { href } from "../../route";
import { when } from "../../when";
import { count, type Facts, toDo } from "./Running";

export interface Need {
  key: string;
  title: string;
  /** What it means, and what to do about it. */
  says: string;
  to?: string | undefined;
  onOpen?: (() => void) | undefined;
  tone: Tone;
  badge: string;
}

type Reach = (to: string) => string | undefined;

/** What stops reviews, the alerts, and what this person can put right themselves. */
export function workNeeds(facts: Facts, reach: Reach, open: (alert: Alert) => void): Need[] {
  return toDo(facts, open).flatMap((each): Need[] => {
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
}

/** What only an admin can put right: the standards' sync, the backups, and who still has access. */
export function platformNeeds({ rules, backups, away }: Facts, reach: Reach): Need[] {
  return [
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

/** How many show before the rest fold away. */
const SHOWN = 4;

const Rows = ({ needs, label }: { needs: readonly Need[]; label: string }) => (
  <ul className="rows" aria-label={label}>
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
);

/** What to do next, the most urgent first. Null: it's still being worked out. */
export function NeedsYou({ needs }: { needs: readonly Need[] | null }) {
  const more = needs?.slice(SHOWN) ?? [];
  return (
    <Panel title="Needs you" note={needs?.length || undefined}>
      {!needs ? (
        <Loading>Checking what needs you…</Loading>
      ) : needs.length ? (
        <>
          <Rows needs={needs.slice(0, SHOWN)} label="Needs you" />
          {more.length > 0 && (
            <details className="ov-more">
              <summary>{more.length} more</summary>
              <Rows needs={more} label="More that needs you" />
            </details>
          )}
        </>
      ) : (
        <p className="muted">Nothing right now.</p>
      )}
    </Panel>
  );
}
