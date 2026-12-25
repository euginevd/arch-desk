import { createHash, randomBytes } from "node:crypto";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { Hono } from "hono";
import { z } from "zod";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Worker } from "./roles.ts";
import { logRefusal, logSignIn } from "./sign-ins.ts";
import { fresh, type On, stale, type WorkContext, type WorkEnv } from "./work.ts";
import { findWorker } from "./workers.ts";
import { today } from "./today.ts";

// Passkey sign-in (WebAuthn). The browser signs a one-time challenge with a key that never
// leaves the person's device; the server checks the signature against the public key it stored
// when the passkey was added. The first passkey comes from a one-time link: one an administrator
// made in Settings, or one made on the server (src/enrol.ts). After that, people add their own.
//
// With single sign-on, a passkey is only for the backup admin: the way in when the provider is down.
// Anyone else's passkey still proves who they are, and all it opens is the move to their work login.

const RP_NAME = "arch-desk";
/** How long a browser has to answer a challenge. */
const CHALLENGE_SECONDS = 5 * 60;
/** How long an enrolment link works. */
export const ENROL_HOURS = 24;

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** The relying party: the site the passkeys belong to, and the origins allowed to use them. */
export function relyingParty(config: Config) {
  const origins = config.WEB_ORIGINS;
  const first = origins[0] ?? "http://localhost:5173";
  return { id: config.PASSKEY_RP_ID ?? new URL(first).hostname, origins };
}

interface PasskeyRow {
  id: string;
  person_id: string;
  public_key: Uint8Array;
  counter: string | number;
  transports: string[];
  device_type: string;
  backed_up: boolean;
  label: string;
  created_at: Date;
  last_used_at: Date | null;
}

export interface Passkey {
  id: string;
  label: string;
  synced: boolean;
  addedAt: string;
  lastUsedAt: string | null;
}

const view = (row: PasskeyRow): Passkey => ({
  id: row.id,
  label: row.label,
  synced: row.device_type === "multiDevice",
  addedAt: new Date(row.created_at).toISOString(),
  lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
});

/** Passkeys, enrolment links and challenges in the database. */
export function passkeyData(db: Db) {
  const audit = (
    { orgId, actorId }: { orgId: string | null; actorId: string | null },
    action: string,
    detail: Record<string, unknown>,
    to: Db = db,
  ) =>
    to.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [actorId, orgId, action, JSON.stringify(detail)],
    );

  return {
    audit,

    /** Makes a one-time enrolment link's token for a person. Returns the token: shown once. */
    async enrol(
      { id: personId, orgId }: { id: string; orgId: string },
      byId: string | null,
      to: Db = db,
    ): Promise<{ token: string; expiresAt: Date }> {
      const token = randomBytes(32).toString("base64url");
      const { rows } = await to.query<{ expires_at: Date }>(
        `INSERT INTO enrolments (person_id, token_hash, expires_at)
         VALUES ($1, $2, now() + make_interval(hours => $3)) RETURNING expires_at`,
        [personId, sha(token), ENROL_HOURS],
      );
      await audit({ orgId, actorId: byId }, "auth.enrol.link", { person: personId }, to);
      return { token, expiresAt: new Date(rows[0]?.expires_at ?? Date.now()) };
    },

    /** The enrolment a token opens, if it's unused and unexpired. */
    async enrolment(token: string): Promise<{ id: string; personId: string } | null> {
      const { rows } = await db.query<{ id: string; person_id: string }>(
        `SELECT id, person_id FROM enrolments
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
        [sha(token)],
      );
      const row = rows[0];
      return row ? { id: row.id, personId: row.person_id } : null;
    },

    async challenge(
      purpose: "sign_in" | "enrol",
      challenge: string,
      enrolmentId: string | null = null,
    ): Promise<string> {
      // Clear out the stale ones as new ones come in.
      await db.query("DELETE FROM auth_challenges WHERE expires_at < now()");
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO auth_challenges (purpose, challenge, enrolment_id, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(secs => $4)) RETURNING id`,
        [purpose, challenge, enrolmentId, CHALLENGE_SECONDS],
      );
      const id = rows[0]?.id;
      if (!id) throw new Error("The challenge wasn't saved");
      return id;
    },

    /** Takes a challenge: it can be answered once, and only before it expires. */
    async take(
      id: string,
      purpose: "sign_in" | "enrol",
    ): Promise<{ challenge: string; enrolmentId: string | null } | null> {
      const { rows } = await db.query<{ challenge: string; enrolment_id: string | null }>(
        `DELETE FROM auth_challenges
          WHERE id = $1 AND purpose = $2 AND expires_at > now()
          RETURNING challenge, enrolment_id`,
        [id, purpose],
      );
      const row = rows[0];
      return row ? { challenge: row.challenge, enrolmentId: row.enrolment_id } : null;
    },

    /**
     * The admin whose passkey is the way in when the work login is down, or null while nobody has
     * one. With more than one, it's whoever got theirs last, so the next person's link hands it on.
     */
    async backup(orgId: string): Promise<string | null> {
      const { rows } = await db.query<{ id: string }>(
        `SELECT k.person_id AS id
           FROM passkeys k JOIN person_roles r ON r.person_id = k.person_id
          WHERE r.org_id = $1 AND r.role = 'administrator'
            AND NOT EXISTS (SELECT 1 FROM work_logins w WHERE w.person_id = k.person_id)
          GROUP BY k.person_id ORDER BY min(k.created_at) DESC, k.person_id LIMIT 1`,
        [orgId],
      );
      return rows[0]?.id ?? null;
    },

    async byId(id: string): Promise<PasskeyRow | null> {
      const { rows } = await db.query<PasskeyRow>("SELECT * FROM passkeys WHERE id = $1", [id]);
      return rows[0] ?? null;
    },

    async list(personId: string): Promise<Passkey[]> {
      const { rows } = await db.query<PasskeyRow>(
        "SELECT * FROM passkeys WHERE person_id = $1 ORDER BY created_at",
        [personId],
      );
      return rows.map(view);
    },

    async used(id: string, counter: number) {
      await db.query("UPDATE passkeys SET counter = $2, last_used_at = now() WHERE id = $1", [
        id,
        counter,
      ]);
    },

    /** Stores a new passkey and uses up its enrolment link, together. */
    async add(
      enrolmentId: string,
      key: {
        id: string;
        personId: string;
        orgId: string;
        publicKey: Uint8Array;
        counter: number;
        transports: string[];
        deviceType: string;
        backedUp: boolean;
        label: string;
      },
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const spent = await tx.query<{ id: string }>(
          `UPDATE enrolments SET used_at = now()
            WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING id`,
          [enrolmentId],
        );
        if (spent.rows.length === 0) return false;
        await tx.query(
          `INSERT INTO passkeys (id, person_id, public_key, counter, transports, device_type, backed_up, label)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)`,
          [
            key.id,
            key.personId,
            key.publicKey,
            key.counter,
            JSON.stringify(key.transports),
            key.deviceType,
            key.backedUp,
            key.label,
          ],
        );
        await audit(
          { orgId: key.orgId, actorId: key.personId },
          "auth.passkey.add",
          { passkey: key.id.slice(0, 12), label: key.label },
          tx,
        );
        return true;
      });
    },

    /** Removes one of a person's passkeys, but never their last. */
    async remove(
      { id: personId, orgId }: { id: string; orgId: string },
      id: string,
    ): Promise<"removed" | "missing" | "last"> {
      return db.transaction(async (tx) => {
        const mine = await tx.query<{ id: string }>(
          "SELECT id FROM passkeys WHERE person_id = $1 FOR UPDATE",
          [personId],
        );
        if (!mine.rows.some((r) => r.id === id)) return "missing";
        if (mine.rows.length === 1) return "last";
        await tx.query("DELETE FROM passkeys WHERE id = $1", [id]);
        await audit(
          { orgId, actorId: personId },
          "auth.passkey.remove",
          { passkey: id.slice(0, 12) },
          tx,
        );
        return "removed";
      });
    },
  };
}

/** With single sign-on: whether this person's passkey only takes them to their work login. */
export async function mustMove(db: Db, { id, orgId, workLogin }: Worker): Promise<boolean> {
  return !workLogin && (await passkeyData(db).backup(orgId)) !== id;
}

const ONLY_BACKUP =
  "arch-desk uses your work login now. Only the backup admin has a passkey, so use your work login here.";

const FinishSchema = z.object({
  id: z.uuid(),
  response: z.looseObject({ id: z.string().min(1).max(1024), type: z.literal("public-key") }),
});
const LabelSchema = z.object({ label: z.string().trim().max(60).default("") });
const TokenSchema = z.object({ token: z.string().min(20).max(100) });

/** A short name for a passkey from the browser's user agent, if the person gives none. */
function labelFrom(given: string, agent: string | undefined): string {
  if (given) return given;
  const ua = agent ?? "";
  const os = /iPhone|iPad/.test(ua)
    ? "iPhone or iPad"
    : /Mac OS X/.test(ua)
      ? "Mac"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "This device";
  return `${os}, added ${today()}`;
}

interface Options {
  routes: Hono<WorkEnv>;
  config: Config;
  db: Db;
  /** Single sign-on is on. */
  workLogin: boolean;
  /** Sets the session cookie for a person who just proved who they are. */
  signIn: (c: WorkContext, worker: Worker) => Promise<void>;
}

/** The routes that come before the gate: sign in with a passkey, and add the first one. */
export function publicPasskeyRoutes({ routes, config, db, workLogin, signIn }: Options) {
  const keys = passkeyData(db);
  const rp = relyingParty(config);
  const failed = (c: WorkContext) =>
    c.json({ error: "That passkey didn't work here. Try again, or use another one." }, 401);

  routes.post("/passkey/start", async (c) => {
    const options = await generateAuthenticationOptions({
      rpID: rp.id,
      userVerification: "required",
    });
    const id = await keys.challenge("sign_in", options.challenge);
    return c.json({ id, options });
  });

  routes.post("/passkey/finish", async (c) => {
    const body = FinishSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Send the passkey's answer." }, 400);
    const taken = await keys.take(body.data.id, "sign_in");
    if (!taken) return c.json({ error: "That took too long. Try again." }, 400);
    const stored = await keys.byId(body.data.response.id);
    const person = stored ? await findWorker(db, stored.person_id) : null;
    if (!stored || !person) {
      await logRefusal(db, { orgId: null, personId: null, method: "passkey" }, "unknown");
      return failed(c);
    }
    try {
      const result = await verifyAuthenticationResponse({
        response: body.data.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: taken.challenge,
        expectedOrigin: rp.origins,
        expectedRPID: rp.id,
        credential: {
          id: stored.id,
          publicKey: new Uint8Array(stored.public_key),
          counter: Number(stored.counter),
          transports: stored.transports,
        },
        requireUserVerification: true,
      });
      if (!result.verified) throw new Error("not verified");
      await keys.used(stored.id, result.authenticationInfo.newCounter);
    } catch {
      await logRefusal(
        db,
        { orgId: person.orgId, personId: person.id, method: "passkey" },
        "check",
      );
      return failed(c);
    }
    // They've proved who they are, so they get the one-time link an admin would send them.
    if (workLogin && (await mustMove(db, person))) {
      const { token } = await keys.enrol(person, person.id);
      return c.json({ error: ONLY_BACKUP, reason: "use-work-login", token }, 409);
    }
    await logSignIn(
      db,
      { orgId: person.orgId, personId: person.id, method: "passkey" },
      // With single sign-on only the backup admin gets this far, and each time opens an alert.
      { passkey: stored.id.slice(0, 12), ...(workLogin && { backup: true }) },
    );
    await signIn(c, person);
    return c.json({ ok: true });
  });

  // The enrolment link: who it's for, then a passkey for them.
  const enrolling = async (token: string) => {
    const enrolment = await keys.enrolment(token);
    const person = enrolment ? await findWorker(db, enrolment.personId) : null;
    return enrolment && person ? { enrolment, person } : null;
  };
  const gone = (c: WorkContext) =>
    c.json({ error: "This link has expired or has been used. Ask for a new one." }, 404);

  // The token travels in the body, never the path, so it stays out of access logs.
  const tokenFrom = async (c: WorkContext) => {
    const raw: unknown = await c.req.json().catch(() => null);
    const parsed = TokenSchema.safeParse(raw);
    return { raw, found: parsed.success ? await enrolling(parsed.data.token) : null };
  };

  /** With single sign-on: the backup admin's next passkey, or the first one of whoever is next. */
  const mayAdd = async (person: Worker) =>
    !workLogin ||
    !(await mustMove(db, person)) ||
    (person.roles.includes("administrator") && !(await keys.list(person.id)).length);
  const onlyBackup = (c: WorkContext) =>
    c.json({ error: ONLY_BACKUP, reason: "use-work-login" }, 409);

  routes.post("/enrol/check", async (c) => {
    const { found } = await tokenFrom(c);
    if (!found) return gone(c);
    const { name, email } = found.person;
    return c.json({ name, email, passkey: await mayAdd(found.person) });
  });

  routes.post("/enrol/start", async (c) => {
    const { found } = await tokenFrom(c);
    if (!found) return gone(c);
    if (!(await mayAdd(found.person))) return onlyBackup(c);
    const existing = await keys.list(found.person.id);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: rp.id,
      userName: found.person.email,
      userDisplayName: found.person.name,
      userID: new TextEncoder().encode(found.person.id),
      attestationType: "none",
      excludeCredentials: existing.map((k) => ({ id: k.id })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const id = await keys.challenge("enrol", options.challenge, found.enrolment.id);
    return c.json({ id, options });
  });

  routes.post("/enrol/finish", async (c) => {
    const { raw, found } = await tokenFrom(c);
    if (!found) return gone(c);
    if (!(await mayAdd(found.person))) return onlyBackup(c);
    const body = FinishSchema.safeParse(raw);
    const label = LabelSchema.safeParse(raw ?? {});
    if (!body.success || !label.success) return c.json({ error: "Send the passkey." }, 400);
    const taken = await keys.take(body.data.id, "enrol");
    if (taken?.enrolmentId !== found.enrolment.id) {
      return c.json({ error: "That took too long. Try again." }, 400);
    }
    let info;
    try {
      const result = await verifyRegistrationResponse({
        response: body.data.response as unknown as RegistrationResponseJSON,
        expectedChallenge: taken.challenge,
        expectedOrigin: rp.origins,
        expectedRPID: rp.id,
        requireUserVerification: true,
      });
      if (!result.verified) throw new Error("not verified");
      info = result.registrationInfo;
    } catch {
      return c.json({ error: "The passkey couldn't be checked. Try again." }, 400);
    }
    const added = await keys.add(found.enrolment.id, {
      id: info.credential.id,
      personId: found.person.id,
      orgId: found.person.orgId,
      publicKey: info.credential.publicKey,
      counter: info.credential.counter,
      transports: info.credential.transports ?? [],
      deviceType: info.credentialDeviceType,
      backedUp: info.credentialBackedUp,
      label: labelFrom(label.data.label, c.req.header("user-agent")),
    });
    if (!added) return gone(c);
    // Adding it signs them in too, so that's a use of the backup as well.
    if (workLogin) {
      const { orgId, id: personId } = found.person;
      const passkey = info.credential.id.slice(0, 12);
      await logSignIn(db, { orgId, personId, method: "passkey" }, { passkey, backup: true });
    }
    await signIn(c, found.person);
    return c.json({ ok: true });
  });
}

/** Behind the gate: the signed-in person's own passkeys. */
export function ownPasskeyRoutes(on: On, db: Db) {
  const keys = passkeyData(db);

  on("GET", "/passkeys", "own.passkeys", async (c) => c.json(await keys.list(c.get("worker").id)));

  // Another passkey for yourself: a one-time link, opened in this browser at once.
  on("POST", "/passkeys/link", "own.passkeys", async (c) => {
    if (!fresh(c)) return stale(c);
    const worker = c.get("worker");
    if (worker.workLogin) {
      // It would keep working after their employer turned their account off.
      return c.json(
        { error: "You sign in with your work login, so you don't need a passkey." },
        409,
      );
    }
    const { token } = await keys.enrol(worker, worker.id);
    return c.json({ token });
  });

  on("DELETE", "/passkeys/:id", "own.passkeys", async (c) => {
    if (!fresh(c)) return stale(c);
    const worker = c.get("worker");
    const outcome = await keys.remove(worker, c.req.param("id") ?? "");
    if (outcome === "missing") return c.json({ error: "No such passkey." }, 404);
    if (outcome === "last") {
      return c.json({ error: "That's your only passkey. Add another before you remove it." }, 409);
    }
    return c.json(await keys.list(worker.id));
  });
}
