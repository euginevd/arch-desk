/**
 * npm start [-- --detach]
 *
 * Builds arch-desk from the source here and runs it. Once every container is up, the one that made
 * the keys is removed: it has finished, so only web, app and db are left. The keys stay in their
 * volume, and it's made again at the next start. The logs then show here until Ctrl+C, which stops
 * everything. With --detach it leaves arch-desk running and gives the terminal back.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const file = ["compose", "--env-file", ".env", "-f", "deploy/container/compose.yml"];
// Fetches the list of known problems again each month. It's about 2 GB, so not on every start.
process.env.KNOWN_PROBLEMS_ON ||= new Date().toISOString().slice(0, 7);
const compose = (...args: string[]) =>
  spawnSync("docker", [...file, ...args], { cwd, stdio: "inherit" }).status ?? 1;

// Ctrl+C reaches Docker too. This stays, to stop the containers after it.
process.on("SIGINT", () => undefined);
/** How Docker ends after Ctrl+C: its own number, or the one Windows gives. */
const INTERRUPTED = [130, 0xc000013a];

const since = new Date().toISOString();
const up = compose("up", "--build", "--detach", "--wait");
if (INTERRUPTED.includes(up)) process.exit(compose("stop"));
if (up !== 0) {
  // What each container said is the quickest way to see why.
  compose("logs", "--since", since, "--tail", "40");
  process.exit(up);
}
compose("rm", "--force", "setup");
if (!process.argv.includes("--detach")) {
  compose("logs", "--follow", "--since", since);
  process.exit(compose("stop"));
}
