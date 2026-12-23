// The lines between the parts: the core never depends on a team or an app, and its code never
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

describe("the core", () => {
  it("never imports a team or an app", () => {
    const wrong = sources("packages")
      .filter(({ text }) =>
        /from "(@arch-desk\/(assurance|portfolio|api|web|worker)|[^"]*\/(teams|apps)\/)/.test(text),
      )
      .map(({ path }) => path);
    expect(wrong).toEqual([]);
  });

  it("never names an organisation in the app's code", () => {
    const wrong = ["packages", "apps", "teams"]
      .flatMap(sources)
      .filter(
        ({ path, text }) =>
          !path.endsWith(".test.ts") && !path.endsWith(".test.tsx") && /\bReef\b/.test(text),
      )
      .map(({ path }) => path);
    expect(wrong).toEqual([]);
  });
});
