import {
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  Loading,
  Select,
  Textarea,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { Api, FindingLevel, ReviewedDesign } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

const WHOLE = "The whole design";

interface AddFindingProps {
  api: Api["review"];
  standards: Api["rules"]["standards"];
  page: ReviewedDesign;
  decisionId: string;
  onClose: () => void;
  onDone: (says: string) => Promise<void>;
}

/** Adds a finding the agents didn't raise. It counts towards the decision like any other. */
export function AddFinding(props: AddFindingProps) {
  const { api, standards, page, decisionId, onClose, onDone } = props;
  const { data, error } = useLoaded(standards);
  const [rule, setRule] = useState("");
  const [level, setLevel] = useState<FindingLevel>("medium");
  const [quoted, setQuoted] = useState(true);
  const change = useChange();
  const rules = [...(data?.rules ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  const must = rules.find((each) => each.id === rule)?.strength === "must";
  const headings = [...new Set(page.sections.map((each) => each.heading).filter(Boolean))];

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const said = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    void change.run(async () => {
      await api.addFinding(decisionId, {
        title: said("title"),
        rule,
        where: said("where"),
        evidence: quoted
          ? { kind: "quoted", quote: said("evidence") }
          : { kind: "worked-out", reasoning: said("evidence") },
        level: must ? "high" : level,
        why: said("why"),
        fix: said("fix"),
      });
      await onDone("Added your finding");
    });
  };
  return (
    <Dialog title="Add a finding" onClose={onClose}>
      <p>It joins the agents&apos; findings, in your name, and counts towards the decision.</p>
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !data ? (
        <Loading>Loading the standards…</Loading>
      ) : (
        <form className="miss-form" aria-label="A finding" onSubmit={submit}>
          <Field label="What's the problem?">
            <Input name="title" required maxLength={300} data-autofocus />
          </Field>
          <Field
            label="Which standard does it miss?"
            hint={must ? "It's a must, so missing it is high." : undefined}
          >
            <Select
              required
              value={rule}
              onChange={(event) => {
                setRule(event.target.value);
              }}
            >
              <option value="">Pick a standard</option>
              {rules.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.id} {each.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="pair">
            <Field label="Where is it?">
              <Select name="where" defaultValue={headings[0] ?? WHOLE}>
                {headings.map((each) => (
                  <option key={each}>{each}</option>
                ))}
                <option>{WHOLE}</option>
              </Select>
            </Field>
            <Field label="How serious?">
              <Select
                disabled={must}
                value={must ? "high" : level}
                onChange={(event) => {
                  setLevel(event.target.value as FindingLevel);
                }}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
          </div>
          <Field label="What shows it?">
            <Select
              value={quoted ? "quoted" : "missing"}
              onChange={(event) => {
                setQuoted(event.target.value === "quoted");
              }}
            >
              <option value="quoted">Words in the design</option>
              <option value="missing">Something it leaves out</option>
            </Select>
          </Field>
          <Field
            label={quoted ? "The design's exact words" : "What's missing"}
            hint={quoted ? "Copy one passage from the design, 12 letters or more." : undefined}
          >
            <Textarea
              name="evidence"
              rows={2}
              required
              minLength={quoted ? 12 : 1}
              maxLength={4000}
            />
          </Field>
          <Field label="Why does it matter?">
            <Textarea name="why" rows={2} required maxLength={4000} />
          </Field>
          <Field label="What would fix it?">
            <Textarea name="fix" rows={2} required maxLength={4000} />
          </Field>
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
          <div className="actions">
            <Button type="submit" disabled={change.busy}>
              Add it
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
