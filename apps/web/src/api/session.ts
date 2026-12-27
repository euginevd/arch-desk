/* Who's signed in, how they sign in, and their own passkeys. */
import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { z } from "zod";
import { at, type Call, request } from "./client";

export const MeSchema = z.object({
  name: z.string(),
  email: z.string(),
  /** The company's name. */
  workspace: z.string(),
  /** What they do here, in words. */
  job: z.string(),
  /** An administrator has said what it's called. Until then the app shows its own name. */
  named: z.boolean().optional(),
  /** Where its logo is, if it has one. */
  logo: z.string().nullable(),
  roles: z.array(z.string()),
  /** What they specialise in as a reviewer, such as security. */
  specialties: z.array(z.string()).default([]),
  teams: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Every feature that's on, by the ids in apps/api/src/features.ts. */
  features: z.array(z.string()),
  /** What their roles let them do, by the names in apps/api/src/roles.ts. */
  can: z.array(z.string()),
  /** False until the standards are published. Until then only the Admin portal opens. */
  setUp: z.boolean().optional(),
  /** This install is a demo: anyone can sign in, and everything in it is made up. */
  demo: z.boolean().optional(),
  /** Features can be switched in the app, and not only in its settings file. */
  featuresPage: z.boolean().optional(),
  /** This demo can be taken back to its first day. */
  resets: z.boolean().optional(),
  /** They want emails about designs. */
  emails: z.boolean().default(true),
  /** They sign in with their work login, and their roles come from it. Else, a passkey. */
  workLogin: z.boolean(),
  /** Single sign-on is on, and they still have a passkey. It only takes them to their work login. */
  mustMove: z.boolean().optional(),
  /** The release the server runs. */
  version: z.string().optional(),
});
export type Me = z.infer<typeof MeSchema>;

export const TestAccountSchema = z.object({
  key: z.string(),
  /** The work they do, such as "Solution architect". */
  job: z.string(),
  specialties: z.array(z.string()).default([]),
  name: z.string(),
  /** The company they work for. */
  company: z.string(),
});
export type TestAccount = z.infer<typeof TestAccountSchema>;

export const PasskeySchema = z.object({
  id: z.string(),
  label: z.string(),
  synced: z.boolean(),
  addedAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type Passkey = z.infer<typeof PasskeySchema>;
const TripSchema = z.object({ url: z.url({ protocol: /^https?$/ }) });
const ChallengeSchema = z.object({ id: z.string(), options: z.looseObject({}) });

export function createSession(call: Call) {
  // Signing in isn't a call that can lose its session, so these skip that handling.
  const post = (path: string, json: unknown = {}) => request(path, { method: "POST", json });
  const whoami = async () => MeSchema.parse(await request("/me"));

  return {
    me: async () => MeSchema.parse(await call("/me")),
    signOut: async () => {
      await post("/sign-out");
    },

    // The demo's sign-in: pick a role.
    testAccounts: async () => z.array(TestAccountSchema).parse(await request("/test-accounts")),
    testSignIn: async (account: string) => MeSchema.parse(await post("/test-sign-in", { account })),

    // A work login: the browser goes to the organisation's sign-in, and comes back signed in.
    signInOptions: async () =>
      z.object({ workLogin: z.boolean() }).parse(await request("/sign-in-options")),
    /** Where to send the browser. A one-time link's token ties the person to their work login. */
    workSignIn: async (from: { token?: string; choose?: boolean } = {}) =>
      TripSchema.parse(await post("/sso/start", from)).url,
    /** The same, to prove who you are again. Nobody else's sign-in counts. */
    workSignInAgain: async () => TripSchema.parse(await post("/sso/again")).url,
    /** Who the server says is signed in now. */
    whoami,

    // Passkeys: the browser does the signing, and the server checks it.
    async passkeySignIn(): Promise<Me> {
      const { id, options } = ChallengeSchema.parse(await post("/passkey/start"));
      const response = await startAuthentication({
        optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
      });
      await post("/passkey/finish", { id, response });
      return whoami();
    },
    /** Who a one-time link is for, and whether they can add a passkey with it. */
    enrolment: async (token: string) =>
      z
        .object({ name: z.string(), email: z.string(), passkey: z.boolean() })
        .parse(await post("/enrol/check", { token })),
    async addPasskey(token: string, label = ""): Promise<Me> {
      const { id, options } = ChallengeSchema.parse(await post("/enrol/start", { token }));
      const response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
      await post("/enrol/finish", { token, id, response, label });
      return whoami();
    },

    /** Whether you get emails about designs. */
    setEmails: async (on: boolean) => {
      await call("/own/emails", { method: "PUT", json: { on } });
    },

    // Your own passkeys
    passkeys: async () => z.array(PasskeySchema).parse(await call("/passkeys")),
    passkeyLink: async () =>
      z
        .object({ token: z.string() })
        .parse(await call("/passkeys/link", { method: "POST", json: {} })).token,
    removePasskey: async (id: string) =>
      z.array(PasskeySchema).parse(await call(at("/passkeys", id), { method: "DELETE" })),
  };
}
export type SessionApi = ReturnType<typeof createSession>;
