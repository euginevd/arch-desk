import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Connection, type RulesApi, type RulesSetUp } from "../../api";
import { returnFromGitHub } from "../../github-return";
import { leave } from "../../work-login";
import { at, openApp, someone } from "../../test-utils/open";
import { aRule, aVersion } from "../../test-utils/rules-and-models";

vi.mock(import("../../work-login"), async (actual) => ({ ...(await actual()), leave: vi.fn() }));

const INSTALL = "https://github.com/apps/an-app/installations/new";
/** What GitHub says once someone has picked these repos there. */
const gave = (...names: string[]) => ({
  step: "choose" as const,
  repos: names.map((name) => ({ name, branch: "trunk" })),
  url: INSTALL,
});
const MAKE = "https://github.com/settings/apps/new";
const connection: Connection = {
  ...{ repo: "example-org/rules", branch: "main", access: "app", connectedBy: "Jordan Lee" },
  ...{
    connectedAt: "2026-12-05T01:00:00.000Z",
    lastSyncedAt: null,
    lastTriedAt: null,
    lastProblem: null,
  },
};
const NOTHING: RulesSetUp = { connection: null, versions: [], inUse: null };
const JORDAN = someone("administrator");
const MEI = someone("rules_owner");

/** The section on a server that remembers what it's told. */
function open(start: Partial<RulesSetUp>, me = JORDAN, fakes: Partial<RulesApi> = {}) {
  const state = { ...NOTHING, ...start };
  const rules = {
    setUp: () => Promise.resolve({ ...state }),
    gitHub: vi.fn<RulesApi["gitHub"]>(() => Promise.resolve(gave("example-org/rules"))),
    connect: vi.fn((repo: string, branch: string) => {
      state.connection = { ...connection, repo, branch };
      return Promise.resolve(state.connection);
    }),
    disconnect: vi.fn(() => {
      state.connection = null;
      return Promise.resolve();
    }),
    sync: vi.fn(() => {
      const version = aVersion(1, { status: "draft" });
      state.versions = [version];
      return Promise.resolve({ isNew: true, version });
    }),
    changes: vi.fn(() =>
      Promise.resolve({ from: null, to: 1, added: [aRule("STD-950")], changed: [], removed: [] }),
    ),
    publish: vi.fn((number: number) => {
      state.inUse = number;
      state.versions = [
        aVersion(number, { publishedBy: "Mei Tanaka", publishedAt: "2026-12-05T02:00:00.000Z" }),
      ];
      return Promise.resolve();
    }),
    ...fakes,
  };
  at("standards/connection");
  return { user: userEvent.setup(), rules, ...openApp(me, { rules }) };
}

describe("an administrator", () => {
  it("connects a repo for the first time and syncs it, and can publish what loads", async () => {
    const { user, rules } = open({});
    await user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    // Nobody types a repo. GitHub says which one they picked, and what its main branch is.
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(rules.gitHub).toHaveBeenCalledWith(undefined);
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "trunk");

    const card = await screen.findByRole("region", { name: "Git repo" });
    expect(card).toHaveTextContent("Read only, through your GitHub App");
    expect(card).toHaveTextContent("None in use yet");
    await user.click(within(card).getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText("Loaded version 1.")).toBeVisible();
    const fresh = screen.getByRole("region", { name: "Version 1 is ready to check" });
    expect(fresh).toHaveTextContent("No review can start until one is published.");
    await user.click(within(fresh).getByRole("button", { name: "Check and publish" }));
    const panel = await screen.findByRole("dialog", { name: "Version 1" });
    expect(await within(panel).findByRole("button", { name: /Publish/ })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes to GitHub to make the app, then to pick the repo, then connects", async () => {
    const submit = vi
      .spyOn(HTMLFormElement.prototype, "submit")
      .mockImplementation(() => undefined);
    const gitHub = vi
      .fn<RulesApi["gitHub"]>()
      .mockResolvedValue({ step: "create", url: `${MAKE}?state=s`, manifest: "{}" });
    const first = open({}, JORDAN, { gitHub });
    await first.user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    await first.user.click(screen.getByRole("button", { name: "Name the company account" }));
    expect(screen.getByRole("textbox", { name: /Company account/ })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Connect GitHub" })).toBeDisabled();
    await first.user.type(screen.getByRole("textbox", { name: /Company account/ }), "acme");
    await first.user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(gitHub).toHaveBeenCalledWith("acme");
    expect(await screen.findByRole("button", { name: "Opening GitHub…" })).toBeDisabled();
    const form = submit.mock.contexts[0] as HTMLFormElement;
    expect([form.method, form.action]).toEqual(["post", `${MAKE}?state=s`]);
    form.remove();
    cleanup();

    // Back with a code. It's handed over, and doesn't stay in the address.
    const gitHubMade = vi.fn(() => Promise.resolve({ url: INSTALL }));
    window.history.replaceState(null, "", "/?github=created&code=c1&state=s");
    returnFromGitHub();
    expect(window.location.search).toBe("");
    vi.mocked(leave).mockClear();
    open({}, JORDAN, { gitHubMade });
    await waitFor(() => {
      expect(leave).toHaveBeenCalledWith(INSTALL);
    });
    expect(gitHubMade).toHaveBeenCalledWith("c1", "s");
    expect(gitHubMade).toHaveBeenCalledTimes(1);
    cleanup();

    // Back once the repo is picked. Nothing more to press.
    window.history.replaceState(null, "", "/?github=installed&setup_action=install");
    returnFromGitHub();
    const { rules } = open({});
    expect(await screen.findByRole("region", { name: "Git repo" })).toBeVisible();
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "trunk");
    submit.mockRestore();
  });

  it("hears when the repo can't be opened, or none was picked", async () => {
    const no = new ApiError(409, "arch-desk can't open example-org/rules.");
    const { user } = open({}, JORDAN, { connect: () => Promise.reject(no) });
    await user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("can't open example-org/rules");
    cleanup();

    window.history.replaceState(null, "", "/?github=installed");
    returnFromGitHub();
    vi.mocked(leave).mockClear();
    open({}, JORDAN, { gitHub: () => Promise.resolve({ step: "install", url: INSTALL }) });
    expect(await screen.findByRole("alert")).toHaveTextContent("No repo was picked on GitHub");
    expect(leave).not.toHaveBeenCalled();
  });

  it("asks which repo when GitHub gave more than one, and can go back for others", async () => {
    const gitHub = () => Promise.resolve(gave("acme/rules", "acme/shop"));
    const { user, rules } = open({}, JORDAN, { gitHub });
    await user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    await user.selectOptions(await screen.findByRole("combobox"), "acme/shop");
    vi.mocked(leave).mockClear();
    await user.click(screen.getByRole("button", { name: "Connect this repo" }));
    expect(rules.connect).toHaveBeenCalledWith("acme/shop", "trunk");
    cleanup();

    const again = open({}, JORDAN, { gitHub });
    await again.user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    await again.user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    await again.user.click(
      await screen.findByRole("button", { name: "Pick other repos on GitHub" }),
    );
    expect(leave).toHaveBeenCalledWith(INSTALL);
  });

  it("uploads files and a zip instead, and leaves out what isn't a standard", async () => {
    const upload = vi.fn<RulesApi["upload"]>(() =>
      Promise.resolve({ isNew: true, version: aVersion(1, { status: "draft" }) }),
    );
    const { user } = open({}, JORDAN, { upload });
    await user.click(await screen.findByRole("button", { name: /^File upload/ }));
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    const files = ["std-1.md", "more.zip", "std-2.md"].map((name) => new File(["x"], name));
    await user.upload(screen.getByLabelText("Choose files"), files);
    const inFolder = ["ours/a.md", "ours/b.md", "ours/photo.png"].map((path) => {
      const file = new File(["x"], path.slice(5));
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    });
    await user.upload(screen.getByLabelText("Choose a folder"), inFolder);
    const list = screen.getByRole("list", { name: "What you picked" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((each) => each.textContent),
    ).toEqual([...["std-1.md", "more.zip", "std-2.md", "ours 2 files"]]);
    await user.click(screen.getByRole("button", { name: "Take out std-2.md" }));
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("Loaded version 1.")).toBeVisible();
    expect(upload.mock.calls[0]?.[0].map(({ path }) => path)).toEqual([
      ...["std-1.md", "more.zip", "ours/a.md", "ours/b.md"],
    ]);
  });

  it("offers another upload, and no sync, for uploaded standards", async () => {
    const from = { ...connection, repo: "Uploaded files", branch: "", access: "upload" as const };
    const { user } = open({ connection: from, versions: [aVersion(1)], inUse: 1 });
    expect(await screen.findByRole("region", { name: "Uploaded files" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Upload again" }));
    expect(screen.getByLabelText("Choose a folder")).toBeEnabled();
  });

  it("connects a repo again that was read without the GitHub App", async () => {
    const { user, rules } = open({ connection: { ...connection, access: "none" } });
    expect(await screen.findByText(/^None yet/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change where they come from" }));
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "trunk");
  });

  it("removes the connection, and says the GitHub app is still there", async () => {
    const start = { versions: [aVersion(1)], inUse: 1, gitHubAccount: "example-org" };
    const { user, rules } = open({ connection, ...start });
    await user.click(await screen.findByRole("button", { name: "Remove connection" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/The version in use stays in use/)).toBeVisible();
    expect(rules.disconnect).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Remove connection" }));
    expect(rules.disconnect).toHaveBeenCalledOnce();
    await user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    expect(screen.getByText(/still set up, in example-org's account/)).toBeVisible();
  });

  it("changes the repo later, or changes their mind", async () => {
    const { user, rules } = open({
      connection: { ...connection, lastSyncedAt: "2026-12-05T01:00:00.000Z" },
      ...{ versions: [aVersion(1)], inUse: 1 },
    });
    expect(await screen.findByText("Read only, through your GitHub App")).toBeVisible();
    expect(screen.getByText("1, in use now")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change where they come from" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Change where they come from" }));
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    // It's the repo that's connected already, so they're here for another branch or repo.
    const branch = await screen.findByRole("textbox", { name: "Branch" });
    expect(branch).toHaveValue("main");
    await user.clear(branch);
    await user.type(branch, "next");
    await user.click(screen.getByRole("button", { name: "Connect this repo" }));
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "next");
    await waitFor(() => {
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });

  it("hears when a sync finds nothing new, or can't run", async () => {
    const sync = vi
      .fn<RulesApi["sync"]>()
      .mockResolvedValueOnce({ isNew: false, version: aVersion(1) })
      .mockRejectedValueOnce(new ApiError(503, "GitHub isn't taking more calls for now."));
    const { user } = open({ connection, versions: [aVersion(1)], inUse: 1 }, JORDAN, { sync });
    await user.click(await screen.findByRole("button", { name: "Sync now" }));
    expect(await screen.findByText(/Nothing is new since version 1/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't taking more calls");
  });

  it("reads each problem in the rules, with its file", async () => {
    open({
      ...{ connection, inUse: 1 },
      versions: [
        aVersion(2, {
          status: "broken",
          problems: [
            "standards/std-950.md: The id STD-950 is already used by standards/a.md.",
            "There are no rule files in principles/, standards/ or patterns/.",
          ],
        }),
        aVersion(1),
      ],
    });
    const card = await screen.findByRole("region", { name: "Version 2 has 2 problems" });
    expect(card).toHaveTextContent("Reviews keep using version 1 until then.");
    const [first, second] = within(card).getAllByRole("listitem");
    expect(within(first as HTMLElement).getByText("standards/std-950.md")).toBeVisible();
    expect(first).toHaveTextContent("The id STD-950 is already used");
    expect(second).toHaveTextContent(/^There are no rule files/);
    expect(within(card).queryByRole("button")).toBeNull();
  });
});

describe("a rules owner", () => {
  it("waits for an administrator to connect the repo", async () => {
    open({}, MEI);
    expect(await screen.findByRole("region", { name: "No standards yet." })).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("checks a new version and publishes it, and can't change the repo", async () => {
    const versions = [aVersion(1, { status: "draft" })];
    const { user, rules } = open({ connection, versions }, MEI);
    const fresh = await screen.findByRole("region", { name: "Version 1 is ready to check" });
    expect(screen.queryByRole("button", { name: "Change where they come from" })).toBeNull();
    await user.click(within(fresh).getByRole("button", { name: "Check and publish" }));
    expect(rules.publish).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Publish version 1" }));
    expect(rules.publish).toHaveBeenCalledWith(1);
    expect(await screen.findByText("1, in use now")).toBeVisible();
    expect(screen.getByRole("region", { name: "Versions" })).toHaveTextContent(
      /Published by Mei Tanaka.*In use/,
    );
  });

  it("hears when the connection won't load", async () => {
    open({}, MEI, { setUp: () => Promise.reject(new ApiError(500, "It's down.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});
