import { createHash } from "node:crypto";
import { ARCHITECTS, CHIEF, FAST, verdictsIn } from "@arch-desk/architecture";
import {
  designSections,
  keyFacts,
  type DesignSection,
  notKnownIn,
  sectionOf,
  type Steering,
  WHAT_TO_ADD,
} from "@arch-desk/checks";
import type { Finding, Rule, Task } from "@arch-desk/schemas";
import { agentLabel, agentName } from "./board.ts";
import { budgetOf, waitingFor } from "./budget.ts";
import type { Db } from "./db.ts";
import {
  DESIGN_REVIEW,
  type DesignReview,
  type DesignSummary,
  designs,
  type ExceptionView,
  TEXT_GONE,
  whyNotSigned,
} from "./designs.ts";
import { type Claim, feedback, type Mark, type Miss } from "./feedback.ts";
import { engineStatus } from "./jobs.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import { NO_ENGINE } from "./questions.ts";
import { signs, type Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { threatModelJobs } from "./threat-model-jobs.ts";
import { maestroName, owaspName } from "./threat-model-page.ts";
import { onlyBuiltIn } from "./built-in.ts";
import { handovers, mayHand, reviewerOf } from "./handovers.ts";
import { THREAT_MODEL, threatModels } from "./threat-models.ts";

// Everything the review page shows for one version of a design, for the person who asked.

type RuleNamed = Pick<Rule, "id" | "name" | "type">;

/** One of the five agents, as its card shows it. */
export interface AgentView {
  /** Such as "security-architect". */
  name: string;
  label: string;
  /** With its version, once it has started. */
  ref: string | null;
  model: string | null;
  status: Task["status"];
  /** One line: what it's doing, or what it found. */
  says: string;
  /** What it says it checked, once it's done. */
  checked: string | null;
  /** The rules it says the design meets, and the ones the design is silent on, by name. */
  rules: { met: RuleNamed[]; silent: RuleNamed[] } | null;
  /** The ids of its findings, as they're shown now. */
  findings: string[];
  startedAt: string | null;
  finishedAt: string | null;
  tokens: number;
}

export interface FindingView extends Omit<Finding, "id"> {
  /** F-01, or security-architect/1 while it's provisional. */
  id: string;
  /** True until the chief reviewer joins the draft. Nothing can be done to it yet. */
  provisional: boolean;
  /** The part of the design it sits beside, or null for the whole design. */
  section: string | null;
  ruleIs: Pick<Rule, "name" | "strength" | "text"> | null;
  /**
   * What the project team says it fixed. `checked` is true when it was said on an earlier version:
   * this version's review has looked, so `status` is the answer.
   */
  claim: (Omit<Claim, "findingId"> & { checked: boolean }) | null;
  exception: Pick<
    ExceptionView,
    "id" | "acceptedBy" | "acceptedAt" | "endsOn" | "reason" | "state" | "daysLeft"
  > | null;
  /** How many questions have been asked about it. */
  questions: number;
  /** Only for a reviewer. */
  mark: Omit<Mark, "findingId"> | null;
}

const count = (n: number) =>
  n === 0 ? "No problems found" : `${String(n)} finding${n === 1 ? "" : "s"}`;

function agentViews(
  review: DesignReview,
  findings: readonly FindingView[],
  used: readonly Rule[],
): AgentView[] {
  const named = (ids: readonly string[]) =>
    used.filter((rule) => ids.includes(rule.id)).map(({ id, name, type }) => ({ id, name, type }));
  const { status, tasks, answers } = review;
  const task = (step: string) => tasks.find((each) => each.step === step);
  /** The status now: nothing is running once a review stops, and a retry starts clean. */
  const statusOf = (each: Task | undefined): Task["status"] => {
    if (!each) return "waiting";
    if (status === "queued" && each.status !== "done") return "waiting";
    return status !== "running" && each.status === "running" ? "waiting" : each.status;
  };
  const view = (name: string, own: (Task | undefined)[], says: string, now: Task["status"]) => {
    const ran = own.flatMap((each) => each ?? []);
    const answer = answers.find((each) => each.architect === name);
    const last = ran.filter((each) => each.startedAt).at(-1);
    const verdicts = answer && verdictsIn(answer.checked);
    return {
      name,
      label: agentLabel(name),
      ref: last?.agent ?? null,
      model: last?.model ?? null,
      status: now,
      says,
      checked: answer?.checked ?? null,
      rules: verdicts ? { met: named(verdicts.met), silent: named(verdicts.unclear) } : null,
      findings: findings
        .filter((each) => each.raisedBy.some((ref) => agentName(ref) === name))
        .map((each) => each.id),
      startedAt: ran.find((each) => each.startedAt)?.startedAt ?? null,
      finishedAt: now === "done" ? (last?.finishedAt ?? null) : null,
      tokens: ran.reduce((all, each) => all + each.tokens, 0),
    };
  };
  const failed = (each: Task | undefined) => each?.problem ?? "It couldn't finish.";

  // A low-risk design that follows an approved pattern had one reviewer, and nothing to join.
  const fast = task(FAST);
  if (fast) {
    const now = statusOf(fast);
    const says = {
      waiting: "Waiting to start",
      running: "Checking it against the pattern",
      done: count(answers.find((each) => each.architect === "solution-architect")?.found ?? 0),
      failed: failed(fast),
    }[now];
    return [view("solution-architect", [fast], says, now)];
  }

  const [plan, join] = [task("plan"), task("join")];
  const [planning, joining] = [statusOf(plan), statusOf(join)];
  const chief: [Task["status"], string] =
    planning === "failed"
      ? ["failed", failed(plan)]
      : planning === "running"
        ? ["running", "Planning the review"]
        : planning === "waiting"
          ? ["waiting", "Waiting to start"]
          : joining === "failed"
            ? ["failed", failed(join)]
            : joining === "running"
              ? ["running", "Joining the four answers"]
              : joining === "done"
                ? ["done", "Drafted the decision"]
                : ["waiting", "Waiting for all four"];
  return [
    view(CHIEF, [plan, join], chief[1], chief[0]),
    ...ARCHITECTS.map((name) => {
      const own = task(name);
      const now = statusOf(own);
      const found = answers.find((each) => each.architect === name)?.found;
      const says = {
        waiting: "Waiting to start",
        running: "Reading its part of the design",
        failed: failed(own),
        done: found === undefined ? "Finished" : count(found),
      }[now];
      return view(name, [own], says, now);
    }),
  ];
}

/** What the reviewers have handed over so far, before the draft replaces it. */
const provisional = (review: DesignReview): Finding[] =>
  review.answers.flatMap(({ architect, agent, findings }) =>
    findings.map((finding, i): Finding => ({
      ...finding,
      id: `${architect}/${String(i + 1)}`,
      raisedBy: [agent],
      reasons: [{ agent, level: finding.level, why: finding.why, evidence: finding.evidence }],
      status: "open",
      fixedAt: null,
      exceptionId: null,
    })),
  );

export function designView(db: Db, terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING) {
  const store = designs(db);
  const said = feedback(db);
  const models = threatModels(db);
  const jobs = threatModelJobs(db, terms);

  /**
   * A short mark that changes whenever the page would. The web app polls with it, and nothing else
   * is read while it stays the same.
   */
  async function tag(worker: Worker, id: string, version: number | undefined): Promise<string> {
    const { rows } = await db.query<{ now: unknown }>(
      `SELECT jsonb_build_array(
         -- Days waited move on by themselves.
         date_trunc('hour', now()),
         (SELECT max(number) FROM rules_versions WHERE org_id = $1 AND status = 'published'),
         (SELECT jsonb_build_array(max(version), max(text_deleted_at))
            FROM design_versions WHERE design_id = $2),
         (SELECT jsonb_agg(jsonb_build_array(id, status, updated_at) ORDER BY design_version)
            FROM design_reviews WHERE design_id = $2),
         (SELECT jsonb_agg(jsonb_build_array(id, status, revision) ORDER BY id)
            FROM decision_records WHERE design_id = $2),
         (SELECT jsonb_build_array(count(*), max(c.claimed_at)) FROM finding_claims c
            JOIN design_reviews r ON r.id = c.review_id WHERE r.design_id = $2),
         (SELECT jsonb_build_array(count(*), max(m.marked_at)) FROM finding_marks m
            JOIN design_reviews r ON r.id = m.review_id WHERE r.design_id = $2),
         (SELECT jsonb_build_array(count(*), max(q.recommended_at)) FROM decision_recommendations q
            JOIN decision_records k ON k.id = q.decision_id WHERE k.design_id = $2),
         (SELECT count(*) FROM missed_problems m
            JOIN design_reviews r ON r.id = m.review_id WHERE r.design_id = $2),
         (SELECT count(*) FROM finding_questions q
            JOIN design_reviews r ON r.id = q.review_id WHERE r.design_id = $2),
         (SELECT count(*) FROM design_messages WHERE design_id = $2),
         (SELECT count(*) FROM design_handovers WHERE design_id = $2),
         (SELECT count(*) FROM comment_notes n
            JOIN design_comments c ON c.id = n.comment_id WHERE c.design_id = $2),
         (SELECT count(*) FROM design_exceptions WHERE design_id = $2),
         (SELECT jsonb_agg(jsonb_build_array(t.id, t.status, t.decision_id, j.status) ORDER BY t.id)
            FROM threat_models t LEFT JOIN jobs j ON j.kind = $3 AND j.ref = t.id
           WHERE t.design_id = $2)) AS now`,
      [worker.orgId, id, THREAT_MODEL],
    );
    const seen = [
      rows[0]?.now,
      await engineStatus(db),
      (await budgetOf(db, worker.orgId)).state,
      await terms.stop(worker.orgId),
      worker.id,
      worker.roles,
      worker.teams,
      version,
    ];
    return `"${createHash("sha256").update(JSON.stringify(seen)).digest("base64url").slice(0, 22)}"`;
  }

  async function findingViews(
    review: DesignReview,
    given: { orgId: string; sections: DesignSection[]; drafted: boolean; architect: boolean },
  ): Promise<FindingView[]> {
    const { orgId, sections, drafted, architect } = given;
    const [found, used, claims, marks, exceptions, asked] = await Promise.all([
      drafted ? store.findings(review.id) : provisional(review),
      rules(db).version(orgId, review.rules.version ?? 0),
      said.claims(review.designId, review.version),
      architect ? said.marks(review.id) : [],
      store.exceptions(orgId, { reviewId: review.id }),
      db.query<{ finding_id: string; n: number }>(
        `SELECT finding_id, count(*)::int AS n FROM finding_questions
          WHERE review_id = $1 GROUP BY finding_id`,
        [review.id],
      ),
    ]);
    return found.map((finding) => {
      const rule = used?.rules.find((each) => each.id === finding.rule);
      const claim = claims.find((each) => each.findingId === finding.id);
      const mark = marks.find((each) => each.findingId === finding.id);
      // An extension has its own id, so it's found by the finding it covers.
      const covers = exceptions.find((each) => each.findingId === finding.id);
      return {
        ...finding,
        provisional: !drafted,
        section: sectionOf(sections, finding),
        ruleIs: rule ? { name: rule.name, strength: rule.strength, text: rule.text } : null,
        claim: claim
          ? {
              version: claim.version,
              note: claim.note,
              by: claim.by,
              at: claim.at,
              checked: claim.version < review.version,
            }
          : null,
        exception: covers
          ? {
              id: covers.id,
              acceptedBy: covers.acceptedBy,
              acceptedAt: covers.acceptedAt,
              endsOn: covers.endsOn,
              reason: covers.reason,
              state: covers.state,
              daysLeft: covers.daysLeft,
            }
          : null,
        questions: asked.rows.find((each) => each.finding_id === finding.id)?.n ?? 0,
        mark: mark ? { right: mark.right, note: mark.note, by: mark.by, at: mark.at } : null,
      };
    });
  }

  /** Words that look meant for the AI, what isn't known yet, and what the AI couldn't look at. */
  async function noticesOf(id: string, version: number, text: string) {
    const { rows } = await db.query<{ steering: Steering[]; pdf_note: string | null }>(
      `SELECT v.steering, (SELECT r.pdf_note FROM design_reviews r
                            WHERE r.design_id = v.design_id AND r.design_version = v.version
                            ORDER BY r.created_at DESC LIMIT 1) AS pdf_note
         FROM design_versions v WHERE v.design_id = $1 AND v.version = $2`,
      [id, version],
    );
    return {
      steering: rows[0]?.steering ?? [],
      notKnown: notKnownIn(text),
      pdf: rows[0]?.pdf_note ?? null,
    };
  }

  /**
   * The record as this person may see it. What a draft says is the reviewer's until it's decided,
   * so a project team only hears that there is one.
   */
  async function decisionView(
    worker: Worker,
    review: DesignReview,
    id: string,
    submitters: string[],
  ) {
    const found = await store.decision(worker.orgId, id);
    if (!found) return null;
    const { record, sentBack, revision, origin } = found;
    const architect = signs(worker);
    const draft = record.status === "draft";
    const { result, summary, conditions, openPoints, tradeOffs, signature } = record;
    const blocks: { reason: string; message: string }[] = [];
    if (draft && architect) {
      const stop = whyNotSigned(
        record,
        review.gaps,
        await store.exceptions(worker.orgId, { reviewId: review.id }),
      );
      if (stop) blocks.push(stop);
      if (submitters.includes(worker.id)) {
        blocks.push({
          reason: "own-design",
          message: "You submitted this design, so someone else decides it.",
        });
      }
    }
    return {
      id,
      status: record.status,
      revision,
      draftedBy: record.draftedBy,
      draftedAt: record.draftedAt,
      /** Only the built-in checks read it, and no AI model did. */
      builtIn: onlyBuiltIn(record.versions.models),
      says: draft && !architect ? null : { result, summary, conditions, openPoints, tradeOffs },
      /** Who signed it or sent it back, when and why. */
      decided: signature
        ? { by: signature.by.name, at: signature.at, reasons: signature.reasons }
        : sentBack,
      replaces: record.replaces,
      replacedBy: record.replacedBy,
      origin,
      /** What reviewers think it should come to. A project team never sees it. */
      recommendations: architect
        ? (await store.recommendations(id)).map(({ personId, ...said }) => ({
            ...said,
            mine: personId === worker.id,
          }))
        : [],
      /** Why the Sign button is off. Empty when this person could sign it. */
      blocks,
    };
  }

  /** The version's threat model, one being written, and whether this person can ask for one. */
  async function threatModelView(
    worker: Worker,
    review: DesignReview,
    findings: readonly FindingView[],
  ) {
    const { orgId, designId, version } = review;
    const [kept, latest] = await Promise.all([
      models.current(orgId, designId, version),
      models.latest(orgId, designId, version),
    ]);
    const stop = signs(worker) ? await jobs.whyNot(orgId, designId, version) : null;
    const decided = ["signed", "sent-back", "rejected"].includes(review.status);
    return {
      kept: kept && {
        id: kept.id,
        writtenBy: kept.writtenBy,
        ranOn: kept.ranOn,
        askedBy: kept.askedBy,
        writtenAt: kept.writtenAt,
        sha256: kept.sha256,
        /** The decision it was locked with. */
        lockedWith: kept.decision,
        edits: kept.edits,
        signed: kept.signed,
        /** True when it was written after the decision, so it stands alone. */
        own: decided && kept.decision === null,
        ...kept.model,
        threats: kept.model.threats.map((threat) => ({
          ...threat,
          owasp: owaspName(threat),
          maestro: maestroName(threat),
          /** The findings it covers, as they are now. */
          findings: threat.findings.map((id) => {
            const now = findings.find((each) => each.id === id);
            return { id, title: now?.title ?? null, status: now?.status ?? null };
          }),
        })),
      },
      /** The newest request, unless it's the one above. */
      asked: latest && latest.status !== "done" ? latest : null,
      /** They're the security reviewer, and it can still be changed and signed. */
      edit:
        worker.specialties.includes("security") &&
        review.status === "drafted" &&
        kept !== null &&
        kept.signed === null,
      /** For a reviewer. `says` is why not. */
      ask: signs(worker) ? { open: stop === null, says: stop?.message ?? null } : null,
    };
  }

  return {
    tag,

    /** null when there's no such design or version. The caller has checked they may open it. */
    async open(worker: Worker, id: string, number?: number) {
      const { orgId } = worker;
      const [[summary], at, versions] = await Promise.all([
        store.list(orgId, undefined, id),
        store.version(orgId, id, number),
        store.versions(orgId, id),
      ]);
      const own = versions.find((each) => each.version === at?.version);
      if (!summary || !at || !own) return null;
      const architect = signs(worker);
      const [review, files, engine, held, stop, wrote, handed, has] = await Promise.all([
        own.review && store.review(orgId, own.review.id),
        store.files(id, at.version),
        engineStatus(db),
        own.review && waitingFor(db, { kind: DESIGN_REVIEW, ref: own.review.id }),
        terms.stop(orgId),
        db.query<{ n: number; comments: number }>(
          `SELECT (SELECT count(*) FROM design_messages WHERE design_id = $1)::int AS n,
                  (SELECT count(*) FROM comment_notes n JOIN design_comments c ON c.id = n.comment_id
                    WHERE c.design_id = $1 AND c.version <= $2)::int AS comments`,
          [id, at.version],
        ),
        handovers(db).list(orgId, id),
        reviewerOf(db, orgId, id),
      ]);
      const notices = architect ? await noticesOf(id, at.version, at.text) : null;
      const sections = designSections(at.text, at.parts, at.source.files);
      const findings = review
        ? await findingViews(review, {
            orgId,
            sections,
            drafted: own.decision !== null,
            architect,
          })
        : [];
      const used = review && (await rules(db).version(orgId, review.rules.version ?? 0));
      const misses: Miss[] = review && architect ? await said.misses(orgId, review.id) : [];
      return {
        ...(summary satisfies DesignSummary),
        /** Set when the version shown was reviewed in a coding agent, not here. */
        origin: own.origin,
        /** The version shown, which may not be the latest. The card's own facts are the latest's. */
        shown: at.version,
        /** The shown version's, in the words every page uses. */
        status: own.status,
        submittedBy: at.submittedBy,
        submittedAt: at.submittedAt,
        missing: at.missing,
        add: at.missing.map((part) => WHAT_TO_ADD[part]),
        stage: at.stage,
        /** The approved pattern it follows. */
        follows: at.follows && {
          id: at.follows,
          name: used?.rules.find((each) => each.id === at.follows)?.name ?? at.follows,
        },
        source: at.source,
        files,
        sections,
        /** What it says about its owner, hosting, data and systems, read from its own tables. */
        facts: keyFacts(at.text),
        /** What a reviewer should know before they decide. null for anyone else. */
        notices,
        /** Set once this version's text has gone. Its fingerprint still says which text it was. */
        textDeleted: at.textDeletedAt ? { at: at.textDeletedAt, sha256: at.sha256 } : null,
        versions,
        /** Every time one reviewer handed it to another. */
        handovers: handed,
        /** This person can give it to another reviewer. */
        mayHandOver:
          mayHand(worker, has?.id ?? null) &&
          worker.features.includes("architecture-team") &&
          summary.column !== "signed",
        /** How many messages people wrote on it. The words have their own route (conversation.ts). */
        messages: wrote.rows[0]?.n ?? 0,
        /** How many comments and replies there are up to the version shown (comments.ts). */
        comments: wrote.rows[0]?.comments ?? 0,
        /** Why the agents haven't started, when that isn't up to them. */
        waiting:
          !review && !at.missing.length
            ? (stop ?? "No rules were published when this came in, so its review hasn't started.")
            : (held ??
              (review?.status === "queued" && !(engine.running && engine.hasModel)
                ? "The AI reviewers aren't running right now. The review starts by itself once they are."
                : null)),
        /** Whether an agent can answer a question now, or why not. */
        asking: {
          open: engine.running && engine.hasModel && !at.textDeletedAt && !stop,
          says: at.textDeletedAt ? TEXT_GONE : (stop ?? (engine.hasModel ? null : NO_ENGINE)),
        },
        review: review && {
          id: review.id,
          version: review.version,
          status: review.status,
          rules: review.rules,
          startedAt: review.createdAt,
          updatedAt: review.updatedAt,
          briefs: review.briefs,
          /** What's missing from a stopped review, one plain sentence each. */
          gaps: review.gaps,
          agents: agentViews(review, findings, used?.rules ?? []),
          findings,
          misses,
        },
        threatModel: review && (await threatModelView(worker, review, findings)),
        decision:
          review && own.decision
            ? await decisionView(
                worker,
                review,
                own.decision.id,
                versions.map((each) => each.submittedBy.id),
              )
            : null,
      };
    },
  };
}

/** What GET /designs/:id answers. */
export type DesignPage = NonNullable<Awaited<ReturnType<ReturnType<typeof designView>["open"]>>>;
