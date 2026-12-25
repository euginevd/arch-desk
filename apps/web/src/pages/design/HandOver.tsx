import { Button, Dialog, ErrorNotice, Field, Loading, Select } from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { ReviewApi, ReviewedDesign } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

interface HandOverProps {
  api: ReviewApi;
  page: ReviewedDesign;
  onClose: () => void;
  onDone: (says: string) => Promise<void>;
}

/** Gives the design to another reviewer. The server says who it can go to. */
export function HandOver({ api, page, onClose, onDone }: HandOverProps) {
  const { data: people, error } = useLoaded(
    useCallback(() => api.reviewers(page.id), [api, page.id]),
  );
  const [picked, setPicked] = useState("");
  const change = useChange();
  const to = people?.find((each) => each.id === picked) ?? people?.[0];
  const { architect } = page.team;
  return (
    <Dialog
      title="Hand over this design"
      onClose={onClose}
      actions={
        <>
          <Button
            disabled={change.busy || !to}
            onClick={() =>
              void change.run(async () => {
                if (!to) return;
                await api.handOver(page.id, to.id);
                await onDone(`${to.name} has this design now`);
              })
            }
          >
            Hand over
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>
        {architect ? `${architect} has it now.` : "No reviewer has it yet."} Nothing in the review
        changes.
      </p>
      {!people && !error && <Loading>Finding the other reviewers…</Loading>}
      {people?.length === 0 && <p>There&apos;s no other reviewer who can decide it.</p>}
      {to && (
        <Field label="Next reviewer">
          <Select
            value={to.id}
            data-autofocus
            onChange={(event) => {
              setPicked(event.target.value);
            }}
          >
            {people?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {(change.error ?? error) && <ErrorNotice>{change.error ?? error}</ErrorNotice>}
    </Dialog>
  );
}
