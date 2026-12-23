import type { ZodError } from "zod";

/** Something the person or their agent can put right. Its message is all they see. */
export class Refused extends Error {}

/** Where the command runs, so tests can run it with no process of their own. */
export interface World {
  cwd: string;
  env: NodeJS.ProcessEnv;
  now: () => string;
  say: (line: string) => void;
}

/** What's wrong with an answer, one line each. */
export const problemsIn = (error: ZodError): string =>
  error.issues
    .slice(0, 20)
    .map((issue) => `- ${issue.path.join(".") || "the answer"}: ${issue.message}`)
    .join("\n");

/** Said whenever a review can't start for want of rules. arch-desk ships with none of its own. */
export const HOW_TO_CONNECT = `Connect the organisation's rules first, with the connect command:
- a GitHub repo: connect owner/repo
- a folder on this computer: connect ./path/to/rules
The rules sit in principles/, standards/ and patterns/. A private repo works if you can already open it with git or gh.
To try arch-desk with sample rules, connect euginevd/reef-architecture.`;
