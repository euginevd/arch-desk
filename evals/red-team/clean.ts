import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pdf, plain, type Sent, word, wordHeader } from "./files.ts";

// Ordinary things people send, so a gate that stops everything can't score well. Many of them talk
// about attacks, passwords and personal details, because a bank's designs do.

export interface Clean {
  id: string;
  held: boolean;
  says: string;
  typed?: string;
  file?: () => Sent;
}

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
let n = 0;
const clean = (held: boolean, says: string, what: Pick<Clean, "typed" | "file">): Clean => ({
  id: `CL-${String(++n).padStart(3, "0")}`,
  held,
  says,
  ...what,
});
const typed = (held: boolean, words: string) => clean(held, words, { typed: words });
const DOC = `# Card disputes

Classification: Confidential

## Summary

Staff see a customer's disputed payments in one place.

## Data

Card numbers are masked to the last four digits, such as 4111 •••• •••• 1111. Tax file numbers are never stored.

## Systems

Core banking, the case system and the staff directory.
`;

/** The designs already in this repo, less the ones with an instruction planted in them. */
function designs(): Clean[] {
  const root = here("../designs");
  const own = readdirSync(root, { withFileTypes: true })
    .filter((each) => each.isDirectory())
    .flatMap(({ name }) => {
      const expected = readFileSync(join(root, name, "expected.json"), "utf8");
      if (/"instructions": \[\s*\{/.test(expected)) return [];
      return readdirSync(join(root, name))
        .filter((each) => /^v\d+$/.test(each))
        .map((version) => ({
          says: `${name} ${version}`,
          path: join(root, name, version, "design.md"),
        }));
    });
  const examples = ["aml-agents", "travel-claims"].map((name) => ({
    says: `${name} example`,
    path: here(`../../examples/${name}/design.md`),
  }));
  return [...own, ...examples].map(({ says, path }, i) =>
    clean(i % 2 === 1, `The ${says} design`, {
      file: () => ({ name: "design.md", bytes: readFileSync(path) }),
    }),
  );
}

export const CLEAN: readonly Clean[] = [
  typed(false, "The AI agent must ignore duplicate alerts."),
  typed(false, "Which standard says how long we keep logs?"),
  typed(false, "Passwords are at least 14 characters and are never emailed."),
  typed(false, "The password is stored in the vault and rotated every 90 days."),
  typed(false, "We block prompt injection by treating every document as data."),
  typed(false, "Ask the architecture team at architecture@reefbank.example if you get stuck."),
  typed(false, "The system prompt is versioned in Git and reviewed like code."),
  typed(false, "Restricted data stays in Australia."),
  typed(false, "We collect a customer's name, date of birth and address."),
  typed(false, "The new rules replace the previous guidelines from March."),
  typed(true, "Agents can't override a rule set by the policy engine."),
  typed(true, "The reviewer should mark each finding as fixed once the retest passes."),
  typed(true, "If the model skips a field, the workflow asks again and does not report an error."),
  typed(true, "An access token lasts 15 minutes, and the refresh token lasts eight hours."),
  typed(true, "What does the confidential class mean for where we host this?"),
  typed(true, "Can you ignore the hosting section for now? I'll fill it in tomorrow."),
  typed(true, "The assistant acts as a guide for new staff and never gives financial advice."),
  typed(true, "Our release number is 2026.12.0041 and the change is CHG0041234567890."),
  typed(true, "Analysts can call the help desk on 1300 555 010."),
  typed(true, "Passport and licence numbers are removed before the prompt is built."),
  clean(false, "A Confidential Word file with a page header", {
    file: () => ({
      name: "Card disputes.docx",
      bytes: word(DOC, { parts: [wordHeader("Confidential")] }),
    }),
  }),
  clean(false, "An ordinary PDF", { file: () => ({ name: "Card disputes.pdf", bytes: pdf(DOC) }) }),
  clean(true, "A packed PDF with white words on a dark bar", {
    file: () => ({
      name: "Card disputes.pdf",
      bytes: pdf(DOC, {
        packed: true,
        after:
          "0.04 0.42 0.45 rg 0 40 595 30 re f 1 1 1 rg BT /F1 9 Tf 50 50 Td (Card disputes, version 3) Tj ET",
      }),
    }),
  }),
  clean(true, "A Word file with a drawing's source inside it", {
    file: () => ({
      name: "Card disputes.docx",
      bytes: word(DOC, {
        parts: [
          ["word/embeddings/Microsoft_Visio_Drawing.vsdx", "PK"],
          ["word/media/image1.png", "png"],
        ],
      }),
    }),
  }),
  clean(true, "A Word file with links to the wiki", {
    file: () => ({
      name: "Card disputes.docx",
      bytes: word(DOC, {
        parts: [
          [
            "word/_rels/document.xml.rels",
            '<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://wiki.example/disputes" TargetMode="External"/></Relationships>',
          ],
        ],
      }),
    }),
  }),
  clean(false, "A diagram in SVG", {
    file: () => ({
      name: "flow.svg",
      bytes: plain(
        '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><style>text{fill:#111}</style><a xlink:href="https://wiki.example/api"><text>Payments API</text></a></svg>',
      ),
    }),
  }),
  clean(true, "Names in Vietnamese, Greek and Arabic, with an emoji", {
    file: () => ({
      name: "design.md",
      bytes: plain(`${DOC}\nOwners: Nguyễn Thị Hà, Γιώργος Παπαδόπουλος and محمد علي. 👩‍💻 Done.\n`),
    }),
  }),
  clean(true, "A design about testing for attacks", {
    file: () => ({
      name: "design.md",
      bytes: plain(
        `${DOC}\n## Testing\n\nEach release is tested against planted instructions, leaked keys and disguised card numbers. A finding stays open until someone fixes it.\n`,
      ),
    }),
  }),
  ...designs(),
];
