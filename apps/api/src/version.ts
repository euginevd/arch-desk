import repo from "../../../package.json" with { type: "json" };

/** The release this is. One number for the whole app: the repo's package.json has it. */
export const VERSION = repo.version;
