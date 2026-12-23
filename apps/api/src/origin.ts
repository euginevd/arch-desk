import { inWords } from "./board.ts";

// Where a review came from, when it wasn't made here: a coding agent, whose file someone loaded
// (saved-reviews.ts). Every page, record and file that shows such a review says so with this.

export interface Origin {
  /** The coding agent and its plugin's version, as the file gives them. */
  tool: string;
  toolVersion: string;
  /** The models' names, as the coding agent gave them. Told, not checked. */
  models: string[];
  /** Which version of the design it was in the coding agent. */
  version: number;
  loadedBy: string;
  loadedAt: string;
  rules: { used: number; inUse: number };
  /** Where it came from, in words for every place that shows it. */
  says: string;
  /** Set when it used rules that weren't the published version. */
  rulesNote: string | null;
}

/** What the database hands back for one. */
export type OriginRow = Omit<Origin, "says" | "rulesNote">;

/** A model's name as a record and a page show it. */
export const toldModel = (model: string) => {
  const note = " (told by a coding agent, not checked)";
  return `${model.slice(0, 300 - note.length)}${note}`;
};

export const rulesNote = ({ used, inUse }: Origin["rules"]): string | null =>
  used === inUse
    ? null
    : `It used rules version ${String(used)}, which wasn't the published version. Version ${String(inUse)} was in use when it was loaded.`;

const originOf = (column: "id" | "review_id") => `
  (SELECT jsonb_build_object(
            'tool', o.tool, 'toolVersion', o.tool_version, 'models', o.models,
            'version', o.design_version, 'loadedBy', op.name, 'loadedAt', o.loaded_at,
            'rules', jsonb_build_object('used', ov.rules_version, 'inUse', o.rules_in_use))
     FROM loaded_reviews o
     JOIN design_reviews ov ON ov.id = o.review_id
     JOIN people op ON op.id = o.loaded_by
    WHERE o.review_id = r.${column}) AS origin`;
/** One more column for a query on design_reviews or decision_records, when the table is called r. */
export const ORIGIN_OF_REVIEW = originOf("id");
export const ORIGIN_OF_RECORD = originOf("review_id");

export const toOrigin = (row: OriginRow | null): Origin | null =>
  row && {
    ...row,
    loadedAt: new Date(row.loadedAt).toISOString(),
    says: `This review was made in a coding agent and loaded by ${row.loadedBy}. It says it used ${row.tool} with the model ${inWords(row.models)}. That was told, not checked.`,
    rulesNote: rulesNote(row.rules),
  };
