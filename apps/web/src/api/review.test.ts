import { afterEach, describe, expect, it, vi } from "vitest";
import { design } from "../test-utils/design";
import { createApi } from ".";

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers });
const fetched = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetched);
afterEach(() => {
  fetched.mockReset();
});
const sent = () => {
  const [path, init] = fetched.mock.lastCall ?? [];
  return { path, method: init?.method, headers: init?.headers, body: init?.body };
};

describe("the review page's calls", () => {
  it("polls with the ETag it was given, and answers null while nothing has changed", async () => {
    const { review } = createApi();
    fetched.mockResolvedValueOnce(answer(design(), 200, { ETag: '"one"' }));
    expect(await review.open("D-1")).toMatchObject({ tag: '"one"', page: { id: "D-1" } });
    expect(sent().headers).not.toHaveProperty("If-None-Match");
    fetched.mockResolvedValueOnce(answer(null, 304));
    expect(await review.open("D-1", 2, '"one"')).toBeNull();
    expect(sent()).toMatchObject({
      path: "/api/work/designs/D-1?version=2",
      headers: { "If-None-Match": '"one"' },
    });
  });

  it("sends each change to its own route", async () => {
    const { review } = createApi();
    const cases: [() => Promise<unknown>, unknown, string, string, object][] = [
      [() => review.carryOn("D-1"), { status: "queued" }, "POST", "designs/D-1/carry-on", {}],
      [
        () => review.claimFixed("r", "F-01", "Done."),
        null,
        "PUT",
        "reviews/r/findings/F-01/fixed",
        { fixed: true, note: "Done." },
      ],
      [
        () => review.claimFixed("r", "F-01", null),
        null,
        "PUT",
        "reviews/r/findings/F-01/fixed",
        { fixed: false },
      ],
      [
        () => review.mark("r", "F-01", { right: true }),
        null,
        "PUT",
        "reviews/r/findings/F-01/mark",
        { right: true },
      ],
      [
        () => review.accept("DR-1", "F-01", { reason: "Soon.", endsOn: "2099-01-01" }),
        { exception: "EX-1" },
        "POST",
        "decisions/DR-1/findings/F-01/accept",
        { reason: "Soon.", endsOn: "2099-01-01" },
      ],
      [
        () => review.decide("DR-1", { result: "send-back", reasons: "No.", revision: 1 }),
        {},
        "POST",
        "decisions/DR-1/decide",
        { result: "send-back", reasons: "No.", revision: 1 },
      ],
    ];
    for (const [call, body, method, path, json] of cases) {
      fetched.mockResolvedValueOnce(answer(body, body === null ? 204 : 200));
      await call();
      expect(sent()).toMatchObject({ method, path: `/api/work/${path}` });
      expect(JSON.parse(sent().body as string)).toEqual(json);
    }
    const draft = { revision: 1, summary: "Ready.", openPoints: [], tradeOffs: [] };
    fetched.mockResolvedValueOnce(answer({ revision: 2, record: {} }));
    expect(await review.editDraft("DR-1", draft)).toBe(2);
  });

  it("sends a new version as files, or as a repo", async () => {
    const { review } = createApi();
    const received = { id: "D-1", version: 2, missing: [] };
    fetched.mockResolvedValueOnce(answer(received, 201));
    const files = [new File(["# One"], "one.md"), new File(["# Two"], "two.md")];
    expect(await review.newVersion("D-1", { stage: "design", files })).toMatchObject({
      version: 2,
    });
    const form = sent().body as FormData;
    expect(form.get("stage")).toBe("design");
    expect(form.getAll("files")).toHaveLength(2);
    fetched.mockResolvedValueOnce(answer(received, 201));
    await review.newVersion("D-1", { stage: "build", repo: "acme/claims" });
    expect(JSON.parse(sent().body as string)).toEqual({ stage: "build", repo: "acme/claims" });
  });

  it("reads an agent's answers, asks another and records a miss", async () => {
    const { review } = createApi();
    const question = {
      ...{ id: "q", about: "why", question: null, agent: "security-architect" },
      ...{
        status: "waiting",
        answer: null,
        problem: null,
        askedBy: "Tom",
        askedAt: "now",
        endedAt: null,
      },
    };
    fetched.mockResolvedValueOnce(
      answer({ questions: [question], left: 9, asking: { open: true, says: null } }),
    );
    expect((await review.questions("r", "F-01")).left).toBe(9);
    fetched.mockResolvedValueOnce(answer(question, 202));
    expect((await review.ask("r", "F-01", { about: "why" })).status).toBe("waiting");
    fetched.mockResolvedValueOnce(answer({}, 201));
    await review.recordMiss("r", {
      ...{ rule: null, level: "low", agent: "security-architect", title: "A", where: "B" },
      ...{ quote: "C", why: "D", fix: null },
    });
    expect(sent().path).toBe("/api/work/reviews/r/misses");
  });
});
