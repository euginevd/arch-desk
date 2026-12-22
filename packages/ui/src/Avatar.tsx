import { classes } from "./classes";

/** "Alex Reid" is AR. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

interface AvatarProps {
  name: string;
  /** Round for a person, square for an agent or a company. */
  shape?: "round" | "square";
}

/** Initials beside a name that's already written out, so screen readers skip it. */
export function Avatar({ name, shape = "round" }: AvatarProps) {
  return (
    <span className={classes("avatar", shape === "square" && shape)} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
