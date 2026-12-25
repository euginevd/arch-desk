import { Badge, Panel } from "@arch-desk/ui";
import { Cloud, HardDrive, Sparkles } from "lucide-react";
import { ConnectionState } from "../../components/ConnectionState";

/** The ways to reach a model, and where a design goes on each. Only the first can be connected. */
export function RoutesPanel({
  practice,
  writingHelp,
  onPlan,
}: {
  practice: boolean;
  /** The model that helps write a design while built-in checks review it, or null. */
  writingHelp: string | null;
  /** Everything runs on the owner's Claude subscription. */
  onPlan: boolean;
}) {
  const writes = practice ? writingHelp : null;
  return (
    <Panel title="How designs reach the AI">
      <ul className="conn-list">
        <li>
          <Sparkles size={20} strokeWidth={1.6} aria-hidden="true" />
          <span>
            <b>Claude direct</b>
            <small>
              {writes
                ? `${writes} helps people write a design, so their notes and the design they're writing go to Anthropic. Reviews don't use it: built-in checks in code answer those.`
                : practice
                  ? "No AI model is connected. Built-in checks in code answer instead, so nothing is sent and nothing is spent."
                  : onPlan
                    ? "Everything runs on your Claude subscription. Designs go to Anthropic, and the API key isn't used."
                    : "Designs go to Anthropic. This is the one in use."}
            </small>
          </span>
          <ConnectionState
            on={!practice || writes !== null}
            says={writes ? "Writing help only" : practice ? "Not connected" : "In use"}
          />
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
