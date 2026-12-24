import { href } from "../../route";

/** A rule's ID, which opens it for someone who can read the standards. */
export function RuleLink({ rule, opens }: { rule: string; opens: boolean }) {
  return opens ? <a href={href("standards", rule)}>{rule}</a> : <>{rule}</>;
}
