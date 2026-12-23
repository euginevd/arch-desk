import { checkOrigin, isProfileId, PROFILES } from "@arch-desk/assurance";
import { CantReach, checkReach, type Reach } from "@arch-desk/engine";
import type { Context } from "hono";
import { z } from "zod";
import type { Sealer } from "./crypto.ts";
import { type GitHub, NoSuchRef, NotInstalled, REPO_NAME, REPO_REF } from "./github.ts";
import type { System, Systems } from "./systems.ts";

// Adding a system and connecting its sources, shared by the desk (any customer) and the
// customer console (an admin, for their own organisation). Only the desk approves an endpoint.

export const AddSystemSchema = z.object({
  name: z.string().trim().min(2, "Give the system a name.").max(100),
  description: z.string().trim().max(500).default(""),
});

/** A repository as owner/name, or its GitHub address. */
export const RepoNameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, ""))
  .pipe(z.string().regex(REPO_NAME, "Give the repository as owner/name."));

const RepoSchema = z.object({
  repo: RepoNameSchema,
  ref: z
    .string()
    .trim()
    .default("main")
    .pipe(z.string().regex(REPO_REF, "Give a branch, tag or commit.")),
});

const EndpointSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .transform((value, ctx) => {
      try {
        return checkOrigin(value);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "Give the endpoint as a bare origin, such as http://127.0.0.1:8000.",
        });
        return z.NEVER;
      }
    }),
  profile: z.string().refine(isProfileId, "Pick a test profile."),
  // The test identity. Write only: it is sealed at once and never sent back.
  token: z.string().min(1, "Give the test identity token.").max(4096),
});

export const profilesView = () =>
  Object.entries(PROFILES).map(([id, profile]) => ({ id, name: profile.name }));

const firstIssue = (error: z.ZodError, fallback: string) => error.issues[0]?.message ?? fallback;

export interface SourceDeps {
  systems: Systems;
  sealer: Sealer | null;
  github: GitHub | null;
  reach: Reach;
}

export async function connectRepo(c: Context, system: System, byId: string, deps: SourceDeps) {
  const body = RepoSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: firstIssue(body.error, "Give owner/name.") }, 400);
  if (!deps.github) {
    return c.json(
      { error: "Repositories can't be connected yet: the API has no GitHub App." },
      503,
    );
  }
  const { repo, ref } = body.data;
  try {
    const installationId = await deps.github.installation(repo);
    const commit = await deps.github.commit(repo, ref, installationId);
    await deps.systems.connectRepo(system, { fullName: repo, ref, installationId, commit }, byId);
    return c.json(await deps.systems.get(system.id));
  } catch (error) {
    if (error instanceof NotInstalled) {
      return c.json(
        {
          error: `Install the ArcVault desk GitHub App on ${repo} first, then connect it again.`,
          installUrl: deps.github.installUrl,
        },
        409,
      );
    }
    if (error instanceof NoSuchRef) {
      return c.json({ error: `${repo} has no branch, tag or commit called ${ref}.` }, 409);
    }
    throw error;
  }
}

export async function removeRepo(c: Context, system: System, byId: string, deps: SourceDeps) {
  if (!system.repo) return c.json({ error: "No repository is connected." }, 404);
  await deps.systems.removeRepo(system, byId);
  return c.json(await deps.systems.get(system.id));
}

export async function setEndpoint(c: Context, system: System, byId: string, deps: SourceDeps) {
  const body = EndpointSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: firstIssue(body.error, "Check the endpoint.") }, 400);
  if (!deps.sealer) {
    return c.json({ error: "Endpoints can't be added yet: the API has no ENDPOINT_KEY." }, 503);
  }
  if (system.activeReview) {
    return c.json({ error: "Wait for the review that's running to finish." }, 409);
  }
  const { baseUrl, profile, token } = body.data;
  if (!isProfileId(profile)) return c.json({ error: "Pick a test profile." }, 400);
  // Checked now, so the person hears about it, and again each time the endpoint is called.
  const no = await cantReach(baseUrl, deps.reach);
  if (no) return c.json({ error: no }, 400);
  await deps.systems.setEndpoint(
    system,
    { baseUrl, profile, sealedToken: deps.sealer.seal(token, system.id) },
    byId,
  );
  return c.json(await deps.systems.get(system.id));
}

/** Why this endpoint can't be called from here, or null. */
export async function cantReach(baseUrl: string, reach: Reach): Promise<string | null> {
  try {
    await checkReach(baseUrl, reach);
    return null;
  } catch (error) {
    if (error instanceof CantReach) return error.message;
    throw error;
  }
}

export async function removeEndpoint(c: Context, system: System, byId: string, deps: SourceDeps) {
  if (!system.endpoint) return c.json({ error: "No endpoint is set." }, 404);
  await deps.systems.removeEndpoint(system, byId);
  return c.json(await deps.systems.get(system.id));
}
