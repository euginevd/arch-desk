import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApi, problem } from ".";

const answers: Response[] = [];
const answer = (status: number, body?: unknown) =>
  answers.push(new Response(body === undefined ? null : JSON.stringify(body), { status }));
const fetched = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(() => {
  const next = answers.shift();
  return next ? Promise.resolve(next) : Promise.reject(new TypeError("offline"));
});

beforeEach(() => {
  answers.length = 0;
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const failure = (work: Promise<unknown>) =>
  work.then(
    () => null,
    (error: unknown) => error as ApiError,
  );

describe("the API client", () => {
  it("calls the one address, and checks the answer's shape", async () => {
    answer(200, { name: "X" });
    await expect(createApi().session.me()).rejects.toThrow();
    expect(fetched).toHaveBeenCalledWith("/api/work/me", expect.anything());
  });

  it("turns an error into words, and falls back when there are none", async () => {
    answer(409, { error: "Someone has to run it.", reason: "last-administrator" });
    const refused = await failure(createApi().settings.removePerson("p/1"));
    expect(refused).toMatchObject({ status: 409, reason: "last-administrator" });
    expect(problem(refused)).toBe("Someone has to run it.");
    expect(fetched.mock.lastCall?.[0]).toBe("/api/work/settings/people/p%2F1");
    answers.push(new Response("oops", { status: 500 }));
    expect(problem(await failure(createApi().settings.features()))).toBe("Something went wrong.");
    expect(problem(await failure(createApi().settings.features()))).toMatch(/couldn't reach/);
    expect(problem(new Error("x"))).toBe("Something went wrong.");
  });

  it("only links to GitHub to install the app", async () => {
    answer(409, { error: "Install it.", installUrl: "https://evil.example/" });
    const refused = await failure(createApi().testing.removeRepo("s"));
    expect(refused?.installUrl).toBeUndefined();
  });

  it("sends a picture as it is, and everything else as JSON", async () => {
    const picture = new Blob(["x"]);
    answer(204);
    await createApi().settings.setLogo(picture);
    expect(fetched.mock.lastCall?.[1]).toMatchObject({ method: "PUT", body: picture });
    answer(200, { name: "A" });
    await createApi().settings.rename("A");
    expect(fetched.mock.lastCall?.[1]).toMatchObject({ body: '{"name":"A"}' });
  });

  it("says when the session has ended", async () => {
    const onSignedOut = vi.fn();
    answer(401, { error: "Sign in to continue." });
    await failure(createApi({ onSignedOut }).settings.features());
    expect(onSignedOut).toHaveBeenCalledOnce();
  });

  it("asks for a fresh sign-in, then runs the change once more", async () => {
    const stale = { error: "Sign in again.", reason: "sign-in-again" };
    const signInAgain = vi.fn(() => Promise.resolve(true));
    answer(403, stale);
    answer(204);
    await createApi({ signInAgain }).settings.removePerson("p-1");
    expect(fetched).toHaveBeenCalledTimes(2);

    // Given up, or someone else signed in: it doesn't run again.
    signInAgain.mockResolvedValueOnce(false);
    answer(403, stale);
    const refused = await failure(createApi({ signInAgain }).settings.removePerson("p-1"));
    expect(refused?.message).toBe("Sign in again.");
    expect(fetched).toHaveBeenCalledTimes(3);
  });
});
