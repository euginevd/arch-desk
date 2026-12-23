import { Systems } from "../../components/Systems";
import type { PageProps } from "../../menu";
import { TestingHeader } from "./TestingHeader";

/** The organisation's AI systems and their sources. A named architect approves each endpoint. */
export function SystemsPart({ api, me }: PageProps) {
  return (
    <>
      <TestingHeader
        me={me}
        part="systems"
        line="Each AI system and what the agents read: its repo, and a test endpoint a named architect approves first."
      />
      <Systems
        api={api.testing}
        canEdit={me.can.includes("testing.connect")}
        canApprove={me.can.includes("testing.run")}
      />
    </>
  );
}
