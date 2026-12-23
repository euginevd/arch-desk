import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Role } from "../../../api/src/roles";
import type { SessionApi } from "../api";
import { at, someone } from "../test-utils/open";
import { PersonMenu } from "./PersonMenu";

it.each<[Role, string]>([
  ["project_team", "#/requester"],
  ["named_architect", "#/home"],
  ["administrator", "#/overview"],
  ["rules_owner", "#/standards"],
  ["risk_audit", "#/audit"],
])("sees the demo as %s, on their own first page", async (role, page) => {
  at("passkeys");
  const user = userEvent.setup();
  const onMe = vi.fn();
  const next = someone(role);
  const api = {
    testAccounts: () => Promise.resolve([{ key: "them", label: "Their job", name: next.name }]),
    testSignIn: () => Promise.resolve(next),
  } as unknown as SessionApi;
  const me = { ...someone("administrator"), name: "Casey Morgan", demo: true };
  render(<PersonMenu api={api} me={me} onMe={onMe} onSignedOut={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: /Casey Morgan/ }));
  await user.click(await screen.findByRole("button", { name: /Their job/ }));
  await waitFor(() => {
    expect(onMe).toHaveBeenCalledWith(next);
  });
  expect(window.location.hash).toBe(page);
});
