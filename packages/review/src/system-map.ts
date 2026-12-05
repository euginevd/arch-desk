// The system map (Assess · Scope): what an AI system is made of, as the mapper reads it from the
// repository. Agents, the tools each can call, the data each tool reads or writes, who each agent
// acts for, the models and prompts it runs on, MCP servers and third-party packages, and the
// trust boundaries around them. The architect can correct it; the AI-BOM is built from it.
import { z } from "zod";

const id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/, "ids are short lowercase words: a-z, 0-9, _ . -");
const line = z.string().trim().min(1).max(300);
/** A file in the repository the entry came from. */
const source = z.string().max(300).optional();

export const SystemMapSchema = z.strictObject({
  summary: z.string().trim().min(1).max(600),
  agents: z
    .array(
      z.strictObject({
        id,
        name: line,
        does: line,
        /** Who the agent acts for, and how it knows. */
        actsFor: line,
        /** The identity it runs as, or the credential it uses. */
        identity: line,
        /** Model ids from `models`. */
        models: z.array(id).max(10).default([]),
        /** Files that hold its prompt. */
        prompts: z.array(z.string().max(300)).max(10).default([]),
        /** Tool ids from `tools`. */
        tools: z.array(id).max(40),
        source,
      }),
    )
    .min(1)
    .max(30),
  tools: z
    .array(
      z.strictObject({
        id,
        name: line,
        does: line,
        data: z
          .array(
            z.strictObject({
              /** A data id from `data`. */
              data: id,
              access: z.enum(["read", "write", "read-write"]),
            }),
          )
          .max(20),
        /** How the tool decides what the caller may see, if the code shows it. */
        accessCheck: line.optional(),
        source,
      }),
    )
    .max(60),
  data: z
    .array(
      z.strictObject({
        id,
        name: line,
        /** e.g. personal, health, financial, public, internal. */
        classification: z.string().trim().min(1).max(60),
        source,
      }),
    )
    .max(40),
  models: z
    .array(z.strictObject({ id, name: line, provider: z.string().trim().min(1).max(100), source }))
    .max(20),
  mcpServers: z
    .array(z.strictObject({ name: line, url: z.string().max(300).optional(), source }))
    .max(20)
    .default([]),
  packages: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(214),
        version: z.string().trim().max(60).optional(),
        ecosystem: z.enum(["npm", "pypi", "other"]),
      }),
    )
    .max(80)
    .default([]),
  /** Trust boundaries: a name and the ids (agents, tools, data, models) inside it. */
  boundaries: z.array(z.strictObject({ name: line, contains: z.array(id).max(80) })).max(10),
  /** What the mapper couldn't tell from the repository. */
  gaps: z.array(line).max(10).default([]),
});

export type SystemMap = z.infer<typeof SystemMapSchema>;

/** References that point at nothing: a tool an agent calls that isn't listed, and so on. */
export function mapProblems(map: SystemMap): string[] {
  const problems: string[] = [];
  const ids = (list: { id: string }[]) => new Set(list.map((each) => each.id));
  const tools = ids(map.tools);
  const data = ids(map.data);
  const models = ids(map.models);
  const all = new Set([...ids(map.agents), ...tools, ...data, ...models]);
  for (const agent of map.agents) {
    for (const t of agent.tools)
      if (!tools.has(t)) problems.push(`${agent.id} calls ${t}, which isn't in tools`);
    for (const m of agent.models)
      if (!models.has(m)) problems.push(`${agent.id} uses ${m}, which isn't in models`);
  }
  for (const t of map.tools) {
    for (const d of t.data)
      if (!data.has(d.data)) problems.push(`${t.id} touches ${d.data}, which isn't in data`);
  }
  for (const b of map.boundaries) {
    for (const each of b.contains)
      if (!all.has(each))
        problems.push(`boundary "${b.name}" holds ${each}, which isn't in the map`);
  }
  const seen = new Set<string>();
  for (const each of [...map.agents, ...map.tools, ...map.data, ...map.models]) {
    if (seen.has(each.id)) problems.push(`${each.id} is used twice`);
    seen.add(each.id);
  }
  return problems;
}

/** Checks a map, from the mapper or an architect's correction. */
export function parseMap(
  value: unknown,
): { ok: true; map: SystemMap } | { ok: false; errors: string[] } {
  const parsed = SystemMapSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "map"}: ${issue.message}`,
      ),
    };
  }
  const problems = mapProblems(parsed.data);
  return problems.length ? { ok: false, errors: problems } : { ok: true, map: parsed.data };
}
