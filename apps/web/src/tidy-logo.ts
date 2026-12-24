import { ApiError } from "./api";

/** The longest side a logo is kept at. It's shown small, so more would only be slower. */
const LONGEST = 512;
/** The server's own limit for the picture it keeps. */
const MOST_BYTES = 250 * 1024;
/** A photo straight off a phone still fits. */
const MOST_PICKED = 20 * 1024 * 1024;
/** How different a pixel is from the background before it counts as part of the logo. */
const SAME = 12;

const read = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => {
      reject(new Error("unreadable"));
    };
    reader.readAsDataURL(file);
  });

function sheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const paint = canvas.getContext("2d", { willReadFrequently: true });
  if (!paint) throw new Error("no canvas");
  paint.imageSmoothingQuality = "high";
  return { canvas, paint };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What's left of a picture without the empty edges: see-through ones, or all one colour. */
export function inside(data: Uint8ClampedArray, width: number, height: number): Box {
  const at = (x: number, y: number) => (y * width + x) * 4;
  const of = (i: number, part: number) => data[i + part] ?? 0;
  const empty = (i: number) =>
    of(i, 3) < SAME ||
    (of(0, 3) >= SAME && [0, 1, 2, 3].every((part) => Math.abs(of(i, part) - of(0, part)) <= SAME));
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (empty(at(x, y))) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return { x: 0, y: 0, width, height };
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Any picture this browser can open, as a PNG that's ready to use: the empty edges trimmed, and no
 * bigger than it needs to be. It says what's wrong in words for the person.
 */
export async function tidyLogo(file: File): Promise<Blob> {
  if (file.size > MOST_PICKED) throw new ApiError(0, "That's too big. Pick a picture under 20 MB.");
  const picture = new Image();
  try {
    picture.src = await read(file);
    await picture.decode();
  } catch {
    throw new ApiError(0, "We couldn't open that as a picture. Try a PNG, JPEG or SVG.");
  }
  // A drawing may not say how big it is, and it's as sharp at any size.
  const drawing = file.type === "image/svg+xml";
  const [wide, high] = [picture.naturalWidth || LONGEST, picture.naturalHeight || LONGEST];
  const fit = (LONGEST * 2) / Math.max(wide, high);
  const by = drawing ? fit : Math.min(1, fit);
  const whole = sheet(wide * by, high * by);
  whole.paint.drawImage(picture, 0, 0, whole.canvas.width, whole.canvas.height);
  const { width, height } = whole.canvas;
  const part = inside(whole.paint.getImageData(0, 0, width, height).data, width, height);
  // A photo with a lot in it can still be too heavy, so it gets smaller until it isn't.
  for (let longest = LONGEST; longest >= 64; longest /= 2) {
    const small = Math.min(1, longest / Math.max(part.width, part.height));
    const { canvas, paint } = sheet(part.width * small, part.height * small);
    const { x, y } = part;
    paint.drawImage(whole.canvas, x, y, part.width, part.height, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    if (png && png.size <= MOST_BYTES) return png;
  }
  throw new ApiError(0, "We couldn't make that small enough. Try a simpler picture.");
}
