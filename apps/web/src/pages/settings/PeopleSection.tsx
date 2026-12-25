import { Badge, Button, ErrorNotice, LinkButton, Loading, Notice, Panel } from "@arch-desk/ui";
import { useState } from "react";
import type { Link, Person } from "../../api";
import type { PageProps } from "../../menu";
import { day } from "../../when";
import { useLoaded } from "../../use-loaded";
import { PersonDialog } from "./PersonDialog";
import { SignInLink } from "./SignInLink";

/** Someone to change, or "new" for someone to add. */
type Editing = Person | "new" | null;

export function PeopleSection({ api, me, refresh }: PageProps) {
  const { data, error, reload } = useLoaded(api.settings.people);
  const [editing, setEditing] = useState<Editing>(null);
  const [link, setLink] = useState<{ name: string; link: Link } | null>(null);
  const [done, setDone] = useState("");

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the people…</Loading>;
  const roleName = (id: string) => data.roles.find((role) => role.id === id)?.name ?? id;
  const offered = data.roles.filter(({ old }) => !old);
  const isOld = (id: string) => Boolean(data.roles.find((role) => role.id === id)?.old);
  const behind = data.people.filter((person) => person.roles.some(isOld)).length;
  const held = editing && editing !== "new" ? editing.roles : [];
  const teamName = (id: string) => data.teams.find((team) => team.id === id)?.name ?? id;

  return (
    <>
      <Panel
        title="People"
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              setDone("");
              setEditing("new");
            }}
          >
            Add a person
          </Button>
        }
      >
        <p className="muted small" role="status">
          {done}
        </p>
        {behind > 0 && (
          <Notice tone="warn">
            {behind === 1 ? "1 person has" : `${String(behind)} people have`} an old role. It still
            does what it did. Change each one to one of the {offered.length} roles below.
          </Notice>
        )}
        <ul className="rows">
          {data.people.map((person) => (
            <li key={person.id}>
              <span>
                {person.name}
                <small>
                  {[
                    person.email,
                    ...person.teams.map((id) => `${teamName(id)} team`),
                    ...(person.joined ? [] : [data.sso ? "not signed in yet" : "no passkey yet"]),
                    ...(data.sso && person.joined && !person.workLogin
                      ? [
                          person.id === data.sso.backup
                            ? "backup admin, with a passkey"
                            : "moves to their work login at their next sign-in",
                        ]
                      : []),
                    person.lastActive ? `last active ${day(person.lastActive)}` : "not active yet",
                    ...(person.workLogin ? ["roles from their work login"] : []),
                    ...(person.roles.includes("project_team") && !person.teams.length
                      ? ["on no project team yet"]
                      : []),
                  ].join(", ")}
                </small>
              </span>
              <span className="row-end">
                {person.away && <Badge tone="warn">Not active for 90 days</Badge>}
                {person.roles.map((role) => (
                  <Badge key={role}>{roleName(role)}</Badge>
                ))}
                <LinkButton
                  aria-label={`Change ${person.name}`}
                  onClick={() => {
                    setDone("");
                    setEditing(person);
                  }}
                >
                  Change
                </LinkButton>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="What each role can do">
        <ul className="rows">
          {offered.map((role) => (
            <li key={role.id}>
              <span>
                {role.name}
                <small>{role.does}</small>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {editing && (
        <PersonDialog
          api={api.settings}
          person={editing === "new" ? null : editing}
          own={editing !== "new" && editing.email === me.email}
          teams={data.teams}
          roles={data.roles.filter((role) => offered.includes(role) || held.includes(role.id))}
          onClose={() => {
            setEditing(null);
          }}
          onDone={async (words, made) => {
            setEditing(null);
            setDone(words);
            if (made) setLink(made);
            await reload();
            // Changing your own teams changes what you see.
            if (editing !== "new" && editing.email === me.email) await refresh();
          }}
        />
      )}
      {link && (
        <SignInLink
          {...link}
          onClose={() => {
            setLink(null);
          }}
        />
      )}
    </>
  );
}
