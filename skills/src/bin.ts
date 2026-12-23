import { main } from "./cli.ts";

// The build turns this into the one file each plugin ships, and fills in which plugin it is.
declare const PLUGIN_TOOL: string;
declare const PLUGIN_VERSION: string;

process.exitCode = await main(
  process.argv.slice(2),
  { tool: PLUGIN_TOOL, version: PLUGIN_VERSION },
  {
    cwd: process.cwd(),
    env: process.env,
    now: () => new Date().toISOString(),
    say: (line) => {
      console.log(line);
    },
  },
);
