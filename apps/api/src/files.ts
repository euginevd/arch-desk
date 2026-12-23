import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Uploaded files. Each is named by its own SHA-256 inside its organisation's folder, so the same
// file is stored once, a name someone typed never reaches the disk, and a changed file can't pass
// for the one submitted. A folder on disk for now; a cloud's file storage fits the same interface.
export interface FileStore {
  put(orgId: string, bytes: Uint8Array): Promise<{ sha256: string; bytes: number }>;
  get(orgId: string, sha256: string): Promise<Uint8Array>;
}

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const at = (dir: string, orgId: string) => {
  if (!/^[a-z0-9-]{2,60}$/.test(orgId)) throw new Error("Not an organisation's id");
  return join(dir, orgId);
};

export function folderStore(dir: string): FileStore {
  return {
    async put(orgId, bytes) {
      const folder = at(dir, orgId);
      const sha256 = digest(bytes);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      // Written beside it, then moved into place, so a crash never leaves half a file.
      const draft = join(folder, `.${randomUUID()}`);
      await writeFile(draft, bytes, { mode: 0o600 });
      await rename(draft, join(folder, sha256));
      return { sha256, bytes: bytes.byteLength };
    },
    async get(orgId, sha256) {
      if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("Not a file's fingerprint");
      const bytes = await readFile(join(at(dir, orgId), sha256));
      if (digest(bytes) !== sha256) throw new Error(`Stored file ${sha256} has changed`);
      return bytes;
    },
  };
}

/** For tests. */
export function memoryStore(): FileStore {
  const files = new Map<string, Uint8Array>();
  return {
    put(orgId, bytes) {
      const sha256 = digest(bytes);
      files.set(`${orgId}/${sha256}`, bytes);
      return Promise.resolve({ sha256, bytes: bytes.byteLength });
    },
    get(orgId, sha256) {
      const bytes = files.get(`${orgId}/${sha256}`);
      return bytes ? Promise.resolve(bytes) : Promise.reject(new Error("No such file"));
    },
  };
}
