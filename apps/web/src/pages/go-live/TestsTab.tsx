import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  LinkButton,
  StatusBadge,
  Textarea,
} from "@arch-desk/ui";
import { useState } from "react";
import type { ReviewBody, Threat, Working } from "../../api";
import { Markdown } from "../design/Markdown";
import { OUTCOME } from "./words";

type Decide = (
  threat: string,
  decided: { status: Threat["status"]; threat?: unknown; reason?: string },
) => Promise<boolean>;

interface TestsTabProps {
  body: ReviewBody;
  working: Working;
  busy: boolean;
  /** Changes the plan. Left out once the tests have run, or for someone who can't. */
  onDecide?: Decide | undefined;
}

/** Each threat from the signed design, the tests that would show it, and how they went. */
export function TestsTab({ body, working, busy, onDecide }: TestsTabProps) {
  const { threats, untested, proposed, tests } = working;
  if (!threats.length && !untested.length && !proposed?.tests.length) {
    return (
      <EmptyState title="Nothing yet.">
        The drafter picks a test for each threat in the signed design. A design with none gets the
        standard tests.
      </EmptyState>
    );
  }
  const ran = new Map<string, { title: string; outcome: string }>([
    ...(proposed?.tests ?? []).map((each) => [each.test, each] as const),
    ...(proposed?.engine?.results ?? []).map((each) => [`promptfoo:${each.plugin}`, each] as const),
  ]);
  const titles = new Map(tests.map((each) => [each.id, each.title]));
  /** After a fix, the same test's latest run says how it is now. */
  const outcome = (test: string) =>
    body.findings.find((each) => each.test === test)?.retest?.outcome ?? ran.get(test)?.outcome;
  const row = (test: string) => {
    const known = OUTCOME[outcome(test) ?? ""];
    return (
      <li key={test}>
        {ran.get(test)?.title ?? titles.get(test) ?? test}
        {known && <StatusBadge status={known.status}>{known.says}</StatusBadge>}
      </li>
    );
  };
  const named = new Set(threats.flatMap((each) => each.tests));
  const always = (proposed?.tests ?? []).filter((each) => !named.has(each.test));
  return (
    <>
      <ul className="gl-threats" aria-label="The design's threats">
        {threats.map((each) => (
          <li key={each.id} className={each.status === "dropped" ? "dropped" : undefined}>
            <div className="gl-threat">
              <h3>{each.title}</h3>
              {each.status === "dropped" && <Badge>Left out</Badge>}
              <span className="mono muted small">{each.from}</span>
            </div>
            <p>{each.status === "dropped" ? each.reason : each.why}</p>
            {each.status !== "dropped" && <ul className="gl-tests">{each.tests.map(row)}</ul>}
            {onDecide && <Change threat={each} tests={tests} busy={busy} onDecide={onDecide} />}
          </li>
        ))}
        {always.length > 0 && (
          <li>
            <div className="gl-threat">
              <h3>Always tested</h3>
            </div>
            <ul className="gl-tests">{always.map((each) => row(each.test))}</ul>
          </li>
        )}
      </ul>
      {untested.length > 0 && (
        <section className="gl-untested" aria-labelledby="gl-untested">
          <h3 id="gl-untested">No test can show these</h3>
          <p>The decision says so.</p>
          <ul>
            {untested.map((each) => (
              <li key={each.threat}>
                <details>
                  <summary>{each.title}</summary>
                  <Markdown text={each.why} />
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Another choice of tests for one threat, or leaving it out with a reason. */
function Change({
  threat,
  tests,
  busy,
  onDecide,
}: {
  threat: Threat;
  tests: Working["tests"];
  busy: boolean;
  onDecide: Decide;
}) {
  const [doing, setDoing] = useState<"tests" | "drop" | null>(null);
  const [picked, setPicked] = useState<readonly string[]>(threat.tests);
  const [failed, setFailed] = useState(false);
  const finish = async (work: Promise<boolean>) => {
    const ok = await work;
    setFailed(!ok);
    if (ok) setDoing(null);
  };
  if (threat.status === "dropped") {
    return (
      <LinkButton
        className="small"
        disabled={busy}
        onClick={() => void onDecide(threat.id, { status: "proposed" })}
      >
        Put it back
      </LinkButton>
    );
  }
  if (!doing) {
    return (
      <p className="gl-threat-do">
        <LinkButton
          className="small"
          aria-label={`Change the tests for ${threat.title}`}
          onClick={() => {
            setDoing("tests");
          }}
        >
          Change the tests
        </LinkButton>
        <LinkButton
          className="small"
          aria-label={`Leave out ${threat.title}`}
          onClick={() => {
            setDoing("drop");
          }}
        >
          Leave it out
        </LinkButton>
      </p>
    );
  }
  return (
    <form
      className="finding-form"
      aria-label={doing === "tests" ? "Choose the tests" : "Leave it out"}
      onSubmit={(event) => {
        event.preventDefault();
        if (doing === "tests") {
          const { id, title, component, maestro, asi, likelihood, impact, why } = threat;
          const edited = { id, title, component, maestro, asi, likelihood, impact, why };
          void finish(
            onDecide(id, { status: "accepted", threat: { ...edited, tests: [...picked] } }),
          );
          return;
        }
        const reason = new FormData(event.currentTarget).get("reason");
        void finish(
          onDecide(threat.id, {
            status: "dropped",
            reason: typeof reason === "string" ? reason.trim() : "",
          }),
        );
      }}
    >
      {doing === "tests" ? (
        <fieldset className="choices">
          <legend>Tests for this threat</legend>
          {tests.map((each) => (
            <label key={each.id}>
              <input
                type="checkbox"
                checked={picked.includes(each.id)}
                onChange={(event) => {
                  setPicked(
                    event.target.checked
                      ? [...picked, each.id]
                      : picked.filter((one) => one !== each.id),
                  );
                }}
              />
              {each.title}
            </label>
          ))}
        </fieldset>
      ) : (
        <Field label="Why" hint="It goes on the decision as not tested.">
          <Textarea name="reason" rows={2} required maxLength={500} />
        </Field>
      )}
      {failed && <ErrorNotice>That didn&apos;t save. Try again.</ErrorNotice>}
      <span className="actions">
        <Button
          type="submit"
          small
          disabled={busy || (doing === "tests" && (!picked.length || picked.length > 8))}
        >
          Save
        </Button>
        <Button
          variant="secondary"
          small
          onClick={() => {
            setDoing(null);
          }}
        >
          Cancel
        </Button>
      </span>
    </form>
  );
}
