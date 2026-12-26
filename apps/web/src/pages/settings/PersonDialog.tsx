import { Button, Dialog, ErrorNotice, Field, Input, LinkButton } from "@arch-desk/ui";
import { useId, useState } from "react";
import type { Link, People, Person, ProjectTeam, SettingsApi } from "../../api";
import { useChange } from "../../use-loaded";

interface PersonDialogProps {
  api: SettingsApi;
  /** Who to change, or null to add someone. */
  person: Person | null;
  /** They're changing themselves. The server refuses their roles, so those are only shown. */
  own?: boolean;
  teams: People["teams"];
  roles: People["roles"];
  onClose: () => void;
  /** What happened, and a new sign-in link if there is one. */
  onDone: (words: string, made?: { name: string; link: Link }) => Promise<void>;
}

const toggled = (list: readonly string[], id: string) =>
  list.includes(id) ? list.filter((each) => each !== id) : [...list, id];

/** Adds someone, or changes what they can do. The server decides what's allowed, and says why. */
export function PersonDialog(props: PersonDialogProps) {
  const { api, person, own = false, teams, roles, onClose, onDone } = props;
  const form = useId();
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [picked, setPicked] = useState<string[]>(person?.roles ?? ["project_team"]);
  // With one team there's nothing to choose, and without it they can't submit. It's only ticked for
  // them until they choose for themselves, so someone added to a new team doesn't get both.
  const only = teams.length === 1 ? teams.map((each) => each.id) : [];
  const [chosen, setChosen] = useState<string[] | null>(person?.teams.length ? person.teams : null);
  const on = chosen ?? (person?.roles.includes("project_team") ? [] : only);
  const [added, setAdded] = useState<ProjectTeam[]>([]);
  const [newTeam, setNewTeam] = useState("");
  const [security, setSecurity] = useState(person?.specialties.includes("security") ?? false);
  const [removing, setRemoving] = useState(false);
  const { busy, error, run, setError } = useChange();
  const reviews = picked.some((role) => ["named_architect", "lead_reviewer"].includes(role));
  const onTeams = picked.includes("project_team");

  async function save() {
    if (!picked.length) {
      setError("Pick at least one role.");
      return;
    }
    const access = {
      roles: picked,
      teams: onTeams ? on : [],
      specialties: reviews && security ? ["security"] : [],
    };
    await run(async () => {
      if (person) {
        await api.changePerson(person.id, access);
        await onDone(`${person.name}'s access is changed.`);
      } else {
        const made = await api.addPerson({ name: name.trim(), email: email.trim(), ...access });
        await onDone(`${made.person.name} is added.`, { name: made.person.name, link: made });
      }
    });
  }

  const addTeam = () =>
    run(async () => {
      const team = await api.addProjectTeam(newTeam.trim());
      setAdded([...added, team]);
      setChosen([...(chosen ?? []), team.id]);
      setNewTeam("");
    });

  if (person && removing) {
    return (
      <Dialog
        title={`Remove ${person.name}?`}
        onClose={onClose}
        actions={
          <>
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.removePerson(person.id);
                  await onDone(`${person.name} is removed.`);
                })
              }
            >
              Remove {person.name}
            </Button>
            <Button
              variant="secondary"
              data-autofocus
              onClick={() => {
                setRemoving(false);
              }}
            >
              Keep them
            </Button>
          </>
        }
      >
        <p>
          {person.workLogin
            ? "They're signed out now. They can still come back with their work login, so take away their role in your organisation's directory too."
            : "They're signed out and can't get back in."}{" "}
          What they signed and did stays on the record.
        </p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </Dialog>
    );
  }

  return (
    <Dialog
      title={person ? `Change ${person.name}` : "Add a user"}
      onClose={onClose}
      actions={
        <>
          <Button type="submit" form={form} disabled={busy}>
            {busy ? "Saving…" : person ? "Save" : "Add and get their link"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="person-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {!person && (
          <>
            <Field label="Name">
              <Input
                data-autofocus
                required
                maxLength={100}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </Field>
            <Field label="Work email">
              <Input
                type="email"
                required
                maxLength={200}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                }}
              />
            </Field>
          </>
        )}
        <fieldset className="checks">
          <legend>Roles</legend>
          {own && !person?.workLogin && (
            <p className="muted small">
              You can't change your own roles or remove yourself. Ask another admin.
            </p>
          )}
          {person?.workLogin && (
            <p className="muted small">
              These come from their work login. Change them in your organisation's directory. It
              counts from their next sign-in.
            </p>
          )}
          {roles.map((role) => (
            <label key={role.id}>
              <input
                type="checkbox"
                checked={picked.includes(role.id)}
                disabled={own || person?.workLogin}
                onChange={() => {
                  setPicked(toggled(picked, role.id));
                }}
              />
              <span>
                {role.name}
                <small>{role.does}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {reviews && (
          <fieldset className="checks">
            <legend>Specialises in</legend>
            <label>
              <input
                type="checkbox"
                checked={security}
                disabled={own}
                onChange={() => {
                  setSecurity(!security);
                }}
              />
              <span>
                Security
                <small>Checks and signs threat models, and sees every open security risk.</small>
              </span>
            </label>
          </fieldset>
        )}
        {onTeams && (
          <fieldset className="checks">
            <legend>Project teams</legend>
            {[...teams, ...added].map((team) => (
              <label key={team.id}>
                <input
                  type="checkbox"
                  checked={on.includes(team.id)}
                  onChange={() => {
                    setChosen(toggled(on, team.id));
                  }}
                />
                <span>{team.name}</span>
              </label>
            ))}
            <div className="new-team">
              <Field label="New project team" hint="They see only their own teams' designs.">
                <Input
                  maxLength={60}
                  value={newTeam}
                  onChange={(event) => {
                    setNewTeam(event.target.value);
                  }}
                />
              </Field>
              <Button
                variant="secondary"
                disabled={busy || !newTeam.trim()}
                onClick={() => void addTeam()}
              >
                Add team
              </Button>
            </div>
          </fieldset>
        )}
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {person && (
          <div className="actions">
            {!person.workLogin && (
              <LinkButton
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const link = await api.newLink(person.id);
                    await onDone(`${person.name} has a new sign-in link.`, {
                      name: person.name,
                      link,
                    });
                  })
                }
              >
                {person.joined ? "Reset their sign-in" : "Make a new sign-in link"}
              </LinkButton>
            )}
            {!own && (
              <LinkButton
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setRemoving(true);
                }}
              >
                Remove from arch-desk
              </LinkButton>
            )}
            {person.joined && !person.workLogin && (
              <span className="muted small">
                A reset makes a new link, and their old passkeys stop working.
              </span>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}
