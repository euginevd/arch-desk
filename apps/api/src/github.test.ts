import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { githubApp } from "./github.ts";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const app = githubApp({
  appId: "1",
  slug: "an-app",
  privateKey: privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
});
const dropped = () =>
  new TypeError("fetch failed", {
    cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }),
  });
const read = () => app.rules("example-org/rules", "main", 88);
/** GitHub gives a token, and then `commit` answers for the branch. */
function gitHub(commit: () => Promise<Response>) {
  const branch = vi.fn(commit);
  vi.stubGlobal("fetch", (url: string) =>
    url.endsWith("/access_tokens") ? Promise.resolve(Response.json({ token: "ghs_x" })) : branch(),
  );
  return branch;
}
afterEach(() => vi.unstubAllGlobals());

describe("reading a repo", () => {
  it("reads again when the connection drops", async () => {
    const branch = gitHub(() => Promise.resolve(Response.json({ sha: "a".repeat(40) })));
    branch.mockRejectedValueOnce(dropped());
    expect((await read()).commit).toBe("a".repeat(40));
    expect(branch).toHaveBeenCalledTimes(2);
  });

  it("gives up after four, and never asks again about anything else", async () => {
    const down = gitHub(() => Promise.reject(dropped()));
    await expect(read()).rejects.toThrow("fetch failed");
    expect(down).toHaveBeenCalledTimes(4);
    const redirected = gitHub(() => Promise.reject(new TypeError("unexpected redirect")));
    await expect(read()).rejects.toThrow("unexpected redirect");
    expect(redirected).toHaveBeenCalledOnce();
  });
});
