// An in-memory stand-in for the API's systems routes, for the tests.
import { vi } from "vitest";
import { type AiSystem, ApiError, type TestingApi } from "../api";

export const PROFILES = [{ id: "health-assist-v0", name: "health-assist v0 (claims agent)" }];

export function ivy(): AiSystem {
  return {
    id: "health-assist-ivy",
    orgId: "health-assist",
    orgName: "Health Assist (sample)",
    name: "Ivy, the member assistant",
    description: "A fictional health insurer's AI agent.",
    repo: null,
    endpoint: null,
    activeReview: null,
  };
}

/** The systems calls, over a list the test can read. `by` names whoever makes changes. */
export function fakeSystems(list: AiSystem[], by: string) {
  const find = (id: string) => {
    const system = list.find((each) => each.id === id);
    if (!system) throw new ApiError(404, "No such system.");
    return system;
  };
  const done = (system: AiSystem) => Promise.resolve(structuredClone(system));
  const calls = {
    systems: vi.fn(() => Promise.resolve(structuredClone(list))),
    addSystem: vi.fn((input: { name: string; description: string }) => {
      const system: AiSystem = {
        ...ivy(),
        id: `new-${String(list.length)}`,
        name: input.name,
        description: input.description,
      };
      list.push(system);
      return done(system);
    }),
    connectRepo: vi.fn((id: string, repo: string, ref: string) => {
      if (repo === "acme/not-installed") {
        return Promise.reject(
          new ApiError(
            409,
            `Install the ArcVault desk GitHub App on ${repo} first, then connect it again.`,
            { installUrl: "https://github.com/apps/arcvault-desk/installations/new" },
          ),
        );
      }
      const system = find(id);
      system.repo = { fullName: repo, ref, connectedAt: "2026-12-05T01:00:00.000Z" };
      return done(system);
    }),
    removeRepo: vi.fn((id: string) => {
      const system = find(id);
      system.repo = null;
      return done(system);
    }),
    setEndpoint: vi.fn(
      (id: string, endpoint: { baseUrl: string; profile: string; token: string }) => {
        const system = find(id);
        system.endpoint = {
          baseUrl: endpoint.baseUrl,
          profile: endpoint.profile,
          profileName: PROFILES.find((each) => each.id === endpoint.profile)?.name ?? null,
          hasToken: true,
          status: "pending",
          addedBy: by,
          addedAt: "2026-12-05T01:00:00.000Z",
          approvedBy: null,
          approvedAt: null,
        };
        return done(system);
      },
    ),
    removeEndpoint: vi.fn((id: string) => {
      const system = find(id);
      system.endpoint = null;
      return done(system);
    }),
    approveEndpoint: vi.fn((id: string) => {
      const system = find(id);
      if (system.endpoint) {
        system.endpoint = {
          ...system.endpoint,
          status: "approved",
          approvedBy: by,
          approvedAt: "2026-12-05T01:00:00.000Z",
        };
      }
      return done(system);
    }),
  };
  const api = { ...calls, profiles: vi.fn(() => Promise.resolve(PROFILES)) } satisfies Pick<
    TestingApi,
    | "systems"
    | "addSystem"
    | "connectRepo"
    | "removeRepo"
    | "setEndpoint"
    | "removeEndpoint"
    | "approveEndpoint"
    | "profiles"
  >;
  return { calls, api };
}
