import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SessionApi, type TestAccount } from "../api";
import { at, go, someone } from "../test-utils/open";
import { SignInPage } from "./SignInPage";

vi.mock("@simplewebauthn/browser", async (load) => ({
  ...(await load<object>()),
  browserSupportsWebAuthn: () => true,
}));

const PEOPLE: TestAccount[] = [
  { key: "project-team", label: "Solution architect", name: "Sam Rivera", company: "Acme Bank" },
  { key: "named-architect", label: "Lead architect", name: "Alex Reid", company: "Acme Bank" },
  {
    key: "administrator",
    label: "Platform administrator",
    name: "Jordan Lee",
    company: "Acme Bank",
  },
];

function open(over: Partial<SessionApi> = {}, props: { problem?: string } = {}) {
  const api = {
    testAccounts: () => Promise.resolve(PEOPLE),
    signInOptions: () => Promise.resolve({ workLogin: false }),
    ...over,
  } as unknown as SessionApi;
  const onSignedIn = vi.fn();
  render(
    <SignInPage
      api={api}
      checking={false}
      problem={props.problem ?? null}
      token={null}
      onSignedIn={onSignedIn}
    />,
  );
  return { user: userEvent.setup(), onSignedIn };
}

beforeEach(() => {
  at("home");
});

describe("each portal's own door", () => {
  it.each([
    ["requester", "Requester portal", "From design to decision.", "Sam", "Solution architect"],
    ["home", "Architect portal", "Reviewed by AI, signed by you.", "Alex", "Lead architect"],
    ["overview", "Admin portal", "Every AI agent, in view.", "Jordan", "Platform administrator"],
  ])("%s", async (page, portal, title, name, job) => {
    at(page);
    open();
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(screen.getByText(portal)).toBeVisible();
    expect(
      await screen.findByRole("button", { name: `Continue as ${name}${job} · Acme Bank` }),
    ).toBeVisible();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("changes with the address", async () => {
    open();
    await screen.findByRole("button", { name: /Continue as Alex/ });
    go("overview");
    expect(screen.getByRole("button", { name: /Continue as Jordan/ })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Every AI agent");
  });
});

it("signs the demo's person in, or says why it can't", async () => {
  const sam = someone("project_team");
  const testSignIn = vi
    .fn()
    .mockRejectedValueOnce(new ApiError(404, "That account doesn't exist."))
    .mockResolvedValue(sam);
  at("requester");
  const { user, onSignedIn } = open({ testSignIn });
  const button = await screen.findByRole("button", { name: /Continue as Sam/ });
  await user.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("That account doesn't exist.");
  expect(onSignedIn).not.toHaveBeenCalled();
  await user.click(button);
  expect(testSignIn).toHaveBeenLastCalledWith("project-team");
  expect(onSignedIn).toHaveBeenCalledWith(sam);
});

it("offers no demo person when it isn't a demo, and says how to get in", async () => {
  open({ testAccounts: () => Promise.reject(new ApiError(404, "Not found.")) });
  expect(await screen.findByText(/An administrator adds you/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Continue as/ })).toBeNull();
});

it("puts the work login first where there is one", async () => {
  open({ signInOptions: () => Promise.resolve({ workLogin: true }) });
  const work = await screen.findByRole("button", { name: "Sign in with your work login" });
  const passkey = screen.getByRole("button", { name: "Sign in with a passkey" });
  expect(work.compareDocumentPosition(passkey)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});
