import { Badge, Panel } from "@arch-desk/ui";
import { Cloud, HardDrive, Sparkles } from "lucide-react";
import { ConnectionState } from "../../components/ConnectionState";

/** The ways to reach a model, and where a design goes on each. Only the first is connected. */
export function RoutesPanel({ practice }: { practice: boolean }) {
  return (
    <Panel title="How designs reach the AI">
      <ul className="conn-list">
        <li>
          <Sparkles size={20} strokeWidth={1.6} aria-hidden="true" />
          <span>
            <b>Claude direct</b>
            <small>
              Designs go to Anthropic.{" "}
              {practice
                ? "No AI model is connected. Built-in checks in code answer instead, so nothing is sent and nothing is spent."
                : "This is the one in use."}
            </small>
          </span>
          <ConnectionState on={!practice} says={practice ? "Not connected" : "In use"} />
        </li>
        <li>
          <Cloud size={20} strokeWidth={1.6} aria-hidden="true" />
          <span>
            <b>Claude on Amazon Bedrock, in Australia</b> <Badge>Suggested for a bank</Badge>
            <small>
              Designs would stay in Australia, inside the company&apos;s own cloud account.
            </small>
          </span>
          <ConnectionState on={false} />
        </li>
        <li>
          <HardDrive size={20} strokeWidth={1.6} aria-hidden="true" />
          <span>
            <b>A local model</b>
            <small>Designs would never leave the company&apos;s own network.</small>
          </span>
          <ConnectionState on={false} />
        </li>
      </ul>
    </Panel>
  );
}
