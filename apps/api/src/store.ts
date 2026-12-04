import { ORGS } from "./accounts.js";
import { type Feature, FEATURES } from "./catalogue.js";

// Which modules each customer has switched on, and a log of every change: who, when and why.
// Held in memory until the database lands, so a restart goes back to the seeded values.
export interface FlagChange {
  at: string;
  by: string;
  orgId: string;
  feature: Feature;
  on: boolean;
  reason: string;
}

export interface Store {
  features: (orgId: string) => readonly Feature[] | undefined;
  setFeature: (change: Omit<FlagChange, "at">) => FlagChange;
  changes: () => readonly FlagChange[];
}

export function createStore(now: () => Date = () => new Date()): Store {
  const flags = new Map(ORGS.map((org) => [org.id, new Set<Feature>(org.features)]));
  const log: FlagChange[] = [];
  return {
    features: (orgId) => {
      const set = flags.get(orgId);
      // Kept in the catalogue's order, so the nav doesn't reshuffle after a change.
      return set ? FEATURES.filter((feature) => set.has(feature)) : undefined;
    },
    setFeature: (change) => {
      const set = flags.get(change.orgId);
      if (!set) throw new Error(`No organisation ${change.orgId}`);
      if (change.on) set.add(change.feature);
      else set.delete(change.feature);
      const entry = { ...change, at: now().toISOString() };
      log.unshift(entry);
      return entry;
    },
    changes: () => [...log],
  };
}
