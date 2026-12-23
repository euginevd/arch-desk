import { Button, ButtonLink, Dialog, Notice } from "@arch-desk/ui";
import { Check, Mail, PenLine, ScanSearch } from "lucide-react";
import type { ReactNode } from "react";
import type { Received } from "../api";
import { href } from "../route";
import { AgentIcon } from "./AgentIcon";
import "./UploadDesign.css";

const AGENTS = [
  "chief-architect",
  "enterprise-architect",
  "domain-architect",
  "solution-architect",
  "security-architect",
];

/** What happens next: the architects start, or there's something to add first. */
export function Sent({
  received,
  architect,
  onClose,
}: {
  received: Received;
  /** The named architect who looks after the team. */
  architect?: string | null;
  onClose: () => void;
}) {
  const { id, version, missing, add, waiting } = received;
  const actions = (
    <>
      <ButtonLink href={href("requests", id)} data-autofocus onClick={onClose}>
        Open the design
      </ButtonLink>
      <Button variant="secondary" onClick={onClose}>
        Done
      </Button>
    </>
  );
  if (missing.length) {
    return (
      <Dialog title="It's saved, with something to add" onClose={onClose} actions={actions}>
        <p>
          It's {id}, version {version}. The review can't start until a new version has:
        </p>
        <ul className="submit-add">
          {add.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Dialog>
    );
  }
  return (
    <Dialog title="Your design is in" onClose={onClose} actions={actions}>
      <p>Here's what happens next.</p>
      {waiting && <Notice>{waiting}</Notice>}
      <ol className="submit-next">
        <Next icon={<Check size={16} strokeWidth={2.5} />} done title={`It's in, as ${id}`}>
          It has everything a review needs.
        </Next>
        <Next
          icon={<ScanSearch size={16} strokeWidth={1.75} />}
          agents
          title="Five AI architects read it"
        >
          They check it against your organisation's rules.
        </Next>
        <Next
          icon={<PenLine size={16} strokeWidth={1.75} />}
          title={`${architect ?? "A named architect"} decides`}
        >
          A person signs it, or sends it back with the reasons.
        </Next>
        <Next icon={<Mail size={16} strokeWidth={1.75} />} title="You hear on Home">
          Nothing to do until then.
        </Next>
      </ol>
    </Dialog>
  );
}

function Next({
  icon,
  title,
  done,
  agents,
  children,
}: {
  icon: ReactNode;
  title: string;
  done?: boolean;
  /** Shows who they are. */
  agents?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={done ? "done" : undefined}>
      <span className="submit-dot" aria-hidden="true">
        {icon}
      </span>
      <span>
        <b>{title}</b>
        <small>{children}</small>
        {agents && (
          <span className="submit-agents" aria-hidden="true">
            {AGENTS.map((agent) => (
              <AgentIcon key={agent} agent={agent} />
            ))}
          </span>
        )}
      </span>
    </li>
  );
}
