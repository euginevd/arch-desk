import { UserRound, UserRoundPen } from "lucide-react";

/** A person in a picture, drawn unlike an AI agent. `signs` is the one who makes the decision. */
export function PersonIcon({ signs }: { signs?: boolean | undefined }) {
  const Icon = signs ? UserRoundPen : UserRound;
  return (
    <span className="person-icon" aria-hidden="true">
      <Icon strokeWidth={1.6} />
    </span>
  );
}
