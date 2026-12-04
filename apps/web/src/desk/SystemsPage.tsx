import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { useEffect, useState } from "react";
import type { Api } from "../api";
import { Systems } from "../components/Systems";

/** Every customer's AI systems and their sources. The architect approves each test endpoint. */
export function SystemsPage({ api }: { api: Api }) {
  const heading = useFocusHeading();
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
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Systems
        </h1>
        <p className="page-lede">
          Each AI system under review and what the reviewers read: its repository, and a test
          endpoint you approve. Reviews only test endpoints approved here.
        </p>
      </header>
      <Systems api={api} org={null} canEdit canApprove customers={customers} />
    </>
  );
}
