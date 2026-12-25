import {
  Button,
  ButtonLink,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  LevelBadge,
  Select,
  Textarea,
} from "@arch-desk/ui";
import type { SubmitEvent } from "react";
import type { FindingLevel, Miss, ReviewApi, ReviewedDesign } from "../../api";
import { missExportUrl } from "../../api/review";
import { useChange } from "../../use-loaded";
import { agentLabel, at } from "./words";

const WHOLE = "The whole design";

interface MissDialogProps {
  api: ReviewApi;
  page: ReviewedDesign;
  reviewId: string;
  onClose: () => void;
  onDone: (says: string) => Promise<void>;
}

/** Records a problem none of the agents raised. */
export function MissDialog({ api, page, reviewId, onClose, onDone }: MissDialogProps) {
  const change = useChange();
  const agents = (page.review?.agents ?? []).filter((each) => each.name !== "chief-architect");
  const headings = [...new Set(page.sections.map((each) => each.heading).filter(Boolean))];

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const said = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    void change.run(async () => {
      await api.recordMiss(reviewId, {
        title: said("title"),
        where: said("where"),
        quote: said("quote"),
        level: said("level") as FindingLevel,
        agent: said("agent"),
        rule: said("rule").toUpperCase() || null,
        why: said("why"),
        fix: said("fix") || null,
      });
      await onDone("Recorded the missed problem");
    });
  };
  return (
    <Dialog title="Record a missed problem" onClose={onClose}>
      <p>
        It goes to the people who look after the agents. It doesn&apos;t change this review or its
        decision.
      </p>
      <form className="miss-form" aria-label="A missed problem" onSubmit={submit}>
        <Field label="What's the problem?">
          <Input name="title" required maxLength={300} data-autofocus />
        </Field>
        <Field label="Where is it?">
          <Select name="where" defaultValue={headings[0] ?? WHOLE}>
            {headings.map((each) => (
              <option key={each}>{each}</option>
            ))}
            <option>{WHOLE}</option>
          </Select>
        </Field>
        <Field
          label="The design's exact words"
          hint="Copy one passage from the design, 12 letters or more."
        >
          <Textarea name="quote" rows={2} required minLength={12} maxLength={4000} />
        </Field>
        <div className="pair">
          <Field label="How serious?">
            <Select name="level" defaultValue="medium">
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </Field>
          <Field label="Who should have found it?" hint="Each one reads only part of a design.">
            <Select name="agent" required defaultValue="">
              <option value="" disabled>
                Choose a reviewer
              </option>
              {agents.map((each) => (
                <option key={each.name} value={each.name}>
                  {each.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Rule it breaks (optional)" hint="Its id, such as STD-001.">
          <Input name="rule" mono pattern="[A-Za-z]{2,5}-[0-9]{3,4}" />
        </Field>
        <Field label="Why does it matter?">
          <Textarea name="why" rows={2} required maxLength={4000} />
        </Field>
        <Field label="What would fix it? (optional)">
          <Textarea name="fix" rows={2} maxLength={4000} />
        </Field>
        {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
        <div className="actions">
          <Button type="submit" disabled={change.busy}>
            Record it
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** What was missed, each with the file that becomes a test design. */
export function Misses({ misses }: { misses: readonly Miss[] }) {
  if (!misses.length) return null;
  return (
    <section className="misses" aria-labelledby="misses">
      <h3 id="misses">What the agents missed</h3>
      <p className="muted small">
        Each one can become an evaluation case, so the same mistake is caught next time. The file
        holds this real design: change every name and number before it goes into a repo.
      </p>
      <ul className="rows">
        {misses.map((miss) => (
          <li key={miss.id}>
            <span>
              <LevelBadge level={miss.level} /> {miss.title}
              <small>
                {agentLabel(miss.agent)}, {miss.where}. Recorded by {miss.by}, {at(miss.at)}
              </small>
            </span>
            <ButtonLink variant="secondary" small href={missExportUrl(miss.id)} download>
              Get the file
            </ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
