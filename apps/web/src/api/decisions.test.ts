import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApi } from ".";
import { aCheckedReview, anException, aTrail } from "../test-utils/decisions";

let answer: unknown;
const fetched = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(new Response(JSON.stringify(answer), { status: 200 })),
);
const last = () => fetched.mock.lastCall;

beforeEach(() => {
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the decisions calls", () => {
  const { decisions } = createApi();

  it("asks for the register with only the filters that are set", async () => {
    answer = [];
    await decisions.list({ status: "signed", system: "", q: "a b" });
    expect(last()?.[0]).toBe("/api/work/decisions?status=signed&q=a+b");
    await decisions.list();
    expect(last()?.[0]).toBe("/api/work/decisions");
  });

  it("reads the trail and the exceptions, and refuses an answer of another shape", async () => {
    answer = aTrail();
    expect(await decisions.trail("DR/1")).toEqual(aTrail());
    expect(last()?.[0]).toBe("/api/work/decisions/DR%2F1/trail");
    answer = [anException()];
    expect(await decisions.exceptions()).toEqual([anException()]);
    answer = { counts: {} };
    await expect(decisions.filters()).rejects.toThrow();
  });

  it("asks for a fix with or without a note, and extends with a reason", async () => {
    answer = { id: "E-2", endsOn: "2027-02-03" };
    await decisions.askForFix("E-1", "");
    expect(last()?.[1]?.body).toBe("{}");
    await decisions.askForFix("E-1", "Soon.");
    expect(last()?.[1]?.body).toBe('{"note":"Soon."}');
    expect(await decisions.extend("E-1", "Later.")).toEqual(answer);
    expect(last()?.[0]).toBe("/api/work/exceptions/E-1/extend");
  });

  it("sends the file, and the answers with it when it's loaded", async () => {
    const file = new File(["{}"], "review.json");
    answer = aCheckedReview();
    await decisions.checkReview(file);
    expect(last()?.[0]).toBe("/api/work/saved-reviews/check");
    answer = { id: "D-1", version: 1, decision: "DR-1", joined: false };
    await decisions.loadReview(file, { stage: "design", team: "claims", aiSystem: false });
    const form = last()?.[1]?.body as FormData;
    expect([...form.keys()]).toEqual(["file", "stage", "team", "aiSystem"]);
    expect(form.get("aiSystem")).toBe("false");
  });
});
