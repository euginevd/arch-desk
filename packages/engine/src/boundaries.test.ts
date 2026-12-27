// The lines between the parts: the core never depends on the work built on it, or on an app, and its code never
// names an organisation.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const sources = (folder: string) =>
  readdirSync(`${root}${folder}`, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.(ts|tsx)$/.test(path) && !path.includes("node_modules"))
    .map((path) => ({
      path: `${folder}/${path}`,
      text: readFileSync(`${root}${folder}/${path}`, "utf8"),
    }));

const CORE = ["checks", "diagrams", "engine", "schemas", "ui"].map((name) => `packages/${name}`);

describe("the core", () => {
  it("never imports a review, a plan, an app or the test designs", () => {
    const wrong = CORE.flatMap(sources)
      .filter(({ text }) =>
        /from "(@arch-desk\/(architecture|assurance|portfolio|api|web|worker|evals)|[^"]*\/(architecture|assurance|portfolio|apps|evals)\/)/.test(
          text,
        ),
      )
      .map(({ path }) => path);
    expect(wrong).toEqual([]);
  });

  // The engine scores a model on them (#97). Nothing that people reach over the network has them,
  // and the code that runs an agent never does.
  it("leaves the test designs to the engine", () => {
    const wrong = ["apps/api/src", "apps/web/src", "packages/architecture", "packages/assurance"]
      .flatMap(sources)
      .filter(({ text }) => /from "(@arch-desk\/evals|[^"]*\/evals\/src)/.test(text))
      .map(({ path }) => path);
    expect(wrong).toEqual([]);
  });

  it("never names an organisation in the app's code", () => {
    const wrong = ["packages", "apps"]
      .flatMap(sources)
      .filter(
        ({ path, text }) =>
          !path.endsWith(".test.ts") && !path.endsWith(".test.tsx") && /\bReef\b/.test(text),
      )
      .map(({ path }) => path);
    expect(wrong).toEqual([]);
  });
});
