import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApi, isUnauthorised } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the API client", () => {
  it("calls its own side's prefix and checks the answer's shape", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ name: "X" }), { status: 200 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(createApi("desk").me()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledWith("/api/desk/me", expect.anything());
  });

  it("turns an error body into an ApiError, and falls back when there isn't one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("oops", { status: 500 }))),
    );
    const caught: unknown = await createApi("app")
      .me()
      .catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).message).toBe("Something went wrong.");
    expect(isUnauthorised(caught)).toBe(false);
    expect(isUnauthorised(new ApiError(401, "x"))).toBe(true);
  });
});
