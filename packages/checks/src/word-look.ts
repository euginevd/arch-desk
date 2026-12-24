import { readFileSync } from "node:fs";

// How our Word files look: the app's colours and fonts, with the
// company's own logo (packages/ui/styles/tokens.css). The
// fonts go inside each file, because few computers have them. A Word that won't load them uses
// Georgia and Calibri.

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const INK = "1B2322";
const INK_SOFT = "36403E";
export const INK_2 = "56615E";
const LINE = "E3E8E6";
const LINE_3 = "CCD5D2";
const SOFT = "EFF3F1";
const PAPER = "F7F9F8";
/** For words, and for marks beside them. */
export const TEAL_WORDS = "0B6B74";
const TEAL = "17909A";
const TEAL_TINT = "E3F0F0";
const TEAL_EDGE = "B5D8D9";

/** Lengths are in twentieths of a point, as Word has them. */
export const MARGIN = 1134;
/** An A4 page, less its margins. */
export const WIDTH = 11906 - 2 * MARGIN;
export const ROW = 440;
export const PLACE = 4200;

const file = (name: string) => readFileSync(new URL(`../word/${name}`, import.meta.url));
/** The same fonts as they are, for a PDF. */
export const plainFonts = () => ({
  headings: file("Newsreader-Regular.ttf"),
  words: file("PlusJakartaSans-Regular.ttf"),
  bold: file("PlusJakartaSans-Bold.ttf"),
});

/** Word only takes a font whose first 32 bytes are mixed with a key, which it's then given. */
export function fontBytes({ source, key }: { source: string; key: string }): Uint8Array {
  const bytes = Buffer.from(file(source));
  const mix = Buffer.from(key.replaceAll("-", ""), "hex").reverse();
  for (let i = 0; i < 32; i++) bytes[i] = (bytes[i] ?? 0) ^ (mix[i % 16] ?? 0);
  return bytes;
}
const font = (name: string, slot: "Regular" | "Bold", source: string, key: string) => ({
  name,
  slot,
  source,
  key,
  path: `fonts/${source.replace(".ttf", ".odttf")}`,
});
const HEADINGS = "Newsreader";
const WORDS = "Plus Jakarta Sans";
export const FONTS = [
  font(HEADINGS, "Regular", "Newsreader-Regular.ttf", "6D0A2B51-7C1E-4F39-9A45-1B7E0C52D801"),
  font(WORDS, "Regular", "PlusJakartaSans-Regular.ttf", "6D0A2B51-7C1E-4F39-9A45-1B7E0C52D802"),
  font(WORDS, "Bold", "PlusJakartaSans-Bold.ttf", "6D0A2B51-7C1E-4F39-9A45-1B7E0C52D803"),
];

const embedded = (name: string) =>
  FONTS.map((each, i) =>
    each.name === name
      ? `<w:embed${each.slot} r:id="rId${String(i + 1)}" w:fontKey="{${each.key}}"/>`
      : "",
  ).join("");
export const FONT_TABLE = `${HEAD}<w:fonts ${W} ${R}><w:font w:name="${HEADINGS}"><w:altName w:val="Georgia"/><w:charset w:val="00"/><w:family w:val="roman"/><w:pitch w:val="variable"/>${embedded(HEADINGS)}</w:font><w:font w:name="${WORDS}"><w:altName w:val="Calibri"/><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/>${embedded(WORDS)}</w:font></w:fonts>`;

export const SETTINGS = `${HEAD}<w:settings ${W}><w:embedTrueTypeFonts/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-AU"/></w:settings>`;

const fonts = (name: string) =>
  `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${name}" w:cs="${name}"/>`;
/** Sizes are in half points. */
const letters = (size: number, colour: string, { bold = false, family = "" } = {}) =>
  `${family && fonts(family)}${bold ? "<w:b/>" : '<w:b w:val="0"/>'}<w:color w:val="${colour}"/><w:sz w:val="${String(size)}"/><w:szCs w:val="${String(size)}"/>`;
const space = (before: number, after: number, line = 276) =>
  `<w:spacing w:before="${String(before)}" w:after="${String(after)}" w:line="${String(line)}" w:lineRule="auto"/>`;
const edge = (side: string, colour: string, size = 4, gap = 0, kind = "single") =>
  `<w:${side} w:val="${kind}" w:sz="${String(size)}" w:space="${String(gap)}" w:color="${colour}"/>`;
const fill = (colour: string) => `<w:shd w:val="clear" w:color="auto" w:fill="${colour}"/>`;

const paragraph = (id: string, name: string, own: string, words: string, next = "") =>
  `<w:style w:type="paragraph" ${/^(heading|List)/.test(name) ? "" : 'w:customStyle="1" '}w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${next && `<w:next w:val="${next}"/>`}<w:qFormat/><w:pPr>${own}</w:pPr><w:rPr>${words}</w:rPr></w:style>`;
const character = (id: string, name: string, words: string) =>
  `<w:style w:type="character" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:rPr>${words}</w:rPr></w:style>`;
const table = (id: string, borders: string, padding: number, rest = "") =>
  `<w:style w:type="table" w:customStyle="1" w:styleId="${id}"><w:name w:val="${id}"/><w:tblPr><w:tblBorders>${borders}</w:tblBorders><w:tblCellMar><w:top w:w="${String(padding)}" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="${String(padding)}" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>${rest}</w:style>`;

const heading = (level: number, own: string, words: string) =>
  paragraph(
    `Heading${String(level)}`,
    `heading ${String(level)}`,
    `<w:keepNext/><w:keepLines/>${own}<w:outlineLvl w:val="${String(level - 1)}"/>`,
    words,
    "Normal",
  );
/** A shaded box with a teal edge. Two in a row share one box. */
const NOTE = `<w:pBdr>${edge("top", TEAL_TINT, 4, 5)}${edge("left", TEAL, 18, 8)}${edge("bottom", TEAL_TINT, 4, 5)}</w:pBdr>${fill(TEAL_TINT)}${space(60, 240)}<w:ind w:left="200"/>`;
export const JOINED = space(60, 60);

export const STYLES = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>${fonts(WORDS)}<w:color w:val="${INK}"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-AU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[
  heading(1, space(120, 280, 288), letters(60, INK, { family: HEADINGS })),
  heading(
    2,
    `<w:pBdr>${edge("top", LINE_3, 6, 12)}</w:pBdr>${space(360, 140, 240)}`,
    letters(36, INK, { family: HEADINGS }),
  ),
  heading(3, space(280, 100), letters(23, TEAL_WORDS, { bold: true })),
  ...[4, 5, 6].map((level) => heading(level, space(200, 80), letters(20, INK, { bold: true }))),
  paragraph("Guide", "Guide", `<w:keepNext/>${NOTE}`, letters(18, INK_SOFT)),
  paragraph("Example", "Example", `<w:keepNext/>${NOTE}`, letters(18, INK_2)),
  paragraph(
    "PlaceWords",
    "Place words",
    `${space(0, 0)}<w:jc w:val="center"/>`,
    letters(18, INK_2),
  ),
  paragraph("TableHead", "Table head", space(0, 0, 252), letters(17, INK_SOFT, { bold: true })),
  paragraph("TableWords", "Table words", space(0, 0, 264), letters(18, INK)),
  paragraph("AfterTable", "After table", space(0, 0, 200), '<w:sz w:val="16"/>'),
  paragraph(
    "ListBullet",
    "List Bullet",
    `<w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:after="60"/>`,
    "",
  ),
  paragraph("ListNumber", "List Number", `<w:spacing w:after="60"/>`, ""),
  paragraph(
    "Code",
    "Code",
    `${fill(SOFT)}<w:spacing w:after="0"/>`,
    `${fonts("Consolas")}<w:sz w:val="17"/>`,
  ),
  paragraph("PageEdge", "Page edge", space(0, 0, 240), letters(16, INK_2)),
  character("CodeWords", "Code words", fonts("Consolas")),
  character("NoteLabel", "Note label", `<w:b/><w:color w:val="${TEAL_WORDS}"/>`),
  character("TitleKind", "Title kind", letters(22, TEAL_WORDS, { bold: true, family: WORDS })),
  character("DocumentName", "Document name", ""),
  character("DocumentVersion", "Document version", ""),
  table(
    "Grid",
    edge("top", TEAL, 8) + edge("bottom", LINE_3) + edge("insideH", LINE) + edge("insideV", LINE),
    70,
    `<w:tblStylePr w:type="firstRow"><w:tcPr>${fill(SOFT)}</w:tcPr></w:tblStylePr>`,
  ),
  table("Facts", edge("top", LINE_3) + edge("bottom", LINE_3) + edge("insideH", LINE), 70),
  table(
    "Place",
    ["top", "left", "bottom", "right"]
      .map((side) => edge(side, TEAL_EDGE, 8, 0, "dashed"))
      .join(""),
    120,
  ),
].join("")}</w:styles>`;

/** The side of a table of questions. */
export const SIDE = fill(PAPER);

const words = (text: string, props = "") =>
  `<w:r>${props && `<w:rPr>${props}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r>`;
/** Something Word works out, and what it says until then. */
const field = (code: string, now: string) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${words(now)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const RIGHT = `<w:pPr><w:pStyle w:val="PageEdge"/><w:tabs><w:tab w:val="right" w:pos="${String(WIDTH)}"/></w:tabs><w:textAlignment w:val="center"/></w:pPr>`;

/** Whose document it is. */
export interface Brand {
  name: string;
  logo: { png: Uint8Array; width: number; height: number } | null;
}

/** How big a logo is at the top of a page, in points: 24 high, or less when it's a wide one. */
export function logoSize({ width, height }: { width: number; height: number }) {
  const by = Math.min(24 / height, 110 / width);
  return { width: width * by, height: height * by };
}
/** The file's own units in a point. */
const POINT = 12700;
/** A picture in a line. `link` is its relationship, and its size is in the file's own units. */
/** How a diagram we drew is named, so it isn't taken for one of theirs when the file comes back. */
export const DRAWN_FROM_TEXT = "drawn from the text under it";

export function drawing(
  link: string,
  name: string,
  at: number,
  wide: number,
  high: number,
): string {
  const [id, cx, cy] = [at, Math.round(wide), Math.round(high)].map(String);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${name}" descr="${name}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${link}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}
export const DRAWING =
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

/**
 * The top of a page: the company's logo and name, then the document's name and version. Both follow the document, so
 * changing them there changes them here.
 */
export const header = ({
  version,
  name = "",
  company,
  logo,
}: {
  version: string;
  name?: string;
  /** Escaped already, like the other two. */
  company: string;
  logo: Brand["logo"];
}) => {
  const size = logo && logoSize(logo);
  const picture = size
    ? drawing("rId1", "Company logo", 1, size.width * POINT, size.height * POINT)
    : "";
  return `${HEAD}<w:hdr ${W} ${R} ${DRAWING}><w:p>${RIGHT}${picture}${company && words(`${picture && "  "}${company}`, `<w:b/><w:color w:val="${INK}"/><w:sz w:val="20"/>`)}<w:r><w:tab/></w:r>${name && field('STYLEREF "Document name"', name)}${name && version && words("   |   ")}${version && words("Version ") + field('STYLEREF "Document version"', version)}</w:p></w:hdr>`;
};

export const footer = (template: string) =>
  `${HEAD}<w:ftr ${W}><w:p>${RIGHT}${template && words(template)}<w:r><w:tab/></w:r>${words("Page ")}${field("PAGE", "1")}${words(" of ")}${field("NUMPAGES", "1")}</w:p></w:ftr>`;
