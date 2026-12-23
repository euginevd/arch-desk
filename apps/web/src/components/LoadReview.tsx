import {
  Button,
  ButtonLink,
  Drawer,
  ErrorNotice,
  Field,
  Input,
  LevelBadge,
  Loading,
  Notice,
  Select,
} from "@arch-desk/ui";
import { type SyntheticEvent, useState } from "react";
import {
  ApiError,
  type CheckedReview,
  type DecisionsApi,
  type LoadedReview,
  type Me,
  problem,
} from "../api";
import { ResultBadge } from "../pages/decisions/words";
import { href } from "../route";
import { when } from "../when";
import "./LoadReview.css";

interface LoadReviewProps {
  api: DecisionsApi;
  me: Me;
  onClose: () => void;
  /** It was loaded, so a list behind this is out of date. */
  onLoaded?: (loaded: LoadedReview) => void;
}

const inWords = (items: string[]) => new Intl.ListFormat("en-AU").format(items);

/** What the file holds, before anyone loads it. */
function Found({ checked }: { checked: CheckedReview }) {
  const { madeWith, rules, models, findings } = checked;
  return (
    <>
      <h2>{checked.name}</h2>
      {rules.note && <Notice tone="warn">{rules.note}</Notice>}
      <dl className="dec-facts">
        <dt>Made in</dt>
        <dd>
          {madeWith.tool}, as version {checked.version}. {when(checked.finishedAt)}
        </dd>
        <dt>Model</dt>
        <dd>
          {inWords(models)}
          <small>Told by the coding agent, not checked</small>
        </dd>
        <dt>Rules</dt>
        <dd>
          Version {rules.used}
          {!rules.note && ", the published one"}
        </dd>
        <dt>Draft</dt>
        <dd>
          <ResultBadge result={checked.result} />
        </dd>
      </dl>
      {findings.length ? (
        <ul className="rows" aria-label="Findings">
          {findings.map((each) => (
            <li key={each.id}>
              <span>
                {each.title}
                <small>
                  {each.id}
                  {each.status === "fixed" && ", fixed in this version"}
                </small>
              </span>
              <LevelBadge level={each.level} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">It has no findings.</p>
      )}
    </>
  );
}

interface QuestionsProps {
  checked: CheckedReview;
  busy: boolean;
  onSend: (form: FormData) => void;
  onBack: () => void;
}

/** What the file doesn't say, so the person does. */
function Questions({ checked, busy, onSend, onBack }: QuestionsProps) {
  const { joins, teams } = checked;
  const [separate, setSeparate] = useState(joins === null);
  return (
    <form
      className="load-form"
      onSubmit={(event: SyntheticEvent<HTMLFormElement>) => {
        event.preventDefault();
        onSend(new FormData(event.currentTarget));
      }}
    >
      {joins && (
        <fieldset className="load-choice">
          <legend>Is this the same design?</legend>
          <label>
            <input
              type="radio"
              checked={!separate}
              onChange={() => {
                setSeparate(false);
              }}
            />
            <span>
              Yes, the next version of {joins.name}
              <small>
                {joins.id}, for {joins.team.name}
              </small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              checked={separate}
              onChange={() => {
                setSeparate(true);
              }}
            />
            <span>No, a different design with the same name</span>
          </label>
        </fieldset>
      )}
      {separate && (
        <>
          <Field label="Name">
            <Input name="name" defaultValue={checked.name} maxLength={300} required />
          </Field>
          <Field label="Project team">
            <Select name="team" defaultValue={teams.length === 1 ? teams[0]?.id : ""} required>
              {teams.length !== 1 && <option value="">Choose a team</option>}
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Is it an AI system?"
            hint="An AI system is checked again before it goes live."
          >
            <Select name="aiSystem" defaultValue="" required>
              <option value="">Choose one</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </Select>
          </Field>
        </>
      )}
      <Field label="Where is the project up to?">
        <Select name="stage" defaultValue="design">
          <option value="idea">An idea</option>
          <option value="design">In design</option>
          <option value="build">Being built</option>
        </Select>
      </Field>
      <div className="actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Importing…" : "Import this review"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onBack}>
          Choose another file
        </Button>
      </div>
    </form>
  );
}

/**
 * Loads a review made in a coding agent, so a named architect can sign it here. The server checks
 * the file, the person says what the file doesn't, then it's a draft like any other.
 */
export function LoadReview({ api, me, onClose, onLoaded }: LoadReviewProps) {
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<CheckedReview | null>(null);
  const [loaded, setLoaded] = useState<LoadedReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ says: string; problems: string[] } | null>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setWrong(null);
    try {
      await work();
    } catch (caught) {
      setWrong({
        says: problem(caught),
        problems: caught instanceof ApiError ? caught.problems : [],
      });
    } finally {
      setBusy(false);
    }
  }
  const choose = (chosen: File) =>
    run(async () => {
      setFile(chosen);
      setChecked(await api.checkReview(chosen));
    });
  const send = (form: FormData) =>
    run(async () => {
      if (!file) return;
      const text = (name: string) => {
        const value = form.get(name);
        return typeof value === "string" ? value : "";
      };
      const stage = text("stage");
      // The team is only asked for a new design. The server finds the one it joins.
      const isNew = form.has("team");
      const done = await api.loadReview(
        file,
        isNew
          ? {
              stage,
              separate: true,
              name: text("name"),
              team: text("team"),
              aiSystem: text("aiSystem") === "true",
            }
          : { stage },
      );
      setLoaded(done);
      onLoaded?.(done);
    });

  const architect = me.can.includes("decisions.decide");
  return (
    <Drawer title="Import a completed review" onClose={onClose}>
      <div className="load-review">
        {loaded ? (
          <>
            <h2>It's imported</h2>
            <Notice tone="good" role="status">
              {loaded.joined
                ? `It's version ${String(loaded.version)} of ${loaded.id}.`
                : `It's a new design, ${loaded.id}.`}{" "}
              The draft decision is {loaded.decision}.
            </Notice>
            <p>
              {architect
                ? "You imported it, so another named architect has to sign it."
                : "It's waiting for a named architect to sign it, or send it back."}{" "}
              It's marked as made in a coding agent.
            </p>
            <div className="actions">
              <ButtonLink href={href("designs", loaded.id)} onClick={onClose}>
                Open the design
              </ButtonLink>
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        ) : checked ? (
          <Found checked={checked} />
        ) : (
          <>
            <p>
              Use this when a coding agent has already reviewed a design outside arch-desk. The
              review comes in as a draft, and a named architect still decides.
            </p>
            <p>
              The arch-desk skills save each review beside the design, in a folder such as{" "}
              <code>design-review/version-1</code>. Choose the <code>review.json</code> file in it.
            </p>
            <Field label="Saved review" hint="Nothing is saved until you've looked at it.">
              <Input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  // The same file can be chosen again once it's put right.
                  event.target.value = "";
                  if (chosen) void choose(chosen);
                }}
              />
            </Field>
            {busy && <Loading>Checking the file…</Loading>}
          </>
        )}
        {wrong && (
          <ErrorNotice>
            {file && !checked && <b>{file.name}: </b>}
            {wrong.says}
            {wrong.problems.length > 0 && (
              <ul className="load-problems">
                {wrong.problems.map((each) => (
                  <li key={each}>{each}</li>
                ))}
              </ul>
            )}
          </ErrorNotice>
        )}
        {checked && !loaded && (
          <Questions
            checked={checked}
            busy={busy}
            onSend={(form) => void send(form)}
            onBack={() => {
              setChecked(null);
              setFile(null);
              setWrong(null);
            }}
          />
        )}
      </div>
    </Drawer>
  );
}
