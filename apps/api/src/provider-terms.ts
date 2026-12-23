import { MODELS, PROVIDERS } from "@arch-desk/engine";
import type { Db } from "./db.ts";

// A provider agreeing not to keep designs, or train on them, is a contract. Code can't check it. So
// an administrator reads what the provider keeps and says it suits, and until then nothing is sent.
// The demo's designs are made up, so it doesn't ask.

export interface ProviderView {
  id: string;
  name: string;
  checkedOn: string;
  facts: readonly string[];
  agree: string;
  sources: readonly { title: string; url: string }[];
  /** Whether designs wait for someone to confirm it. */
  needed: boolean;
  confirmed: { by: string; at: string } | null;
}

export const NOT_CONFIRMED =
  "Nothing is sent to the AI model yet. An administrator first has to confirm what its provider keeps, in Settings, AI model.";

export interface ProviderTerms {
  list(orgId: string): Promise<ProviderView[]>;
  /** Why nothing can be sent to a model yet, in words, or null. */
  stop(orgId: string): Promise<string | null>;
  /** False when there's no such provider, or its facts have changed since the person read them. */
  confirm(orgId: string, provider: string, checkedOn: string, byId: string): Promise<boolean>;
}

/** For the engine and the tests, which are past the point where it's asked. */
export const ASKS_NOTHING: Pick<ProviderTerms, "stop"> = { stop: () => Promise.resolve(null) };

export function providerTerms(db: Db, { needed }: { needed: boolean }): ProviderTerms {
  const inUse = PROVIDERS.filter(({ id }) => MODELS.some((model) => model.provider === id));

  async function list(orgId: string): Promise<ProviderView[]> {
    const { rows } = await db.query<{ provider: string; terms: string; by: string; at: Date }>(
      `SELECT c.provider, c.terms, p.name AS by, c.confirmed_at AS at
         FROM provider_confirmations c JOIN people p ON p.id = c.confirmed_by WHERE c.org_id = $1`,
      [orgId],
    );
    return inUse.map((provider) => {
      const row = rows.find(
        (each) => each.provider === provider.id && each.terms === provider.checkedOn,
      );
      return {
        ...provider,
        needed: needed && !row,
        confirmed: row ? { by: row.by, at: new Date(row.at).toISOString() } : null,
      };
    });
  }

  return {
    list,
    async stop(orgId) {
      if (!needed) return null;
      return (await list(orgId)).some((each) => each.needed) ? NOT_CONFIRMED : null;
    },
    confirm: (orgId, provider, checkedOn, byId) =>
      db.transaction(async (tx) => {
        if (!inUse.some((each) => each.id === provider && each.checkedOn === checkedOn)) {
          return false;
        }
        const { rows } = await tx.query(
          `INSERT INTO provider_confirmations (org_id, provider, terms, confirmed_by)
           VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING provider`,
          [orgId, provider, checkedOn, byId],
        );
        if (rows.length) {
          await tx.query(
            `INSERT INTO audit_log (actor_id, org_id, action, detail)
             VALUES ($1, $2, 'models.provider.confirm', $3::jsonb)`,
            [byId, orgId, JSON.stringify({ provider, checkedOn })],
          );
        }
        return true;
      }),
  };
}
