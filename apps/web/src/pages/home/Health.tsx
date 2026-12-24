import { Badge, Panel } from "@arch-desk/ui";
import type { Check } from "./Running";

/** Each part of the platform and how it is. What needs work comes first. */
export const Health = ({ checks }: { checks: readonly Check[] }) => (
  <Panel title="Platform health" className="ov-health">
    <ul aria-label="Platform health">
      {checks.map(({ name, detail, tone, says, to }) => (
        <li key={name}>
          <span>
            {to ? <a href={to}>{name}</a> : name}
            <small>{detail}</small>
          </span>
          <Badge tone={tone}>{says}</Badge>
        </li>
      ))}
    </ul>
  </Panel>
);
