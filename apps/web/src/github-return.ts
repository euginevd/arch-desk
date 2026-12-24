import { APP } from "./local";

// Connect with GitHub leaves this page twice: to make the app, then to pick the repo. GitHub sends
// the browser back to /app/?github=created or ?github=installed. What was being connected waits in
// this tab, and the server checks everything GitHub sent.

const KEPT = "arch-desk.github";

export interface Connecting {
  repo: string;
  branch: string;
}
export type GitHubReturn = Connecting &
  (
    | { from: "created"; code: string; state: string }
    /** `asked`: they can't install it themselves, so GitHub asked someone who can. */
    | { from: "installed"; asked: boolean }
  );

let back: GitHubReturn | null = null;

/** Remembers what's being connected, and the page it's on. */
export function keepConnecting(connecting: Connecting): void {
  const { hash } = window.location;
  sessionStorage.setItem(KEPT, JSON.stringify({ ...connecting, hash }));
}

/** Goes to GitHub with the app's form filled in. GitHub takes it only as a form that's posted. */
export function postManifest(url: string, manifest: string): void {
  const form = document.createElement("form");
  form.method = "post";
  form.action = url;
  const field = document.createElement("input");
  field.type = "hidden";
  field.name = "manifest";
  field.value = manifest;
  form.append(field);
  document.body.append(form);
  form.submit();
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

function kept(): (Connecting & { hash: string }) | null {
  try {
    const found = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as Record<
      string,
      unknown
    > | null;
    return found && { repo: text(found.repo), branch: text(found.branch), hash: text(found.hash) };
  } catch {
    return null;
  }
}

/** Before the first page is drawn: back to the page they left, with GitHub's answer put aside. */
export function returnFromGitHub(): void {
  const answer = new URLSearchParams(window.location.search);
  const from = answer.get("github");
  if (from !== "created" && from !== "installed") return;
  const was = kept();
  // The code works once, so it never stays in the address.
  window.history.replaceState(null, "", `${APP}${was?.hash.startsWith("#/") ? was.hash : ""}`);
  sessionStorage.removeItem(KEPT);
  if (!was) return;
  const { repo, branch } = was;
  const [code, state] = [answer.get("code"), answer.get("state")];
  if (from === "installed") {
    back = { from, repo, branch, asked: answer.get("setup_action") === "request" };
  } else if (code && state) back = { from, repo, branch, code, state };
}

/** Whether the connect form has something to carry on with. */
export const peekGitHub = (): GitHubReturn | null => back;
/** The same, once. */
export function takeGitHub(): GitHubReturn | null {
  const taken = back;
  back = null;
  return taken;
}
