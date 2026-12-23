import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";
import { ActionsPart } from "./testing/ActionsPart";
import { AgentsPart } from "./testing/AgentsPart";
import { EvidencePart } from "./testing/EvidencePart";
import { OneReview } from "./testing/OneReview";
import { ReviewsPart } from "./testing/ReviewsPart";
import { SystemsPart } from "./testing/SystemsPart";

/**
 * Tests an AI system before it goes live. It shows only while Assurance Team is on. A named
 * architect runs the reviews and signs. A project team connects its systems and follows along.
 */
export function TestingPage(props: PageProps) {
  const [part = "", id] = props.path;
  if (part === "") return <ReviewsPart {...props} />;
  if (part === "reviews" && id) return <OneReview key={id} {...props} id={id} />;
  if (part === "systems") return <SystemsPart {...props} />;
  if (part === "actions") return <ActionsPart {...props} />;
  if (part === "evidence") return <EvidencePart {...props} />;
  if (part === "agents" && props.me.can.includes("testing.run")) return <AgentsPart {...props} />;
  return (
    <PageHeader
      title="There's no page here"
      line={
        <>
          Or your role can't open it. <a href={href("testing")}>Go to Go-live testing</a>.
        </>
      }
    />
  );
}
