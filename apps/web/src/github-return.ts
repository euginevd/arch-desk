import { PORTALS } from "./portals";

// Connect GitHub leaves this page twice: to make the app, then to pick the repo. GitHub sends the
// browser back to /admin?github=created or ?github=installed. The page they left waits in this tab,
// and the server checks everything GitHub sent.

const KEPT = "arch-desk.github";

export type GitHubReturn =
  | { from: "created"; code: string; state: string }
  /** `asked`: they can't install it themselves, so GitHub asked someone who can. */
  | { from: "installed"; asked: boolean };

let back: GitHubReturn | null = null;

/** Remembers the page they're on. */
export function keepPlace(): void {
  sessionStorage.setItem(KEPT, window.location.pathname + window.location.hash);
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

/** Before the first page is drawn: back to the page they left, with GitHub's answer put aside. */
export function returnFromGitHub(): void {
  const answer = new URLSearchParams(window.location.search);
  const from = answer.get("github");
  if (from !== "created" && from !== "installed") return;
  const was = sessionStorage.getItem(KEPT);
  sessionStorage.removeItem(KEPT);
  // The code works once, so it never stays in the address. In another tab, it's the page for this.
  window.history.replaceState(null, "", was ?? `${PORTALS.admin.path}#/connections`);
  const [code, state] = [answer.get("code"), answer.get("state")];
  if (from === "installed") back = { from, asked: answer.get("setup_action") === "request" };
  else if (code && state) back = { from, code, state };
}

/** Whether the connect form has something to carry on with. */
export const peekGitHub = (): GitHubReturn | null => back;
/** The same, once. */
export function takeGitHub(): GitHubReturn | null {
  const taken = back;
  back = null;
  return taken;
}
