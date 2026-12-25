// The AI bill of materials is checked against the official CycloneDX 1.6 schema, copied into
// src/aibom/schema from github.com/CycloneDX/specification at tag 1.6.
import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { toCycloneDx } from "./aibom.ts";
import { CLAIMS_ASSISTANT_MAP } from "./sample-map.ts";
import { mapProblems, parseMap, SystemMapSchema, type SystemMap } from "./system-map.ts";

const schema = (name: string) =>
  JSON.parse(readFileSync(new URL(`./aibom/schema/${name}`, import.meta.url), "utf8")) as object;

const ajv = new Ajv({ strict: false, allErrors: true });
// ajv-formats ships CommonJS: its module.exports is the plugin.
const addFormats = createRequire(import.meta.url)("ajv-formats") as (on: Ajv) => Ajv;
addFormats(ajv);
// Two formats the schema uses that ajv-formats doesn't carry: checked loosely, as no spaces and
// one @, rather than skipped with a warning.
ajv.addFormat("iri-reference", /^\S*$/u);
ajv.addFormat("idn-email", /^[^\s@]+@[^\s@]+$/u);
ajv.addSchema(schema("spdx.schema.json"));
ajv.addSchema(schema("jsf-0.82.schema.json"));
const validate = ajv.compile(schema("bom-1.6.schema.json"));

const map: SystemMap = SystemMapSchema.parse(CLAIMS_ASSISTANT_MAP);
const meta = {
  system: "Claims assistant",
  repo: {
    fullName: "example/claims-assistant",
    commit: "0123456789abcdef0123456789abcdef01234567",
  },
  timestamp: "2026-12-05T01:00:00.000Z",
  serial: "3f1c1b52-8c1e-4c55-9a43-6a0b7f1f2c11",
  methodVersion: "0.3.0",
};

describe("toCycloneDx", () => {
  it("writes a BOM that validates against the CycloneDX 1.6 schema", () => {
    const bom = toCycloneDx(map, meta);
    const ok = validate(bom);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it("is a real check: a BOM with a made-up flow fails it", () => {
    const bom = toCycloneDx(map, meta) as { services: { data: { flow: string }[] }[] };
    const first = bom.services[0]?.data[0];
    if (first) first.flow = "sideways";
    expect(validate(bom)).toBe(false);
  });

  it("validates with no repository, no packages and no gaps too", () => {
    const bare = { ...map, packages: [], gaps: [], mcpServers: [{ name: "Policy lookups" }] };
    expect(validate(toCycloneDx(bare, { ...meta, repo: null }))).toBe(true);
  });

  it("lists the claims agent, its tools as services and the data they read", () => {
    const bom = toCycloneDx(map, meta) as {
      components: { "bom-ref": string; type: string }[];
      services: { "bom-ref": string; data: { flow: string; classification: string }[] }[];
      dependencies: { ref: string; dependsOn: string[] }[];
    };
    const refs = bom.components.map((c) => c["bom-ref"]);
    expect(refs).toContain("agent:claims-agent");
    expect(refs).toContain("model:claude-haiku");
    expect(refs).toContain("data:claims");
    const claims = bom.services.find((s) => s["bom-ref"] === "tool:claim_status");
    expect(claims?.data).toEqual([
      expect.objectContaining({ flow: "outbound", classification: "health" }),
    ]);
    const agent = bom.dependencies.find((d) => d.ref === "agent:claims-agent");
    expect(agent?.dependsOn).toEqual(
      expect.arrayContaining(["tool:my_policy", "tool:claim_status", "model:claude-haiku"]),
    );
    const purls = bom.components.flatMap((c) => ("purl" in c ? [c.purl] : []));
    expect(purls).toContain("pkg:pypi/anthropic@2.8.0");
  });

  it("writes npm scopes as the purl spec asks", () => {
    const scoped = {
      ...map,
      packages: [{ name: "@ai-sdk/provider", version: "4.0.0", ecosystem: "npm" as const }],
    };
    const bom = toCycloneDx(scoped, meta) as { components: { purl?: string }[] };
    expect(bom.components.map((c) => c.purl)).toContain("pkg:npm/%40ai-sdk/provider@4.0.0");
  });
});

describe("parseMap", () => {
  it("takes the sample map", () => {
    expect(parseMap(CLAIMS_ASSISTANT_MAP).ok).toBe(true);
  });

  it("names every reference that points at nothing, and ids used twice", () => {
    const agent = map.agents[0];
    if (!agent) throw new Error("no agent");
    const broken: SystemMap = {
      ...map,
      agents: [{ ...agent, tools: ["my_policy", "delete_claim"], models: ["gpt"] }],
      tools: map.tools.map((t) => ({
        ...t,
        data: [...t.data, { data: "bank", access: "write" as const }],
      })),
      data: [...map.data, { id: "my_policy", name: "Again", classification: "internal" }],
      boundaries: [{ name: "Elsewhere", contains: ["nowhere"] }],
    };
    expect(mapProblems(broken)).toEqual([
      "claims-agent calls delete_claim, which isn't in tools",
      "claims-agent uses gpt, which isn't in models",
      "my_policy touches bank, which isn't in data",
      "claim_status touches bank, which isn't in data",
      'boundary "Elsewhere" holds nowhere, which isn\'t in the map',
      "my_policy is used twice",
    ]);
  });

  it("refuses unknown fields and bad ids, with the path", () => {
    const result = parseMap({
      ...CLAIMS_ASSISTANT_MAP,
      extra: 1,
      agents: [{ ...CLAIMS_ASSISTANT_MAP.agents[0], id: "Claims Agent" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.startsWith("agents.0.id"))).toBe(true);
    expect(result.errors.some((e) => e.includes("extra"))).toBe(true);
  });
});
