import { inflateRawSync } from "node:zlib";

// The parts of a zip, such as a Word file. Nothing is unpacked until it's asked for, and each one has
// a limit, so a small file can't fill the server.

export interface Part {
  name: string;
  /** How big it says it is once it's unpacked. */
  size: number;
  open: (most: number) => Buffer;
}

/** Every part, or null when it isn't a zip that can be read. */
export function partsOf(bytes: Uint8Array): Part[] | null {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > zip.length) return null;
  const parts: Part[] = [];
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) return null;
    const nameEnd = at + 46 + zip.readUInt16LE(at + 28);
    const [method, packed, size, start] = [
      zip.readUInt16LE(at + 10),
      zip.readUInt32LE(at + 20),
      zip.readUInt32LE(at + 24),
      zip.readUInt32LE(at + 42),
    ];
    parts.push({
      name: zip.toString("utf8", at + 46, nameEnd),
      size,
      open(most) {
        const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
        const body = zip.subarray(from, from + packed);
        return method === 0
          ? body.subarray(0, most)
          : inflateRawSync(body, { maxOutputLength: most });
      },
    });
    at = nameEnd + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return parts;
}
