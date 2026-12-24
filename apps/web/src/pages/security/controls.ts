import { Bot, Coins, FileLock2, FileText, KeyRound, type LucideIcon, PenLine } from "lucide-react";
import type { Security } from "../../api";
import { href } from "../../route";
import { usd } from "../settings/money";

// Each protection in plain words. What's the same on every install is held in the server's code, and
// docs/threat-model.md names the file. What can differ comes from the server. Before you change a
// line here, check the code still does it.

type Group = "agents" | "designs" | "decisions" | "people" | "data" | "cost";

export const GROUPS: readonly { id: Group; title: string; Icon: LucideIcon }[] = [
  { id: "agents", title: "What an agent can reach", Icon: Bot },
  { id: "designs", title: "What a design can do to it", Icon: FileText },
  { id: "decisions", title: "Who decides", Icon: PenLine },
  { id: "people", title: "Who gets in", Icon: KeyRound },
  { id: "data", title: "How designs are kept", Icon: FileLock2 },
  { id: "cost", title: "How much it can use", Icon: Coins },
];

export interface Control {
  group: Group;
  name: string;
  says: string;
  /** What shows that it's on. */
  proof: string;
  /** It's off, or someone should look at it. */
  look?: boolean;
  /** The same as something to put right, for a list of what needs doing. */
  problem?: { title: string; says: string };
  /** Instead of On or Off. */
  state?: string;
  /** Where to put it right, and who does when this person can't open it. */
  fix?: { to: string; says: string; who?: string };
}

const SIGN_IN: Record<Security["signIn"], Pick<Control, "says" | "look" | "state" | "problem">> = {
  demo: {
    says: "One-click sign-in is on, so anyone who can open the app can sign in as anyone.",
    look: true,
    problem: {
      title: "One-click sign-in is on",
      says: "Anyone who can open the app can sign in as anyone.",
    },
    state: "One-click",
  },
  passkey: { says: "People use a passkey. There are no passwords to steal." },
  "work-login": { says: "People use their work login, and their roles come from it." },
};

export function controlsOf(facts: Security): Control[] {
  const { planted, tools, failed, keepDays, budget, provider, reviewsAnHour } = facts;
  const settings = href("settings", "model");
  const writes = provider.writingHelp;
  return [
    {
      group: "agents",
      name: "No tools for the AI reviewers",
      says: "They read the parts they're handed and answer. No shell, no web, no files.",
      proof: `${String(tools.architects)} tools across the five`,
      look: tools.architects > 0,
      problem: {
        title: "An AI reviewer has tools it shouldn't have",
        says: "The reviewers should only read what they're handed.",
      },
      ...(tools.architects > 0 && { state: "Look" }),
    },
    {
      group: "agents",
      name: "The assistant only looks things up",
      says: "It sees what the person asking can see. Nothing happens until they confirm it.",
      proof: `${String(tools.assistant)} look-ups, and none changes anything`,
    },
    {
      group: "agents",
      name: "Few ways out",
      says: "Calls go to the AI model, to GitHub, and to an address an architect approved.",
      proof: "The build fails if any other code makes a call",
    },
    {
      group: "designs",
      name: "A design is data",
      says: "It reaches an agent marked as something to read, never as an instruction.",
      proof: planted
        ? `Agents met ${String(planted.met)} planted instructions in the evaluations, and followed ${String(planted.followed)}`
        : "Not checked yet on the model in use",
      ...(!planted
        ? {
            look: true,
            problem: {
              title: "Nobody has checked the model against planted instructions",
              says: "A design could try to instruct it. An evaluation shows whether it obeys.",
            },
            state: "Not checked",
            fix: { to: settings, says: "Check the model" },
          }
        : planted.followed > 0
          ? {
              look: true,
              problem: {
                title: "An agent followed a planted instruction",
                says: "A design got it to do something it shouldn't, in the evaluations.",
              },
              state: "Look",
              fix: { to: href("agents", "scores"), says: "See the scores" },
            }
          : {}),
    },
    {
      group: "designs",
      name: "Code sets the result",
      says: "An agent finds problems. Code works out how serious each one is, and the result.",
      proof: "An agent can't lower a broken must rule",
    },
    {
      group: "designs",
      name: "Every answer is checked",
      says: "Code refuses an answer with the wrong shape, or one that names a rule it wasn't given.",
      proof: "An agent that fails twice stops the review",
    },
    {
      group: "decisions",
      name: "A person signs",
      says: "No agent can sign. A decision needs a human reviewer.",
      proof: `And a sign-in from the last ${String(facts.signMinutes)} minutes`,
    },
    {
      group: "decisions",
      name: "Nobody signs their own",
      says: "Whoever sent a design in can't sign its decision.",
      proof: "The server checks it each time",
    },
    {
      group: "decisions",
      name: "Signed means fixed",
      says: "A signed record can't be changed, and nothing can leave the audit log.",
      proof: "The database refuses both",
    },
    {
      group: "people",
      name: "Sign-in",
      ...SIGN_IN[facts.signIn],
      proof: `${String(failed.week)} failed in the last 7 days`,
    },
    {
      group: "people",
      name: "Roles on every request",
      says: "Each person gets only what their role allows. An admin can't open designs.",
      proof: `Checked by the server. A session ends after ${String(facts.sessionHours)} hours`,
    },
    {
      group: "people",
      name: "Encrypted on the way",
      says: "The web address has to be https, except on one machine.",
      proof: facts.https ? "This address is https" : "This server is set up without it",
      look: !facts.https,
      problem: {
        title: "The web address isn't encrypted",
        says: "Someone on the same network could read what's sent. It needs https.",
      },
    },
    {
      group: "data",
      name: "Sealed where it's stored",
      says: "A design's words and files, its findings and its record are encrypted first.",
      proof: facts.sealed ? "AES-256, with your own key" : "This server has no key set",
      look: !facts.sealed,
      problem: {
        title: "Designs aren't sealed where they're stored",
        says: "Anyone who can read the database can read them. It needs a key.",
      },
    },
    {
      group: "data",
      name: "Deleted on time",
      says:
        keepDays === null
          ? "Designs are kept for good until someone sets a limit."
          : "A design's words and files go, and its signed record stays.",
      proof:
        keepDays === null ? "No limit is set" : `After ${keepDays.toLocaleString("en-AU")} days`,
      look: keepDays === null,
      problem: {
        title: "Designs are kept for good",
        says: "No limit is set on how long their words and files stay.",
      },
      ...(keepDays === null && {
        state: "No limit",
        fix: {
          to: href("settings", "workspace"),
          says: "Set how long to keep designs",
          who: "An admin sets one in Workspace",
        },
      }),
    },
    {
      group: "data",
      name: "The AI provider's terms",
      says: "Nothing goes to the model until an operator confirms what its provider keeps.",
      proof: `${
        provider.confirmed
          ? "Confirmed"
          : provider.waiting
            ? "Waiting for you"
            : "No AI model is connected"
      }${writes ? `. ${writes} helps write designs, and built-in checks review them` : ""}`,
      look: !provider.confirmed,
      // With no model connected there's nothing to confirm yet.
      ...(provider.waiting && {
        problem: {
          title: "The AI provider's terms aren't confirmed",
          says: "Nothing goes to the model until you've read what its provider keeps.",
        },
      }),
      ...(!provider.confirmed && {
        state: provider.waiting ? "Confirm" : "Not needed",
        ...(provider.waiting && { fix: { to: settings, says: "Read and confirm" } }),
      }),
    },
    {
      group: "cost",
      name: "A monthly limit",
      says: "New reviews wait once it's gone.",
      proof:
        budget.monthlyUsd === null
          ? "No limit is set"
          : `${usd(budget.spentUsd)} of ${usd(budget.monthlyUsd)} used`,
      look: budget.monthlyUsd === null,
      problem: {
        title: "There's no monthly spending limit",
        says: "Nothing stops the AI from spending more. With a limit, new reviews wait once it's gone.",
      },
      ...(budget.monthlyUsd === null && {
        state: "No limit",
        fix: { to: settings, says: "Set a monthly limit" },
      }),
    },
    {
      group: "cost",
      name: "Limits for each agent",
      says: "Each one stops at its own number of steps, tokens and minutes.",
      proof: "Held in code. Agents shows each one's",
    },
    {
      group: "cost",
      name: "Limits for each person",
      says: "Nobody can flood it with reviews.",
      proof: `${String(reviewsAnHour.each)} an hour each, ${String(reviewsAnHour.all)} for everyone`,
    },
  ];
}
