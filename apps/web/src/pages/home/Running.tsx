import { Badge, Panel, type Tone } from "@arch-desk/ui";
import type { Home } from "../../api";
import { ListHead, type Work, WorkRows } from "../../components/WorkRows";
import { href } from "../../route";
import { when } from "../../when";

type Facts = NonNullable<Home["administrator"]>;

/** What an administrator has to do before reviews can run. */
function needsALook({ engine, rules, inUse, budget }: Facts): Work[] {
  const row = (
    id: string,
    section: string,
    title: string,
    sub: string,
    why: string,
    says: string,
  ) => ({
    key: id,
    href: href("settings", section),
    id,
    title,
    sub,
    why,
    by: "In Settings",
    badge: { tone: "warn" as const, says },
  });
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
            "Fix",
          ),
        ]),
    ...(budget
      ? [
          row(
            "Budget",
            "model",
            "The AI budget needs a look",
            budget,
            "Check the monthly budget",
            "Check",
          ),
        ]
      : []),
  ];
}

/** An administrator's Home: only what the server knows. Speed, accuracy and uptime come later. */
export function Running({ facts }: { facts: Facts }) {
  const { engine, rules, inUse, people, changes } = facts;
  const look = needsALook(facts);
  const health: { name: string; detail: string; tone: Tone; says: string }[] = [
    {
      name: "Review engine",
      detail: engine.hasModel
        ? "Running, with a model"
        : engine.running
          ? "Running, with no model key"
          : "It hasn't checked in",
      ...(engine.hasModel
        ? { tone: "good", says: "Working" }
        : { tone: "warn", says: engine.running ? "No key" : "Not running" }),
    },
    {
      name: "Rules connection",
      detail: rules
        ? `${rules.repo}, ${rules.lastSyncedAt ? `synced ${when(rules.lastSyncedAt)}` : "not synced yet"}`
        : "No repo yet",
      ...(rules ? { tone: "good", says: "Connected" } : { tone: "warn", says: "Not connected" }),
    },
    {
      name: "Rules in use",
      detail: inUse?.publishedAt ? `Published ${when(inUse.publishedAt)}` : "None published",
      ...(inUse
        ? { tone: "good", says: `Version ${String(inUse.number)}` }
        : { tone: "warn", says: "None" }),
    },
  ];
  return (
    <>
      <ListHead title="Needs a look" waiting={look.length} />
      {look.length ? (
        <WorkRows label="Needs a look" rows={look} />
      ) : (
        <p className="home-none">Nothing needs a look.</p>
      )}
      <div className="home-panels">
        <Panel title="Health">
          <ul className="rows">
            {health.map(({ name, detail, tone, says }) => (
              <li key={name}>
                <span>
                  {name}
                  <small>{detail}</small>
                </span>
                <Badge tone={tone}>{says}</Badge>
              </li>
            ))}
            <li>
              <span>
                People with access
                <small>
                  <a href={href("settings", "people")}>People and roles</a>
                </small>
              </span>
              <b>{people}</b>
            </li>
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
            <ul className="rows">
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
    </>
  );
}
