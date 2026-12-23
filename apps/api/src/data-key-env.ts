import { z } from "zod";

// The key that seals designs and records (vault.ts), as the server and the engine read it from
// their settings. Both need the same one.

const MIN = 32;
const HOW = "Make one with: openssl rand -hex 32";

export const DATA_KEY_ENV = {
  /** Seals designs and records. Lose it and nobody can open them again. */
  DATA_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  /** Keys used before this one, with commas between them. They only open what they sealed. */
  DATA_KEY_OLD: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((key) => key.trim())
        .filter(Boolean),
    ),
};

/** What's wrong with these settings, in words for whoever runs the app, or null. */
export function dataKeyProblem(
  env: {
    ENVIRONMENT: "local" | "aws";
    DATA_KEY?: string | undefined;
    DATA_KEY_OLD: readonly string[];
  },
  /** The other keys, which each do one other job. */
  others: readonly (string | undefined)[],
): string | null {
  if (!env.DATA_KEY) {
    return env.ENVIRONMENT === "local" && !env.DATA_KEY_OLD.length
      ? null
      : `DATA_KEY is needed to seal designs and records. ${HOW}`;
  }
  if ([env.DATA_KEY, ...env.DATA_KEY_OLD].some((key) => key.length < MIN)) {
    return `DATA_KEY must be at least ${String(MIN)} characters. ${HOW}`;
  }
  if (others.includes(env.DATA_KEY)) return "DATA_KEY must differ from the other keys";
  return null;
}
