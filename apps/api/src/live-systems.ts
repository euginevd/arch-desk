import { PLAN_RESULTS, type PlanResult, type System } from "@arch-desk/schemas";
import { z } from "zod";
import { type Checkup, checkups } from "./checkups.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { followUp } from "./follow-up.ts";
import { inventory } from "./inventory.ts";
import { portfolio } from "./portfolio.ts";
import { csvCell } from "./register.ts";
import { rules } from "./rules.ts";
import { securityRisks } from "./threat-model-edits.ts";
import { today } from "./today.ts";

// Every system in one list, for a reviewer: its dates, the one call on it, what's still open and when
// someone looks at it again. The list, the capability map and the dates come in with the rules from
// Git. The rest is what arch-desk already holds. Nothing is kept a second time, and none of it says
// anything about servers.

/** A system this close to its end needs a request to retire or replace it. */
const NEAR_END_DAYS = 365;

export interface LiveSystem {
  code: string;
  name: string;
  about: string | null;
  owner: string | null;
  lifecycle: System["lifecycle"];
  /** Keep, improve, replace or retire: the signed plan's, or else the list's. */
  call: PlanResult | null;
  callFrom: "plan" | "list" | null;
  dates: Record<"planned" | "live" | "phaseOut" | "endOfLife", string | null>;
  nearEnd: boolean;
  /** Threats, exceptions and conditions nobody has closed. */
  open: { threats: number; exceptions: number; conditions: number };
  /** The signed design has AI in it. */
  ai: boolean;
  design: string | null;
  decision: Pick<Checkup, "decisionId" | "dueOn" | "state"> | null;
  /** The request it was built from. */
  request: string | null;
}

export interface Capability {
  name: string;
  company: string | null;
  current: string | null;
  target: string | null;
  systems: { name: string; code: string | null }[];
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
const plain = (text: string) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();

/** Reads the map from the page's own table: the first with a Capability and a Systems column. */
export function capabilitiesIn(page: string, systems: readonly System[]): Capability[] {
  const lines = page.split("\n");
  const at = lines.findIndex((line) => {
    const head = cells(line).map((cell) => cell.toLowerCase());
    return line.includes("|") && head.includes("capability") && head.includes("systems");
  });
  if (at < 0) return [];
  const head = cells(lines[at] ?? "").map((cell) => cell.toLowerCase());
  const rest = lines.slice(at + 2);
  const end = rest.findIndex((line) => !line.trim().startsWith("|"));
  return rest.slice(0, end < 0 ? undefined : end).map((line) => {
    const row = cells(line);
    const cell = (name: string) => plain(row[head.indexOf(name)] ?? "") || null;
    const named = row[head.indexOf("systems")] ?? "";
    const links = [...named.matchAll(/\[([^\]]+)\]\(([^)#]*)[^)]*\)/g)];
    return {
      ...{ name: cell("capability") ?? "", company: cell("company") },
      ...{ current: cell("current"), target: cell("target") },
      systems: links.map(([, name = "", to = ""]) => ({
        name: plain(name),
        code: systems.find((each) => each.path && to.endsWith(each.path))?.code ?? null,
      })),
    };
  });
}

const isCall = (value: string | null | undefined): value is PlanResult =>
  PLAN_RESULTS.some((each) => each === value);

export async function liveSystems(db: Db, orgId: string) {
  const inUse = await rules(db).inUse(orgId);
  const version = inUse?.version.version ?? 0;
  const [list, pages, plans, checks, risks, exceptions, conditions, settings, built] =
    await Promise.all([
      inventory(db).load(orgId, version),
      rules(db).pages(orgId, version),
      portfolio(db).list(orgId),
      checkups(db).list(orgId),
      securityRisks(db, orgId),
      designs(db).exceptions(orgId),
      followUp(db).conditions(orgId),
      db.query<{ url: string | null }>(
        "SELECT ai_inventory_url AS url FROM organisations WHERE id = $1",
        [orgId],
      ),
      db.query<{ id: string; design_id: string; ai_system: boolean }>(
        `SELECT q.request_id AS id, d.id AS design_id, d.ai_system FROM designs d
           LEFT JOIN business_requirements q ON q.design_id = d.id AND q.org_id = d.org_id
          WHERE d.org_id = $1`,
        [orgId],
      ),
    ]);
  const signed = plans.find((each) => each.status === "signed");
  const plan = signed && (await portfolio(db).plan(orgId, signed.id));
  const calls = new Map(plan?.draft?.results.map((each) => [each.system, each.result]));
  const end = today(NEAR_END_DAYS);
  const systems = list.systems.map((each): LiveSystem => {
    const check = checks.find(({ design }) => design.id === each.design);
    const from = built.rows.find((row) => row.design_id === each.design);
    const said = calls.get(each.code);
    const call = said ?? (isCall(each.plan) ? each.plan : null);
    return {
      ...{ code: each.code, name: each.name, about: each.about, owner: each.owner },
      ...{ lifecycle: each.lifecycle, call, callFrom: said ? "plan" : call ? "list" : null },
      dates: {
        planned: each.planned,
        live: each.live,
        phaseOut: each.phaseOut,
        endOfLife: each.endOfLife,
      },
      nearEnd: each.lifecycle !== "retired" && each.endOfLife !== null && each.endOfLife <= end,
      open: {
        threats: risks.threats.filter(({ design }) => design.id === each.design).length,
        exceptions: exceptions.filter(
          (one) => one.designId === each.design && one.state !== "closed",
        ).length,
        conditions: conditions.filter((one) => one.design.id === each.design && !one.done).length,
      },
      ai: check !== undefined && from?.ai_system === true,
      design: each.design,
      decision: check
        ? { decisionId: check.decisionId, dueOn: check.dueOn, state: check.state }
        : null,
      request: from?.id ?? null,
    };
  });
  const page = pages?.find((each) => each.kind === "capabilities");
  return {
    systems,
    capabilities: page ? capabilitiesIn(page.text, list.systems) : [],
    /** Whether the roadmap in words is in the library. */
    roadmap: pages?.some((each) => each.kind === "roadmap") ?? false,
    problems: list.problems,
    aiInventory: settings.rows[0]?.url ?? null,
  };
}
export type LiveSystems = Awaited<ReturnType<typeof liveSystems>>;

export const InventoryUrlSchema = z.strictObject({
  url: z
    .url({ protocol: /^https$/, error: "Give a full https address." })
    .max(500)
    .nullable(),
});

const COLUMNS = [
  "system",
  "design",
  "owner",
  "lifecycle",
  "decision",
  "conditions",
  "accepted risks",
  "risk owners",
  "open threats",
  "review date",
] as const;

/** What's known about each signed design with AI in it, for the organisation's own AI inventory. */
export async function aiSystemsCsv(db: Db, orgId: string): Promise<string> {
  const [{ systems }, exceptions, conditions] = await Promise.all([
    liveSystems(db, orgId),
    designs(db).exceptions(orgId),
    followUp(db).conditions(orgId),
  ]);
  const rows = systems
    .filter((each) => each.ai)
    .map((each) => {
      const risks = exceptions.filter(
        (one) => one.designId === each.design && one.state !== "closed",
      );
      return [
        ...[each.name, each.design ?? "", each.owner ?? "", each.lifecycle ?? ""],
        each.decision?.decisionId ?? "",
        conditions
          .filter((one) => one.design.id === each.design)
          .map((one) => `${one.text} (${one.done ? "met" : `due ${one.dueOn}`})`)
          .join("; "),
        risks.map((one) => `${one.title} (until ${one.endsOn})`).join("; "),
        [...new Set(risks.map((one) => one.riskOwner?.name ?? "Not assigned"))].join("; "),
        ...[String(each.open.threats), each.decision?.dueOn ?? ""],
      ];
    });
  return [COLUMNS, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
