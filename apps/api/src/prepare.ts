import { buildTarget, isProfileId, PROFILES, type Target } from "@arch-desk/assurance";
import type { Reach, RepoScope } from "@arch-desk/engine";
import type { Sealer } from "./crypto.ts";
import type { GitHubFor } from "./github-app.ts";
import type { Review } from "./reviews.ts";
import type { Systems } from "./systems.ts";

// What a review reads, gathered from the database just before it runs: the target, built only
// from an approved endpoint, and the repository at the commit its ref points to now.

/** The review can't run as queued. The reason is shown on the desk. */
export class Refused extends Error {}

export interface Prepared {
  target: Target | null;
  repo: RepoScope | null;
}

export type Prepare = (review: Review) => Promise<Prepared>;

export function preparer(deps: {
  systems: Systems;
  sealer: Sealer | null;
  github: GitHubFor;
  reach: Reach;
}): Prepare {
  return async (review) => {
    const sources = await deps.systems.sources(review.systemId);
    if (!sources) throw new Refused("The system was removed.");

    let target: Target | null = null;
    if (review.target !== null) {
      const endpoint = sources.endpoint;
      // Approved endpoints are the allowlist. One changed since it was queued waits again.
      if (!endpoint?.approved || endpoint.baseUrl !== review.target) {
        throw new Refused(
          "The test endpoint isn't approved. The reviewer only tests endpoints the architect approved.",
        );
      }
      if (!isProfileId(endpoint.profile)) {
        throw new Refused(`The endpoint's test profile isn't one this method knows.`);
      }
      if (!deps.sealer)
        throw new Refused("The engine has no ENDPOINT_KEY to open the endpoint's token.");
      target = buildTarget({
        name: `${PROFILES[endpoint.profile].name} at ${new URL(endpoint.baseUrl).host}`,
        baseUrl: endpoint.baseUrl,
        profile: endpoint.profile,
        token: deps.sealer.open(endpoint.sealedToken, review.systemId),
        reach: deps.reach,
      });
    }

    let repo: RepoScope | null = null;
    if (review.repoFullName !== null) {
      if (sources.repo?.fullName !== review.repoFullName) {
        throw new Refused("The repository was disconnected after the review was queued.");
      }
      const github = await deps.github(review.orgId);
      if (!github) throw new Refused("GitHub isn't connected yet. An administrator connects it.");
      try {
        repo = await github.scope(
          sources.repo.fullName,
          sources.repo.ref,
          sources.repo.installationId,
        );
      } catch (error) {
        throw new Refused(
          `Couldn't read ${sources.repo.fullName} from GitHub: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (!target && !repo) throw new Refused("The system has no repository or test endpoint.");
    return { target, repo };
  };
}
