// Reads how big a PNG or a JPEG says it is before anything unpacks it, and which way up a photo goes.

export interface PictureSize {
  type: "png" | "jpeg";
  width: number;
  height: number;
  /** How a camera held it, from 1 to 8 (Exif's Orientation). 1 is the right way up. */
  turned: number;
}

export function pictureSize(bytes: Uint8Array): PictureSize | null {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (file.readUInt32BE(0) === 0x89504e47 && file.toString("latin1", 12, 16) === "IHDR") {
      const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
      return width && height ? { type: "png", width, height, turned: 1 } : null;
    }
    return file.readUInt16BE(0) === 0xffd8 ? jpeg(file) : null;
  } catch {
    // It ends before it says.
    return null;
  }
}

function jpeg(file: Buffer): PictureSize | null {
  let turned = 1;
  let at = 2;
  for (;;) {
    if (file.readUInt8(at) !== 0xff) return null;
    const mark = file.readUInt8(at + 1);
    if (mark === 0xff) {
      at++;
      continue;
    }
    const length = file.readUInt16BE(at + 2);
    if (length < 2) return null;
    // The frame: C0 to CF, less the three that hold tables.
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
      const [height, width] = [file.readUInt16BE(at + 5), file.readUInt16BE(at + 7)];
      return width && height ? { type: "jpeg", width, height, turned } : null;
    }
    // The picture's own data starts, and nothing said how big it is.
    if (mark === 0xda || mark === 0xd9) return null;
    if (mark === 0xe1 && file.toString("latin1", at + 4, at + 10) === "Exif\0\0") {
      turned = orientation(file.subarray(at + 10, at + 2 + length));
    }
    at += 2 + length;
  }
}

function orientation(tiff: Buffer): number {
  try {
    const small = tiff.toString("latin1", 0, 2) === "II";
    const two = (at: number) => (small ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const start = small ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < Math.min(two(start), 200); i++) {
      const entry = start + 2 + i * 12;
      if (two(entry) !== 0x0112) continue;
      const value = two(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  } catch {
    // Exif that's cut short says nothing.
  }
  return 1;
}
