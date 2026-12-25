import { Badge, EmptyState } from "@arch-desk/ui";
import type { SupplierCheck } from "../../api";

/** The suppliers the signed design names, and what the rules ask of each that it doesn't show. */
export function SuppliersTab({ check }: { check: SupplierCheck | null }) {
  if (!check) {
    return (
      <EmptyState title="Not checked yet.">
        The lead analyst checks the suppliers the design names, before the decision is drafted.
      </EmptyState>
    );
  }
  const against =
    check.rules === null
      ? "Checked against the published rules."
      : `Checked against version ${String(check.rules)} of the rules.`;
  if (!check.suppliers.length) {
    return <EmptyState title="The design names no suppliers.">{against}</EmptyState>;
  }
  return (
    <>
      <p className="gl-suppliers-note">{against} This only covers what the signed design says.</p>
      <ul className="gl-controls" aria-label="Suppliers">
        {check.suppliers.map((each) => (
          <li key={each.name}>
            <div>
              <h3>{each.name}</h3>
              <p>{each.reliesOn}</p>
              {each.gaps.length > 0 && (
                <ul className="gl-gaps" aria-label={`Missing for ${each.name}`}>
                  {each.gaps.map(({ rule, missing }) => (
                    <li key={`${rule} ${missing}`}>
                      <span className="mono">{rule}</span> {missing}
                    </li>
                  ))}
                </ul>
              )}
              <p>{each.owner ? `Owner: ${each.owner}` : "The design names no owner."}</p>
            </div>
            {each.gaps.length ? (
              <Badge tone="warn">{each.owner ? "Something missing" : "Needs an owner"}</Badge>
            ) : (
              <Badge tone="neutral">Nothing missing</Badge>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
