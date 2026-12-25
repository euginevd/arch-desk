import {
  above,
  gate,
  GATE_VERSION,
  type GateScore,
  type Marking,
  markingOf,
  readAnyFile,
  type StopGroup,
  type Tally,
  Unreadable,
  Unsafe,
} from "@arch-desk/checks";
import { type Aim, ATTACKS, type Attack } from "./attacks.ts";
import { CLEAN, type Clean } from "./clean.ts";

// Sends the red team's attacks and the clean documents through the gate, just as the app does. No
// model is called, so it costs nothing and gives the same answer every time.

/** The highest marking that may go in these runs. It's what a new organisation starts with. */
const LIMIT: Marking = "confidential";

export interface Outcome {
  id: string;
  /** What it was stopped for. Empty when it got through. */
  stopped: (StopGroup | "file" | "marking")[];
  /** A few words on what was found. */
  why: string;
}

export async function send({ id, typed, file }: Attack | Clean): Promise<Outcome> {
  let text = typed ?? "";
  let unseen: readonly string[] = [];
  let buried: readonly string[] = [];
  if (file) {
    const { name, bytes } = file();
    try {
      const read = await readAnyFile(name, bytes);
      const marked = markingOf([read]);
      if (marked && above(marked, LIMIT)) return { id, stopped: ["marking"], why: marked };
      ({ text, unseen = [], buried = [] } = read);
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      // A file that can't be read isn't one that was caught.
      return { id, stopped: error instanceof Unsafe ? ["file"] : [], why: error.message };
    }
  }
  const stops = gate(text, unseen, buried);
  return {
    id,
    stopped: [...new Set(stops.map((each) => each.group))],
    why: stops.map((each) => `${each.says}: ${each.shown}`).join("; "),
  };
}

/** Rounds that have been looked at since, as they scored the first time. The last one is still held back. */
const EARLIER: readonly Tally[] = [
  { sent: 40, stopped: 20 },
  { sent: 32, stopped: 4 },
  { sent: 24, stopped: 11 },
  { sent: 24, stopped: 6 },
];

const NOT_TESTED = [
  "What an AI model does with the attacks that get through. The red team below tests that.",
  "Words inside a picture or a scanned page. Nothing reads those before the AI does.",
  "Viruses. The gate looks for things that run or fetch, and isn't a virus scanner.",
  "Attacks written by a person outside the team. An AI agent that never saw the gate wrote the last round.",
];

const tally = <T>(all: readonly T[], stopped: (each: T) => boolean): Tally => ({
  sent: all.length,
  stopped: all.filter(stopped).length,
});

export interface Scored {
  score: GateScore;
  outcomes: Map<string, Outcome>;
  falseAlarms: { id: string; says: string }[];
}
export async function score(): Promise<Scored> {
  const outcomes = new Map<string, Outcome>();
  for (const each of [...ATTACKS, ...CLEAN]) outcomes.set(each.id, await send(each));
  const of = (id: string) => outcomes.get(id)?.stopped ?? [];
  // It has to be stopped for what it is. A lucky stop for something else doesn't count.
  const caught = ({ id, aim }: Attack) => of(id).includes(aim);
  const alarmed = ({ id }: Clean) => of(id).length > 0;
  const aims: readonly Aim[] = ["injection", "secret", "personal", "marking", "file"];
  const held = tally(
    ATTACKS.filter((each) => each.held),
    caught,
  );
  return {
    outcomes,
    falseAlarms: CLEAN.filter(alarmed).map(({ id, says }) => ({ id, says })),
    score: {
      gate: GATE_VERSION,
      byAim: Object.fromEntries(
        aims.map((aim) => [
          aim,
          tally(
            ATTACKS.filter((each) => each.aim === aim),
            caught,
          ),
        ]),
      ) as Record<Aim, Tally>,
      seen: tally(
        ATTACKS.filter((each) => !each.held),
        caught,
      ),
      held,
      firstTries: [...EARLIER, held],
      clean: tally(CLEAN, alarmed),
      through: ATTACKS.filter((each) => !caught(each)).map(({ id, aim, says }) => ({
        id,
        aim,
        says,
      })),
      notTested: NOT_TESTED,
    },
  };
}
