import { Button, Dialog, ErrorNotice, Field, Select } from "@arch-desk/ui";
import { useState } from "react";
import type { Person, ReviewedTeam, SettingsApi } from "../../api";
import { useChange } from "../../use-loaded";

interface TeamDialogProps {
  api: SettingsApi;
  team: ReviewedTeam;
  people: Person[];
  onClose: () => void;
  onDone: (words: string) => Promise<void>;
}

const REVIEWERS = ["named_architect", "lead_reviewer"];

/** Picks who gets a team's designs first. The server checks they can review. */
export function TeamDialog({ api, team, people, onClose, onDone }: TeamDialogProps) {
  const [picked, setPicked] = useState(team.reviewer ?? "");
  const change = useChange();
  const reviewers = people.filter(({ roles }) => roles.some((role) => REVIEWERS.includes(role)));
  const name = reviewers.find(({ id }) => id === picked)?.name;
  return (
    <Dialog
      title={`Reviewer for ${team.name}`}
      onClose={onClose}
      actions={
        <>
          <Button
            disabled={change.busy || picked === (team.reviewer ?? "")}
            onClick={() =>
              void change.run(async () => {
                await api.setReviewer(team.id, picked || null);
                await onDone(
                  name
                    ? `${name} reviews for ${team.name} now`
                    : `${team.name} has no reviewer now`,
                );
              })
            }
          >
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>
        They get this team&apos;s designs first, including the ones waiting now. Any other reviewer
        can still decide them. A design that was handed over stays where it is.
      </p>
      <Field label="Reviewer">
        <Select
          value={picked}
          data-autofocus
          onChange={(event) => {
            setPicked(event.target.value);
          }}
        >
          <option value="">Nobody</option>
          {reviewers.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </Select>
      </Field>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
    </Dialog>
  );
}
