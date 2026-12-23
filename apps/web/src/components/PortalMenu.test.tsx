import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { PORTAL_IDS } from "../portals";
import { PortalMenu } from "./PortalMenu";

const show = () => {
  render(
    <>
      <PortalMenu portals={PORTAL_IDS} open="architect" />
      <button type="button">Elsewhere</button>
    </>,
  );
  return { user: userEvent.setup(), button: screen.getByRole("button", { name: /portal/ }) };
};

it("shows the portal that's open, and links to each one's first page", async () => {
  const { user, button } = show();
  expect(button).toHaveTextContent("Architect portal");
  expect(screen.queryByRole("list")).toBeNull();
  await user.click(button);
  const links = within(screen.getByRole("list", { name: "Portals" })).getAllByRole("link");
  expect(links.map((each) => each.getAttribute("href"))).toEqual([
    "#/requester",
    "#/home",
    "#/overview",
  ]);
  expect(links[1]).toHaveAttribute("aria-current", "true");
  await user.click(links[2] as HTMLElement);
  expect(screen.queryByRole("list")).toBeNull();
});

it("closes with Escape, giving the focus back, or when the focus goes elsewhere", async () => {
  const { user, button } = show();
  await user.click(button);
  await user.keyboard("{Tab}{Escape}");
  expect(screen.queryByRole("list")).toBeNull();
  expect(button).toHaveFocus();
  await user.click(button);
  await user.click(screen.getByRole("button", { name: "Elsewhere" }));
  expect(button).toHaveAttribute("aria-expanded", "false");
});
