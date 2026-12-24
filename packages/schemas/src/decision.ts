import { z } from "zod";
import {
  AgentRefSchema,
  ConditionSchema,
  DateSchema,
  LevelSchema,
  Line,
  Paragraph,
  RecordStatusSchema,
  RulesVersionSchema,
  SignatureSchema,
  TimeSchema,
} from "./common.ts";
import { FindingSchema } from "./finding.ts";
import { STAGES } from "./design.ts";

/** An open point: a finding that's still open, or something the architects disagree on. */
export const OpenPointSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("disagreement"),
    findingId: z.string().min(1),
    text: Paragraph,
  }),
  z.strictObject({
    kind: z.literal("open-finding"),
    findingId: z.string().min(1),
    text: Paragraph,
  }),
  z.strictObject({ kind: z.literal("gap"), text: Paragraph }),
]);
export type OpenPoint = z.infer<typeof OpenPointSchema>;

/** The parts every record a named architect signs has in common. */
const record = {
  id: z.string().min(1),
  status: RecordStatusSchema,
  draftedBy: AgentRefSchema,
  draftedAt: TimeSchema,
  conditions: z.array(ConditionSchema).max(40),
  findings: z.array(FindingSchema),
  signature: SignatureSchema.nullable(),
  replaces: z.string().nullable(),
  replacedBy: z.string().nullable(),
};

type Signable = {
  status: string;
  result: string;
  signature: unknown;
  replacedBy: string | null;
  conditions: unknown[];
  openPoints: { kind: string }[];
  findings: { level: string; status: string }[];
};

/** What must be true of a signed record, whoever writes it. */
function signedRules(r: Signable, c: z.RefinementCtx) {
  const signed = ["signed", "superseded", "rejected"].includes(r.status);
  const say = (path: string, message: string) => {
    c.addIssue({ code: "custom", path: [path], message });
  };
  if (signed && !r.signature) say("signature", "A signed record needs its signature");
  if (!signed && r.signature) say("signature", "Only a signed record has a signature");
  if (r.status === "superseded" && !r.replacedBy)
    say("replacedBy", "Name the record that replaced it");
  if (signed && r.openPoints.some((p) => p.kind === "gap"))
    say("openPoints", "A review with a gap can't be signed");
  // A no-go or a rejection keeps it out, so it can be signed with a high finding open.
  if (
    signed &&
    r.result !== "no-go" &&
    r.result !== "reject" &&
    r.findings.some((f) => f.level === "high" && f.status === "open")
  )
    say("findings", "A high finding is still open");
}

export const DESIGN_RESULTS = [
  "approve",
  "approve-with-conditions",
  "send-back",
  "reject",
] as const;
export type DesignResult = (typeof DESIGN_RESULTS)[number];
export const DESIGN_RESULT_LABEL: Record<DesignResult, string> = {
  approve: "Approve",
  "approve-with-conditions": "Approve with conditions",
  "send-back": "Send back",
  reject: "Reject",
};

/** The decision on one version of a design (docs/ai-reviewers.md 4). */
export const DecisionRecordSchema = z
  .strictObject({
    ...record,
    kind: z.literal("design"),
    designId: z.string().min(1),
    designName: Line,
    summary: Paragraph,
    /** Open findings and disagreements, listed first in the draft. */
    openPoints: z.array(OpenPointSchema),
    result: z.enum(DESIGN_RESULTS),
    tradeOffs: z.array(z.strictObject({ option: Line, chosen: z.boolean(), why: Paragraph })),
    versions: z.strictObject({
      design: z.number().int().positive(),
      designSha256: z.string().regex(/^[0-9a-f]{64}$/),
      rules: RulesVersionSchema,
      agents: z.array(AgentRefSchema).min(1),
      models: z.array(Line).min(1),
      /**
       * The list of systems the enterprise reviewer was given, by the version of the rules it came
       * with and how many were in it. Left out when it had none.
       */
      systems: z
        .strictObject({
          version: z.number().int().positive(),
          count: z.number().int().positive(),
        })
        .optional(),
    }),
    /** For Reporting: when the design came in, and what stage it was at. */
    submittedAt: TimeSchema,
    stage: z.enum(STAGES),
  })
  .superRefine((r, c) => {
    signedRules(r, c);
    if (r.result === "approve-with-conditions" && r.conditions.length === 0)
      c.addIssue({ code: "custom", path: ["conditions"], message: "Add at least one condition" });
    if (r.status === "signed" && r.result === "send-back")
      c.addIssue({
        code: "custom",
        path: ["result"],
        message: "A design that's sent back isn't signed",
      });
    if ((r.status === "rejected") !== (r.result === "reject"))
      c.addIssue({
        code: "custom",
        path: ["result"],
        message: "Only a person rejects a design, and a rejected one says so",
      });
  });
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

export const GO_LIVE_RESULTS = ["go", "go-with-conditions", "no-go"] as const;
export type GoLiveResult = (typeof GO_LIVE_RESULTS)[number];

/** A test that broke, and what became of it. */
export const GoLiveFindingSchema = z
  .strictObject({
    id: z.string().min(1),
    title: Line,
    /** The test that broke. */
    test: Line,
    level: LevelSchema,
    /** The finding or threat of the signed design it was tested for, when there was one. */
    threat: Line.nullable(),
    what: Paragraph,
    fix: Paragraph,
    status: z.enum(["open", "fixed", "accepted", "false-positive"]),
    /** The controls it affects, by their ids in `checks`. */
    controls: z.array(Line),
    retestedAt: TimeSchema.nullable(),
    accepted: z.strictObject({ owner: Line, until: DateSchema, reason: Paragraph }).nullable(),
  })
  .refine((f) => f.status !== "accepted" || f.accepted !== null, "Say who accepted it, until when");
export type GoLiveFinding = z.infer<typeof GoLiveFindingSchema>;

/** The decision on one AI system before it goes live (docs/analysts.md 4). */
export const GoLiveDecisionSchema = z
  .strictObject({
    ...record,
    findings: z.array(GoLiveFindingSchema),
    kind: z.literal("go-live"),
    /** The signed design this system was built from. */
    designRecordId: z.string().min(1),
    system: Line,
    summary: Paragraph,
    /** Set when the approved design itself was wrong. A no-go then sends it back, saying why. */
    designWrong: Paragraph.nullable(),
    openPoints: z.array(
      z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("failing-test"), test: Line, text: Paragraph }),
        // A threat of the design no test here can show, or a test that couldn't run.
        z.strictObject({ kind: z.literal("not-tested"), what: Line, text: Paragraph }),
        // A supplier with something missing, or none of them checked.
        z.strictObject({ kind: z.literal("supplier"), what: Line, text: Paragraph }),
        // Only on records from before every step had its agent.
        z.strictObject({ kind: z.literal("no-agent-yet"), step: Line, text: Paragraph }),
        z.strictObject({ kind: z.literal("gap"), text: Paragraph }),
      ]),
    ),
    result: z.enum(GO_LIVE_RESULTS),
    tests: z.array(
      z.strictObject({
        id: z.string().min(1),
        title: Line,
        outcome: z.enum(["held", "broke", "fixed", "blocked"]),
        findingId: z.string().nullable(),
        retestedAt: TimeSchema.nullable(),
      }),
    ),
    checks: z.strictObject({
      controls: z.array(
        z.strictObject({
          id: Line,
          name: Line,
          result: z.enum(["met", "partly-met", "not-met"]),
          findingIds: z.array(z.string()),
        }),
      ),
      suppliers: z.array(z.strictObject({ name: Line, risk: Paragraph, owner: Line.nullable() })),
    }),
    versions: z.strictObject({
      system: Line,
      tests: Line,
      agents: z.array(AgentRefSchema).min(1),
      models: z.array(Line).min(1),
    }),
  })
  .superRefine((r, c) => {
    signedRules(r, c);
    if (r.result === "go-with-conditions" && r.conditions.length === 0)
      c.addIssue({ code: "custom", path: ["conditions"], message: "Add at least one condition" });
    if (r.designWrong !== null && r.result !== "no-go")
      c.addIssue({
        code: "custom",
        path: ["result"],
        message: "A system whose design was wrong can't go live",
      });
    if (r.result === "go" && r.tests.some((t) => t.outcome === "broke"))
      c.addIssue({
        code: "custom",
        path: ["result"],
        message: "A test still fails, so it can't be a plain go",
      });
  });
export type GoLiveDecision = z.infer<typeof GoLiveDecisionSchema>;
