/* One design's review page: its text, the agents, the findings, and what a reviewer
   decides. The shapes are the server's, from apps/api/src/design-view.ts. */
import { z } from "zod";
import { at, type Call, type Seen, UNCHANGED } from "./client";
import { StatusSchema } from "./designs";
import { SectionChangeSchema } from "./drafts";
import { ExceptionSchema, OriginSchema, Result as ResultSchema } from "./decisions";

const LevelSchema = z.enum(["high", "medium", "low"]);
export type FindingLevel = z.infer<typeof LevelSchema>;
const PersonSchema = z.object({ id: z.string(), name: z.string() });

const EvidenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quoted"), quote: z.string() }),
  z.object({ kind: z.literal("worked-out"), reasoning: z.string() }),
]);
export type Evidence = z.infer<typeof EvidenceSchema>;

const RuleNamedSchema = z.object({
  ...{ id: z.string(), name: z.string() },
  type: z.enum(["principle", "standard", "pattern"]),
});
export type RuleNamed = z.infer<typeof RuleNamedSchema>;

const AgentSchema = z.object({
  /** Such as "security-architect". */
  name: z.string(),
  label: z.string(),
  ref: z.string().nullable(),
  model: z.string().nullable(),
  status: z.enum(["waiting", "running", "done", "failed"]),
  says: z.string(),
  checked: z.string().nullable(),
  /** The rules it says the design meets, and the ones the design is silent on. */
  rules: z.object({ met: z.array(RuleNamedSchema), silent: z.array(RuleNamedSchema) }).nullish(),
  finishedAt: z.string().nullish(),
  /** The ids of its findings. */
  findings: z.array(z.string()),
});
export type ReviewAgent = z.infer<typeof AgentSchema>;

const DesignFindingSchema = z.object({
  /** F-01, or security-architect/1 while it's provisional. */
  id: z.string(),
  title: z.string(),
  rule: z.string(),
  ruleIs: z
    .object({ name: z.string(), strength: z.enum(["must", "should"]), text: z.string() })
    .nullable(),
  where: z.string(),
  /** The section it sits beside, or null for the whole design. */
  section: z.string().nullable(),
  evidence: EvidenceSchema,
  level: LevelSchema,
  why: z.string(),
  fix: z.string(),
  raisedBy: z.array(z.string()),
  /** The person who added it, when no agent raised it. */
  addedBy: PersonSchema.optional(),
  reasons: z.array(
    z.object({ agent: z.string(), level: LevelSchema, why: z.string(), evidence: EvidenceSchema }),
  ),
  status: z.enum(["open", "fixed", "accepted"]),
  /** True until the chief reviewer joins the draft. */
  provisional: z.boolean(),
  claim: z
    .object({
      version: z.number(),
      note: z.string(),
      by: z.string(),
      at: z.string(),
      /** A later version's review has looked, so `status` is the answer. */
      checked: z.boolean(),
    })
    .nullable(),
  exception: z
    .object({
      id: z.string(),
      acceptedBy: PersonSchema,
      endsOn: z.string(),
      reason: z.string(),
      state: z.enum(["current", "ending", "ended", "closed"]),
    })
    .nullable(),
  questions: z.number(),
  /** Only for a reviewer. */
  mark: z
    .object({ right: z.boolean(), note: z.string().nullable(), by: z.string(), at: z.string() })
    .nullable(),
});
export type DesignFinding = z.infer<typeof DesignFindingSchema>;

const NewMissSchema = z.object({
  /** null when no rule covers it. */
  rule: z.string().nullable(),
  level: LevelSchema,
  agent: z.string(),
  title: z.string(),
  where: z.string(),
  quote: z.string(),
  why: z.string(),
  fix: z.string().nullable(),
});
export type NewMiss = z.infer<typeof NewMissSchema>;
const MissSchema = NewMissSchema.extend({ id: z.string(), by: z.string(), at: z.string() });
export type Miss = z.infer<typeof MissSchema>;

const DesignConditionSchema = z.object({ text: z.string(), owner: z.string(), dueOn: z.string() });
export type DesignCondition = z.infer<typeof DesignConditionSchema>;

const DraftSchema = z.object({
  result: ResultSchema,
  summary: z.string(),
  conditions: z.array(DesignConditionSchema),
  openPoints: z.array(
    z.object({
      kind: z.enum(["disagreement", "open-finding", "gap"]),
      findingId: z.string().optional(),
      text: z.string(),
    }),
  ),
  tradeOffs: z.array(z.object({ option: z.string(), chosen: z.boolean(), why: z.string() })),
});
export type DesignDraft = z.infer<typeof DraftSchema>;

const DesignDecisionSchema = z.object({
  id: z.string(),
  status: z.enum(["draft", "sent-back", "signed", "superseded", "rejected"]),
  /** Goes up with every change to a draft. */
  revision: z.number(),
  /** Only the built-in checks read it, and no AI model did. */
  builtIn: z.boolean().optional(),
  /** null for a project team until it's decided. */
  says: DraftSchema.nullable(),
  /** Who signed it or sent it back, when and why. */
  decided: z.object({ by: z.string(), at: z.string(), reasons: z.string() }).nullable(),
  replaces: z.string().nullable(),
  replacedBy: z.string().nullable(),
  /** What reviewers think it should come to. Empty for a project team. */
  recommendations: z.array(
    z.object({
      by: z.string(),
      result: ResultSchema,
      note: z.string(),
      at: z.string(),
      mine: z.boolean(),
    }),
  ),
  /** Why the Sign button is off. */
  blocks: z.array(z.object({ reason: z.string(), message: z.string() })),
});
export type DesignDecision = z.infer<typeof DesignDecisionSchema>;

const ReviewStatusSchema = z.enum([
  "queued",
  "running",
  "stopped",
  "drafted",
  "sent-back",
  "rejected",
  "signed",
]);
const PartSchema = z.enum(["summary", "diagram", "data", "systems"]);
export type DesignPart = z.infer<typeof PartSchema>;

const ThreatSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The ids of the assets, boundaries and flows it's about. */
  at: z.array(z.string()),
  /** The same, by name. */
  where: z.string(),
  quote: z.string(),
  how: z.string(),
  likelihood: LevelSchema,
  impact: LevelSchema,
  /** Worked out by code from the two above. */
  level: LevelSchema,
  stops: z.array(z.object({ control: z.string(), quote: z.string() })),
  missing: z.string().nullable(),
  rule: z.string().nullable(),
  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable(),
      status: z.enum(["open", "fixed", "accepted"]).nullable(),
    }),
  ),
  test: z.string(),
  /** Such as "ASI01, Agent Goal Hijack". */
  owasp: z.string().nullable(),
  maestro: z.string().nullable(),
});
export type ModelledThreat = z.infer<typeof ThreatSchema>;

const KeptThreatModelSchema = z.object({
  id: z.string(),
  writtenBy: z.string(),
  /** The AI model that answered. */
  ranOn: z.string(),
  askedBy: z.string(),
  writtenAt: z.string(),
  /** The decision it was locked with. */
  lockedWith: z.string().nullable(),
  /** The one it changed, when a security reviewer changed it. Then `askedBy` is who. */
  edits: z.string().nullable().default(null),
  /** The security reviewer who checked it. */
  signed: z.object({ by: z.string(), at: z.string() }).nullable().default(null),
  /** Written after the decision, so it stands alone. */
  own: z.boolean(),
  summary: z.string(),
  assets: z.array(
    z.object({ id: z.string(), name: z.string(), why: z.string(), quote: z.string() }),
  ),
  boundaries: z.array(
    z.object({ id: z.string(), name: z.string(), crosses: z.string(), quote: z.string() }),
  ),
  flows: z.array(
    z.object({
      id: z.string(),
      from: z.string(),
      to: z.string(),
      carries: z.string(),
      boundary: z.string().nullable(),
      quote: z.string(),
    }),
  ),
  threats: z.array(ThreatSchema),
});
export type ThreatModel = z.infer<typeof KeptThreatModelSchema>;

const ThreatModelSchema = z.object({
  kept: KeptThreatModelSchema.nullable(),
  /** One that's on its way, or that couldn't be finished. */
  asked: z
    .object({
      id: z.string(),
      status: z.enum(["waiting", "running", "failed"]),
      problem: z.string().nullable(),
    })
    .nullable(),
  /** This person can change it and sign it. */
  edit: z.boolean().default(false),
  /** Only for a reviewer. */
  ask: z.object({ open: z.boolean(), says: z.string().nullable() }).nullable(),
});

const SectionSchema = z.object({
  id: z.string(),
  /** Empty for words before the first heading. */
  heading: z.string(),
  level: z.number(),
  text: z.string(),
});
export type DesignSection = z.infer<typeof SectionSchema>;

export const DesignPageSchema = z.object({
  id: z.string(),
  name: z.string(),
  team: PersonSchema.extend({ architect: z.string().nullable().optional() }),
  aiSystem: z.boolean(),
  /** The approved pattern it follows, so one AI reviewer checked it. */
  follows: z.object({ id: z.string(), name: z.string() }).nullable().default(null),
  /** The latest version. `shown` is the one on the page. */
  version: z.number(),
  shown: z.number(),
  submittedBy: PersonSchema,
  submittedAt: z.string(),
  who: z.object({ says: z.string() }),
  /** Where the version shown stands. */
  status: StatusSchema,
  /** The day a reviewer has to answer the latest version by, while it's theirs. */
  dueOn: z.string().nullable().default(null),
  missing: z.array(PartSchema),
  /** What to add for each missing part. */
  add: z.array(z.string()),
  stage: z.enum(["idea", "design", "build"]),
  source: z.discriminatedUnion("kind", [
    z.object({
      kind: z.enum(["document", "diagram"]),
      files: z.array(z.string()),
      template: z.string().optional(),
      rewritten: z.boolean().optional(),
      confirmed: z.boolean().optional(),
    }),
    z.object({
      kind: z.literal("repo"),
      repo: z.string(),
      commit: z.string(),
      files: z.array(z.string()),
    }),
  ]),
  sections: z.array(SectionSchema),
  /** What was sent in, as it came. */
  files: z.array(z.object({ name: z.string(), sha256: z.string() })).default([]),
  /** What the design's own tables say. null or empty is something it doesn't say there. */
  facts: z.object({
    owner: z.string().nullable(),
    technicalOwner: z.string().nullable(),
    hosting: z.string().nullable(),
    overseas: z.object({ says: z.string(), answer: z.enum(["yes", "no"]) }).nullable(),
    sensitivity: z.array(z.string()),
    systems: z.array(z.string()),
  }),
  /** What a reviewer should know before they sign. null for anyone else. */
  notices: z
    .object({
      /** Words in the design that look meant for the AI. */
      steering: z.array(z.object({ quote: z.string(), hidden: z.boolean() })),
      /** How many things the design says aren't known yet. */
      notKnown: z.number(),
      /** What the reviewers couldn't look at. */
      pdf: z.string().nullable(),
    })
    .nullable()
    .default(null),
  /** Set once this version's words were deleted, as the organisation asks. */
  textDeleted: z.object({ at: z.string(), sha256: z.string() }).nullable(),
  versions: z.array(
    z.object({
      version: z.number(),
      missing: z.array(PartSchema),
      status: StatusSchema,
      review: z.object({ status: ReviewStatusSchema }).nullable(),
      decision: z.object({ status: DesignDecisionSchema.shape.status }).nullable(),
    }),
  ),
  /** Each time one reviewer handed it to another, oldest first. */
  handovers: z
    .array(
      z.object({ from: z.string().nullable(), to: z.string(), by: z.string(), at: z.string() }),
    )
    .default([]),
  /** This person can give it to another reviewer. */
  mayHandOver: z.boolean().default(false),
  /** How many messages people wrote on the design. */
  messages: z.number(),
  /** How many comments and replies there are, up to the version shown. */
  comments: z.number(),
  /** Why the agents haven't started, when that isn't up to them. */
  waiting: z.string().nullable(),
  asking: z.object({ open: z.boolean(), says: z.string().nullable() }),
  review: z
    .object({
      id: z.string(),
      status: ReviewStatusSchema,
      rules: z.object({ source: z.string(), version: z.number().nullable() }),
      /** What's missing from a stopped review, one sentence each. */
      gaps: z.array(z.string()),
      agents: z.array(AgentSchema),
      findings: z.array(DesignFindingSchema),
      misses: z.array(MissSchema),
    })
    .nullable(),
  decision: DesignDecisionSchema.nullable(),
  /** null until there's a review. */
  threatModel: ThreatModelSchema.nullable(),
  origin: OriginSchema.optional(),
});
export type ReviewedDesign = z.infer<typeof DesignPageSchema>;

/** What a security reviewer says about a threat. */
export interface ThreatWords {
  how: string;
  likelihood: "high" | "medium" | "low";
  impact: "high" | "medium" | "low";
  missing: string | null;
  test: string;
}

const SecurityRisksSchema = z.object({
  threats: z.array(
    z.object({
      threatModel: z.string(),
      id: z.string(),
      title: z.string(),
      level: LevelSchema,
      missing: z.string(),
      design: z.object({ id: z.string(), name: z.string(), team: z.string() }),
      signed: z.boolean(),
    }),
  ),
  exceptions: z.array(ExceptionSchema),
});
export type SecurityRisks = z.infer<typeof SecurityRisksSchema>;

/** What a reviewer sees beside one version: what changed, and what was decided before. */
const BriefSchema = z.object({
  changes: z
    .object({
      /** The version it's compared with. */
      since: z.number(),
      sections: z.array(
        z.object({
          heading: z.string(),
          before: z.string().nullable(),
          after: z.string().nullable(),
        }),
      ),
      of: z.number(),
      fixed: z.number(),
      fresh: z.number(),
    })
    .nullable(),
  precedents: z.array(
    z.object({
      decisionId: z.string(),
      design: z.object({ id: z.string(), name: z.string() }),
      result: ResultSchema,
      by: z.string(),
      at: z.string(),
      finding: z.string(),
      rule: z.string(),
      acceptedUntil: z.string().nullable(),
    }),
  ),
});
export type DesignBrief = z.infer<typeof BriefSchema>;

/** Something a person wrote on the design, to whoever is on the other side of it. */
const WroteSchema = z.object({
  id: z.string(),
  by: z.string(),
  side: z.enum(["team", "architect"]),
  mine: z.boolean(),
  unread: z.boolean(),
  words: z.string(),
  at: z.string(),
  /** `version` is the design's, because a later one can have another F-01. */
  finding: z.object({ id: z.string(), title: z.string(), version: z.number() }).nullable(),
});
export type Wrote = z.infer<typeof WroteSchema>;

const QuestionSchema = z.object({
  id: z.string(),
  about: z.enum(["why", "fix"]),
  question: z.string().nullable(),
  agent: z.string(),
  status: z.enum(["waiting", "answered", "failed"]),
  answer: z.string().nullable(),
  problem: z.string().nullable(),
  askedBy: z.string(),
  askedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type FindingQuestion = z.infer<typeof QuestionSchema>;
const QuestionsSchema = z.object({
  questions: z.array(QuestionSchema),
  left: z.number(),
  asking: z.object({ open: z.boolean(), says: z.string().nullable() }),
});
export type FindingQuestions = z.infer<typeof QuestionsSchema>;
export interface NewQuestion {
  about: "why" | "fix";
  question?: string;
  agent?: string;
}

/** What came of sending in a version. `missing` isn't empty when intake sent it back. */
const ReceivedSchema = z.object({
  version: z.number(),
  missing: z.array(PartSchema),
});
export type VersionReceived = z.infer<typeof ReceivedSchema>;
export type NewVersion = { stage: ReviewedDesign["stage"] } & (
  { files: readonly File[] } | { repo: string; branch?: string; path?: string }
);

export type NewFinding = Pick<
  DesignFinding,
  "title" | "rule" | "where" | "evidence" | "level" | "why" | "fix"
>;

export interface DraftChange {
  /** The revision the person was looking at. */
  revision: number;
  summary: string;
  conditions?: DesignCondition[];
  openPoints: string[];
  tradeOffs: DesignDraft["tradeOffs"];
}
export type DesignDecide =
  | { result: "send-back" | "reject"; reasons: string; revision: number }
  | {
      result: "approve" | "approve-with-conditions";
      reasons: string;
      conditions: DesignCondition[];
      revision: number;
    };

/** Plain links: the browser sends the session cookie and saves the file. */
export const evidencePackUrl = (decision: string) =>
  `/api/work${at("/decisions", decision, "pack")}`;
export const threatModelUrl = (design: string, version: number) =>
  `/api/work${at("/designs", design, "versions", String(version), "threat-model")}`;
export const missExportUrl = (miss: string) => `/api/work${at("/misses", miss, "export")}`;

const PlaceSchema = z.object({
  /** null when nothing in this version has its heading. */
  section: z.string().nullable(),
  /** Which time its words come up in the section. null for the whole section. */
  nth: z.number().nullable(),
  /** The words aren't in this version any more. */
  changed: z.boolean(),
});
const CommentSchema = z.object({
  id: z.string(),
  /** The version it was made on. */
  version: z.number(),
  heading: z.string(),
  /** The words it's on, or null for a whole section. */
  quote: z.string().nullable(),
  /** null once the design's words have been deleted. */
  place: PlaceSchema.nullable(),
  resolved: z.object({ by: z.string(), at: z.string() }).nullable(),
  /** The comment, then its replies. */
  notes: z.array(WroteSchema.omit({ finding: true })),
});
/** What people said about exact words in the design, or about one section of it. */
export type DesignComment = z.infer<typeof CommentSchema>;
export interface NewComment {
  version: number;
  section: string;
  quote: string | null;
  before: string;
  after: string;
  words: string;
}

export function createReview(call: Call) {
  const finding = (review: string, id: string, ...rest: string[]) =>
    at("/reviews", review, "findings", id, ...rest);
  return {
    /** null while nothing has changed since `tag`. */
    async open(
      id: string,
      version: number | null = null,
      tag: string | null = null,
    ): Promise<{ page: ReviewedDesign; tag: string | null } | null> {
      const seen: Seen = { tag };
      const query = version === null ? "" : `?version=${String(version)}`;
      const answer = await call(`${at("/designs", id)}${query}`, { seen });
      return answer === UNCHANGED ? null : { page: DesignPageSchema.parse(answer), tag: seen.tag };
    },
    /** What's new since the last version that was signed, or the one before when none was. */
    changes: async (id: string, version: number) =>
      z
        .object({
          since: z.object({ version: z.number(), signed: z.boolean() }).nullable(),
          changes: z.array(SectionChangeSchema),
          /** What changed in the design's own diagram. Null when one of them has none to compare. */
          diagram: z
            .array(
              z.object({
                is: z.enum(["added", "removed", "changed"]),
                what: z.string(),
                before: z.string().optional(),
              }),
            )
            .nullish(),
        })
        .parse(await call(at("/designs", id, "versions", String(version), "changes"))),
    brief: async (id: string, version: number) =>
      BriefSchema.parse(await call(at("/designs", id, "versions", String(version), "brief"))),
    /** The reviewers it can go to. */
    reviewers: async (id: string) =>
      z
        .array(z.object({ id: z.string(), name: z.string() }))
        .parse(await call(at("/designs", id, "reviewers"))),
    handOver: async (id: string, to: string) => {
      await call(at("/designs", id, "reviewer"), { method: "POST", json: { to } });
    },
    carryOn: async (id: string) => {
      await call(at("/designs", id, "carry-on"), { method: "POST", json: {} });
    },
    /** The engine writes it. The page shows it when it's done. */
    askThreatModel: async (id: string, version: number) => {
      await call(at("/designs", id, "threat-model"), { method: "POST", json: { version } });
    },
    editThreat: async (id: string, model: string, threat: string, words: ThreatWords) => {
      await call(at("/designs", id, "threat-models", model, "threats", threat), {
        method: "PUT",
        json: words,
      });
    },
    addThreat: async (
      id: string,
      model: string,
      threat: ThreatWords & { title: string; at: string[]; quote: string },
    ) => {
      await call(at("/designs", id, "threat-models", model, "threats"), {
        method: "POST",
        json: threat,
      });
    },
    signThreatModel: async (id: string, model: string) => {
      await call(at("/designs", id, "threat-models", model, "sign"), { method: "POST", json: {} });
    },
    securityRisks: async () => SecurityRisksSchema.parse(await call("/security-risks")),
    async newVersion(id: string, sent: NewVersion): Promise<VersionReceived> {
      const path = at("/designs", id, "versions");
      if (!("files" in sent)) {
        return ReceivedSchema.parse(await call(path, { method: "POST", json: sent }));
      }
      const form = new FormData();
      form.set("stage", sent.stage);
      for (const file of sent.files) form.append("files", file);
      return ReceivedSchema.parse(await call(path, { method: "POST", body: form }));
    },

    // What people write to each other. No agent reads it, and it changes nothing else.
    messages: async (id: string) =>
      z.array(WroteSchema).parse(await call(at("/designs", id, "messages"))),
    write: async (
      id: string,
      message: { words: string; about?: { review: string; finding: string } },
    ) => {
      await call(at("/designs", id, "messages"), { method: "POST", json: message });
    },
    /** This person has read everything up to this one. */
    readMessages: async (id: string, upTo: string) => {
      await call(at("/designs", id, "messages", "read"), { method: "POST", json: { upTo } });
    },

    // Comments on exact words in the design. No agent reads these either.
    comments: async (id: string, version: number) =>
      z
        .array(CommentSchema)
        .parse(await call(`${at("/designs", id, "comments")}?version=${String(version)}`)),
    comment: async (id: string, comment: NewComment) => {
      await call(at("/designs", id, "comments"), { method: "POST", json: comment });
    },
    replyTo: async (id: string, comment: string, words: string) => {
      const path = at("/designs", id, "comments", comment, "replies");
      await call(path, { method: "POST", json: { words } });
    },
    resolve: async (id: string, comment: string, resolved: boolean) => {
      const path = at("/designs", id, "comments", comment, "resolved");
      await call(path, { method: "PUT", json: { resolved } });
    },
    readComments: async (id: string, upTo: string) => {
      await call(at("/designs", id, "comments", "read"), { method: "POST", json: { upTo } });
    },

    // What people say about a finding
    claimFixed: async (review: string, id: string, note: string | null) => {
      const json = note === null ? { fixed: false } : { fixed: true, note };
      await call(finding(review, id, "fixed"), { method: "PUT", json });
    },
    questions: async (review: string, id: string) =>
      QuestionsSchema.parse(await call(finding(review, id, "questions"))),
    ask: async (review: string, id: string, question: NewQuestion) =>
      QuestionSchema.parse(
        await call(finding(review, id, "questions"), { method: "POST", json: question }),
      ),
    mark: async (review: string, id: string, mark: { right: boolean; note?: string }) => {
      await call(finding(review, id, "mark"), { method: "PUT", json: mark });
    },
    recordMiss: async (review: string, miss: NewMiss) => {
      await call(at("/reviews", review, "misses"), { method: "POST", json: miss });
    },

    addFinding: async (decision: string, found: NewFinding) => {
      await call(at("/decisions", decision, "findings"), { method: "POST", json: found });
    },

    // The decision
    accept: async (decision: string, id: string, until: { reason: string; endsOn: string }) => {
      await call(at("/decisions", decision, "findings", id, "accept"), {
        method: "POST",
        json: until,
      });
    },
    /** Answers with the draft's new revision. */
    editDraft: async (decision: string, change: DraftChange) =>
      z
        .object({ revision: z.number() })
        .parse(await call(at("/decisions", decision, "draft"), { method: "PUT", json: change }))
        .revision,
    decide: async (decision: string, answer: DesignDecide) => {
      await call(at("/decisions", decision, "decide"), { method: "POST", json: answer });
    },
  };
}
export type ReviewApi = ReturnType<typeof createReview>;

/** A plain link: the browser saves the file as it was sent. */
export const originalUrl = (id: string, version: number, sha256: string) =>
  `/api/work${at("/designs", id, "versions", String(version), "files", sha256)}`;

/** A plain link: the browser saves a copy to share. */
export const copyUrl = (id: string, version: number, type: "markdown" | "word" | "pdf") =>
  `/api/work${at("/designs", id, "versions", String(version), "document", type)}`;
