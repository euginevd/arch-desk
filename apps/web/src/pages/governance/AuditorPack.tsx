import { ButtonLink, ErrorNotice, Field, Input, Loading, Panel, Select } from "@arch-desk/ui";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { auditorPackUrl, type DecisionRow } from "../../api";
import { count } from "../decisions/words";
import { type Period, quarters, signedDay } from "./periods";

const OWN = "own";

interface AuditorPackProps {
  /** Every signed decision, or null while they load. */
  signed: readonly DecisionRow[] | null;
  error: string | null;
}

/** The evidence for every decision signed in a period, as one file. */
export function AuditorPack({ signed, error }: AuditorPackProps) {
  const recent = useMemo(() => quarters(), []);
  const [picked, setPicked] = useState("0");
  const [own, setOwn] = useState<Period>({ from: "", to: "" });
  const days = (signed ?? []).flatMap(({ record }) =>
    record.signature ? [signedDay(record.signature.at)] : [],
  );
  const within = ({ from, to }: Period) =>
    from && to ? days.filter((each) => each >= from && each <= to).length : 0;
  const period = picked === OWN ? own : (recent[Number(picked)] ?? own);
  const n = within(period);
  return (
    <Panel title="Auditor pack" className="gov-pack">
      <p>
        One zip with a list of the decisions signed in a period, each one&apos;s evidence pack as it
        was at signing, and fingerprints to check them by.
      </p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!signed && !error && <Loading>Counting the signed decisions…</Loading>}
      {signed && (
        <>
          <div className="gov-period">
            <Field label="Period">
              <Select
                value={picked}
                onChange={(event) => {
                  setPicked(event.target.value);
                }}
              >
                {recent.map((each, i) => (
                  <option key={each.from} value={i}>
                    {each.label} ({within(each)})
                  </option>
                ))}
                <option value={OWN}>Choose the dates</option>
              </Select>
            </Field>
            {picked === OWN && (
              <>
                <Field label="First day">
                  <Input
                    type="date"
                    value={own.from}
                    onChange={(event) => {
                      setOwn({ ...own, from: event.target.value });
                    }}
                  />
                </Field>
                <Field label="Last day">
                  <Input
                    type="date"
                    value={own.to}
                    onChange={(event) => {
                      setOwn({ ...own, to: event.target.value });
                    }}
                  />
                </Field>
              </>
            )}
          </div>
          {n > 0 ? (
            <ButtonLink href={auditorPackUrl(period)} download>
              <Download size={16} strokeWidth={1.75} aria-hidden="true" />
              Download {count(n, "decision")}
            </ButtonLink>
          ) : (
            <p className="muted small" role="status">
              {!days.length
                ? "Nothing has been signed yet. The first signed decision will show here."
                : !period.from || !period.to
                  ? "Pick a first and a last day."
                  : period.from > period.to
                    ? "The first day has to come before the last."
                    : "No decision was signed in that period."}
            </p>
          )}
          <p className="muted small">
            Go-live decisions aren&apos;t in it. Each download is logged.
          </p>
        </>
      )}
    </Panel>
  );
}
