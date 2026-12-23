import { PageHeader } from "@arch-desk/ui";
import { useEffect, useState } from "react";
import type { Api } from "../api";
import { Systems } from "../components/Systems";

/** Every customer's AI systems and their sources. The architect approves each test endpoint. */
export function SystemsPage({ api }: { api: Api }) {
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    let live = true;
    api.customers().then(
      (data) => {
        if (live) setCustomers(data.customers);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);

  return (
    <>
      <PageHeader
        eyebrow="Architect desk"
        title="Systems"
        line="Each AI system under review and what the reviewers read: its repository, and a test endpoint you approve. Reviews only test endpoints approved here."
      />
      <Systems api={api} org={null} canEdit canApprove customers={customers} />
    </>
  );
}
