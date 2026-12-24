import { Button, ErrorNotice, Field, Notice, Textarea } from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { GoLiveResult, GoLiveSigning, Working } from "../../api";
import { useChange } from "../../use-loaded";
import { Conditions, filled, type Row } from "../design/SignForm";
import { RESULT } from "./words";

interface SignFormProps {
  working: Working;
  draft: NonNullable<Working["draft"]>;
  name: string;
  onSign: (decision: GoLiveSigning) => Promise<void>;
}

const RESULTS: readonly GoLiveResult[] = ["go", "go-with-conditions", "no-go"];

/** Where a named architect makes the go-live decision. The evidence limits what it can be. */
export function SignForm({ working, draft, name, onSign }: SignFormProps) {
  const { allowed, cantSign, untested } = working;
  const [result, setResult] = useState<GoLiveResult>(allowed[0] ?? "no-go");
  const [conditions, setConditions] = useState<Row[]>(
    draft.conditions.map((each, key) => ({ ...each, key })),
  );
  const [reasons, setReasons] = useState("");
  const [wrong, setWrong] = useState(draft.design?.wrong ?? false);
  const [why, setWhy] = useState(draft.design?.wrong ? draft.design.why : "");
  const change = useChange();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void change.run(() =>
      onSign({
        result,
        reasons: reasons.trim(),
        conditions: result === "go-with-conditions" ? filled(conditions) : [],
        designWrong: result === "no-go" && wrong ? why.trim() : null,
      }),
    );
  };
  if (cantSign) {
    return (
      <div className="sign-form gl-cant">
        <Notice tone="warn">{cantSign}</Notice>
      </div>
    );
  }
  return (
    <form className="sign-form" aria-label="The decision" onSubmit={submit}>
      <fieldset className="choices sign-choices">
        <legend className="visually-hidden">Your decision</legend>
        {RESULTS.map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="result"
              checked={result === each}
              disabled={!allowed.includes(each)}
              onChange={() => {
                setResult(each);
              }}
            />
            {RESULT[each]}
          </label>
        ))}
        {allowed.length < RESULTS.length && (
          <p className="muted small">
            {!allowed.includes("go-with-conditions")
              ? "A high finding is still open, so it can only be a no-go."
              : untested.length
                ? "Something wasn't tested, so it can't be a plain go."
                : "Something isn't fixed or settled, so it can't be a plain go."}
          </p>
        )}
      </fieldset>
      {result === "go-with-conditions" && (
        <Conditions rows={conditions} needed owner="" onChange={setConditions} />
      )}
      {result === "no-go" && (
        <div className="gl-wrong">
          <label>
            <input
              type="checkbox"
              checked={wrong}
              onChange={(event) => {
                setWrong(event.target.checked);
              }}
            />
            <span>
              The design itself is wrong
              <small>It goes back to its team for a new version.</small>
            </span>
          </label>
          {wrong && (
            <Field label="What's wrong with it">
              <Textarea
                rows={3}
                required
                maxLength={1000}
                value={why}
                onChange={(event) => {
                  setWhy(event.target.value);
                }}
              />
            </Field>
          )}
        </div>
      )}
      <Field label="Your reasons" hint="They go on the record, in your name.">
        <Textarea
          rows={3}
          required
          maxLength={2000}
          value={reasons}
          onChange={(event) => {
            setReasons(event.target.value);
          }}
        />
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <div className="sign-foot">
        <Button type="submit" disabled={change.busy}>
          Sign as {name}
        </Button>
      </div>
    </form>
  );
}
