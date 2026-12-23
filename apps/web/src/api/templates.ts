/* The blank documents people start from, to download as Markdown or Word. */
import { z } from "zod";
import { at, type Call } from "./client";

export const TemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  about: z.string(),
  /** Goes up when its words or headings change. */
  version: z.string(),
  /**
   * The template with instructions in front, for the AI tool their organisation approves. null when
   * an administrator has turned copying off.
   */
  prompt: z.string().nullable(),
});
export type Template = z.infer<typeof TemplateSchema>;

/** A plain link: the browser sends the session cookie and saves the file. */
export const templateUrl = (id: string, type: "markdown" | "word") =>
  `/api/work${at("/templates", id, type)}`;

export const createTemplates = (call: Call) => ({
  list: async () => z.array(TemplateSchema).parse(await call("/templates")),
});
export type TemplatesApi = ReturnType<typeof createTemplates>;
