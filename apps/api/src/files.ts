import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Vault } from "./vault.ts";

// Uploaded files. Each is named by its own SHA-256 inside its organisation's folder, so the same
// file is stored once, a name someone typed never reaches the disk, and a changed file can't pass
// for the one submitted. With a data key each is sealed (vault.ts), and its name is still the
// fingerprint of the file as it was sent. A folder on disk for now; a cloud's file storage fits the same interface.
export interface FileStore {
  put(orgId: string, bytes: Uint8Array): Promise<{ sha256: string; bytes: number }>;
  get(orgId: string, sha256: string): Promise<Uint8Array>;
  /** The organisation's files that were last written before this time. */
  olderThan(orgId: string, when: Date): Promise<string[]>;
  /** Removes one, unless it's been written again since. It's no trouble if it's gone already. */
  remove(orgId: string, sha256: string, when: Date): Promise<void>;
}

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const at = (dir: string, orgId: string) => {
  if (!/^[a-z0-9-]{2,60}$/.test(orgId)) throw new Error("Not an organisation's id");
  return join(dir, orgId);
};

const FINGERPRINT = /^[0-9a-f]{64}$/;

export function folderStore(dir: string, vault: Vault | null = null): FileStore {
  return {
    async put(orgId, bytes) {
      const folder = at(dir, orgId);
      const sha256 = digest(bytes);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      // Written beside it, then moved into place, so a crash never leaves half a file.
      const draft = join(folder, `.${randomUUID()}`);
      await writeFile(draft, vault ? vault.sealBytes(bytes) : bytes, { mode: 0o600 });
      await rename(draft, join(folder, sha256));
      return { sha256, bytes: bytes.byteLength };
    },
    async get(orgId, sha256) {
      if (!FINGERPRINT.test(sha256)) throw new Error("Not a file's fingerprint");
      const stored = await readFile(join(at(dir, orgId), sha256));
      // One kept before there was a key is still as it was sent.
      if (digest(stored) === sha256) return stored;
      const bytes = vault ? vault.openBytes(stored) : stored;
      if (digest(bytes) !== sha256) throw new Error(`Stored file ${sha256} has changed`);
      return bytes;
    },
    async olderThan(orgId, when) {
      const folder = at(dir, orgId);
      const names = await readdir(folder).catch(() => [] as string[]);
      const old: string[] = [];
      for (const name of names) {
        if (!FINGERPRINT.test(name)) continue;
        const found = await stat(join(folder, name)).catch(() => null);
        if (found && found.mtime < when) old.push(name);
      }
      return old;
    },
    async remove(orgId, sha256, when) {
      if (!FINGERPRINT.test(sha256)) throw new Error("Not a file's fingerprint");
      const path = join(at(dir, orgId), sha256);
      const found = await stat(path).catch(() => null);
      if (found && found.mtime < when) await rm(path, { force: true });
    },
  };
}

/** For tests. */
export function memoryStore(): FileStore {
  const files = new Map<string, Uint8Array>();
  const written = new Map<string, Date>();
  return {
    put(orgId, bytes) {
      const sha256 = digest(bytes);
      files.set(`${orgId}/${sha256}`, bytes);
      written.set(`${orgId}/${sha256}`, new Date());
      return Promise.resolve({ sha256, bytes: bytes.byteLength });
    },
    get(orgId, sha256) {
      const bytes = files.get(`${orgId}/${sha256}`);
      return bytes ? Promise.resolve(bytes) : Promise.reject(new Error("No such file"));
    },
    olderThan: (orgId, when) =>
      Promise.resolve(
        [...written].flatMap(([key, at]) =>
          key.startsWith(`${orgId}/`) && at < when ? [key.slice(orgId.length + 1)] : [],
        ),
      ),
    remove(orgId, sha256, when) {
      const key = `${orgId}/${sha256}`;
      if ((written.get(key) ?? when) < when) {
        files.delete(key);
        written.delete(key);
      }
      return Promise.resolve();
    },
  };
}
