import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGUE } from "./catalogue.ts";
import { SITE_MODULES, SITE_PACKAGES } from "./site-packages.ts";

const projectPage = readFileSync(new URL("../../home/index.html", import.meta.url), "utf8");

describe("the module catalogue", () => {
  it("tags each module only with packages and modules on the site's list", () => {
    for (const each of CATALOGUE) {
      if (each.kind === "feature") {
        expect(each.pkg).toBeNull();
        continue;
      }
      expect(SITE_PACKAGES.map((p) => p.id)).toContain(each.pkg);
      for (const id of each.siteModules) {
        const site = SITE_MODULES.find((m) => m.id === id);
        expect(site, `${each.id} is tagged ${id}, which isn't on the site`).toBeDefined();
      }
    }
  });

  it("names a site module the same way the site does", () => {
    for (const each of CATALOGUE) {
      const same = SITE_MODULES.find((m) => m.name === each.name);
      if (same) expect(each.siteModules).toContain(same.id);
    }
  });

  it("matches the project page: each module's name, package and site modules", () => {
    for (const each of CATALOGUE.filter((m) => m.kind === "module")) {
      expect(projectPage).toContain(each.name);
      const pkg = SITE_PACKAGES.find((p) => p.id === each.pkg);
      expect(projectPage).toContain(`${String(pkg?.id)} ${String(pkg?.name)}`);
      for (const id of each.siteModules) {
        const site = SITE_MODULES.find((m) => m.id === id);
        expect(projectPage).toContain(id);
        expect(projectPage).toContain(String(site?.name));
      }
    }
  });

  it("never calls ArcVault an IRAP assessor", () => {
    expect(projectPage).not.toMatch(/IRAP assess(or|ment)/i);
  });
});
