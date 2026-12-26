import { Badge, Button, ErrorNotice, LinkButton, Loading, Panel } from "@arch-desk/ui";
import { useState } from "react";
import type { Link, Person, ReviewedTeam } from "../../api";
import type { PageProps } from "../../menu";
import { day } from "../../when";
import { useLoaded } from "../../use-loaded";
import { PersonDialog } from "./PersonDialog";
import { SignInLink } from "./SignInLink";
import { TeamDialog } from "./TeamDialog";

/** Someone to change, or "new" for someone to add. */
type Editing = Person | "new" | null;

export function PeopleSection({ api, me, refresh }: PageProps) {
  const { data, error, reload } = useLoaded(api.settings.people);
  const [editing, setEditing] = useState<Editing>(null);
  const [team, setTeam] = useState<ReviewedTeam | null>(null);
  const [link, setLink] = useState<{ name: string; link: Link } | null>(null);
  const [done, setDone] = useState("");

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the people…</Loading>;
  const roleName = (id: string) => data.roles.find((role) => role.id === id)?.name ?? id;
  const personName = (id: string) => data.people.find((each) => each.id === id)?.name ?? id;
  const teamName = (id: string) => data.teams.find((team) => team.id === id)?.name ?? id;

  return (
    <>
      <div className="people-page">
        <Panel
          title="Users"
          actions={
            <Button
              variant="secondary"
              onClick={() => {
                setDone("");
                setEditing("new");
              }}
            >
              Add a user
            </Button>
          }
        >
          <p className="muted small" role="status">
            {done}
          </p>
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
                      person.lastActive
                        ? `last active ${day(person.lastActive)}`
                        : "not active yet",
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
                  {person.specialties.map((each) => (
                    <Badge key={each} tone="info">
                      {each}
                    </Badge>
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

        <div>
          {data.teams.length > 0 && (
            <Panel title="Project teams">
              <ul className="rows">
                {data.teams.map((each) => (
                  <li key={each.id}>
                    <span>
                      {each.name}
                      <small>
                        {each.reviewer
                          ? `Designs go to ${personName(each.reviewer)}`
                          : "No reviewer yet, so any reviewer can take its designs"}
                      </small>
                    </span>
                    <span className="row-end">
                      <LinkButton
                        aria-label={`Change the reviewer for ${each.name}`}
                        onClick={() => {
                          setDone("");
                          setTeam(each);
                        }}
                      >
                        Change
                      </LinkButton>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="What each role can do">
            <ul className="roles">
              {data.roles.map((role) => (
                <li key={role.id}>
                  <b>{role.name}</b>
                  <small>{role.does}</small>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      {editing && (
        <PersonDialog
          api={api.settings}
          person={editing === "new" ? null : editing}
          own={editing !== "new" && editing.email === me.email}
          teams={data.teams}
          roles={data.roles}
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
      {team && (
        <TeamDialog
          api={api.settings}
          team={team}
          people={data.people}
          onClose={() => {
            setTeam(null);
          }}
          onDone={async (words) => {
            setTeam(null);
            setDone(words);
            await reload();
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
