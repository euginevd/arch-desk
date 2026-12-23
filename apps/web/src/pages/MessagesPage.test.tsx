import { screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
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
  unread: true,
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
/** An inbox as the server keeps it: what's read stays read. */
function open(start: Message[] | null) {
  let kept = start ?? [];
  const list = vi.fn(() =>
    start ? Promise.resolve(kept) : Promise.reject<Message[]>(new Error("down")),
  );
  const read = vi.fn((ids: readonly string[]) => {
    kept = kept.map((each) => (ids.includes(each.id) ? { ...each, unread: false } : each));
    return Promise.resolve();
  });
  const unread = () => Promise.resolve(kept.filter((each) => each.unread).length);
  at("messages");
  const app = openApp(someone("project_team"), { messages: { list, read, unread } });
  return { ...app, read };
}
const onMenu = () =>
  within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: /^Messages/ });

it("shows who wrote what, by day, and opens the design where it's about", async () => {
  open([message(), signed]);
  const today = within(await screen.findByRole("region", { name: "Today" })).getByRole("link");
  expect(today).toHaveAttribute("href", "#/requests/D-0001/F-01");
  expect(today).toHaveTextContent(
    /Security architect · Claim photo reader.*One login is shared.*Give each person/,
  );
  const earlier = within(screen.getByRole("region", { name: "Earlier" })).getByRole("link");
  expect(earlier).toHaveAttribute("href", "#/requests/D-0001/1");
  expect(earlier).toHaveTextContent("Alex Reid");
});

it("marks what's new, and reads it, so the count on the menu goes", async () => {
  const app = open([message(), { ...signed, unread: false }]);
  expect(await screen.findByText("1 new")).toBeVisible();
  expect(app.read).toHaveBeenCalledExactlyOnceWith(["finding 1"]);
  // It stays marked while the page is open, though the menu's count has gone.
  expect(screen.getByRole("link", { name: /^New\.\s*Security/ })).toBeVisible();
  await waitFor(() => {
    expect(onMenu()).toHaveAccessibleName("Messages");
  });
});

it("says how many are unread on every page of the portal", async () => {
  at("standards");
  openApp(someone("project_team"), { messages: { unread: () => Promise.resolve(3) } });
  expect(await screen.findByRole("link", { name: "Messages, 3 unread" })).toBeVisible();
  expect(onMenu()).toHaveTextContent("3");
});

it("opens what an architect wrote where it was written", async () => {
  open([message({ id: "message m-1", kind: "message", from: { name: "Alex Reid", agent: null } })]);
  const row = await screen.findByRole("link", { name: /Alex Reid/ });
  expect(row).toHaveAttribute("href", "#/requests/D-0001/messages/m-1");
});

it("says so when there's nothing, and when it can't load", async () => {
  const none = open([]);
  expect(await screen.findByRole("heading", { name: "No messages yet" })).toBeVisible();
  none.unmount();
  open(null);
  expect(await screen.findByRole("alert")).toBeVisible();
});
