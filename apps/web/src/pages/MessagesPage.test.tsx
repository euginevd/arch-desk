import { screen, within } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import type { Message } from "../api";
import { at, openApp, someone } from "../test-utils/open";

const message = (over: Partial<Message> = {}): Message => ({
  id: "finding 1",
  kind: "finding",
  from: { name: "Security architect", agent: "security-architect" },
  design: { id: "D-0001", name: "Claim photo reader" },
  version: null,
  finding: "F-01",
  title: "One login is shared",
  words: "Give each person their own.",
  at: new Date().toISOString(),
  ...over,
});
const signed = message({
  id: "decision 1",
  kind: "signed",
  from: { name: "Alex Reid", agent: null },
  version: 1,
  finding: null,
  title: "Signed the design",
  words: "Good to go.",
  at: "2026-01-05T01:00:00.000Z",
});
function open(list: () => Promise<Message[]>, me = someone("project_team")) {
  at("messages");
  return openApp(me, { messages: { list } });
}
beforeEach(() => {
  window.localStorage.clear();
});

it("shows who wrote what, by day, and opens the design where it's about", async () => {
  open(() => Promise.resolve([message(), signed]));
  const today = within(await screen.findByRole("region", { name: "Today" })).getByRole("link");
  expect(today).toHaveAttribute("href", "#/requests/D-0001/F-01");
  expect(today).toHaveTextContent(
    /Security architect · Claim photo reader.*One login is shared.*Give each person/,
  );
  const earlier = within(screen.getByRole("region", { name: "Earlier" })).getByRole("link");
  expect(earlier).toHaveAttribute("href", "#/requests/D-0001/1");
  expect(earlier).toHaveTextContent("Alex Reid");
});

it("counts what's new to this person since last time", async () => {
  const first = open(() => Promise.resolve([signed]));
  expect(await screen.findByText("1 new")).toBeVisible();
  first.unmount();
  const next = open(() => Promise.resolve([message(), signed]));
  expect(await screen.findByText("1 new")).toBeVisible();
  expect(screen.getByRole("link", { name: /^New\.\s*Security/ })).toBeVisible();
  next.unmount();
  const again = open(() => Promise.resolve([message(), signed]));
  await screen.findByRole("region", { name: "Today" });
  expect(screen.queryByText(/ new$/)).toBeNull();
  again.unmount();
  // Someone else on the same computer has seen none of them.
  open(() => Promise.resolve([signed]), someone("project_team", { email: "ana@demo.example" }));
  expect(await screen.findByText("1 new")).toBeVisible();
});

it("says so when there's nothing, and when it can't load", async () => {
  const none = open(() => Promise.resolve([]));
  expect(await screen.findByRole("heading", { name: "No messages yet" })).toBeVisible();
  none.unmount();
  open(() => Promise.reject(new Error("down")));
  expect(await screen.findByRole("alert")).toBeVisible();
});
