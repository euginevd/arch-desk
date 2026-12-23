import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Received } from "../api";
import { received } from "../test-utils/designs";
import { SubmitDesign } from "./SubmitDesign";

const CLAIMS = { id: "claims", name: "Claims" };
const MEMBERS = { id: "members", name: "Member services" };

function open(over: Partial<Parameters<typeof SubmitDesign>[0]> = {}, answer = received()) {
  const api = {
    submit: vi.fn((): Promise<Received> => Promise.resolve(answer)),
    newVersion: vi.fn((): Promise<Received> => Promise.resolve(answer)),
  };
  const onSent = vi.fn();
  const onClose = vi.fn();
  render(
    <SubmitDesign api={api} me={{ teams: [CLAIMS] }} onSent={onSent} onClose={onClose} {...over} />,
  );
  return { api, onSent, onClose, user: userEvent.setup() };
}
const file = new File(["# Reader"], "design.md");
const press = (name: string) => screen.getByRole("button", { name });

describe("sending in a design", () => {
  it("asks which team, for someone on two", async () => {
    const { api, user } = open({ me: { teams: [CLAIMS, MEMBERS] }, files: [file] });
    await user.type(screen.getByRole("textbox", { name: "Name" }), " Roster ");
    await user.selectOptions(screen.getByRole("combobox", { name: "Project team" }), "members");
    await user.click(screen.getByRole("checkbox", { name: /It's an AI system/ }));
    expect(screen.getByRole("list", { name: "Files to send" })).toHaveTextContent("design.md");
    await user.click(press("Send it in"));
    expect(api.submit).toHaveBeenCalledWith(
      { name: "Roster", team: "members", aiSystem: true },
      { files: [file] },
    );
  });

  it("adds files one after another, takes one out, and names the design from the first", async () => {
    const { api, user } = open();
    const input = screen.getByLabelText("Files");
    const list = () => screen.getByRole("list", { name: "Files to send" });
    const reader = new File(["# Reader"], "claim-photo_reader.md");
    await user.upload(input, reader);
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Claim photo reader");
    await user.upload(input, new File(["v1"], "parts.svg"));
    // The same name again is a newer copy of it, not one more.
    const newer = new File(["v2"], "parts.svg");
    await user.upload(input, newer);
    expect(within(list()).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.drop(screen.getByText("Drop files here, or browse"), {
      dataTransfer: { files: [file] },
    });
    await user.click(press("Take out design.md"));
    expect(list()).not.toHaveTextContent("design.md");
    await user.click(press("Send it in"));
    expect(api.submit).toHaveBeenCalledWith(
      { name: "Claim photo reader", team: "claims", aiSystem: false },
      { files: [reader, newer] },
    );
  });

  it("takes a repo, a branch and a folder", async () => {
    const { api, user } = open({ from: "repo" });
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.type(screen.getByRole("textbox", { name: "Repo" }), "not a repo");
    await user.click(press("Send it in"));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the repo as owner/name.");
    expect(api.submit).not.toHaveBeenCalled();
    await user.clear(screen.getByRole("textbox", { name: "Repo" }));
    await user.type(screen.getByRole("textbox", { name: "Repo" }), "acme/roster");
    await user.clear(screen.getByRole("textbox", { name: "Branch" }));
    await user.type(screen.getByRole("textbox", { name: /Folder/ }), "docs");
    await user.click(press("Send it in"));
    expect(api.submit).toHaveBeenCalledWith(expect.objectContaining({ name: "Roster" }), {
      repo: "acme/roster",
      branch: "main",
      path: "docs",
    });
  });

  it.each([
    ["no file", [], "Add at least one file."],
    ["too many", Array.from({ length: 21 }, () => file), "Send 20 files at most."],
    [
      "too big",
      [Object.defineProperty(new File([""], "a.md"), "size", { value: 10_000_001 })],
      "Send 10 MB at most.",
    ],
  ])("stops %s before it's sent", async (_, files, says) => {
    const { api, user } = open({ files });
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.click(press("Send it in"));
    expect(screen.getByRole("alert")).toHaveTextContent(says);
    expect(api.submit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "From a GitHub repo" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps what was typed when the server says no", async () => {
    const { api, user, onSent } = open({ files: [file] });
    api.submit.mockRejectedValueOnce(new ApiError(400, "We can't read design.md."));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.click(press("Send it in"));
    expect(await screen.findByRole("alert")).toHaveTextContent("We can't read design.md.");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Roster");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("says who can help someone on no team", async () => {
    const { user, onClose } = open({ me: { teams: [] } });
    expect(screen.getByText(/Ask an administrator to add you/)).toBeVisible();
    await user.click(press("Close"));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("what happens next", () => {
  it("says the four steps, and leads to the design in this portal", async () => {
    const { user, onClose } = open({ files: [file] });
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.click(press("Send it in"));
    const sent = await screen.findByRole("dialog", { name: "Your design is in" });
    const steps = within(sent).getAllByRole("listitem");
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveTextContent("It's in, as D-0009");
    expect(steps[2]).toHaveTextContent("A named architect decides");
    expect(within(sent).getByRole("link", { name: "Open the design" })).toHaveAttribute(
      "href",
      "#/requests/D-0009",
    );
    await user.click(press("Done"));
    expect(onClose).toHaveBeenCalled();
  });

  it("says why the review hasn't started", async () => {
    const waiting = "No rules are published yet.";
    const { user } = open({ files: [file] }, received({ waiting }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.click(press("Send it in"));
    expect(await screen.findByText(waiting)).toBeVisible();
  });

  it("lists what intake needs", async () => {
    const answer = received({ missing: ["diagram"], add: ["Diagram: the main parts."] });
    const { user, onSent } = open({ files: [file] }, answer);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Roster");
    await user.click(press("Send it in"));
    expect(
      await screen.findByRole("dialog", { name: "It's saved, with something to add" }),
    ).toBeVisible();
    expect(screen.getByRole("listitem")).toHaveTextContent("Diagram: the main parts.");
    expect(screen.getByRole("link", { name: "Open the design" })).toHaveFocus();
    expect(onSent).toHaveBeenCalledWith(answer);
  });
});
