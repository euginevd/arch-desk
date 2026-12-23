import {
  DESIGN_LIMITS,
  type DesignFile,
  intake,
  readDesignFile,
  Unreadable,
  WHAT_TO_ADD,
} from "@arch-desk/checks";
import { readDesignRepo, type RepoReader } from "@arch-desk/engine";
import { ConditionSchema, STAGES } from "@arch-desk/schemas";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { testAccounts } from "./accounts.ts";
import { agentsRoutes } from "./agents-routes.ts";
import { WORK } from "./audiences.ts";
import { waitingFor } from "./budget.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { DESIGN_REVIEW, DesignRefused, designs, type Submission, sha256 } from "./designs.ts";
import type { FileStore } from "./files.ts";
import { NoSuchRef, NotInstalled, REPO_REF, TooManyCalls } from "./github.ts";
import { modelsRoutes } from "./models-routes.ts";
import { type Action, can, type Worker } from "./roles.ts";
import { rulesRoutes, standardsRoutes } from "./rules-routes.ts";
import type { RulesDeps } from "./rules.ts";
import { readSessionClaims, signSession } from "./session.ts";
import { RepoNameSchema } from "./system-routes.ts";
import { findWorker } from "./workers.ts";

// What the web app asks for, for every role. Each route names one action, and the gate checks the
// person's roles for it on every request. A route can't be added without one.

interface Env {
  /** signedInAt: when this session began, in Unix seconds. Signing needs a recent one. */
  Variables: { worker: Worker; signedInAt: number };
}
export type WorkContext = Context<Env>;
type Method = "GET" | "POST" | "PUT";
export type On = (
  method: Method,
  path: string,
  action: Action,
  work: (c: WorkContext) => Response | Promise<Response>,
) => void;

/** Signing needs a sign-in from the last ten minutes. */
export const SIGN_FRESH_SECONDS = 10 * 60;

const Words = (max: number) => z.string().trim().min(1).max(max);
const NewDesignSchema = z.object({
  name: Words(300),
  /** Only needed by someone on more than one team. */
  team: z.string().optional(),
  aiSystem: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]),
  stage: z.enum(STAGES).default("design"),
});
const VersionSchema = NewDesignSchema.pick({ stage: true });
const RepoSchema = z.object({
  repo: RepoNameSchema,
  branch: z.string().trim().default("main").pipe(z.string().regex(REPO_REF, "Give a branch.")),
  path: z.string().trim().min(1).max(300).optional(),
});
const AcceptSchema = z.strictObject({ reason: Words(4000), endsOn: z.iso.date() });
const ExtendSchema = z.strictObject({ reason: Words(4000) });
const DecideSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("send-back"), reasons: Words(4000) }),
  z.strictObject({
    result: z.enum(["approve", "approve-with-conditions"]),
    reasons: Words(4000),
    conditions: z.array(ConditionSchema).max(40).default([]),
  }),
]);

/** The body isn't right, in words for the person. */
class BadBody extends Error {}
const check = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new BadBody(`${issue?.path.join(".") || "The request"}: ${issue?.message ?? "not right"}`);
};
const json = async (c: WorkContext) => (await c.req.json().catch(() => null)) as unknown;

export interface WorkDeps {
  db: Db;
  files: FileStore;
  rules: RulesDeps;
}

/** The routes, and a list of what each one needs, for the test that tries every role. */
export function workRoutes(config: Config, deps: WorkDeps) {
  const store = designs(deps.db);
  const routes = new Hono<Env>();
  const listed: { method: Method; path: string; action: Action }[] = [];

  const cookie = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: "Strict" as const,
    path: WORK.prefix,
    maxAge: WORK.ttl,
  };

  // The demo's sign-in: pick a role. The server won't start with it on outside a local install.
  if (config.LOCAL_SIGN_IN) {
    routes.get("/test-accounts", async (c) => {
      const people = await Promise.all(
        testAccounts(WORK).map(async ({ key, label, personId }) => {
          const worker = await findWorker(deps.db, personId);
          return worker ? [{ key, label, name: worker.name }] : [];
        }),
      );
      return c.json(people.flat());
    });
    routes.post("/test-sign-in", async (c) => {
      const { account } = check(z.object({ account: Words(64) }), await json(c));
      const personId = testAccounts(WORK).find((each) => each.key === account)?.personId;
      const worker = personId ? await findWorker(deps.db, personId) : null;
      if (!worker) return c.json({ error: "That demo account doesn't exist." }, 404);
      setCookie(c, WORK.cookie, await signSession(worker.id, WORK, config), cookie);
      return c.json(me(worker));
    });
  }
  routes.post("/sign-out", (c) => {
    deleteCookie(c, WORK.cookie, { path: WORK.prefix, secure: config.COOKIE_SECURE });
    return c.body(null, 204);
  });

  // Everything below needs a session that names someone who still has a role.
  routes.use("/*", async (c, next) => {
    const session = await readSessionClaims(getCookie(c as WorkContext, WORK.cookie), WORK, config);
    const worker = session ? await findWorker(deps.db, session.personId) : null;
    if (!session || !worker) return c.json({ error: "Sign in to continue." }, 401);
    c.set("worker", worker);
    c.set("signedInAt", session.signedInAt);
    return next();
  });
  routes.get("/me", (c) => c.json(me(c.get("worker"))));

  const on: On = (method, path, action, work) => {
    listed.push({ method, path, action });
    routes.on(method, path, async (c) =>
      can(c.get("worker").roles, action)
        ? work(c)
        : c.json({ error: "Your role can't do this." }, 403),
    );
  };

  /**
   * Whether the person can open this design: any design for a named architect, and only their own
   * teams' for a project team. Anyone else gets the same answer as for one that isn't there.
   */
  async function opens(worker: Worker, designId: string): Promise<boolean> {
    const team = await store.teamOf(worker.orgId, designId);
    if (team === null) return false;
    return worker.roles.includes("named_architect") || worker.teams.some((own) => own.id === team);
  }
  const noDesign = (c: WorkContext) => c.json({ error: "No such design." }, 404);
  const noDecision = (c: WorkContext) => c.json({ error: "No such decision." }, 404);

  /** Reads what was sent, and runs intake on it. No model is called. */
  async function read(
    c: WorkContext,
  ): Promise<{ fields: unknown; submission: Omit<Submission, "stage" | "byId"> }> {
    const { orgId } = c.get("worker");
    if (c.req.header("Content-Type")?.startsWith("multipart/form-data")) {
      const form = await c.req.parseBody({ all: true });
      const sent = [form.files].flat().filter((each): each is File => each instanceof File);
      if (!sent.length) throw new BadBody("Add at least one file.");
      if (sent.length > DESIGN_LIMITS.files) {
        throw new BadBody(`Send ${DESIGN_LIMITS.files} files at most.`);
      }
      const names = sent.map((file) => file.name.replace(/^.*[\\/]/, "").slice(-200));
      if (new Set(names).size < names.length) throw new BadBody("Two files have the same name.");
      const read: DesignFile[] = [];
      const stored: Submission["files"] = [];
      for (const [i, file] of sent.entries()) {
        const name = names[i] ?? "design";
        const bytes = new Uint8Array(await file.arrayBuffer());
        read.push(readDesignFile(name, bytes));
        stored.push({ name, ...(await deps.files.put(orgId, bytes)) });
      }
      const found = whole(intake(read));
      const kind = read.every((file) => file.diagram)
        ? ("diagram" as const)
        : ("document" as const);
      return {
        fields: form,
        submission: {
          ...found,
          source: { kind, files: names, sha256: sha256(found.text) },
          files: stored,
        },
      };
    }
    const fields = await json(c);
    const { repo, branch, path } = check(RepoSchema, fields);
    const { commit, reader } = await openRepo(deps.rules, repo, branch);
    const files = await readDesignRepo(reader, path);
    return {
      fields,
      submission: {
        ...whole(intake(files)),
        source: { kind: "repo", repo, commit, files: files.map((file) => file.name) },
        files: [],
      },
    };
  }

  /** What the person hears back: accepted, or what to add. */
  async function received(c: WorkContext, saved: { id: string; version: number }) {
    const { orgId } = c.get("worker");
    const at = await store.version(orgId, saved.id, saved.version);
    if (!at) throw new Error("The design wasn't saved");
    if (at.missing.length) {
      return c.json(
        {
          ...saved,
          missing: at.missing,
          add: at.missing.map((part) => WHAT_TO_ADD[part]),
          review: null,
        },
        201,
      );
    }
    const inUse = await deps.rules.rules.inUse(orgId);
    if (!inUse) {
      const waiting = "No rules are published yet, so the review can't start.";
      return c.json({ ...saved, missing: [], add: [], review: null, waiting }, 201);
    }
    const review = await store.startReview(orgId, saved.id, saved.version, inUse.version);
    // Queued either way. Over the monthly budget it waits there, and the person hears why.
    const waiting = await waitingFor(deps.db, { kind: DESIGN_REVIEW, ref: review.id });
    return c.json(
      { ...saved, missing: [], add: [], review: { id: review.id, status: review.status }, waiting },
      201,
    );
  }

  const limit = bodyLimit({
    maxSize: DESIGN_LIMITS.bytes,
    onError: (c) => c.json({ error: "That's too big. Send 10 MB at most." }, 413),
  });
  routes.use("/designs", limit);
  routes.use("/designs/*", limit);

  on("GET", "/designs", "designs.read", async (c) => {
    const { orgId, roles, teams } = c.get("worker");
    const all = roles.includes("named_architect");
    return c.json(await store.list(orgId, all ? undefined : teams.map((team) => team.id)));
  });

  on("POST", "/designs", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const { fields, submission } = await read(c);
    const { name, team, aiSystem, stage } = check(NewDesignSchema, fields);
    const own = team ? worker.teams.find((each) => each.id === team) : worker.teams[0];
    if (!own || (!team && worker.teams.length > 1)) {
      return c.json({ error: team ? "You're not on that team." : "Say which team it's for." }, 400);
    }
    const design = { name, teamId: own.id, aiSystem };
    return received(
      c,
      await store.submit(worker.orgId, design, { ...submission, stage, byId: worker.id }),
    );
  });

  on("GET", "/designs/:id", "designs.read", async (c) => {
    const worker = c.get("worker");
    const id = c.req.param("id") ?? "";
    if (!(await opens(worker, id))) return noDesign(c);
    const design = (await store.list(worker.orgId)).find((each) => each.id === id);
    const at = await store.version(worker.orgId, id);
    if (!design || !at) return noDesign(c);
    return c.json({
      ...design,
      stage: at.stage,
      source: at.source,
      parts: at.parts,
      text: at.text,
      add: at.missing.map((part) => WHAT_TO_ADD[part]),
      files: await store.files(id, at.version),
      review: design.review && {
        ...(await store.review(worker.orgId, design.review.id)),
        findings: await store.findings(design.review.id),
        /** Why it hasn't started, when it's waiting for the monthly budget. */
        waiting: await waitingFor(deps.db, { kind: DESIGN_REVIEW, ref: design.review.id }),
      },
    });
  });

  on("POST", "/designs/:id/versions", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const id = c.req.param("id") ?? "";
    const team = await store.teamOf(worker.orgId, id);
    // Only its own team sends a new version, even when the person can see others.
    if (!worker.teams.some((own) => own.id === team)) return noDesign(c);
    const { fields, submission } = await read(c);
    const { stage } = check(VersionSchema, fields);
    return received(
      c,
      await store.resubmit(worker.orgId, id, { ...submission, stage, byId: worker.id }),
    );
  });

  on("POST", "/designs/:id/carry-on", "reviews.carry-on", async (c) => {
    const { orgId, id } = c.get("worker");
    await store.carryOn(orgId, c.req.param("id") ?? "", id);
    return c.json({ status: "queued" });
  });

  on("GET", "/decisions", "decisions.read", async (c) => {
    const { orgId, roles } = c.get("worker");
    // Risk and audit reads what was signed. Drafts are the architect's.
    const signedOnly = !roles.includes("named_architect");
    return c.json(await store.decisions(orgId, signedOnly ? ["signed", "superseded"] : undefined));
  });

  on("GET", "/decisions/:id", "decisions.read", async (c) => {
    const { orgId, roles } = c.get("worker");
    const found = await store.decision(orgId, c.req.param("id") ?? "");
    const signed = found?.sha256 !== null;
    return found && (signed || roles.includes("named_architect")) ? c.json(found) : noDecision(c);
  });

  on("POST", "/decisions/:id/findings/:finding/accept", "findings.accept", async (c) => {
    const { orgId, id } = c.get("worker");
    if (!fresh(c)) return stale(c);
    const body = check(AcceptSchema, await json(c));
    const exception = await store.acceptFinding(
      orgId,
      c.req.param("id") ?? "",
      c.req.param("finding") ?? "",
      { ...body, byId: id },
    );
    return c.json({ exception }, 201);
  });

  on("POST", "/decisions/:id/decide", "decisions.decide", async (c) => {
    const { orgId, id: byId, name: byName } = c.get("worker");
    const id = c.req.param("id") ?? "";
    const body = check(DecideSchema, await json(c));
    if (body.result === "send-back") {
      await store.sendBack(orgId, id, { reasons: body.reasons, byId });
      return c.json(await store.decision(orgId, id));
    }
    if (!fresh(c)) return stale(c);
    return c.json(await store.sign(orgId, id, { ...body, byId, byName }));
  });

  on("GET", "/exceptions", "exceptions.read", async (c) =>
    c.json(await store.exceptions(c.get("worker").orgId)),
  );

  on("POST", "/exceptions/:id/extend", "findings.accept", async (c) => {
    const { orgId, id } = c.get("worker");
    if (!fresh(c)) return stale(c);
    const { reason } = check(ExtendSchema, await json(c));
    return c.json(
      await store.extendException(orgId, c.req.param("id") ?? "", { reason, byId: id }),
      201,
    );
  });

  on("GET", "/audit", "audit.read", async (c) => {
    const { rows } = await deps.db.query<{ at: Date }>(
      `SELECT l.id::int, l.at, p.name AS by, l.action, l.detail
         FROM audit_log l LEFT JOIN people p ON p.id = l.actor_id
        WHERE l.org_id = $1 ORDER BY l.id DESC LIMIT 200`,
      [c.get("worker").orgId],
    );
    return c.json(rows);
  });

  rulesRoutes(on, deps.rules);
  standardsRoutes(on, deps.db, deps.rules);
  agentsRoutes(on, { db: deps.db, goLiveModel: config.REVIEW_MODEL });
  modelsRoutes(on, { db: deps.db });

  routes.onError((error, c) => {
    if (error instanceof BadBody || error instanceof Unreadable) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof DesignRefused) {
      const status = { missing: 404, "own-design": 403 } as Partial<Record<string, 403 | 404>>;
      return c.json({ error: error.message, reason: error.reason }, status[error.reason] ?? 409);
    }
    if (error instanceof NotInstalled) {
      const installUrl = deps.rules.github?.installUrl;
      const message =
        "arch-desk can't open that repo. If it's private, install the GitHub App on it.";
      return c.json({ error: message, installUrl }, 409);
    }
    if (error instanceof NoSuchRef) return c.json({ error: "That repo has no such branch." }, 409);
    if (error instanceof TooManyCalls) {
      return c.json({ error: "GitHub isn't taking more calls for now. Try later." }, 503);
    }
    // Everything else is the app's to log and answer.
    throw error;
  });

  return { routes, listed };
}

const me = ({ name, email, orgName, roles, teams }: Worker) => ({
  name,
  email,
  workspace: orgName,
  roles,
  teams,
});

const fresh = (c: WorkContext) =>
  Math.floor(Date.now() / 1000) - c.get("signedInAt") <= SIGN_FRESH_SECONDS;
const stale = (c: WorkContext) =>
  c.json({ error: "Sign in again to do this.", reason: "sign-in-again" }, 403);

/** Intake's answer, refused when there's more than the agents can be given. */
function whole<T extends { text: string }>(found: T): T {
  if (found.text.length > DESIGN_LIMITS.text) {
    throw new BadBody("That's too long to review as one design. Send only the design itself.");
  }
  if (!found.text) throw new BadBody("There's nothing in there to read.");
  return found;
}

/** A design's repo at the commit the branch points at now, read only. */
async function openRepo(
  deps: RulesDeps,
  repo: string,
  branch: string,
): Promise<{ commit: string; reader: RepoReader }> {
  const installation = await deps.github?.installation(repo).catch((error: unknown) => {
    if (error instanceof NotInstalled) return null;
    throw error;
  });
  const { commit, reader } =
    deps.github && installation
      ? await deps.github.rules(repo, branch, installation)
      : await deps.publicGitHub.rules(repo, branch);
  return {
    commit,
    reader: {
      async list(path) {
        const found = await reader.list(path);
        // A link could point anywhere, so it's left out.
        return typeof found === "string"
          ? []
          : found.flatMap(({ name, type }) =>
              type === "file" || type === "folder"
                ? [{ name, type: type === "file" ? ("file" as const) : ("dir" as const) }]
                : [],
            );
      },
      read: (path) => reader.read(path),
    },
  };
}
