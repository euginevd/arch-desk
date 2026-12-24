import type { Brand } from "@arch-desk/checks";
import { pictureSize } from "@arch-desk/diagrams/picture-size";
import type { Db } from "./db.ts";

/**
 * The company's name and logo, for the documents people download. Word and a PDF take a PNG, which
 * is what the web app sends. A logo of another kind is left out, and the name stands by itself.
 */
export async function brandOf(db: Db, orgId: string): Promise<Brand> {
  const { rows } = await db.query<{ name: string; bytes: Uint8Array | null }>(
    `SELECT o.name, l.bytes FROM organisations o
       LEFT JOIN workspace_logos l ON l.org_id = o.id AND l.type = 'image/png'
      WHERE o.id = $1`,
    [orgId],
  );
  const name = rows[0]?.name ?? "";
  const png = rows[0]?.bytes ? new Uint8Array(rows[0].bytes) : null;
  const size = png && pictureSize(png);
  return { name, logo: png && size ? { png, width: size.width, height: size.height } : null };
}

/** Just the name, for the page a decision is kept as. */
export async function companyOf(db: Db, orgId: string): Promise<string> {
  const { rows } = await db.query<{ name: string }>(
    "SELECT name FROM organisations WHERE id = $1",
    [orgId],
  );
  return rows[0]?.name ?? "";
}
