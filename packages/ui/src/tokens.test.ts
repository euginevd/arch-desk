/// <reference types="node" />
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// WCAG 2.2 AA: text needs 4.5:1 against what's behind it. Controls and focus rings need 3:1.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../styles/tokens.css");

const tokens = new Map(
  [...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map(([, name = "", hex = ""]) => [name, hex]),
);

function luminance(name: string): number {
  const hex = tokens.get(name);
  if (!hex) throw new Error(`No colour token --${name}`);
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const PAGE = ["bg", "bg-work", "bg-hover"];
const TEXT: Record<string, string[]> = {
  ink: [...PAGE, "soft", "soft-2", "acc-tint"],
  "ink-soft": [...PAGE, "soft"],
  "ink-2": [...PAGE, "soft", "soft-2", "acc-tint"],
  "ink-3": [...PAGE, "soft"],
  "acc-d": [...PAGE, "acc-tint"],
  good: [...PAGE, "good-tint"],
  info: [...PAGE, "info-tint"],
  warn: [...PAGE, "warn-tint"],
  bad: [...PAGE, "bad-tint"],
  // Light on dark: buttons, avatars, toasts, and the footer.
  bg: ["black-1", "black-2", "black-3", "ink", "acc-d"],
  "line-3": ["ink"],
  "acc-light": ["ink"],
};

/** The dark lead panel sets the colours again. Its own words also sit on its background, at both ends. */
const panel = read("../styles/ink.css");
const colours = (from: string) =>
  [...from.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map(
    ([, name = "", hex = ""]) => [name, hex] as const,
  );

describe("contrast", () => {
  it("holds on the dark panel too", () => {
    const light = new Map(tokens);
    try {
      for (const [name, hex] of [
        ...colours(panel),
        ["glow", "#14474b"],
        ["foot", "#121a19"],
      ] as const) {
        tokens.set(name, hex);
      }
      const texts = ["ink", "ink-soft", "ink-2", "ink-3", "acc-d", "warn"];
      const low = texts.flatMap((text) =>
        ["bg", "glow", "foot"]
          .filter((each) => ratio(text, each) < 4.5)
          .map((each) => `${text} on ${each}`),
      );
      const badges = ["good", "warn", "bad", "info"].filter(
        (each) => ratio(each, `${each}-tint`) < 4.5,
      );
      expect([...low, ...badges]).toEqual([]);
    } finally {
      for (const [name, hex] of light) tokens.set(name, hex);
    }
  });

  const pairs = Object.entries(TEXT).flatMap(([text, behind]) =>
    behind.map((each) => [text, each] as const),
  );

  it.each(pairs)("--%s on --%s is at least 4.5:1", (text, behind) => {
    expect(ratio(text, behind)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["acc-d", "bg"],
    ["acc-d", "bg-work"],
    ["ink-3", "bg"],
    ["acc", "soft-2"],
    ["good-dot", "bg"],
  ])("--%s, as a mark on --%s, is at least 3:1", (mark, behind) => {
    expect(ratio(mark, behind)).toBeGreaterThanOrEqual(3);
  });

  it("covers every colour the shared parts use for text", () => {
    const parts = read("../styles/parts.css") + read("../styles/base.css");
    const used = [...parts.matchAll(/(?<![\w-])color:\s*var\(--([\w-]+)\)/g)].map(
      ([, name]) => name,
    );
    expect([...new Set(used)].filter((name) => !(String(name) in TEXT))).toEqual([]);
  });
});

describe("the design's own files", () => {
  it("uses tokens for every colour, not hex codes", () => {
    for (const file of [
      "../styles/parts.css",
      "../styles/base.css",
      "../../../apps/web/src/styles.css",
      "../../../apps/home/styles.css",
    ]) {
      expect(read(file).match(/#[0-9a-f]{3,8}\b/gi), file).toBeNull();
    }
  });

  it("names only tokens that exist", () => {
    // The bars' heights are set beside the parts that use them.
    const all = css + read("../styles/parts.css");
    const known = new Set([...all.matchAll(/--([\w-]+):/g)].map(([, name]) => name));
    for (const file of [
      "../styles/tokens.css",
      "../styles/parts.css",
      "../styles/base.css",
      "../../../apps/web/src/styles.css",
      "../../../apps/home/styles.css",
    ]) {
      const used = [...read(file).matchAll(/var\(--([\w-]+)/g)].map(([, name]) => name);
      expect(
        used.filter((name) => !known.has(name)),
        file,
      ).toEqual([]);
    }
  });

  it("draws the logo the docs settle, from one file", () => {
    const drawing = /```svg\n([\s\S]*?)```/.exec(read("../../../docs/experience.md"))?.[1];
    expect(read("../logo.svg")).toBe(drawing);
    expect(read("../../../apps/web/index.html")).toContain('href="../../packages/ui/logo.svg"');
    const home = read("../../../apps/home/index.html");
    expect(home).toContain('rel="icon" href="ui/logo.svg"');
    expect(home).toContain('src="ui/logo.svg"');
  });

  it("pins the All portals page's own files by their hashes", () => {
    for (const file of ["styles.css", "app.js"]) {
      const hash = createHash("sha384")
        .update(read(`../../../apps/home/${file}`))
        .digest("base64");
      expect(read("../../../apps/home/index.html")).toContain(
        `${file}" integrity="sha384-${hash}"`,
      );
    }
  });
});
