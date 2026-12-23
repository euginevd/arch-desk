import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type DecisionsApi, type Me } from "../api";
import { aCheckedReview, fakeDecisions } from "../test-utils/decisions";
import { someone } from "../test-utils/open";
import { LoadReview } from "./LoadReview";

const FILE = new File(["{}"], "review.json", { type: "application/json" });

/** Opens the panel, as either page does, and chooses the file. */
async function choose(me: Me, over: Partial<DecisionsApi> = {}) {
  const user = userEvent.setup();
  const decisions = fakeDecisions(over);
  const onClose = vi.fn();
  const onLoaded = vi.fn();
  render(<LoadReview api={decisions} me={me} onClose={onClose} onLoaded={onLoaded} />);
  const panel = within(await screen.findByRole("dialog", { name: "Import a completed review" }));
  await user.upload(panel.getByLabelText(/Saved review/), FILE);
  return { user, decisions, panel, onClose, onLoaded };
}

describe("loading a review made in a coding agent", () => {
  it("shows what's in it, asks what the file doesn't say, then loads it", async () => {
    const { user, decisions, panel, onClose, onLoaded } = await choose(someone("named_architect"));
    expect(await panel.findByRole("heading", { name: "Case summaries" })).toBeInTheDocument();
    expect(panel.getByText("Told by the coding agent, not checked")).toBeInTheDocument();
    expect(panel.getByText("Names go overseas")).toBeInTheDocument();
    expect(panel.getByText(/the published one/)).toBeInTheDocument();
    const load = panel.getByRole("button", { name: "Import this review" });
    await user.click(load);
    expect(decisions.loadReview).not.toHaveBeenCalled();
    await user.selectOptions(panel.getByLabelText("Project team"), "Claims");
    await user.selectOptions(panel.getByLabelText(/AI system/), "Yes");
    await user.selectOptions(panel.getByLabelText(/up to/), "Being built");
    await user.click(load);
    expect(await panel.findByText(/new design, D-0009/)).toHaveTextContent("DR-0009");
    expect(panel.getByText(/another named architect has to sign it/)).toBeInTheDocument();
    expect(decisions.loadReview).toHaveBeenCalledWith(FILE, {
      stage: "build",
      separate: true,
      name: "Case summaries",
      team: "claims",
      aiSystem: true,
    });
    expect(onLoaded).toHaveBeenCalledWith(expect.objectContaining({ id: "D-0009" }));
    expect(panel.getByRole("link", { name: "Open the design" })).toHaveAttribute(
      "href",
      "#/designs/D-0009",
    );
    expect(onClose).not.toHaveBeenCalled();
    for (const close of panel.getAllByRole("button", { name: "Close" })) await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("joins the design's earlier version, and says it used other rules", async () => {
    const note = "It used rules version 1, which wasn't the published version.";
    const { user, decisions, panel } = await choose(someone("project_team"), {
      checkReview: () =>
        Promise.resolve(
          aCheckedReview({
            version: 2,
            rules: { used: 1, inUse: 3, note },
            findings: [{ id: "F-01", title: "Names go", level: "high", status: "fixed" }],
            joins: { id: "D-0005", name: "Case summaries", team: { id: "claims", name: "Claims" } },
          }),
        ),
      loadReview: vi.fn(() =>
        Promise.resolve({ id: "D-0005", version: 2, decision: "DR-0010", joined: true }),
      ),
    });
    expect(await panel.findByText(note)).toBeInTheDocument();
    expect(panel.getByText(/fixed in this version/)).toBeInTheDocument();
    expect(panel.queryByLabelText("Project team")).not.toBeInTheDocument();
    await user.click(panel.getByRole("button", { name: "Import this review" }));
    expect(await panel.findByText(/version 2 of D-0005/)).toBeInTheDocument();
    expect(panel.getByText(/waiting for a named architect/)).toBeInTheDocument();
    expect(decisions.loadReview).toHaveBeenCalledWith(FILE, { stage: "design" });
  });

  it("can be kept apart from a design with the same name", async () => {
    const team = { id: "claims", name: "Claims" };
    const { user, decisions, panel } = await choose(someone("project_team"), {
      checkReview: () =>
        Promise.resolve(
          aCheckedReview({
            findings: [],
            joins: { id: "D-0005", name: "Case summaries", team },
            teams: [team],
          }),
        ),
    });
    expect(await panel.findByText("It has no findings.")).toBeInTheDocument();
    await user.click(panel.getByRole("radio", { name: /^No/ }));
    await user.click(panel.getByRole("radio", { name: /^Yes/ }));
    expect(panel.queryByLabelText("Project team")).not.toBeInTheDocument();
    await user.click(panel.getByRole("radio", { name: /^No/ }));
    await user.selectOptions(panel.getByLabelText(/AI system/), "No");
    await user.click(panel.getByRole("button", { name: "Import this review" }));
    await panel.findByText("It's imported");
    expect(decisions.loadReview).toHaveBeenCalledWith(
      FILE,
      expect.objectContaining({ separate: true, team: "claims", aiSystem: false }),
    );
  });

  it("lists every reason a file is refused, and takes another", async () => {
    const checkReview = vi
      .fn<DecisionsApi["checkReview"]>()
      .mockRejectedValueOnce(
        new ApiError(400, "This review can't be loaded.", {
          problems: ["The file was changed after it was saved."],
        }),
      )
      .mockResolvedValue(aCheckedReview());
    const { user, panel } = await choose(someone("named_architect"), { checkReview });
    const alert = await panel.findByRole("alert");
    expect(alert).toHaveTextContent("review.json: This review can't be loaded.");
    expect(within(alert).getByRole("listitem")).toHaveTextContent("changed after it was saved");
    await user.upload(panel.getByLabelText(/Saved review/), FILE);
    expect(await panel.findByRole("heading", { name: "Case summaries" })).toBeInTheDocument();
    expect(panel.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(panel.getByRole("button", { name: "Choose another file" }));
    expect(panel.getByLabelText(/Saved review/)).toBeInTheDocument();
  });

  it("keeps the answers when loading it fails", async () => {
    const { user, panel } = await choose(someone("project_team"), {
      checkReview: () =>
        Promise.resolve(aCheckedReview({ teams: [{ id: "claims", name: "Claims" }] })),
      loadReview: () => Promise.reject(new Error("offline")),
    });
    await user.selectOptions(await panel.findByLabelText(/AI system/), "Yes");
    await user.click(panel.getByRole("button", { name: "Import this review" }));
    expect(await panel.findByRole("alert")).toBeInTheDocument();
    expect(panel.getByLabelText(/AI system/)).toHaveValue("true");
  });
});
