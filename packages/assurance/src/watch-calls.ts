import { subscribe, unsubscribe } from "node:diagnostics_channel";
import type { ClientRequest } from "node:http";

// For tests: every address this process calls while it watches, however it calls it. Node announces
// each request made with http or https on one channel, and each made with fetch on another.

const HTTP = "http.client.request.start";
const FETCH = "undici:request:create";

export function watchCalls(): { urls: string[]; stop: () => void } {
  const urls: string[] = [];
  const http = (message: unknown) => {
    const { request } = message as { request: ClientRequest };
    urls.push(`${request.protocol}//${String(request.getHeader("host"))}${request.path}`);
  };
  const fetched = (message: unknown) => {
    const { request } = message as { request: { origin: string | URL; path: string } };
    urls.push(`${String(request.origin).replace(/\/$/, "")}${request.path}`);
  };
  subscribe(HTTP, http);
  subscribe(FETCH, fetched);
  return {
    urls,
    stop: () => {
      unsubscribe(HTTP, http);
      unsubscribe(FETCH, fetched);
    },
  };
}
