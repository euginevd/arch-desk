// For tests in any package that reads files.

/** A one-page PDF, each line given as its size, its height on the page and its words. */
export function onePage(lines: string[]): Uint8Array {
  const drawn = lines
    .map((line) => {
      const [size = "", y = "", ...words] = line.split(" ");
      return `BT /F1 ${size} Tf 72 ${y} Td (${words.join(" ")}) Tj ET`;
    })
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(drawn.length)} >>\nstream\n${drawn}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((body, i) => {
    const start = out.length;
    out += `${String(i + 1)} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const table = out.length;
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const start of at) out += `${String(start).padStart(10, "0")} 00000 n \n`;
  out += `trailer << /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(table)}\n%%EOF`;
  return new TextEncoder().encode(out);
}
