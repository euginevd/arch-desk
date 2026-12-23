// Going back to an earlier release, and secrets that come from files.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrate } from "./db.ts";
import { readSecretFiles } from "./secret-files.ts";
import { pglite } from "./testing.ts";

describe("a database a newer version has changed", () => {
  it("stops this version, unless the change says this one can still run", async () => {
    const db = pglite();
    await migrate(db);
    expect(await migrate(db)).toEqual([]);
    const add = (version: string, goesBack: boolean) =>
      db.query("INSERT INTO schema_migrations (version, goes_back) VALUES ($1, $2)", [
        version,
        goesBack,
      ]);
    await add("998_only_adds.sql", true);
    expect(await migrate(db)).toEqual([]);
    await add("999_changes_things.sql", false);
    await expect(migrate(db)).rejects.toThrow(/\(999_changes_things\.sql\).*restore the backup/);
  });
});

describe("secrets from files", () => {
  const folder = mkdtempSync(join(tmpdir(), "secrets-"));
  const file = (name: string, text: string) => {
    writeFileSync(join(folder, name), text);
    return join(folder, name);
  };

  it("reads each one, and leaves a setting that has a value", () => {
    const env: Record<string, string | undefined> = {
      SESSION_KEY: "",
      SESSION_KEY_FILE: file("session", "from-a-file\n"),
      ENDPOINT_KEY: "given",
      ENDPOINT_KEY_FILE: file("endpoint", "ignored"),
      OTHER_FILE: "/not/read",
    };
    readSecretFiles(env);
    expect(env).toMatchObject({ SESSION_KEY: "from-a-file", ENDPOINT_KEY: "given" });
    expect(env.OTHER).toBeUndefined();
  });

  it("stops on an empty file, or one that isn't there", () => {
    expect(() => {
      readSecretFiles({ SESSION_KEY_FILE: file("empty", "") });
    }).toThrow("is empty");
    expect(() => {
      readSecretFiles({ SESSION_KEY_FILE: join(folder, "none") });
    }).toThrow("ENOENT");
  });
});
