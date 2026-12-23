import type { Reach } from "@arch-desk/engine";

/** Which networks a test endpoint may be on, from the settings. */
export const reachFrom = (config: {
  ENVIRONMENT: "local" | "aws";
  ENDPOINT_PRIVATE_HOSTS: readonly string[];
}): Reach => ({
  local: config.ENVIRONMENT === "local",
  privateHosts: config.ENDPOINT_PRIVATE_HOSTS,
});
