// The parts of pdfmake we use. Its published types bring in the browser's own, which the server
// doesn't have.
declare module "pdfmake" {
  type Margins = [left: number, top: number, right: number, bottom: number];
  interface Look {
    font?: string;
    fontSize?: number;
    bold?: boolean;
    color?: string;
    fillColor?: string;
    alignment?: "left" | "right" | "center";
    lineHeight?: number;
    margin?: Margins;
    width?: number | "auto" | "*";
    markerColor?: string;
    headlineLevel?: number;
    preserveLeadingSpaces?: boolean;
    characterSpacing?: number;
  }
  export interface TableLayout {
    hLineWidth?: (line: number, node: { table: { body: unknown[][] } }) => number;
    vLineWidth?: () => number;
    hLineColor?: () => string;
    paddingLeft?: () => number;
    paddingRight?: () => number;
    paddingTop?: () => number;
    paddingBottom?: () => number;
  }
  export type TableCell = Look & { text: Words };
  export type Run = Look & { text: string };
  type Words = string | Run[];
  export type Content = Look &
    (
      | { text: Words }
      | { ol: Content[] }
      | { ul: Content[] }
      | { image: string; fit?: [number, number] }
      | { columns: Content[] }
      | {
          table: {
            widths: (string | number)[];
            body: TableCell[][];
            headerRows?: number;
            dontBreakRows?: boolean;
          };
          layout?: TableLayout;
        }
    );
  interface Document {
    info: { title: string; creator: string; producer: string };
    pageSize: "A4";
    pageMargins: Margins;
    defaultStyle: Look;
    header: Content;
    footer: (page: number, pages: number) => Content;
    content: Content[];
    pageBreakBefore: (
      node: { headlineLevel?: number },
      around: { getFollowingNodesOnPage: () => unknown[] },
    ) => boolean;
  }
  const pdfmake: {
    setFonts: (fonts: Record<string, Record<string, string | Uint8Array>>) => void;
    setUrlAccessPolicy: (allow: (url: string) => boolean) => void;
    setLocalAccessPolicy: (allow: (path: string) => boolean) => void;
    createPdf: (document: Document) => { getBuffer: () => Promise<Uint8Array> };
  };
  export default pdfmake;
}
