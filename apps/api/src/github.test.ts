import { afterEach, describe, expect, it, vi } from "vitest";
import { publicGitHub } from "./github.ts";

const dropped = () =>
  new TypeError("fetch failed", {
    cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }),
  });
const commit = () => Response.json({ sha: "a".repeat(40) });
const read = () => publicGitHub().rules("example-org/rules", "main");
afterEach(() => vi.unstubAllGlobals());

describe("reading a public repo", () => {
  it("reads again when the connection drops", async () => {
    const get = vi.fn().mockRejectedValueOnce(dropped()).mockImplementation(commit);
    vi.stubGlobal("fetch", get);
    expect((await read()).commit).toBe("a".repeat(40));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("gives up after four, and never asks again about anything else", async () => {
    const down = vi.fn(() => Promise.reject(dropped()));
    vi.stubGlobal("fetch", down);
    await expect(read()).rejects.toThrow("fetch failed");
    expect(down).toHaveBeenCalledTimes(4);
    const redirected = vi.fn(() => Promise.reject(new TypeError("unexpected redirect")));
    vi.stubGlobal("fetch", redirected);
    await expect(read()).rejects.toThrow("unexpected redirect");
    expect(redirected).toHaveBeenCalledOnce();
  });
});
