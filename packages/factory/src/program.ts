import { execFile } from "node:child_process";

// Starts a program for the factory: a fixed list of arguments and no shell, none of our keys in its
// environment, and an end to how long it runs and how much it says.

export interface Ran {
  /** Null when it was stopped, or never started. */
  code: number | null;
  out: string;
  err: string;
  missing: boolean;
  late: boolean;
}

const PASSED = [
  ...["PATH", "Path", "SystemRoot", "windir", "TEMP", "TMP", "TMPDIR"],
  // Where a scanner keeps its list of known problems.
  ...["HOME", "LOCALAPPDATA", "XDG_CACHE_HOME"],
];
const passed = () =>
  Object.fromEntries(
    PASSED.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
  );

export const program = (
  name: string,
  args: readonly string[],
  given: {
    cwd: string;
    seconds?: number;
    env?: Record<string, string>;
    /** With nothing of ours in the environment, for code an agent wrote. */
    bare?: boolean;
    signal?: AbortSignal;
  },
): Promise<Ran> =>
  new Promise((done) => {
    execFile(
      name,
      [...args],
      {
        cwd: given.cwd,
        env: {
          ...(given.bare
            ? { ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }) }
            : passed()),
          ...given.env,
        },
        timeout: (given.seconds ?? 60) * 1000,
        killSignal: "SIGKILL",
        maxBuffer: 20_000_000,
        windowsHide: true,
        signal: given.signal,
      },
      (error, out, err) => {
        const code = error ? error.code : 0;
        done({
          code: typeof code === "number" ? code : null,
          out,
          err,
          missing: code === "ENOENT",
          late: error?.killed === true,
        });
      },
    );
  });
