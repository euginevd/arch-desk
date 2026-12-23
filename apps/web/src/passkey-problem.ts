import { ApiError } from "./api";

/** What went wrong with a passkey, in words. The browser's own errors are terse. */
export function passkeyProblem(caught: unknown): string {
  if (caught instanceof ApiError) return caught.message;
  const name = caught instanceof Error ? caught.name : "";
  if (name === "NotAllowedError" || name === "AbortError") {
    return "The passkey prompt was closed or timed out. Try again when you're ready.";
  }
  if (name === "InvalidStateError") return "This device already has a passkey for arch-desk.";
  return "The passkey didn't work. Try again.";
}
