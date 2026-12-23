import { expect, it, vi } from "vitest";
import { received } from "../test-utils/designs";
import type { Call } from "./client";
import { createDesigns } from "./designs";

const NEW = { name: "Roster", team: "claims", aiSystem: true };
function calls() {
  const call = vi.fn<Call>(() => Promise.resolve(received()));
  return { call, api: createDesigns(call) };
}

it("sends files as a form, with the design's details", async () => {
  const { call, api } = calls();
  await api.submit(NEW, { files: [new File(["a"], "a.md"), new File(["b"], "b.svg")] });
  const [path, init] = call.mock.lastCall ?? [];
  const form = init?.body as FormData;
  expect(path).toBe("/designs");
  expect([form.get("name"), form.get("team"), form.get("aiSystem")]).toEqual([
    "Roster",
    "claims",
    "true",
  ]);
  expect(form.getAll("files").map((file) => (file as File).name)).toEqual(["a.md", "b.svg"]);
});

it("sends a repo as JSON", async () => {
  const { call, api } = calls();
  await api.submit(NEW, { repo: "acme/roster", branch: "main" });
  expect(call).toHaveBeenLastCalledWith("/designs", {
    method: "POST",
    json: { ...NEW, repo: "acme/roster", branch: "main" },
  });
});
