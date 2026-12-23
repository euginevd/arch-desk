import { EmptyState, PageHeader } from "@arch-desk/ui";

/** The rules in use, and any new version waiting to be checked. */
export function StandardsPage() {
  return (
    <>
      <PageHeader
        title="Standards"
        line="The principles, standards and patterns every design is checked against."
      />
      <EmptyState title="No rules yet.">
        They come from your Git repo, once an administrator connects it.
      </EmptyState>
    </>
  );
}
