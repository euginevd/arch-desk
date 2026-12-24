import { createHash } from "node:crypto";
import { zip } from "@arch-desk/checks";
import type { Decision } from "./designs.ts";
import { type Beside, decisionsCsv } from "./register.ts";

// The auditor pack: the evidence for every design decision signed in a period, as one zip. Nothing in
// it is written again. Each evidence pack is the file that was made at signing, byte for byte.

/** More than this and it's a shorter period's job, so one download can't fill the server. */
export const MOST_DECISIONS = 2000;

interface Asked {
  company: string;
  from: string;
  to: string;
  madeBy: string;
  madeAt: string;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** What's in the zip and how to check it, for someone who has never seen arch-desk. */
function readme(
  { company, from, to, madeBy, madeAt }: Asked,
  signed: number,
  without: readonly string[],
): string {
  return [
    `${company}: signed design decisions, ${from} to ${to}`,
    "",
    `Made by ${madeBy} at ${madeAt}. Both days are included, in Sydney time.`,
    "",
    `signed-decisions.csv: all ${String(signed)}, one a row, with the outcome, reasons and signatory,`,
    "  and the conditions and exceptions as they stood when this was made.",
    "evidence-packs: what each decision was signed on, as it was at signing.",
    "SHA256SUMS.txt: each file's fingerprint. Run sha256sum -c SHA256SUMS.txt to check them all.",
    "  Each evidence pack's fingerprint is also in the CSV, as it was recorded at signing.",
    "",
    "Drafts, designs sent back for changes and go-live decisions aren't in here.",
    ...(without.length ? ["", `No evidence pack was kept for ${without.join(", ")}.`] : []),
    "",
  ].join("\n");
}

export function auditorPack(
  asked: Asked,
  decisions: readonly Decision[],
  packs: ReadonlyMap<string, { html: string; sha256: string }>,
  beside: Omit<Beside, "packs">,
): Uint8Array<ArrayBuffer> {
  const ids = decisions.map(({ record }) => record.id);
  const prints = new Map([...packs].map(([id, pack]) => [id, pack.sha256]));
  const files: [name: string, content: string][] = [
    [
      "README.txt",
      readme(
        asked,
        ids.length,
        ids.filter((id) => !packs.has(id)),
      ),
    ],
    ["signed-decisions.csv", decisionsCsv(decisions, { ...beside, packs: prints })],
    ...ids.flatMap((id): [string, string][] => {
      const pack = packs.get(id);
      return pack ? [[`evidence-packs/${id}.html`, pack.html]] : [];
    }),
  ];
  const sums = files.map(([name, content]) => `${sha256(content)}  ${name}\n`).join("");
  return zip([...files, ["SHA256SUMS.txt", sums]]);
}
