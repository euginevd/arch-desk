import { Button, Dialog, ErrorNotice, Field, Input, Select, Textarea } from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { ModelledThreat, ReviewApi, ThreatModel } from "../../api";
import { useChange } from "../../use-loaded";

const LEVELS = ["high", "medium", "low"] as const;
const LEVEL = { high: "High", medium: "Medium", low: "Low" };
type Level = (typeof LEVELS)[number];

interface ThreatFormProps {
  api: ReviewApi;
  design: string;
  model: ThreatModel;
  /** The one to change, or null to add one. */
  threat: ModelledThreat | null;
  onClose: () => void;
  onDone: (says: string) => Promise<void>;
}

/** A security reviewer corrects a threat, or adds one the agent missed. The one before is kept. */
export function ThreatForm({ api, design, model, threat, onClose, onDone }: ThreatFormProps) {
  const [levels, setLevels] = useState<{ likelihood: Level; impact: Level }>({
    likelihood: threat?.likelihood ?? "medium",
    impact: threat?.impact ?? "medium",
  });
  const [open, setOpen] = useState(threat ? threat.missing !== null : true);
  const change = useChange();
  const parts = [
    ...model.assets.map(({ id, name }) => ({ id, name })),
    ...model.boundaries.map(({ id, name }) => ({ id, name })),
    ...model.flows.map(({ id, from, to }) => ({ id, name: `${from} to ${to}` })),
  ];

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const said = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const words = {
      ...levels,
      how: said("how"),
      missing: open ? said("missing") : null,
      test: said("test"),
    };
    void change.run(async () => {
      if (threat) await api.editThreat(design, model.id, threat.id, words);
      else {
        await api.addThreat(design, model.id, {
          ...words,
          title: said("title"),
          at: [said("part")],
          quote: said("quote"),
        });
      }
      await onDone(threat ? `Changed ${threat.id}` : "Added your threat");
      onClose();
    });
  };
  const level = (name: "likelihood" | "impact", label: string) => (
    <Field label={label}>
      <Select
        value={levels[name]}
        onChange={(event) => {
          setLevels({ ...levels, [name]: event.target.value as Level });
        }}
      >
        {LEVELS.map((each) => (
          <option key={each} value={each}>
            {LEVEL[each]}
          </option>
        ))}
      </Select>
    </Field>
  );
  return (
    <Dialog title={threat ? `Change ${threat.id}` : "Add a threat"} onClose={onClose}>
      <form className="miss-form" aria-label="A threat" onSubmit={submit}>
        {!threat && (
          <>
            <Field label="What could go wrong?">
              <Input name="title" required maxLength={300} data-autofocus />
            </Field>
            <Field label="Where is it?">
              <Select name="part">
                {parts.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="The design's exact words"
              hint="Copy one passage from the design, 12 letters or more."
            >
              <Textarea name="quote" rows={2} required minLength={12} maxLength={4000} />
            </Field>
          </>
        )}
        <Field label="How it happens">
          <Textarea name="how" rows={2} required maxLength={4000} defaultValue={threat?.how} />
        </Field>
        <div className="pair">
          {level("likelihood", "How likely?")}
          {level("impact", "How bad?")}
        </div>
        <Field label="Is it answered?">
          <Select
            value={open ? "open" : "answered"}
            onChange={(event) => {
              setOpen(event.target.value === "open");
            }}
          >
            <option value="open">Still open</option>
            <option value="answered">The design answers it</option>
          </Select>
        </Field>
        {open && (
          <Field label="What's still needed?">
            <Textarea
              name="missing"
              rows={2}
              required
              maxLength={4000}
              defaultValue={threat?.missing ?? ""}
            />
          </Field>
        )}
        <Field label="How to check it">
          <Textarea name="test" rows={2} required maxLength={4000} defaultValue={threat?.test} />
        </Field>
        {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
        <div className="actions">
          <Button type="submit" disabled={change.busy}>
            {threat ? "Save" : "Add it"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
