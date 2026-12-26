import { madeUp } from "@arch-desk/checks";
import {
  type Agent,
  type LanguageModel,
  loadTeam,
  ModelRefused,
  resolveAgent,
  runAgent,
  type Team,
  withPicks,
} from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";
import { APP_AGENTS } from "./desk-agent.ts";
import { type Answers, ANSWERS, ASKS, KINDS, type Kind } from "./early-check.ts";
import type { JobHandler } from "./loop.ts";
import { REQUEST_TURN, requests } from "./requests.ts";
import { secret } from "./vault.ts";
import { findWorker } from "./workers.ts";

// The talk on a new request (docs/requests.md), in the engine. Someone says what the problem is, and
// the agent works out what kind of request it is and asks for what's missing, one thing at a time. It
// has no tools. Code finds what could fit first, and the agent picks what does, before it asks. Each answer it fills in carries the person's own words, code checks they said them, and
// code still works out the page. It can't send a request: only the person can.

export const REQUEST_HELPER = "request-helper";
/** The job that answers one thing said. Its ref is the turn's id. */
export { REQUEST_TURN };
export const TALK_COULD_NOT =
  "The desk couldn't answer that. Say it another way, or pick an answer below.";
export const TALK_LIMIT =
  "The desk has reached its usage limit for now, so pick the answers yourself below.";

let agents: Team | null = null;
export const requestHelper = (): Agent =>
  resolveAgent((agents ??= withPicks(loadTeam(APP_AGENTS))), REQUEST_HELPER);

const KIND_MEANS: Record<Kind, string> = {
  new: "Something that isn't here yet, or a problem with no answer in mind",
  upgrade: "A change to something they have, or a newer version of it",
  tool: "A product to buy",
  service: "Something the business would offer its customers or staff",
  replacement: "Something to take the place of what they have",
  retire: "Switching off something they have, with nothing new in its place",
};
/** What each answer means. A new one has to be added here, or this won't compile. */
const MEANS: {
  [K in keyof typeof ANSWERS]: {
    about: string;
    answers: Record<(typeof ANSWERS)[K][number], string>;
  };
} = {
  cost: {
    about: "Roughly what a fix would cost",
    answers: {
      "under-50k": "Under $50,000",
      "50k-500k": "$50,000 to $500,000",
      "over-500k": "More than $500,000",
      unknown: "They don't know yet",
    },
  },
  data: {
    about: "The most private information it would touch",
    answers: {
      none: "Nothing private",
      internal: "Internal documents",
      personal: "People's details, such as names and addresses",
      sensitive: "Health or money details, such as accounts and payments",
      unknown: "They don't know yet",
    },
  },
  reliedOnBy: {
    about: "Who would rely on it",
    answers: {
      team: "One team",
      organisation: "Staff in many teams",
      customers: "Customers",
      unknown: "They don't know yet",
    },
  },
  change: {
    about: "What's being changed",
    answers: {
      version: "A newer version of the same thing",
      features: "It would do something new",
      data: "It would hold or share more information",
      place: "It would run somewhere else",
      unknown: "They don't know yet",
    },
  },
  vendor: {
    about: "Whether the organisation already buys from the vendor",
    answers: {
      known: "It does",
      new: "The vendor would be new",
      unknown: "Nobody has picked a vendor yet",
    },
  },
};

/** The most it can put on the page. */
const FITS = 9;
const KEYS = Object.keys(ANSWERS) as (keyof Answers)[];
const plain = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

/** What it hands over. An answer the person never gave is turned down, and so is a made-up name. */
export const talkSchema = (given: {
  said: readonly string[];
  answers: Answers;
  sponsors: readonly { id: string }[];
  /** What code found, by id. It can pick from these and nothing else. */
  found?: readonly { id: string }[];
}) => {
  const all = given.said.map(plain);
  return z
    .strictObject({
      kind: z.enum(KINDS),
      title: z.string().trim().min(3).max(120),
      answers: z
        .array(
          z.strictObject({
            about: z.enum(KEYS as [keyof Answers, ...(keyof Answers)[]]),
            is: z.string(),
            /** The person's own words it rests on, copied exactly. */
            from: z.string().trim().min(1).max(500),
          }),
        )
        .max(KEYS.length),
      worth: z
        .strictObject({
          times: z.number().positive().max(10_000_000),
          per: z.enum(["day", "week", "month", "year"]),
          minutes: z.number().positive().max(100_000),
          hourly: z.number().positive().max(10_000).nullable(),
          /** Their own words for each number, copied exactly. */
          from: z.array(z.string().trim().min(1).max(500)).min(1).max(4),
        })
        .nullable(),
      fits: z
        .array(z.strictObject({ id: z.string(), why: z.string().trim().min(3).max(220) }))
        .max(FITS),
      sponsor: z.string().nullable(),
      asks: z.enum(["sponsor", "worth", ...KEYS]).nullable(),
      say: z.string().trim().min(1).max(600),
    })
    .superRefine((talk, c) => {
      const no = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      for (const { about, is, from } of talk.answers) {
        if (!(ANSWERS[about] as readonly string[]).includes(is)) {
          no("answers", `${about} can only be ${ANSWERS[about].join(", ")}`);
        }
        if (!all.some((each) => each.includes(plain(from)))) {
          no("answers", `They never said "${from}". Copy their words exactly, or leave it out`);
        }
      }
      for (const from of talk.worth?.from ?? []) {
        if (!all.some((each) => each.includes(plain(from)))) {
          no("worth", `They never said "${from}". Copy their words exactly, or use null`);
        }
      }
      for (const { id } of talk.fits) {
        if (!given.found?.some((each) => each.id === id)) no("fits", `${id} isn't in found`);
      }
      const made = madeUp(talk.title, given.said.join("\n"));
      if (made.length) no("title", `Nobody gave ${made.join(" or ")}. Use their words`);
      if (talk.sponsor && !given.sponsors.some(({ id }) => id === talk.sponsor)) {
        no("sponsor", "That isn't one of the sponsors");
      }
      const missing = ASKS[talk.kind].filter(
        (key) => !given.answers[key] && !talk.answers.some(({ about }) => about === key),
      );
      // What the problem costs is worth asking about first, while they're telling you about it.
      if (missing.length && talk.asks !== "worth" && !missing.some((key) => key === talk.asks)) {
        no("asks", `Still missing: ${missing.join(", ")}. Ask for one of them`);
      }
      if (!missing.length && talk.asks && talk.asks !== "sponsor" && talk.asks !== "worth") {
        no("asks", "They've answered that already");
      }
      if ((talk.say.match(/\?/g) ?? []).length > 1) no("say", "Ask one question at a time");
    });
};
export type Talked = z.infer<ReturnType<typeof talkSchema>>;

interface Turn {
  id: string;
  request_id: string;
  said: string;
  reply: string | null;
  status: "waiting" | "done" | "failed";
}

/** Answers one thing someone said about their request. */
export function requestTalker(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string, problem = TALK_COULD_NOT, tokens = 0) =>
    tx.query(
      `UPDATE request_turns SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
        WHERE id = $1 AND status = 'waiting'`,
      [id, problem, tokens],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<Turn & { asked_by: string }>(
        `SELECT t.*, r.asked_by FROM request_turns t JOIN requests r ON r.id = t.request_id
          WHERE t.org_id = $1 AND t.request_id = (SELECT request_id FROM request_turns WHERE id = $2)
          ORDER BY t.asked_at, t.id`,
        [job.orgId, job.ref],
      );
      const turn = rows.find((each) => each.id === job.ref);
      if (turn?.status !== "waiting") return;
      const failed = (error: string, problem?: string, tokens?: number) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await fail(tx, turn.id, problem, tokens);
        });
      const store = requests(db);
      const worker = await findWorker(db, turn.asked_by);
      const request =
        worker?.orgId === job.orgId ? await store.open(worker, turn.request_id) : null;
      if (!worker || request?.status !== "open") {
        await failed("The request has moved on.");
        return;
      }
      const [sponsors, found] = await Promise.all([
        store.sponsors(worker),
        store.couldFit(worker, request.id),
      ]);
      const { kind, title, answers, namedSponsor, costs } = request;
      const agent = requestHelper();
      let run;
      try {
        run = await runAgent({
          agent,
          model: context.meter(opts.modelFor(agent), agent.name),
          signal: context.signal,
          input: {
            said: turn.said,
            earlier: rows
              .filter((each) => each !== turn)
              .map(({ said, reply }) => ({ said, youSaid: reply })),
            known: title ? { kind, title, answers, costs, sponsor: namedSponsor } : "Nothing yet.",
            kinds: KINDS.map((id) => ({ id, means: KIND_MEANS[id], hasToSay: ASKS[id] })),
            questions: MEANS,
            sponsors,
            found,
            // Who asked and how it went. What they wrote is theirs, so the agent isn't given it.
            past: request.page.duplicates.map(({ id, by, at, outcome }) => ({
              ...{ id, by, on: at.slice(0, 10), outcome },
            })),
          },
          output: talkSchema({ said: rows.map(({ said }) => said), answers, sponsors, found }),
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await failed(error.message);
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        const spent =
          run.refusal === "model-failed" &&
          /credit balance|Claude plan|usage limits?|spend limit|rate limit|quota/i.test(
            run.problem,
          );
        await failed(run.problem, spent ? TALK_LIMIT : undefined, run.tokens.total);
        return;
      }
      const { answer: talk, agent: by, model, tokens } = run;
      await context.finish({ status: "done" }, async (tx) => {
        const kept = await requests(tx).heard(worker, turn.request_id, {
          ...{ kind: talk.kind, title: talk.title, sponsor: talk.sponsor },
          answers: Object.fromEntries(talk.answers.map(({ about, is }) => [about, is])),
          worth: talk.worth && {
            ...{ times: talk.worth.times, per: talk.worth.per },
            ...{ minutes: talk.worth.minutes, hourly: talk.worth.hourly },
          },
          // A reason that names something nobody gave goes. What it's about stays.
          picks: talk.fits.map(({ id, why }) => {
            const from = JSON.stringify([rows.map(({ said }) => said), found]);
            return { id, why: madeUp(why, from).length ? null : why };
          }),
        });
        // They sent it or closed it meanwhile, so nothing changes under it.
        if (!kept) {
          await fail(tx, turn.id, undefined, tokens.total);
          return;
        }
        await tx.query(
          `UPDATE request_turns SET status = 'done', reply = $2, answered_by = $3, model = $4,
                  tokens = $5, ended_at = now() WHERE id = $1 AND status = 'waiting'`,
          [turn.id, secret(talk.say), by, model, tokens.total],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
