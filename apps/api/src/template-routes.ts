import {
  type Template,
  templateById,
  templatePrompt,
  TEMPLATES,
  templateText,
  wordFile,
} from "@arch-desk/checks";
import { param } from "./work.ts";
import type { On, WorkContext } from "./work.ts";

// The templates people start a document from, to download as Markdown or Word. Everyone in every
// organisation gets the same ones, and none of them holds a rule.

export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function templateRoutes(on: On) {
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

  on("GET", "/templates", "templates.read", (c) =>
    c.json(
      TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        about: template.about,
        prompt: templatePrompt(template),
      })),
    ),
  );
  on("GET", "/templates/:id/markdown", "templates.read", (c) => {
    const template = templateById(param(c, "id"));
    return template ? send(c, template, "md", templateText(template)) : missing(c);
  });
  on("GET", "/templates/:id/word", "templates.read", (c) => {
    const template = templateById(param(c, "id"));
    return template ? send(c, template, "docx", wordFile(templateText(template))) : missing(c);
  });
}
