import { Button, Field, Textarea } from "@arch-desk/ui";
import { useState } from "react";
import type { RequestResult } from "../../api";
import { RESULTS } from "./words";

/** The gate out of Initiate: the sponsor backs it, or doesn't. */
export function Decide({
  name,
  busy,
  onDecide,
}: {
  name: string;
  busy: boolean;
  onDecide: (result: RequestResult, reasons: string) => void;
}) {
  const [result, setResult] = useState<RequestResult | null>(null);
  const [reasons, setReasons] = useState("");
  return (
    <form
      className="request-sign"
      aria-label="Your answer"
      onSubmit={(event) => {
        event.preventDefault();
        if (result) onDecide(result, reasons.trim());
      }}
    >
      <fieldset>
        <legend>Do you back it?</legend>
        <div className="sign-choices">
          {(Object.keys(RESULTS) as RequestResult[]).map((each) => (
            <label key={each}>
              <input
                type="radio"
                name="result"
                checked={result === each}
                onChange={() => {
                  setResult(each);
                }}
              />
              <b>{RESULTS[each].says}</b>
              <small>{RESULTS[each].means}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label="Your reason"
        hint="It goes on the page, in your name. Whoever asked can read it."
      >
        <Textarea
          rows={2}
          maxLength={2000}
          value={reasons}
          onChange={(event) => {
            setReasons(event.target.value);
          }}
        />
      </Field>
      <div className="request-act">
        <Button type="submit" disabled={busy || !result || !reasons.trim()}>
          Decide as {name}
        </Button>
        <small>
          {!result
            ? "Pick an answer first."
            : !reasons.trim()
              ? "Add your reason first."
              : "This can't be changed later."}
        </small>
      </div>
    </form>
  );
}
