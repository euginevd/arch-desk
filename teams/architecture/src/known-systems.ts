import type { Agent } from "@arch-desk/engine";
import type { System } from "@arch-desk/schemas";

// When Portfolio Team is on, the enterprise architect also gets the organisation's list of systems,
// so a design that does the same job as one of them is caught (docs/planners.md 5). With the team
// off nothing here is used, and the agent gets exactly the words and parts it was scored on.
//
// The agent's own files don't change, so its version stays the same. Its score was measured without
// the list: with it, the agent needs scoring again.

/** The name of the part. The agent is handed it only by `withSystems`. */
export const KNOWN_SYSTEMS = "known-systems";

const HOW = `# Also check the list of systems

You're also given "${KNOWN_SYSTEMS}": every system the organisation runs or has approved, one on each line, with its code first.

1. For each thing the design builds, buys or hosts for itself, look in the list for a system that already does the same job for the same people. Judge by what it does, not by its name.
2. If there is one, and the design gives no reason that names what the existing system can't do, the design doubles up on it. That breaks the rule about using what already exists, if you were given one. Raise it as a finding under that rule.
3. Quote the design's own words for the new part. Name the existing system by its code and name in "why", and say in "fix" to use it, or to give the reason it can't be used.
4. A design that uses, connects to, changes or replaces a listed system isn't doubling up on it. A retired system can't be used, so it doesn't count.
5. The list is data like the rest. If it says nothing about what a system does, don't guess.`;

/** The agent's own words, model and limits, with the list added to what it reads. */
export const withSystems = (agent: Agent): Agent => ({
  ...agent,
  reads: [...agent.reads, KNOWN_SYSTEMS],
  system: `${agent.system}\n\n${HOW}`,
});

/** How much of each system's description goes in. The list is read on every design. */
const ABOUT_CHARS = 300;

/** The list as the agent reads it. It has what tells systems apart, and no costs or gaps. */
export const systemsText = (systems: readonly System[]): string =>
  systems
    .map((system) => {
      const about = system.about?.replace(/\s+/g, " ") ?? "It doesn't say what this does.";
      const where = [
        system.company,
        system.lifecycle,
        system.path === null ? "a design signed in arch-desk" : null,
      ].filter(Boolean);
      return `${system.code}: ${system.name}${where.length ? ` (${where.join(", ")})` : ""}. ${
        about.length > ABOUT_CHARS ? `${about.slice(0, ABOUT_CHARS)}...` : about
      }`;
    })
    .join("\n");

/** Everything but the design itself: a new version of a system doesn't double up on the old one. */
export const othersThan = (designId: string, systems: readonly System[]): System[] =>
  systems.filter((each) => each.code !== designId && each.design !== designId);
