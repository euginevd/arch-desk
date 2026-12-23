// The way out to an address someone typed in: what it refuses, however the address is written, and
// what it does when a name changes where it points.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  CantReach,
  checkReach,
  guardedFetch,
  kindOf,
  type Lookup,
  PUBLIC_ONLY,
  type Reach,
} from "./outbound.ts";

const LOCAL: Reach = { local: true, privateHosts: [] };
const says =
  (...addresses: string[]): Lookup =>
  () =>
    Promise.resolve(
      addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
    );

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});
async function serve(answer: Parameters<typeof createServer>[1]): Promise<string> {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

describe("an address", () => {
  it("is known for what it is, in every form", () => {
    for (const one of ["8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8", "64:ff9b::808:808"]) {
      expect(kindOf(one), one).toBe("public");
    }
    for (const one of [
      ...["10.1.2.3", "172.31.0.1", "192.168.1.1", "127.0.0.1", "100.64.0.1", "198.18.0.1"],
      ...["::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::127.0.0.1"],
      ...["64:ff9b::a00:1", "2002:7f00:1::", "2001:db8::1", "::ffff:0:10.0.0.1"],
    ]) {
      expect(kindOf(one), one).toBe("private");
    }
    for (const one of [
      ...["0.0.0.0", "169.254.169.254", "224.0.0.1", "255.255.255.255", "::", "fe80::1"],
      ...["fe80::1%eth0", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "fd00:ec2::254", "words"],
    ]) {
      expect(kindOf(one), one).toBe("never");
    }
  });
});

describe("outside someone's own machine", () => {
  const refused = (url: string, reach = PUBLIC_ONLY, find = says("93.184.215.14")) =>
    expect(checkReach(url, reach, find), url).rejects.toBeInstanceOf(CantReach);

  it("only goes to a public address, over https", async () => {
    await checkReach("https://test.example.org", PUBLIC_ONLY, says("93.184.215.14"));
    await refused("http://test.example.org");
    for (const scheme of ["ftp", "file", "gopher", "data"]) await refused(`${scheme}://x.example`);
  });

  it("isn't fooled by another way to write an address", async () => {
    for (const host of [
      ...["127.0.0.1", "127.1", "2130706433", "0x7f.0.0.1", "0177.0.0.1", "0", "10.0.0.1"],
      ...["[::1]", "[::ffff:127.0.0.1]", "[::ffff:a9fe:a9fe]", "[fe80::1]", "169.254.169.254"],
    ]) {
      await refused(`https://${host}`);
    }
  });

  it("isn't fooled by a name that leads inside, or that has one good address and one bad", async () => {
    await refused("https://inside.example", PUBLIC_ONLY, says("10.0.0.5"));
    await refused("https://both.example", PUBLIC_ONLY, says("93.184.215.14", "127.0.0.1"));
    await refused("https://both.example", PUBLIC_ONLY, says("93.184.215.14", "::1"));
    await refused("https://nowhere.example", PUBLIC_ONLY, says());
  });

  it("goes to a private host only when whoever runs the app named it, and never to a cloud's keys", async () => {
    const reach = { local: false, privateHosts: ["test.internal"] };
    await checkReach("http://test.internal:8000", reach, says("10.0.0.5"));
    await refused("https://other.internal", reach, says("10.0.0.5"));
    await refused("https://test.internal.example", reach, says("10.0.0.5"));
    await refused("https://test.internal", reach, says("169.254.169.254"));
  });
});

describe("on someone's own machine", () => {
  it("reaches a local test endpoint, and still never a cloud's keys", async () => {
    const at = await serve((_req, res) => res.end('{"ok":true}'));
    const response = await guardedFetch(`${at}/review/health`, {}, LOCAL);
    expect(await response.json()).toEqual({ ok: true });
    await expect(guardedFetch("http://169.254.169.254/", {}, LOCAL)).rejects.toThrow(CantReach);
  });

  it("goes to the address it checked, and doesn't ask for the name again", async () => {
    const at = await serve((req, res) => res.end(req.headers.host));
    const port = new URL(at).port;
    let asked = 0;
    // The first answer is fine. A second would lead somewhere else.
    const find: Lookup = () => {
      asked++;
      return Promise.resolve([
        { address: asked === 1 ? "127.0.0.1" : "169.254.169.254", family: 4 },
      ]);
    };
    const response = await guardedFetch(`http://changes.example:${port}/`, {}, LOCAL, find);
    expect(await response.text()).toBe(`changes.example:${port}`);
    expect(asked).toBe(1);
  });

  it("follows no redirect, sends what it's given, and reads 5 MB at most", async () => {
    const paths: string[] = [];
    const at = await serve((req, res) => {
      paths.push(`${req.method ?? ""} ${req.url ?? ""}`);
      if (req.url === "/big") return res.end(Buffer.alloc(6 * 1024 * 1024));
      res.writeHead(302, { Location: "/elsewhere" }).end();
    });
    const response = await guardedFetch(`${at}/go`, { method: "POST", body: "{}" }, LOCAL);
    expect(response.status).toBe(302);
    await expect(guardedFetch(`${at}/big`, {}, LOCAL)).rejects.toThrow(/too big/);
    expect(paths).toEqual(["POST /go", "GET /big"]);
  });

  it("gives up when it's told to", async () => {
    const at = await serve(() => undefined);
    const signal = AbortSignal.timeout(50);
    await expect(guardedFetch(at, { signal }, LOCAL)).rejects.toThrow();
  });
});
