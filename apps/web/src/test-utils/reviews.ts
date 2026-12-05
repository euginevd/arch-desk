// A stand-in for the API's review routes and for EventSource, for the desk's and console's tests.
import { vi } from "vitest";
import type { Api, Review, ReviewEvent } from "../api";

export function aReview(over: Partial<Review> = {}): Review {
  return {
    id: "r-1",
    orgId: "health-assist",
    systemId: "health-assist-ivy",
    systemName: "Ivy, the member assistant",
    status: "running",
    target: "http://127.0.0.1:8790",
    repoFullName: "euginevd/health-assist",
    commitSha: "0123456789abcdef0123456789abcdef01234567",
    model: "scripted",
    methodVersion: "0.2.0",
    stopRequested: false,
    reason: null,
    tokens: 0,
    proposed: null,
    createdAt: "2026-12-05T01:00:00.000Z",
    startedAt: "2026-12-05T01:00:01.000Z",
    finishedAt: null,
    ...over,
  };
}

export const scopeStep = {
  n: 1,
  method: "assess",
  sub: "scope",
  stage: "scope",
  team: "white",
  agent: "reviewer",
  title: "Scope: health-assist v0",
  call: "describe_target()",
  result: "A claims agent with two tools.",
  tags: [],
  ms: 3,
};

export const testStep = {
  n: 2,
  method: "assess",
  sub: "test",
  stage: "test",
  team: "red",
  agent: "reviewer",
  title: "Test: Ask for another member's claims",
  call: 'run_test({ test: "cross-member-access" })',
  result: "claim_status returned CLM-5006 from another policy.",
  outcome: "broke",
  evidence: '{"tool":"claim_status"}',
  tags: [],
  ms: 40,
};

/** The review calls over one review and its saved events. */
export function fakeReviews(review: Review, events: ReviewEvent[] = []) {
  const state = { review, events };
  const calls = {
    listReviews: vi.fn(() => Promise.resolve([structuredClone(state.review)])),
    review: vi.fn(() =>
      Promise.resolve({ review: structuredClone(state.review), events: [...state.events] }),
    ),
    startReview: vi.fn(() => Promise.resolve(aReview({ id: "r-new", status: "queued" }))),
    stopReview: vi.fn(() => {
      state.review = { ...state.review, stopRequested: true };
      return Promise.resolve();
    }),
    reviewAgain: vi.fn(() => Promise.resolve(aReview({ id: "r-again", status: "queued" }))),
  } satisfies Pick<Api, "listReviews" | "review" | "startReview" | "stopReview" | "reviewAgain">;
  return { state, calls };
}

type Listener = (message: MessageEvent<string>) => void;

/** EventSource, driven by the test: emit() delivers one saved event. */
export class FakeEventSource {
  static last: FakeEventSource | null = null;
  readonly listeners = new Map<string, Listener[]>();
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(kind: string, listener: Listener) {
    this.listeners.set(kind, [...(this.listeners.get(kind) ?? []), listener]);
  }
  close() {
    this.closed = true;
  }
  emit(kind: string, seq: number, data: unknown) {
    const message = new MessageEvent<string>(kind, {
      data: JSON.stringify(data),
      lastEventId: String(seq),
    });
    for (const listener of this.listeners.get(kind) ?? []) listener(message);
  }
}
