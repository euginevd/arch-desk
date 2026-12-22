import { SITE_MODULES, SITE_PACKAGES, type SitePackageId } from "./site-packages.ts";

// The one list of what the desk can switch on for a customer. Feature flags, the customer
// console's nav, the desk's switches and the project page all follow it. A module is tagged
// with the site package and module ids it delivers; a platform feature has no tags.
export const FEATURES = ["ai-security-review", "essential-eight", "trust-page"] as const;
export type Feature = (typeof FEATURES)[number];

export interface DeskModule {
  id: Feature;
  name: string;
  kind: "module" | "feature";
  /** The site package this delivers, as 01 to 04. */
  pkg: SitePackageId | null;
  /** The site modules this delivers, as 1A, 3A... */
  siteModules: readonly string[];
}

export const CATALOGUE: readonly DeskModule[] = [
  {
    id: "ai-security-review",
    name: "AI security review",
    kind: "module",
    pkg: "01",
    siteModules: ["1A", "3A"],
  },
  {
    id: "essential-eight",
    name: "Essential Eight assessment",
    kind: "module",
    pkg: "04",
    siteModules: ["4A"],
  },
  { id: "trust-page", name: "Trust page", kind: "feature", pkg: null, siteModules: [] },
];

/** The catalogue as the web app shows it, with the site's names beside each tag. */
export function catalogueView() {
  return CATALOGUE.map((each) => {
    const pkg = SITE_PACKAGES.find((p) => p.id === each.pkg);
    return {
      id: each.id,
      name: each.name,
      kind: each.kind,
      package: pkg ? { id: pkg.id, name: pkg.name } : null,
      siteModules: each.siteModules.map((id) => ({
        id,
        name: SITE_MODULES.find((m) => m.id === id)?.name ?? id,
      })),
    };
  });
}
