import {
  type Template,
  templateById,
  templatePrompt,
  TEMPLATES,
  templateText,
  wordFile,
} from "@arch-desk/checks";
import { brandOf } from "./brand.ts";
import type { Db } from "./db.ts";
import { param } from "./work.ts";
import type { On, WorkContext } from "./work.ts";

// The templates people start a document from, to download as Markdown or Word. Every organisation
// gets the same words with its own name and logo on them, and none of them holds a rule.

export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function templateRoutes(on: On, db: Db) {
  const missing = (c: WorkContext) => c.json({ error: "No such template." }, 404);
  const send = (
    c: WorkContext,
    template: Template,
    type: "md" | "docx",
    body: string | Uint8Array<ArrayBuffer>,
  ) => {
    c.header("Content-Disposition", `attachment; filename="${template.file} template.${type}"`);
    c.header("Content-Type", type === "md" ? "text/markdown; charset=utf-8" : WORD_TYPE);
    return c.body(body);
  };

  on("GET", "/templates", "templates.read", async (c) => {
    const { rows } = await db.query<{ copy_prompt: boolean }>(
      "SELECT copy_prompt FROM organisations WHERE id = $1",
      [c.get("worker").orgId],
    );
    const copies = rows[0]?.copy_prompt ?? false;
    return c.json(
      TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        about: template.about,
        version: template.version,
        /** null when the organisation has turned copying off. */
        prompt: copies ? templatePrompt(template) : null,
      })),
    );
  });
  on("GET", "/templates/:id/markdown", "templates.read", (c) => {
    const template = templateById(param(c, "id"));
    return template ? send(c, template, "md", templateText(template)) : missing(c);
  });
  on("GET", "/templates/:id/word", "templates.read", async (c) => {
    const template = templateById(param(c, "id"));
    if (!template) return missing(c);
    const brand = await brandOf(db, c.get("worker").orgId);
    return send(c, template, "docx", wordFile(templateText(template), undefined, brand));
  });
}
