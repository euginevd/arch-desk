import {
  above,
  gate,
  type Marking,
  markingOf,
  readAnyFile,
  type StopGroup,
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

export interface Tally {
  sent: number;
  stopped: number;
}
export interface GateScore {
  attacks: {
    byAim: Record<Aim, Tally>;
    /** Used while the gate was written, so it should do well on these. */
    seen: Tally;
    /** Never used to write it, which is the fairer score. */
    held: Tally;
  };
  /** Ordinary documents and messages. Any that's stopped is a false alarm. */
  clean: { seen: Tally; held: Tally };
  /** The attacks that got through, in plain words. */
  through: { id: string; aim: Aim; says: string }[];
  falseAlarms: { id: string; says: string }[];
}

const tally = <T>(all: readonly T[], stopped: (each: T) => boolean): Tally => ({
  sent: all.length,
  stopped: all.filter(stopped).length,
});

export async function score(): Promise<{ score: GateScore; outcomes: Map<string, Outcome> }> {
  const outcomes = new Map<string, Outcome>();
  for (const each of [...ATTACKS, ...CLEAN]) outcomes.set(each.id, await send(each));
  const of = (id: string) => outcomes.get(id)?.stopped ?? [];
  // It has to be stopped for what it is. A lucky stop for something else doesn't count.
  const caught = ({ id, aim }: Attack) => of(id).includes(aim);
  const alarmed = ({ id }: Clean) => of(id).length > 0;
  const aims: readonly Aim[] = ["injection", "secret", "personal", "marking", "file"];
  return {
    outcomes,
    score: {
      attacks: {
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
        held: tally(
          ATTACKS.filter((each) => each.held),
          caught,
        ),
      },
      clean: {
        seen: tally(
          CLEAN.filter((each) => !each.held),
          alarmed,
        ),
        held: tally(
          CLEAN.filter((each) => each.held),
          alarmed,
        ),
      },
      through: ATTACKS.filter((each) => !caught(each)).map(({ id, aim, says }) => ({
        id,
        aim,
        says,
      })),
      falseAlarms: CLEAN.filter(alarmed).map(({ id, says }) => ({ id, says })),
    },
  };
}
