import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { z } from "zod";

// The way out to an address a person typed in: a test endpoint. The name is looked up once, every
// address it gives is checked, and the connection goes to the one that was checked. So a name can't
// point somewhere safe when it's approved and at the inside of our network when it's called.
// Everything else we call has its address fixed in code: the model's provider, and GitHub.

/** Where a call may go. */
export interface Reach {
  /** On someone's own machine: this machine and its network are fine, and so is plain http. */
  local: boolean;
  /** Hosts on the organisation's own network, named by whoever runs the app. */
  privateHosts: readonly string[];
}

/** Nothing but public addresses over https. */
export const PUBLIC_ONLY: Reach = { local: false, privateHosts: [] };

/** The settings' own form: host names with commas between them. */
export const HOSTS_ENV = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().regex(/^[a-z0-9.:[\]_-]+$/, "Give host names only, like test.example")));

/** The address isn't one we call. In words for the person who gave it. */
export class CantReach extends Error {}

const list = (v4: [string, number][], v6: [string, number][]) => {
  const blocked = new BlockList();
  for (const [net, bits] of v4) blocked.addSubnet(net, bits, "ipv4");
  for (const [net, bits] of v6) blocked.addSubnet(net, bits, "ipv6");
  return blocked;
};

// Never called, wherever we run. 169.254 is where a cloud keeps a machine's own credentials.
const NEVER = list(
  [
    ["0.0.0.0", 8],
    ["169.254.0.0", 16],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
  ],
  [
    ["::", 128],
    ["fe80::", 10],
    ["fd00:ec2::", 32],
    ["ff00::", 8],
  ],
);

// This machine and private networks, and the ranges set aside for documents and tests.
const PRIVATE = list(
  [
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
  ],
  [
    ["::1", 128],
    ["100::", 64],
    ["2001::", 23],
    ["2001:db8::", 32],
    ["fc00::", 7],
    ["fec0::", 10],
  ],
);

/** An IPv6 address as its eight numbers. */
function groups(address: string): number[] {
  const plain = address.replace(/%.*$/, "");
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(plain);
  const [a, b, c, d] = dotted ? dotted.slice(2).map(Number) : [];
  const hex = dotted
    ? `${dotted[1] ?? ""}${((a ?? 0) * 256 + (b ?? 0)).toString(16)}:${((c ?? 0) * 256 + (d ?? 0)).toString(16)}`
    : plain;
  const [head = "", tail] = hex.split("::");
  const parts = (text: string) => (text ? text.split(":").map((part) => parseInt(part, 16)) : []);
  const [start, end] = [parts(head), parts(tail ?? "")];
  return [...start, ...Array<number>(Math.max(0, 8 - start.length - end.length)).fill(0), ...end];
}

/** The IPv4 address inside an IPv6 one, for the forms that carry one, or null. */
function inside(address: string): string | null {
  const g = groups(address);
  const at = (i: number) => `${String((g[i] ?? 0) >> 8)}.${String((g[i] ?? 0) & 255)}`;
  const zero = (from: number, to: number) => g.slice(from, to).every((part) => part === 0);
  const last = `${at(6)}.${at(7)}`;
  // ::1.2.3.4 and ::ffff:1.2.3.4, but not :: or ::1, which are their own.
  if (zero(0, 5) && (g[5] === 0xffff || g[5] === 0) && !(g[5] === 0 && g[6] === 0)) return last;
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return last;
  // 64:ff9b::/96 and 64:ff9b:1::/48, which a network turns back into IPv4.
  if (g[0] === 0x64 && g[1] === 0xff9b) return last;
  // 2002::/16 carries one in its second and third parts.
  if (g[0] === 0x2002) return `${at(1)}.${at(2)}`;
  return null;
}

type Kind = "public" | "private" | "never";

/** What sort of address this is. */
export function kindOf(address: string): Kind {
  const family = isIP(address);
  if (!family) return "never";
  if (family === 6) {
    const v4 = inside(address);
    if (v4) return kindOf(v4);
  }
  const type = family === 4 ? "ipv4" : "ipv6";
  const bare = address.replace(/%.*$/, "");
  if (NEVER.check(bare, type)) return "never";
  return PRIVATE.check(bare, type) ? "private" : "public";
}

const bare = (url: URL) => url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;
const dns: Lookup = (host) => lookup(host, { all: true });

/**
 * The address to connect to for this URL, once it and everything its name resolves to is allowed.
 * One bad address among good ones is a no.
 */
export async function checkReach(url: string, reach: Reach, find: Lookup = dns) {
  const at = new URL(url);
  const host = bare(at);
  const named = reach.privateHosts.some((each) => each.replace(/^\[|\]$/g, "") === host);
  const inner = reach.local || named;
  if (at.protocol !== "https:" && !(at.protocol === "http:" && inner)) {
    throw new CantReach("Give an address that starts with https://.");
  }
  const found = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await find(host).catch(() => []);
  const first = found[0];
  if (!first) throw new CantReach("That address doesn't lead anywhere. Check its name.");
  for (const { address } of found) {
    const kind = kindOf(address);
    if (kind === "never" || (kind === "private" && !inner)) {
      throw new CantReach(
        "That address is on a private network, so arch-desk doesn't call it. Whoever runs arch-desk can allow it by name.",
      );
    }
  }
  return first;
}

const MOST = 5 * 1024 * 1024;

export interface Outgoing {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

/** Like fetch, for an address someone gave us. It follows no redirect, and reads 5 MB at most. */
export async function guardedFetch(
  url: string,
  init: Outgoing,
  reach: Reach,
  find?: Lookup,
): Promise<Response> {
  const pinned = await checkReach(url, reach, find);
  const at = new URL(url);
  const send = at.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = send(
      at,
      {
        method: init.method ?? "GET",
        headers: { "accept-encoding": "identity", ...init.headers },
        // Its own connection, so one made for another check is never reused.
        agent: false,
        ...(init.signal ? { signal: init.signal } : {}),
        // The name was looked up and checked above. It isn't asked again.
        lookup: (_host, options, done) => {
          if (options.all) done(null, [pinned]);
          else done(null, pinned.address, pinned.family);
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MOST) req.destroy(new CantReach("The answer was too big to read."));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          const status = res.statusCode ?? 502;
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            for (const each of [value ?? []].flat()) headers.append(name, each);
          }
          const empty = [204, 205, 304].includes(status);
          resolve(new Response(empty ? null : Buffer.concat(chunks), { status, headers }));
        });
      },
    );
    req.on("error", reject);
    req.end(init.body);
  });
}
