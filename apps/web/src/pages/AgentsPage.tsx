import { EmptyState, PageHeader } from "@arch-desk/ui";

/** Each agent's version and how accurate it is. */
export function AgentsPage() {
  return (
    <>
      <PageHeader
        title="Agents"
        line="Each agent's version and accuracy score, tested on known problems."
      />
      <EmptyState title="No scores yet.">
        Each agent shows here with its version once it has been tested.
      </EmptyState>
    </>
  );
}
