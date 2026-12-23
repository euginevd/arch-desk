import { statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Docker's health check, with no port open. The engine touches a file each time it has checked in
// with the database, and this says whether that was lately. Run it as: node src/health.ts

const FILE = join(tmpdir(), "arch-desk-worker-alive");
const FRESH_MS = 30_000;

export function markAlive(file = FILE): void {
  writeFileSync(file, "");
}

export function isAlive(file = FILE, now = Date.now()): boolean {
  const seen = statSync(file, { throwIfNoEntry: false });
  return seen !== undefined && now - seen.mtimeMs < FRESH_MS;
}

if (import.meta.main) process.exit(isAlive() ? 0 : 1);
