import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import type { Db } from "./db.ts";

// Seals the words of designs and records before they reach the database or the disk: AES-256-GCM
// under a key made from DATA_KEY. A copy of the database, a backup or the files is no use without
// that key. A query marks what to seal with secret() or secretJson(), and db.ts seals it on the way
// in and opens it on the way out. So a query can't search inside a sealed value.
//
// Losing the key loses the words for good. Nobody can open them again, so keep a copy of the key
// somewhere safe, apart from the backups.

/** A value to seal on its way into the database. */
export class Secret {
  readonly value: unknown;
  /** True for a jsonb column, false for text. */
  readonly json: boolean;
  constructor(value: unknown, json: boolean) {
    this.value = value;
    this.json = json;
  }
}

/** Words for a text column. */
export const secret = (text: string | null | undefined): Secret | null =>
  text === null || text === undefined ? null : new Secret(text, false);

/**
 * A value for a jsonb column. Each member of an object or a list is sealed on its own, so the
 * column still holds an object or a list. `plain` names the members to leave readable, in the
 * object or in each object of a list.
 */
export const secretJson = (value: unknown, plain: readonly string[] = []): Secret | null =>
  value === undefined ? null : new Secret(new Json(value, plain), true);

class Json {
  readonly value: unknown;
  readonly plain: readonly string[];
  constructor(value: unknown, plain: readonly string[]) {
    this.value = value;
    this.plain = plain;
  }
}

export interface Vault {
  /** The newest key's short name. It says nothing about the key. */
  id: string;
  /** Every key this can open. */
  ids: readonly string[];
  seal(text: string, kind?: "t" | "j"): string;
  /** Opens a sealed value. Anything else comes back as it was. */
  open(text: string): unknown;
  sealBytes(bytes: Uint8Array): Uint8Array;
  openBytes(bytes: Uint8Array): Uint8Array;
}

const PREFIX = "sealed.v1.";
const FILE = Buffer.from("arch-desk sealed file 1\n");
const IV = 12;
const TAG = 16;

interface Key {
  id: string;
  key: Buffer;
}

const keyFrom = (secret: string): Key => ({
  id: createHash("sha256").update(`arch-desk/data-key-id/v1:${secret}`).digest("hex").slice(0, 12),
  key: Buffer.from(hkdfSync("sha256", secret, "", "arch-desk/data/v1", 32)),
});

/** A sealed value couldn't be opened. It never says what was in it. */
export class CantOpen extends Error {
  constructor() {
    super("Something stored was sealed with another key, or has been changed.");
  }
}

function lock({ key }: Key, bytes: Uint8Array, bound: string): Buffer {
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG });
  cipher.setAAD(Buffer.from(bound));
  const sealed = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]);
}

function unlock({ key }: Key, bytes: Uint8Array, bound: string): Buffer {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV), {
      authTagLength: TAG,
    });
    decipher.setAAD(Buffer.from(bound));
    decipher.setAuthTag(bytes.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]);
  } catch {
    throw new CantOpen();
  }
}

/** The vault for one key, and older keys that only open what they sealed. */
export function vault(secret: string, older: readonly string[] = []): Vault {
  const newest = keyFrom(secret);
  const keys = new Map([newest, ...older.map(keyFrom)].map((key) => [key.id, key]));
  return {
    id: newest.id,
    ids: [...keys.keys()],
    seal: (text, kind = "t") =>
      `${PREFIX}${kind}.${newest.id}.${lock(newest, Buffer.from(text), `value:${kind}`).toString("base64")}`,
    open(text) {
      if (!text.startsWith(PREFIX)) return text;
      const [kind, id, body] = text.slice(PREFIX.length).split(".");
      const key = keys.get(id ?? "");
      // Not one of ours: someone's own words can start the same way.
      if (!key || !body || (kind !== "t" && kind !== "j")) return text;
      const words = unlock(key, Buffer.from(body, "base64"), `value:${kind}`).toString("utf8");
      return kind === "j" ? (JSON.parse(words) as unknown) : words;
    },
    sealBytes: (bytes) =>
      Buffer.concat([FILE, Buffer.from(newest.id), lock(newest, bytes, "file")]),
    openBytes(bytes) {
      const start = FILE.length + newest.id.length;
      if (!FILE.equals(bytes.subarray(0, FILE.length))) return bytes;
      const key = keys.get(Buffer.from(bytes.subarray(FILE.length, start)).toString());
      if (!key) throw new CantOpen();
      return unlock(key, bytes.subarray(start), "file");
    },
  };
}

/** The vault from the settings, or null without a key: then nothing is sealed. */
export const vaultFrom = (config: {
  DATA_KEY?: string | undefined;
  DATA_KEY_OLD?: readonly string[];
}): Vault | null => (config.DATA_KEY ? vault(config.DATA_KEY, config.DATA_KEY_OLD) : null);

/** Seals the marked parameters of a query. Without a vault they go in as they are. */
export function sealParams(keys: Vault | null, params: readonly unknown[]): unknown[] {
  const one = (value: unknown) => {
    const text = JSON.stringify(value) as string | undefined;
    if (text === undefined || value === null) return value;
    return keys ? keys.seal(text, "j") : value;
  };
  const members = (value: unknown, plain: readonly string[]) =>
    value === null || typeof value !== "object" || Array.isArray(value)
      ? one(value)
      : Object.fromEntries(
          Object.entries(value).map(([key, member]) => [
            key,
            plain.includes(key) ? (member as unknown) : one(member),
          ]),
        );
  const each = ({ value, plain }: Json) =>
    Array.isArray(value)
      ? value.map((item) => (plain.length ? members(item, plain) : one(item)))
      : members(value, plain);
  return params.map((param) => {
    if (!(param instanceof Secret)) return param;
    if (param.value instanceof Json) return JSON.stringify(each(param.value));
    const text = String(param.value);
    return keys ? keys.seal(text) : text;
  });
}

/** Opens every sealed value in the rows a query gave back. */
export function openRows<T>(keys: Vault | null, rows: T[]): T[] {
  return keys ? rows.map((row) => deep(keys, row) as T) : rows;
}

function deep(keys: Vault, value: unknown): unknown {
  if (typeof value === "string") return keys.open(value);
  if (Array.isArray(value)) return value.map((each) => deep(keys, each));
  // Dates and bytes pass through. What was sealed is opened once, never what's inside it.
  if (value === null || typeof value !== "object" || !isPlain(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, deep(keys, each)]));
}
const isPlain = (value: object) => {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * Stops the server or the engine when the data was sealed with a key it doesn't have, before anyone
 * sees sealed words on a page or adds more under a second key. Otherwise it notes the key in use.
 */
export async function checkDataKey(db: Db, keys: Vault | null): Promise<void> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM data_keys ORDER BY added_at");
  if (rows.some(({ id }) => !keys?.ids.includes(id))) {
    throw new Error(
      "The designs here were sealed with a DATA_KEY that isn't set. Set DATA_KEY to that key, or add it to DATA_KEY_OLD if you changed keys. Without it nobody can open them again.",
    );
  }
  if (keys)
    await db.query("INSERT INTO data_keys (id) VALUES ($1) ON CONFLICT DO NOTHING", [keys.id]);
}
