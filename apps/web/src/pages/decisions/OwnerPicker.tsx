import { Button, ErrorNotice, Field, Select } from "@arch-desk/ui";
import { useState } from "react";
import type { DecisionsApi, Named } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

interface OwnerPickerProps {
  api: Pick<DecisionsApi, "owners">;
  label: string;
  hint: string;
  /** Who it is now. */
  owner: Named | null;
  /** Who can't be named, such as whoever approved the exception. */
  except?: string;
  onPick: (person: string) => Promise<unknown>;
}

/** Names the person who answers for something. The names come from the people who work here. */
export function OwnerPicker({ api, label, hint, owner, except, onPick }: OwnerPickerProps) {
  const { data, error } = useLoaded(api.owners);
  const [picked, setPicked] = useState(owner?.id ?? "");
  const change = useChange();
  const people = (data ?? []).filter((each) => each.id !== except);
  return (
    <form
      className="owner-picker"
      onSubmit={(event) => {
        event.preventDefault();
        void change.run(() => onPick(picked));
      }}
    >
      <Field label={label} hint={hint}>
        <Select
          value={picked}
          onChange={(event) => {
            setPicked(event.target.value);
          }}
        >
          <option value="">{owner ? "Not assigned" : "Pick a person"}</option>
          {people.map(({ id, name, teams }) => (
            <option key={id} value={id}>
              {teams.length ? `${name}, ${teams.join(", ")}` : name}
            </option>
          ))}
        </Select>
      </Field>
      <Button
        type="submit"
        variant="secondary"
        disabled={change.busy || !picked || picked === owner?.id}
      >
        {owner ? "Change owner" : "Assign owner"}
      </Button>
      {(error ?? change.error) && <ErrorNotice>{error ?? change.error}</ErrorNotice>}
    </form>
  );
}
