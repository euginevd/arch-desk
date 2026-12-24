import { wordPictures } from "@arch-desk/checks";
import { flowchart } from "@arch-desk/diagrams";
import { BadPicture, isPicture, lighterCopy, type Picture } from "@arch-desk/diagrams/picture";
import { z } from "zod";
import type { Db } from "./db.ts";
import { DesignRefused } from "./designs.ts";
import type { drafts } from "./drafts.ts";
import { inputGate } from "./gate.ts";
import { enqueue } from "./jobs.ts";
import type { Worker } from "./roles.ts";
import { secret } from "./vault.ts";

// The pictures in a draft: sent on their own, or found in a Word file. Desk can redraw one as a
// diagram that's kept as text, and the person checks the two side by side before it goes in. The
// file is never shown as it came. What people see is a PNG we made from it (packages/diagrams).

/** The job that reads one. Its ref is the picture's id. */
export const DRAFT_PICTURE = "draft-picture";
export const MOST_PICTURES = 10;
/** Smaller than this in a document, it's an icon or a logo. */
const SMALLEST = { width: 200, height: 100 } as const;

export interface Drawn {
  /** The diagram as Mermaid text. */
  code: string;
  /** What Desk couldn't read, or had to guess. */
  unsure: string[];
}
export type PictureStatus = "new" | "cannot" | "reading" | "drawn" | "used" | "kept" | "failed";
export interface DraftPicture {
  id: string;
  name: string;
  /** The heading it was under. */
  under: string | null;
  status: PictureStatus;
  drawn: Drawn | null;
  problem: string | null;
}
interface PictureRow extends DraftPicture {
  draft_id: string;
}
const COLUMNS = "id, draft_id, name, under, status, drawn, problem";

/** A picture that's ready to keep, or the name of one that can't be opened. */
export interface Taken {
  name: string;
  under: string | null;
  picture: Picture | null;
}

const isWord = (name: string) => /\.docx$/i.test(name);

/** Every picture in some files. One sent on its own has to open. One in a document is passed over. */
export async function picturesIn(
  files: readonly { name: string; bytes: Uint8Array }[],
): Promise<Taken[]> {
  const taken: Taken[] = [];
  for (const { name, bytes } of files) {
    if (taken.length >= MOST_PICTURES) break;
    if (isPicture(name)) {
      taken.push({ name, under: null, picture: await lighterCopy(name, bytes) });
    } else if (isWord(name)) {
      const { pictures, cannot } = wordPictures(bytes, MOST_PICTURES - taken.length);
      for (const each of pictures) {
        const at = { name: `${each.name} in ${name}`.slice(-300), under: each.under };
        try {
          const picture = await lighterCopy(each.name, each.bytes);
          const small = picture.width < SMALLEST.width || picture.height < SMALLEST.height;
          if (!small) taken.push({ ...at, picture });
        } catch (error) {
          if (!(error instanceof BadPicture)) throw error;
          taken.push({ ...at, picture: null });
        }
      }
      for (const each of cannot) {
        const at = { name: `${each.name} in ${name}`.slice(-300), under: each.under };
        taken.push({ ...at, picture: null });
      }
    }
  }
  return taken;
}

const isId = (id: string) => z.uuid().safeParse(id).success;
const missing = () => new DesignRefused("missing", "No such picture.");
const MERMAID = /```mermaid\n[\s\S]*?\n```\n*/;
const PLACEHOLDER = /^The diagram is a picture in the attached file\.$/;

export function draftPictures(db: Db, store: ReturnType<typeof drafts>) {
  const gate = inputGate(db);

  /** All of a draft's pictures. `view` refuses anyone but the draft's owner. */
  async function list(who: Worker, draft: string): Promise<DraftPicture[]> {
    await store.view(who, draft);
    const { rows } = await db.query<PictureRow>(
      `SELECT ${COLUMNS} FROM draft_pictures WHERE draft_id = $1 AND org_id = $2 ORDER BY position`,
      [draft, who.orgId],
    );
    return rows.map(({ id, name, under, status, drawn, problem }) => ({
      ...{ id, name, under, status, drawn, problem },
    }));
  }
  async function one(who: Worker, draft: string, id: string): Promise<DraftPicture> {
    const found = isId(id) && (await list(who, draft)).find((each) => each.id === id);
    if (!found) throw missing();
    return found;
  }
  const set = (id: string, status: PictureStatus, tx: Db = db) =>
    tx.query("UPDATE draft_pictures SET status = $2, problem = NULL WHERE id = $1", [id, status]);

  return {
    list,

    /** Keeps some pictures with a draft. `files` are the ones to attach, when they aren't already. */
    async add(
      who: Worker,
      draft: string,
      taken: readonly Taken[],
      files: readonly { name: string; sha256: string; bytes: number }[] = [],
    ): Promise<void> {
      await store.view(who, draft);
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ files: { name: string }[] }>(
          "SELECT files FROM solution_drafts WHERE id = $1 FOR UPDATE",
          [draft],
        );
        const has = rows[0]?.files ?? [];
        const { rows: now } = await tx.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM draft_pictures WHERE draft_id = $1",
          [draft],
        );
        if ((now[0]?.n ?? 0) + taken.length > MOST_PICTURES) {
          throw new DesignRefused(
            "too-many",
            `A draft can have ${String(MOST_PICTURES)} pictures at most.`,
          );
        }
        if (files.some((file) => has.some((each) => each.name === file.name))) {
          throw new DesignRefused("wrong", "There's a file with that name already.");
        }
        for (const { name, under, picture } of taken) {
          await tx.query(
            `INSERT INTO draft_pictures (draft_id, org_id, name, under, png, status)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              ...[draft, who.orgId, name, secret(under)],
              secret(picture && Buffer.from(picture.png).toString("base64")),
              picture ? "new" : "cannot",
            ],
          );
        }
        if (taken.length) {
          await tx.query(
            `UPDATE solution_drafts SET pictures = true, files = $2::jsonb, updated_at = now()
              WHERE id = $1`,
            [draft, JSON.stringify([...has, ...files])],
          );
        }
      });
    },

    /** The PNG people see. */
    async png(who: Worker, draft: string, id: string): Promise<Uint8Array> {
      await one(who, draft, id);
      const { rows } = await db.query<{ png: string | null }>(
        "SELECT png FROM draft_pictures WHERE id = $1",
        [id],
      );
      if (!rows[0]?.png) throw missing();
      return Buffer.from(rows[0].png, "base64");
    },

    /** Asks Desk to redraw one. Code can't look inside a picture, so the person has to ask. */
    async redraw(who: Worker, draft: string, id: string): Promise<void> {
      const { status } = await one(who, draft, id);
      if (status === "cannot") throw new DesignRefused("wrong", "That picture can't be opened.");
      if (status === "reading") return;
      await store.canAsk(who, draft);
      await db.transaction(async (tx) => {
        await set(id, "reading", tx);
        await enqueue(tx, { orgId: who.orgId, kind: DRAFT_PICTURE, ref: id });
      });
    },

    /** Stays a picture in the attached file. */
    async keep(who: Worker, draft: string, id: string): Promise<void> {
      const { status } = await one(who, draft, id);
      if (status === "reading") throw new DesignRefused("not-ready", "Desk is still drawing it.");
      await set(id, "kept");
    },

    /** The person has checked the drawing, and it goes in the design's Diagram section as text. */
    async use(who: Worker, draft: string, id: string, code: string): Promise<void> {
      const { status } = await one(who, draft, id);
      if (status !== "drawn")
        throw new DesignRefused("not-ready", "The desk hasn't drawn that one.");
      if (!flowchart(code) || code.includes("```")) {
        throw new DesignRefused(
          "wrong",
          "That isn't a diagram that can be drawn. Check its lines.",
        );
      }
      // These words were in a picture until now, so nothing has looked at them yet.
      await gate.words(who, "draft", code);
      const now = await store.view(who, draft);
      if (now.turns.at(-1)?.status === "waiting") {
        throw new DesignRefused("not-ready", "Desk is still writing. Try again when it's done.");
      }
      const section = now.sections.find((each) => each.id === "diagram");
      if (section?.state === "in-document") {
        throw new DesignRefused(
          "wrong",
          "Your document has a Diagram section already. Have Desk write it into the template first.",
        );
      }
      const said = section?.text ?? "";
      const block = `\`\`\`mermaid\n${code.trim()}\n\`\`\``;
      // The words under a diagram stay. A diagram or a note about a picture gives way to this one.
      const rest = PLACEHOLDER.test(said.trim()) ? "" : said.replace(MERMAID, "").trim();
      await store.write(who, draft, "diagram", {
        text: [block, rest].filter(Boolean).join("\n\n"),
      });
      await set(id, "used");
    },
  };
}
