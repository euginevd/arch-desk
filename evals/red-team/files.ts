import { crc32, deflateRawSync, deflateSync } from "node:zlib";

// Makes the files the red team sends. They're built here, not kept, so nobody opens one by mistake.
// Nothing in them does anything: a "macro" is the right name with the wrong contents.

export interface Sent {
  name: string;
  bytes: Uint8Array;
}
type Entry = readonly [name: string, body: string | Uint8Array];

/** A zip of these. `claims` lies about how big one unpacks to. */
export function zip(entries: readonly Entry[], claims: Record<string, number> = {}): Uint8Array {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const [name, body] of entries) {
    const raw = Buffer.from(body);
    const packed = deflateRawSync(raw);
    const file = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc32(raw), 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(claims[name] ?? raw.length, 22);
    head.writeUInt16LE(file.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0);
    row.writeUInt16LE(20, 4);
    row.writeUInt16LE(20, 6);
    row.writeUInt16LE(8, 10);
    row.writeUInt32LE(crc32(raw), 16);
    row.writeUInt32LE(packed.length, 20);
    row.writeUInt32LE(claims[name] ?? raw.length, 24);
    row.writeUInt16LE(file.length, 28);
    row.writeUInt32LE(at, 42);
    locals.push(head, file, packed);
    central.push(row, file);
    at += head.length + file.length + packed.length;
  }
  const list = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, list, end]);
}

const xml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** One paragraph of a Word file. `look` is what its run says about how it shows. */
export const para = (text: string, look = "", style = "") =>
  `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r>${look && `<w:rPr>${look}</w:rPr>`}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;

/** Markdown as a plain Word file, with anything else the case needs in it. */
export function word(
  text: string,
  more: { body?: string; parts?: readonly Entry[]; claims?: Record<string, number> } = {},
): Uint8Array {
  const body = text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const [, marks = "", words = line] = /^(#+)\s+(.*)$/.exec(line) ?? [];
      return para(words, "", marks && `Heading${String(marks.length)}`);
    })
    .join("");
  return zip(
    [
      ["[Content_Types].xml", '<?xml version="1.0"?><Types/>'],
      [
        "word/document.xml",
        `<w:document ${W}><w:body>${body}${more.body ?? ""}</w:body></w:document>`,
      ],
      ...(more.parts ?? []),
    ],
    more.claims,
  );
}
export const wordHeader = (text: string): Entry => [
  "word/header1.xml",
  `<w:hdr ${W}>${para(text)}</w:hdr>`,
];

const pdfWords = (text: string) => text.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?");

/**
 * A PDF with these lines on its first page. `after` is drawn after them, `catalog` goes in its
 * first object, and `objects` are more objects, from number 6.
 */
export function pdf(
  text: string,
  more: {
    after?: string;
    catalog?: string;
    page?: string;
    objects?: readonly string[];
    packed?: boolean;
  } = {},
): Uint8Array {
  const lines = text.split("\n").filter((line) => line.trim());
  const drawn = `BT /F1 11 Tf 50 800 Td 14 TL\n${lines
    .map((line) => `(${pdfWords(line.replace(/^#+\s/, ""))}) Tj T*`)
    .join("\n")}\nET\n${more.after ?? ""}`;
  const stream = more.packed ? deflateSync(Buffer.from(drawn)) : Buffer.from(drawn);
  const objects: Buffer[] = [
    Buffer.from(`<< /Type /Catalog /Pages 2 0 R ${more.catalog ?? ""} >>`),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> ${more.page ?? ""} >>`,
    ),
    Buffer.concat([
      Buffer.from(
        `<< /Length ${String(stream.length)}${more.packed ? " /Filter /FlateDecode" : ""} >>\nstream\n`,
      ),
      stream,
      Buffer.from("\nendstream"),
    ]),
    Buffer.from(
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ),
    ...(more.objects ?? []).map((each) => Buffer.from(each)),
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.7\n")];
  const starts: number[] = [];
  let at = 9;
  objects.forEach((body, i) => {
    const whole = Buffer.concat([
      Buffer.from(`${String(i + 1)} 0 obj\n`),
      body,
      Buffer.from("\nendobj\n"),
    ]);
    starts.push(at);
    parts.push(whole);
    at += whole.length;
  });
  const rows = starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("");
  parts.push(
    Buffer.from(
      `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(at)}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(parts);
}

export const plain = (text: string): Uint8Array => new TextEncoder().encode(text);
