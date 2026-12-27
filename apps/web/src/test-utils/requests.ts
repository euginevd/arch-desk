import { vi } from "vitest";
import type { CasePage, RequestsApi, TrailStep, WorkRequest } from "../api";

/** One request, just raised by Maeve and still open, with nothing found for it yet. */
export const aRequest = (over: Partial<WorkRequest> = {}): WorkRequest => ({
  ...{ id: "R-1", kind: "new", words: "Staff type each address three times", title: "Addresses" },
  ...{ status: "open", result: null, by: "Maeve", at: "2026-12-01T00:00:00.000Z", own: false },
  ...{ sponsor: null, size: null, backs: false, waits: false, case: null, asks: null },
  ...{ trail: [], designs: false, takes: null, talk: [], talks: true, namedSponsor: null },
  answers: {},
  page: { duplicates: [], reuse: [], rules: [], also: [], path: null },
  ...{ rulesVersion: 4, costs: null, casePage: null, caseNeeds: [], caseFailed: false },
  ...{ caseSignedAt: null, approvals: [], records: null, requirements: null },
  ...{ requirementsNeed: [], requirementsDoneAt: null, editsRequirements: false },
  ...{ finishes: false, architect: null, designing: false, draftId: null, designId: null },
  ...{ delivery: null, advice: null, advising: false, notes: [], joined: [], joinedTo: null },
  decided: null,
  ...over,
});

export const ANSWERS = { cost: "under-50k", data: "personal", reliedOnBy: "organisation" };

/** A page with one of everything the early check can find. */
export const aFullPage: WorkRequest["page"] = {
  duplicates: [
    {
      ...{ id: "R-9", kind: "tool", by: "Omar", at: "2026-10-01", outcome: "waiting" },
      because: ["address"],
    },
  ],
  reuse: [
    {
      ...{ id: "crm", kind: "system", name: "Customer record", about: "Holds addresses." },
      ...{ owner: "Head of service", lifecycle: "live", source: "docs/systems.md" },
      ...{ because: ["address"], why: null },
    },
    {
      ...{ id: "D-7", kind: "design", name: "Address lookup", about: "Finds an address." },
      ...{ owner: null, lifecycle: null, source: "D-7", because: [], why: "It does this job." },
    },
  ],
  rules: [
    {
      ...{
        id: "STD-001",
        name: "Data stays in Australia",
        owner: "Privacy",
        text: "Keep it here.",
      },
      ...{ blocks: "Sending it overseas.", source: "std-001.md", because: ["address"], why: null },
    },
  ],
  also: [{ id: "x", name: "Mail room", source: "docs/systems.md" }],
  path: {
    ...{ size: "medium", sizeWhy: "Many teams use it.", review: "full", why: ["Private data."] },
    steps: [{ who: "The sponsor", does: "backs it" }],
  },
};

export const aCase = (over: Partial<NonNullable<WorkRequest["case"]>> = {}) => ({
  ...{ status: "open" as const, writer: "Bridget", writes: false, takes: false },
  ...{ analysts: true, drafting: false, returned: false, ...over },
});

export const aCasePage: CasePage = {
  problem: "Every address is typed three times.",
  options: [
    {
      ...{ kind: "nothing", name: "Do nothing", about: "", risks: "" },
      ...{ once: 0, yearly: 0, saves: 0 },
    },
    {
      ...{ kind: "buy", name: "Buy a tool", about: "One form.", risks: "It may not fit." },
      ...{ once: 10_000, yearly: 5000, saves: 30_000 },
    },
  ],
  ...{ pick: 1, why: "It pays for itself.", measures: "Typed once by June." },
  gaps: ["How many staff do this?"],
};

/** Every step up to this one is done. */
export const aTrail = (now: number, over: Partial<TrailStep> = {}): TrailStep[] =>
  [
    ["Raise it", 0, "Maeve"],
    ["Back it", 0, "Ruth"],
    ["Write the business case", 1, "Bridget"],
    ["Approve the money", 1, "Whoever approves the money"],
    ["Pick it up to design", 3, "A solution architect"],
    ["Put it live", 5, "Ravi"],
    ["Check it delivered", 6, "Ruth"],
  ].map(([name, phase, who], n) => ({
    ...{ name: String(name), phase: Number(phase), who: String(who) },
    state: n < now ? "done" : n === now ? "now" : "next",
    at: n <= now ? "2026-12-02" : null,
    ...(n === now && over),
  }));

/** Every call answers with the request it was given, or the next one in `then`. */
export function fakeRequests(first: WorkRequest, ...then: WorkRequest[]) {
  let now = first;
  const next = () => {
    now = then.shift() ?? now;
    return Promise.resolve(now);
  };
  const moves = [
    ...(["say", "answer", "send", "reuse", "join", "withdraw", "note", "decide"] as const),
    ...(["takeCase", "draftCase", "saveCase", "sendCase", "returnCase", "signCase"] as const),
    ...(["recordApproval", "saveRequirements", "finishRequirements", "pickUp", "take"] as const),
    ...(["raiseChange", "answerChange", "linkMust", "showMet", "confirmMet"] as const),
  ];
  return {
    list: vi.fn(() => Promise.resolve([first])),
    open: vi.fn(() => Promise.resolve(now)),
    start: vi.fn(() => Promise.resolve("R-1")),
    sponsors: vi.fn(() =>
      Promise.resolve([
        { id: "p-ruth", name: "Ruth" },
        { id: "p-tess", name: "Tess" },
      ]),
    ),
    releaseCase: vi.fn(() => Promise.resolve()),
    startDesign: vi.fn(() => Promise.resolve("draft-1")),
    ...(Object.fromEntries(moves.map((each) => [each, vi.fn(next)])) as unknown as Pick<
      RequestsApi,
      (typeof moves)[number]
    >),
  };
}
