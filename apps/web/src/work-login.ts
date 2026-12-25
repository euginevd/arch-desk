import { ApiError, type Me, type SessionApi } from "./api";
import { SIGN_IN } from "./local";

// Signing in with a work login leaves this page for the organisation's own sign-in, and the server
// brings the browser back to /sign-in, with #/signed-in, #/sign-in/<problem> or
// #/signed-in-again/<result>.

/** What went wrong, by the server's short name for it (apps/api/src/work-logins.ts). */
const PROBLEMS: Record<string, string> = {
  "start-again": "That sign-in ran out, or began in another browser. Try again from here.",
  cancelled: "The sign-in was cancelled. Try again when you're ready.",
  "provider-down":
    "Your organisation's sign-in isn't answering. Try again soon, or use a passkey if you have one.",
  setup: "Single sign-on isn't set up right. Tell whoever runs arch-desk. Their log says why.",
  "not-accepted":
    "That sign-in didn't pass our checks. Try again. If it keeps happening, tell whoever runs arch-desk.",
  "no-role":
    "You don't have a role in arch-desk. Ask whoever looks after it to give you one in your organisation's directory, then sign in again.",
  "email-taken":
    "Someone in arch-desk already has your email. If that's you, sign in with your passkey, or ask an admin for a one-time link. Then move to your work login from there.",
  "link-used": "This link has expired or has been used. Ask for a new one.",
  "already-linked":
    "That work login already belongs to someone in arch-desk. Sign in with it here.",
  "last-administrator":
    "You're the only admin with a passkey, so keep it. Add another admin with a passkey first.",
  "someone-else":
    "That was a different person's sign-in. Use the one you're signed in to arch-desk with.",
  "not-recent":
    "Your organisation's sign-in didn't show that you signed in just now, so it can't be used to sign. If it keeps happening, tell whoever runs arch-desk.",
  "no-mfa":
    "Your organisation's sign-in didn't show that you used multi-factor authentication, so arch-desk can't let you in. Set it up with your organisation, then try again. If you already use it, tell whoever runs arch-desk.",
  "not-strong":
    "Signing needs a stronger sign-in, such as a passkey or security key, and your organisation's sign-in didn't show one. Ask whoever looks after your work login to set one up.",
};
export const signInProblem = (code = ""): string =>
  (Object.hasOwn(PROBLEMS, code) ? PROBLEMS[code] : undefined) ??
  "That sign-in didn't work. Try again.";

const PLACE = "arch-desk.place";
/** Remembers the page someone wanted, in this tab only. The server never carries an address. */
export function keepPlace(): void {
  const { pathname, hash } = window.location;
  const page = /^#\/([a-z-]*)/.exec(hash)?.[1] ?? "";
  // A one-time link never waits around, and there's no going back to the sign-in page.
  if (["enrol", "sign-in", "signed-in"].includes(page) || (!page && pathname === SIGN_IN))
    sessionStorage.removeItem(PLACE);
  else sessionStorage.setItem(PLACE, pathname + hash);
}

/** Goes to the organisation's sign-in, in this tab. */
export const leave = (url: string): void => {
  window.location.assign(url);
};

/** Back from the organisation's sign-in: carries on at that page, or their own first page. */
export function returnToPlace(): void {
  if (window.location.hash !== "#/signed-in") return;
  const place = sessionStorage.getItem(PLACE);
  sessionStorage.removeItem(PLACE);
  window.history.replaceState(null, "", place ?? SIGN_IN);
}

// The other window can't be reached directly: the organisation's sign-in may cut the tie between
// them. Both are arch-desk's own pages at the end, so they share a channel no other site can use.
const CHANNEL = "arch-desk.signed-in-again";

/** Tells the page that's waiting. It only says to look: the server decides who's signed in. */
export function tellSignedInAgain(result: string): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(result);
  channel.close();
}

/**
 * Signs in again in another window, so what's on this page isn't lost. Answers with who the server
 * says is signed in after that.
 */
export async function signInElsewhere(api: SessionApi, stop: AbortSignal): Promise<Me> {
  // Opened before anything is awaited, or the browser takes it for a pop-up nobody asked for.
  const other = window.open("about:blank", "_blank", "popup,width=520,height=720");
  if (!other)
    throw new ApiError(0, "Your browser blocked the window. Allow pop-ups here, then try again.");
  const channel = new BroadcastChannel(CHANNEL);
  try {
    const answer = new Promise<string>((resolve, reject) => {
      channel.onmessage = ({ data }) => {
        resolve(typeof data === "string" ? data : "");
      };
      stop.addEventListener("abort", () => {
        reject(new Error("Cancelled."));
      });
    });
    answer.catch(() => undefined); // It may be cancelled before anyone waits for it.
    try {
      other.location.href = await api.workSignInAgain();
    } catch (caught) {
      other.close();
      throw caught;
    }
    const result = await answer;
    if (result !== "ok") throw new ApiError(0, signInProblem(result));
    return await api.whoami();
  } finally {
    channel.close();
  }
}
