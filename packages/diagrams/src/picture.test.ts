import { crc32, deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { diagramPng, isPicture, lighterCopy, PICTURE_LIMITS } from "./picture.ts";
import { pictureSize } from "./picture-size.ts";

/** A PNG where each pixel is what `colour` says. */
function png(width: number, height: number, colour: (x: number, y: number) => number[]): Buffer {
  const lines = Buffer.concat(
    Array.from({ length: height }, (_, y) =>
      Buffer.from([0, ...Array.from({ length: width }, (_each, x) => colour(x, y)).flat()]),
    ),
  );
  return packed(width, height, lines, colour(0, 0).length === 4 ? 6 : 2);
}
function packed(width: number, height: number, lines: Buffer, kind: number): Buffer {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, kind], 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    part("IHDR", head),
    part("tEXt", Buffer.from("Comment\0taken at 1 Secret Street")),
    part("IDAT", deflateSync(lines)),
    part("IEND", Buffer.alloc(0)),
  ]);
}
/** The colour at one place in a PNG this code made, which stores each line as it is. */
function at(made: { png: Uint8Array; width: number }, x: number, y: number): number[] {
  const file = Buffer.from(made.png);
  const start = file.indexOf("IDAT");
  const lines = inflateSync(file.subarray(start + 4, start + 4 + file.readUInt32BE(start - 4)));
  const from = y * (made.width * 3 + 1) + 1 + x * 3;
  return [...lines.subarray(from, from + 3)];
}
/** An 8 by 4 JPEG: red on the left and blue on the right, held as Exif's 6, a quarter turn. */
const TURNED = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAEAAgDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAABv/EABgQAAIDAAAAAAAAAAAAAAAAAAAFQ4HB/8QAFAEBAAAAAAAAAAAAAAAAAAAABf/EABkRAAIDAQAAAAAAAAAAAAAAAAAGQ4LBwv/aAAwDAQACEQMRAD8AIs4rwYU5q9DzNFbD/9k=",
  "base64",
);
const svg = (inside: string, size = 'viewBox="0 0 400 200"') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${inside}</svg>`);

describe("the lighter copy", () => {
  it("keeps a small picture's size, puts it on white, and drops what's hidden in the file", async () => {
    const sent = png(30, 20, () => [0, 0, 255, 0]);
    expect(sent.includes("Secret Street")).toBe(true);
    const made = await lighterCopy(
      "a.png",
      png(30, 20, (x) => [255, 0, 0, x < 15 ? 255 : 0]),
    );
    expect([made.width, made.height]).toEqual([30, 20]);
    expect(at(made, 2, 2)).toEqual([255, 0, 0]);
    expect(at(made, 25, 2)).toEqual([255, 255, 255]);
    expect(Buffer.from(made.png).includes("Secret")).toBe(false);
  });

  it("makes a big one smaller without losing a thin line", async () => {
    const wide = PICTURE_LIMITS.side * 2;
    const made = await lighterCopy(
      "wide.png",
      png(wide, 40, (_x, y) => (y === 21 ? [0, 0, 0] : [255, 255, 255])),
    );
    expect([made.width, made.height]).toEqual([PICTURE_LIMITS.side, 20]);
    expect(at(made, 500, 10)[0]).toBeLessThan(140);
  });

  it("turns a photo the right way up", async () => {
    expect(pictureSize(TURNED)).toMatchObject({ type: "jpeg", width: 8, height: 4, turned: 6 });
    const made = await lighterCopy("photo.jpg", TURNED);
    expect([made.width, made.height]).toEqual([4, 8]);
    // What was on the left is now at the top.
    expect(at(made, 2, 1)[0]).toBeGreaterThan(180);
    expect(at(made, 2, 6)[2]).toBeGreaterThan(180);
  });

  it("refuses one that unpacks to too much, by what it says before it's opened", async () => {
    const bomb = packed(20_000, 20_000, Buffer.alloc(10), 2);
    await expect(lighterCopy("bomb.png", bomb)).rejects.toThrow("bomb.png is too large to open");
  });

  it("says so when it isn't a picture, or is cut short", async () => {
    for (const [name, bytes] of [
      ["a.png", Buffer.from("hello")],
      ["b.jpg", TURNED.subarray(0, 30)],
      ["c.svg", Buffer.from("<svg")],
      ["d.png", packed(30, 20, Buffer.alloc(0), 2)],
    ] as const) {
      await expect(lighterCopy(name, bytes), name).rejects.toThrow(
        "isn't a picture that can be read",
      );
    }
  });

  it("draws an SVG as a picture, so nothing in it runs or loads", async () => {
    const made = await lighterCopy(
      "a.svg",
      svg(
        '<script>alert(1)</script><rect width="400" height="200" fill="#00f"/><image href="http://127.0.0.1:1/a.png" width="9" height="9"/>',
      ),
    );
    expect([made.width, made.height]).toEqual([800, 400]);
    expect(Buffer.from(made.png).toString("latin1", 1, 4)).toBe("PNG");
  });

  it("never draws an SVG at the size it asks for, or one that repeats itself without end", async () => {
    const made = await lighterCopy("big.svg", svg("<rect/>", 'width="900000" height="450000"'));
    expect([made.width, made.height]).toEqual([PICTURE_LIMITS.side, PICTURE_LIMITS.side / 2]);
    const levels = Array.from(
      { length: 9 },
      (_, i) => `<g id="a${String(i + 1)}">${`<use href="#a${String(i)}"/>`.repeat(10)}</g>`,
    ).join("");
    await expect(
      lighterCopy(
        "loop.svg",
        svg(`<defs><rect id="a0" width="1" height="1"/>${levels}</defs><use href="#a9"/>`),
      ),
    ).rejects.toThrow("isn't a picture");
  });
});

it("draws a Mermaid flowchart for a file, and says when it can't", async () => {
  const made = await diagramPng("flowchart LR\n A[Case system] --> B[Agent]");
  expect(made?.width).toBeGreaterThan(700);
  expect(await diagramPng("sequenceDiagram\n A->>B: hi")).toBeNull();
});

it("knows a picture by its name", () => {
  expect(["a.PNG", "b.jpeg", "c.svg", "d.pdf", "e.gif"].map(isPicture)).toEqual([
    ...[true, true, true, false, false],
  ]);
});
