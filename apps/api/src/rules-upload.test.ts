// Standards from someone's computer: files, folders and zips, sorted into the folders a repo has.
import { deflateRawSync } from "node:zlib";
import { loadRulesFrom } from "@arch-desk/engine";
import { describe, expect, it } from "vitest";
import { type Sent, standardsIn, uploadedRules, UploadRefused } from "./rules-upload.ts";

const rule = (id: string, type = "standard") => `---
id: ${id}
name: Rule ${id}
owner: Head of buildings
type: ${type}
strength: must
---

Every door is locked.

Why: an open door lets anyone in.
Passes: each door has a lock.
Fails: the back door has no lock.
`;
const file = (path: string, text = rule("STD-001")): Sent => ({ path, bytes: Buffer.from(text) });

/** A small zip. `says` is the size it claims, when that isn't the truth. */
function zip(files: Record<string, string>, says?: number): Uint8Array {
  const [bodies, list]: [Buffer[], Buffer[]] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [label, body] = [Buffer.from(name), deflateRawSync(Buffer.from(text))];
    const size = says ?? Buffer.byteLength(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(size, 24);
    entry.writeUInt16LE(label.length, 28);
    entry.writeUInt32LE(at, 42);
    bodies.push(local, label, body);
    list.push(entry, label);
    at += 30 + label.length + body.length;
  }
  const names = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(names.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, names, end]);
}
const paths = (...sent: Sent[]) => [...standardsIn(sent).keys()].sort();

describe("uploaded standards", () => {
  it("takes loose files, several folders and a zip together", async () => {
    const sent = [
      file("std-1.md"),
      file("pat-1.md", rule("PAT-001", "pattern")),
      file("one/std-2.md", rule("STD-002")),
      file("two/principles/pri-1.md", rule("PRI-001", "principle")),
      file("two/README.md", "About these"),
      {
        path: "rules.zip",
        bytes: zip({
          "rules-main/standards/std-3.md": rule("STD-003"),
          "rules-main/docs/standards/old.md": "Not one of them",
          "rules-main/README.md": "About these",
          "__MACOSX/rules-main/standards/._std-3.md": "junk",
        }),
      },
    ];
    expect(paths(...sent)).toEqual([
      "patterns/pat-1.md",
      "principles/pri-1.md",
      "standards/std-1.md",
      "standards/std-2.md",
      "standards/std-3.md",
    ]);
    const { rules, problems } = await loadRulesFrom(uploadedRules(sent).reader);
    expect(problems).toEqual([]);
    expect(rules).toHaveLength(5);
  });

  it("keeps both of two files with one name, and says they clash", async () => {
    const sent = [file("a/std-1.md"), file("b/std-1.md")];
    expect(paths(...sent)).toEqual(["standards/std-1-2.md", "standards/std-1.md"]);
    const { problems } = await loadRulesFrom(uploadedRules(sent).reader);
    expect(problems.join()).toMatch(/already used/);
  });

  it("gives the same files the same fingerprint, in any order", () => {
    const [a, b] = [file("std-1.md"), file("std-2.md", rule("STD-002"))];
    expect(uploadedRules([a, b]).commit).toBe(uploadedRules([b, a]).commit);
    expect(uploadedRules([a]).commit).toMatch(/^[0-9a-f]{40}$/);
    expect(uploadedRules([a]).commit).not.toBe(uploadedRules([a, b]).commit);
  });

  it("opens no file that's too big, whatever a zip says", async () => {
    const huge = "x".repeat(200_000);
    const { problems } = await loadRulesFrom(uploadedRules([file("std-1.md", huge)]).reader);
    expect(problems.join()).toMatch(/too big/);
    const lies = { path: "a.zip", bytes: zip({ "standards/std-1.md": huge }, 10) };
    expect(() => standardsIn([lies])).toThrow(UploadRefused);
  });

  it("never lets a path climb out, and refuses what has no standards", () => {
    const climbs = { path: "a.zip", bytes: zip({ "../../standards/std-1.md": rule("STD-001") }) };
    expect(paths(climbs)).toEqual(["standards/std-1.md"]);
    expect(() => standardsIn([file("photo.png", "x")])).toThrow(/no standards/);
    expect(() => standardsIn([file("broken.zip", "not a zip")])).toThrow(/isn't a zip/);
  });
});
