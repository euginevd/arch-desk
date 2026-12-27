// The AI bill of materials: a system map written as a CycloneDX 1.6 BOM, the open standard's
// format with machine-learning model and data support. Checked against the official 1.6 schema
// (schema/ in this folder, from github.com/CycloneDX/specification, tag 1.6) in aibom.test.ts.
//
// How the map lands in CycloneDX:
// - the system is metadata.component (an application);
// - each agent is an application component, its models machine-learning-model components and
//   its prompts data components (configuration);
// - each tool and MCP server is a service, with the data it reads or writes as service data
//   (flow and classification) and its trust boundary as trustZone;
// - each data store is a data component (dataset); each package a library with a purl;
// - dependencies: an agent depends on its tools and models.
import type { SystemMap } from "./system-map.ts";

export const CYCLONEDX_VERSION = "1.6";

export interface BomMeta {
  /** The system's name. */
  system: string;
  /** owner/name and the commit the map was read from, if any. */
  repo?: { fullName: string; commit: string } | null;
  /** When the map was made or last corrected. */
  timestamp: string;
  /** A stable UUID for this BOM: the review's id. */
  serial: string;
  /** The method version that made it. */
  methodVersion: string;
}

const prop = (name: string, value: string) => ({ name: `arcvault:${name}`, value });

const FLOW = { read: "outbound", write: "inbound", "read-write": "bi-directional" } as const;

const purl = (p: SystemMap["packages"][number]) => {
  if (p.ecosystem === "other") return undefined;
  // npm scopes keep their @ encoded as %40, as the purl spec requires.
  const name = p.ecosystem === "npm" ? p.name.replace(/^@/, "%40") : p.name.toLowerCase();
  return `pkg:${p.ecosystem}/${name}${p.version ? `@${encodeURIComponent(p.version)}` : ""}`;
};

export function toCycloneDx(map: SystemMap, meta: BomMeta): Record<string, unknown> {
  const zoneOf = (id: string) => map.boundaries.find((b) => b.contains.includes(id))?.name;
  const ref = (kind: string, id: string) => `${kind}:${id}`;
  const dataName = new Map(map.data.map((d) => [d.id, d]));

  const agents = map.agents.map((agent) => ({
    type: "application",
    "bom-ref": ref("agent", agent.id),
    name: agent.name,
    description: agent.does,
    properties: [
      prop("kind", "agent"),
      prop("actsFor", agent.actsFor),
      prop("identity", agent.identity),
      ...(zoneOf(agent.id) ? [prop("trustZone", zoneOf(agent.id) ?? "")] : []),
      ...(agent.source ? [prop("source", agent.source)] : []),
    ],
  }));
  const prompts = map.agents.flatMap((agent) =>
    agent.prompts.map((path, i) => ({
      type: "data",
      "bom-ref": ref("prompt", `${agent.id}-${String(i + 1)}`),
      name: `${agent.name} prompt`,
      data: [{ type: "configuration", name: path }],
      properties: [prop("kind", "prompt"), prop("source", path)],
    })),
  );
  const models = map.models.map((model) => ({
    type: "machine-learning-model",
    "bom-ref": ref("model", model.id),
    name: model.name,
    supplier: { name: model.provider },
    properties: [prop("kind", "model"), ...(model.source ? [prop("source", model.source)] : [])],
  }));
  const data = map.data.map((d) => ({
    type: "data",
    "bom-ref": ref("data", d.id),
    name: d.name,
    data: [{ type: "dataset", name: d.name, classification: d.classification }],
    properties: [prop("kind", "data"), ...(d.source ? [prop("source", d.source)] : [])],
  }));
  const packages = map.packages.map((p) => ({
    type: "library",
    "bom-ref": ref("package", `${p.ecosystem}-${p.name}`),
    name: p.name,
    ...(p.version ? { version: p.version } : {}),
    ...(purl(p) ? { purl: purl(p) } : {}),
  }));

  const tools = map.tools.map((t) => ({
    "bom-ref": ref("tool", t.id),
    name: t.name,
    description: t.does,
    ...(zoneOf(t.id) ? { trustZone: zoneOf(t.id) } : {}),
    data: t.data.map((d) => ({
      flow: FLOW[d.access],
      classification: dataName.get(d.data)?.classification ?? "unknown",
      name: dataName.get(d.data)?.name ?? d.data,
      // Relative to the service: it reads from or writes to the data component.
      ...(d.access === "write" ? {} : { source: [`#${ref("data", d.data)}`] }),
      ...(d.access === "read" ? {} : { destination: [`#${ref("data", d.data)}`] }),
    })),
    properties: [
      prop("kind", "tool"),
      ...(t.accessCheck ? [prop("accessCheck", t.accessCheck)] : []),
      ...(t.source ? [prop("source", t.source)] : []),
    ],
  }));
  const mcp = map.mcpServers.map((server, i) => ({
    "bom-ref": ref("mcp", String(i + 1)),
    name: server.name,
    ...(server.url ? { endpoints: [server.url] } : {}),
    properties: [
      prop("kind", "mcp-server"),
      ...(server.source ? [prop("source", server.source)] : []),
    ],
  }));

  return {
    bomFormat: "CycloneDX",
    specVersion: CYCLONEDX_VERSION,
    serialNumber: `urn:uuid:${meta.serial}`,
    version: 1,
    metadata: {
      timestamp: meta.timestamp,
      tools: {
        components: [
          { type: "application", name: "ArcVault desk mapper", version: meta.methodVersion },
        ],
      },
      component: {
        type: "application",
        "bom-ref": "system",
        name: meta.system,
        description: map.summary,
        ...(meta.repo
          ? {
              externalReferences: [
                {
                  type: "vcs",
                  url: `https://github.com/${meta.repo.fullName}`,
                  comment: `commit ${meta.repo.commit}`,
                },
              ],
            }
          : {}),
      },
      properties: map.gaps.map((gap) => prop("gap", gap)),
    },
    components: [...agents, ...models, ...prompts, ...data, ...packages],
    services: [...tools, ...mcp],
    dependencies: [
      {
        ref: "system",
        dependsOn: map.agents.map((a) => ref("agent", a.id)),
      },
      ...map.agents.map((agent) => ({
        ref: ref("agent", agent.id),
        dependsOn: [
          ...agent.tools.map((t) => ref("tool", t)),
          ...agent.models.map((m) => ref("model", m)),
          ...agent.prompts.map((_, i) => ref("prompt", `${agent.id}-${String(i + 1)}`)),
        ],
      })),
    ],
  };
}
