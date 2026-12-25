import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Feature, FEATURES } from "../../api/src/features";
import type { Role } from "../../api/src/roles";
import { fakeDecisions } from "./test-utils/decisions";
import { design, threatModel } from "./test-utils/design";
import { aDesign, aHome } from "./test-utils/designs";
import { aDraft, templates } from "./test-utils/drafts";
import { at, openApp, someone } from "./test-utils/open";
import { aBudget, aModel, aProvider } from "./test-utils/rules-and-models";

// What each feature puts on a page, seen with it on and gone with it off. The server's side is in
// apps/api/src/features.test.ts. A new feature has to be added here too, or this doesn't compile.

type Shows = readonly [
  role: Role,
  page: string,
  thing: () => HTMLElement | null,
  open?: () => void,
];

const button = (name: string | RegExp) => () => screen.queryByRole("button", { name });
const link = (name: string) => () => screen.queryByRole("link", { name });
const press = (name: string, role = "button") => {
  fireEvent.click(screen.getByRole(role, { name }));
};

const SHOWS: Record<Feature, Shows | "the server decides"> = {
  // Its pages stay, to read what's there. The server refuses the changes.
  "architecture-team": "the server decides",
  "assurance-team": ["named_architect", "home", link("Go-live")],
  "portfolio-team": ["named_architect", "home", link("Portfolio")],
  "threat-models": [
    "named_architect",
    "designs/D-1",
    () => screen.queryByRole("tab", { name: /^Threats/ }),
  ],
  "private-check": [
    "project_team",
    "requester/draft/a",
    button(/^Private check/),
    () => {
      press("More");
    },
  ],
  comments: [
    "named_architect",
    "designs/D-1",
    () => screen.queryByText(/Select any words to comment/),
    () => {
      press("Full design", "tab");
    },
  ],
  templates: ["project_team", "requester", () => screen.queryByText(/template/i)],
  // GET /templates leaves the prompt out.
  "copy-prompt": "the server decides",
  "saved-reviews": ["named_architect", "designs", button("Import a completed review")],
  "auditor-pack": ["lead_reviewer", "governance", () => screen.queryByText(/auditor/i)],
  "ask-the-desk": ["named_architect", "home", button(/^Ask/)],
  emails: [
    "named_architect",
    "home",
    () => screen.queryByRole("switch", { name: /^Email me about designs/ }),
    () => {
      fireEvent.click(screen.getByRole("button", { name: /^Alex/ }));
    },
  ],
  "design-search": "the server decides",
  "model-evaluations": ["administrator", "settings/model", button(/^(Test|Evaluate|Run)/)],
  "model-choice": [
    "administrator",
    "agents/scores",
    () => screen.queryByText("Loading the results…"),
  ],
  "tests-on-plan": "the server decides",
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

function show(role: Role, page: string, features: readonly string[]) {
  at(page);
  const kept = { kept: threatModel(), asked: null, ask: null };
  const model = aModel("sonnet", "Sonnet");
  return openApp(someone(role, { features: [...features] }), {
    home: { get: () => Promise.resolve(aHome()) },
    review: { open: () => Promise.resolve({ page: design({ threatModel: kept }), tag: "t" }) },
    drafts: {
      list: () => Promise.resolve([]),
      asks: () => Promise.resolve([]),
      open: () => Promise.resolve(aDraft()),
    },
    designs: { list: () => Promise.resolve([aDesign()]) },
    agents: { teams: () => Promise.resolve([]) },
    templates: { list: () => Promise.resolve(templates) },
    decisions: fakeDecisions(),
    models: {
      list: () =>
        Promise.resolve({
          inUse: {
            ...{ models: [{ id: "haiku", name: "Haiku" }], source: "default", tested: true },
            ...{ chosenBy: null, chosenAt: null, message: null },
          },
          models: [model],
          providers: [aProvider()],
          ...{ practice: false, onPlan: false, writingHelp: null, testing: null },
        }),
      budget: () => Promise.resolve(aBudget()),
    },
  });
}

describe("each feature on the web", () => {
  const seen = Object.entries(SHOWS).flatMap(([id, shows]) =>
    typeof shows === "string" ? [] : [[id, shows] as const],
  );
  it.each(seen)(
    "%s shows when it's on, and goes when it's off",
    async (id, [role, page, thing, open]) => {
      const { unmount } = show(role, page, FEATURES);
      const ready = async () => {
        await screen.findAllByRole("heading", { level: 1 });
        await waitFor(() => {
          open?.();
        });
      };
      await ready();
      await waitFor(() => {
        expect(thing()).not.toBeNull();
      });
      // What's on the page besides this, so the second look waits for the same page.
      const title = screen.getByRole("heading", { level: 1 }).textContent;
      unmount();
      show(
        role,
        page,
        FEATURES.filter((each) => each !== id),
      );
      await ready();
      await waitFor(() => {
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
      });
      await new Promise((done) => setTimeout(done, 50));
      expect(thing()).toBeNull();
    },
  );
});
