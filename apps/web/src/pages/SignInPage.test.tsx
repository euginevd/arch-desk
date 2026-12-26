import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SessionApi, type TestAccount } from "../api";
import { at, go, someone } from "../test-utils/open";
import { SignInPage } from "./SignInPage";

const browser = vi.hoisted(() => ({ supportsPasskeys: true }));

vi.mock("@simplewebauthn/browser", async (load) => ({
  ...(await load<object>()),
  browserSupportsWebAuthn: () => browser.supportsPasskeys,
}));

const PEOPLE: TestAccount[] = [
  {
    key: "project-team",
    job: "Solution architect",
    specialties: [],
    name: "Sam",
    company: "Acme Bank",
  },
  {
    key: "named-architect",
    job: "Enterprise security architect",
    specialties: [],
    name: "Alex",
    company: "Acme Bank",
  },
  {
    key: "administrator",
    job: "Application admin",
    specialties: [],
    name: "Jordan",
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
    ["requester", "Requester portal", "From idea to decision.", "Sam", "Solution architect"],
    [
      "home",
      "Reviewer portal",
      "Reviewed by AI, signed by you.",
      "Alex",
      "Enterprise security architect",
    ],
    ["overview", "Admin portal", "Every AI agent, in view.", "Jordan", "Application admin"],
  ])("%s", async (page, portal, title, name, job) => {
    at(page);
    open();
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(screen.getByText(portal)).toBeVisible();
    expect(await screen.findByRole("button", { name: `Continue as ${name}${job}` })).toBeVisible();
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
  expect(await screen.findByText(/An admin adds you/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Continue as/ })).toBeNull();
});

it("puts the work login first where there is one", async () => {
  open({ signInOptions: () => Promise.resolve({ workLogin: true }) });
  const work = await screen.findByRole("button", { name: "Sign in with your work login" });
  const passkey = screen.getByRole("button", { name: "Sign in with a passkey" });
  expect(work.compareDocumentPosition(passkey)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

describe("when the browser offers no passkeys", () => {
  const notADemo = { testAccounts: () => Promise.reject(new ApiError(404, "Not found.")) };
  const passkeyButton = () => screen.queryByRole("button", { name: "Sign in with a passkey" });

  function openAt(secure: boolean, over: Partial<SessionApi> = {}) {
    browser.supportsPasskeys = false;
    vi.stubGlobal("isSecureContext", secure);
    open(over);
  }

  afterEach(() => {
    browser.supportsPasskeys = true;
    vi.unstubAllGlobals();
  });

  it("offers only the demo person at an insecure address", async () => {
    openAt(false);
    // Nothing flashes up before the server has said it's a demo.
    expect(passkeyButton()).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await screen.findByRole("button", { name: /Continue as Alex/ })).toBeEnabled();
    expect(passkeyButton()).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("or")).toBeNull();
  });

  it("asks for the https link at an insecure address that isn't a demo", async () => {
    openAt(false, notADemo);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Passkeys need a secure address (https). Ask whoever runs arch-desk for its https link.",
    );
    expect(passkeyButton()).toBeDisabled();
  });

  it("asks for a current browser at a secure address", async () => {
    openAt(true);
    expect(await screen.findByRole("button", { name: /Continue as Alex/ })).toBeEnabled();
    expect(screen.getByRole("alert")).toHaveTextContent("This browser can't use passkeys.");
    expect(passkeyButton()).toBeDisabled();
    expect(screen.getByText("or")).toBeVisible();
  });
});
