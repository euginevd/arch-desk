/**
 * Lists every signed record a version of an agent worked on, run on the server:
 *
 *   docker compose exec web node src/agent-records.ts security-architect@1.1.0
 *   docker compose exec web node src/agent-records.ts security-architect@1.1.0 --csv
 *
 * For when a version turns out to be bad, so the architects who signed can look again
 * (docs/incidents/bad-agent-version.md). It covers design decisions, go-live decisions,
 * portfolio plans and reviews made in a coding agent. It only reads.
 */
import { AgentRefSchema } from "@arch-desk/schemas";
import { loadConfig } from "./config.ts";
import { type Db, postgres } from "./db.ts";
import { databaseTls } from "./db-tls.ts";
import { workedOnBy } from "./designs.ts";
import { csvCell } from "./register.ts";
import { readSecretFiles } from "./secret-files.ts";
import { vaultFrom } from "./vault.ts";

export interface AgentRecord {
  id: string;
  kind: "design" | "go-live" | "portfolio";
  system: string;
  signedBy: string;
  email: string;
  signedAt: string;
  /** False once a newer decision replaced it. */
  inForce: boolean;
}

/** The signed records, newest first, and how many drafts it worked on that aren't signed yet. */
export async function recordsBy(
  db: Db,
  ref: string,
): Promise<{ signed: AgentRecord[]; drafts: number }> {
  const [, agent, version] = /^(.+)@(.+)$/.exec(ref) ?? [];
  const { rows } = await db.query<Omit<AgentRecord, "signedAt"> & { signedAt: Date }>(
    `SELECT r.id, 'design' AS kind, d.name AS system, p.name AS "signedBy", p.email,
            r.decided_at AS "signedAt", r.status = 'signed' AS "inForce"
       FROM decision_records r
       JOIN designs d ON d.id = r.design_id
       JOIN people p ON p.id = r.decided_by
      WHERE r.kind = 'design' AND r.issued IS NOT NULL AND ${workedOnBy("$1")}
     UNION ALL
     SELECT v.id::text, 'go-live', s.name, p.name, p.email, l.at,
            -- Replaced once a later go-live record took over. One from before those records stands.
            COALESCE((SELECT g.status = 'signed' FROM decision_records g
                       WHERE g.go_live_review_id = v.id), true)
       FROM reviews v
       JOIN ai_systems s ON s.id = v.system_id
       JOIN audit_log l ON l.action = 'review.sign' AND l.detail->>'review' = v.id::text
       JOIN people p ON p.id = l.actor_id
      WHERE v.status = 'signed' AND EXISTS (
        SELECT 1 FROM review_events e
         WHERE e.review_id = v.id AND e.agent = $2 AND e.agent_version = $3)
     UNION ALL
     SELECT p.id, 'portfolio', 'Every system', d.name, d.email, p.decided_at, p.status = 'signed'
       FROM portfolio_plans p JOIN people d ON d.id = p.decided_by
      WHERE p.issued IS NOT NULL AND $1 = ANY(p.agents)
      ORDER BY "signedAt" DESC, id`,
    [ref, agent, version],
  );
  const open = await db.query<{ n: number }>(
    `SELECT ((SELECT count(*) FROM decision_records r
               WHERE r.kind = 'design' AND r.status = 'draft' AND ${workedOnBy("$1")})
            + (SELECT count(*) FROM portfolio_plans p
                WHERE p.status = 'draft' AND $1 = ANY(p.agents)))::int AS n`,
    [ref],
  );
  return {
    signed: rows.map((row) => ({ ...row, signedAt: new Date(row.signedAt).toISOString() })),
    drafts: open.rows[0]?.n ?? 0,
  };
}

const COLUMNS = ["id", "kind", "system", "signedBy", "email", "signedAt", "inForce"] as const;

if (import.meta.main) {
  const [ref = "", ...rest] = process.argv.slice(2);
  if (!AgentRefSchema.safeParse(ref).success) {
    console.error("Name an agent and its version: node src/agent-records.ts name@1.2.0 [--csv]");
    process.exit(2);
  }
  readSecretFiles();
  const config = loadConfig(process.env);
  const db = postgres(config.DATABASE_URL, {
    vault: vaultFrom(config),
    ssl: databaseTls(config),
  });
  try {
    const { signed, drafts } = await recordsBy(db, ref);
    if (rest.includes("--csv")) {
      const lines = signed.map((each) => COLUMNS.map((name) => csvCell(String(each[name]))));
      console.log([COLUMNS, ...lines].map((line) => line.join(",")).join("\n"));
    } else {
      console.log(`Signed records that used ${ref}: ${String(signed.length)}`);
      for (const each of signed) {
        const old = each.inForce ? "" : " (replaced since)";
        console.log(
          `- ${each.id}  ${each.kind}  ${each.system}  signed by ${each.signedBy} on ${each.signedAt.slice(0, 10)}${old}`,
        );
      }
      console.log(`Drafts it worked on that aren't signed yet: ${String(drafts)}`);
    }
  } finally {
    await db.close();
  }
}
