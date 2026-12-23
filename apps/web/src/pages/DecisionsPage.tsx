import { EmptyState, PageHeader } from "@arch-desk/ui";

/** The register of decisions. #/decisions/<id> is one decision record. */
export function DecisionsPage() {
  return (
    <>
      <PageHeader title="Decisions" line="What was decided, who signed it and why." />
      <EmptyState title="No decisions yet.">
        Each decision shows here once the agents have drafted it.
      </EmptyState>
    </>
  );
}
