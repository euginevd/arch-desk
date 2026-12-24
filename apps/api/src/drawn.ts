import type { Drawn, DrawnDiagram } from "@arch-desk/checks";
import { diagramPng } from "@arch-desk/diagrams/picture";

/** The most diagrams one copy gets drawn. Any past it keep their words. */
const MOST = 12;

/** Every Mermaid diagram in a document that can be drawn, for a copy of it in Word or PDF. */
export async function drawnIn(text: string): Promise<Drawn> {
  const drawn = new Map<string, DrawnDiagram>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && drawn.size < MOST; i++) {
    const fence = /^\s{0,3}(```+|~~~+)\s*mermaid\b/i.exec(lines[i] ?? "")?.[1];
    if (!fence) continue;
    const code: string[] = [];
    for (i++; i < lines.length && !lines[i]?.trim().startsWith(fence); i++) {
      code.push(lines[i] ?? "");
    }
    const words = code.join("\n");
    const picture = await diagramPng(words);
    if (picture) drawn.set(words, picture);
  }
  return drawn;
}

/** The code of the first Mermaid diagram in a document, or nothing when it has none. */
export const diagramIn = (text: string): string =>
  /^ {0,3}```+[ \t]*mermaid[^\n]*\n([\s\S]*?)^ {0,3}```/im.exec(text)?.[1] ?? "";
