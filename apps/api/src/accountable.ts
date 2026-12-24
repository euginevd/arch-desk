import type { Db } from "./db.ts";
import { DesignRefused, designs } from "./designs.ts";
import { followUp } from "./follow-up.ts";
import { secret } from "./vault.ts";

// Who answers for what's still owed on a signed decision, and what shows it was done
// (docs/experience.md 2.3). The project team gives the evidence and a named architect confirms it,
// so nobody closes a condition on their own word. None of it changes the signed record.

/** Someone who can be named as an owner. */
export interface Candidate {
  id: string;
  name: string;
  /** Their project teams, so two people with one name can be told apart. */
  teams: string[];
}

export function accountable(db: Db) {
  const store = designs(db);
  const after = followUp(db);

  const audit = (tx: Db, byId: string, orgId: string, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  async function candidates(orgId: string): Promise<Candidate[]> {
    const { rows } = await db.query<Candidate>(
      `SELECT p.id, p.name,
              (SELECT coalesce(jsonb_agg(t.name ORDER BY t.name), '[]')
                 FROM project_team_members m JOIN project_teams t ON t.id = m.team_id
                WHERE m.person_id = p.id AND t.org_id = $1) AS teams
         FROM people p
        WHERE EXISTS (SELECT 1 FROM person_roles r WHERE r.person_id = p.id AND r.org_id = $1)
        ORDER BY p.name, p.id`,
      [orgId],
    );
    return rows;
  }

  async function person(orgId: string, id: string): Promise<Candidate> {
    const found = (await candidates(orgId)).find((each) => each.id === id);
    if (!found) throw new DesignRefused("missing", "No such person here.");
    return found;
  }

  /** A condition of a decision that still stands and that nobody has confirmed. */
  async function openCondition(orgId: string, decision: string, n: number) {
    const found = (await after.conditions(orgId)).find(
      (each) => each.decisionId === decision && each.n === n,
    );
    if (!found) throw new DesignRefused("missing", "No such condition.");
    if (found.done) throw new DesignRefused("decided", `${found.done.by} has already closed it.`);
    return found;
  }

  /** Adds to what's been said about a condition, once nothing can close it at the same moment. */
  const say = (
    orgId: string,
    decision: string,
    n: number,
    said: { kind: "evidence" | "more"; note: string; reference: string | null; byId: string },
  ) =>
    db.transaction(async (tx) => {
      await tx.query("SELECT 1 FROM decision_records WHERE id = $1 FOR UPDATE", [decision]);
      const { rows } = await tx.query(
        "SELECT 1 FROM conditions_done WHERE decision_id = $1 AND n = $2",
        [decision, n],
      );
      if (rows.length) throw new DesignRefused("decided", "Someone has already closed this one.");
      const { rows: at } = await tx.query<{ design_id: string }>(
        "SELECT design_id FROM decision_records WHERE id = $1",
        [decision],
      );
      await tx.query(
        `INSERT INTO condition_evidence (org_id, decision_id, n, kind, note, reference, by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [orgId, decision, n, said.kind, secret(said.note), secret(said.reference), said.byId],
      );
      const action = said.kind === "evidence" ? "condition.evidence" : "condition.ask-more";
      const detail = { decision, design: at[0]?.design_id, condition: n };
      await audit(tx, said.byId, orgId, action, detail);
    });

  async function ownCondition(
    orgId: string,
    decision: string,
    n: number,
    personId: string,
    byId: string,
  ): Promise<void> {
    const condition = await openCondition(orgId, decision, n);
    const { name } = await person(orgId, personId);
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO accountable_owners (org_id, decision_id, n, person_id, set_by)
           VALUES ($1, $2, $3, $4, $5)`,
        [orgId, decision, n, personId, byId],
      );
      const detail = { decision, design: condition.design.id, condition: n, owner: name };
      await audit(tx, byId, orgId, "condition.owner", detail);
    });
  }

  return {
    candidates,

    /** Names who answers for a condition being met. */
    ownCondition,

    /**
     * Assigns each condition of a decision that names one person here, right after it's signed. A
     * role, such as "Project lead", or a name two people share waits for someone to pick.
     */
    async ownNamed(orgId: string, decision: string, byId: string): Promise<void> {
      const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
      const people = await candidates(orgId);
      for (const each of await after.conditions(orgId)) {
        if (each.decisionId !== decision || each.accountable) continue;
        const [one, ...more] = people.filter(({ name }) => same(name, each.owner));
        if (one && !more.length) await ownCondition(orgId, decision, each.n, one.id, byId);
      }
    },

    /** Names who answers for the risk of an exception. Whoever approved it can't own it too. */
    async ownException(orgId: string, id: string, personId: string, byId: string): Promise<void> {
      const exception = (await store.exceptions(orgId)).find((each) => each.id === id);
      if (!exception || exception.state === "closed") {
        throw new DesignRefused("missing", "No such exception, or it's closed.");
      }
      const { name } = await person(orgId, personId);
      if (exception.acceptedBy.id === personId) {
        throw new DesignRefused(
          "wrong",
          `${name} approved this exception, so someone else has to own the risk.`,
        );
      }
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO accountable_owners (org_id, exception_id, person_id, set_by)
           VALUES ($1, $2, $3, $4)`,
          [orgId, id, personId, byId],
        );
        const detail = { exception: id, design: exception.designId, owner: name };
        await audit(tx, byId, orgId, "exception.owner", detail);
      });
    },

    /** What the project team says shows a condition is met. The caller has checked it's theirs. */
    async addEvidence(
      orgId: string,
      decision: string,
      n: number,
      given: { note: string; reference: string | null; byId: string },
    ): Promise<void> {
      await openCondition(orgId, decision, n);
      await say(orgId, decision, n, { ...given, kind: "evidence" });
    },

    /** Says the evidence isn't enough yet, and what's missing. */
    async askForMore(orgId: string, decision: string, n: number, note: string, byId: string) {
      const { evidence } = await openCondition(orgId, decision, n);
      if (evidence.at(-1)?.kind !== "evidence") {
        throw new DesignRefused("not-ready", "There's no new evidence to answer.");
      }
      await say(orgId, decision, n, { kind: "more", note, reference: null, byId });
    },
  };
}
