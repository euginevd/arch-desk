import { FileText } from "lucide-react";
import { type ReviewedDesign, originalUrl } from "../../api";

/** What the design was written from, as it came, and who said this version is right. */
export function DesignOrigin({ page }: { page: ReviewedDesign }) {
  const { source, files, submittedBy } = page;
  const document = source.kind === "repo" ? null : source;
  if (!files.length && !document?.confirmed) return null;
  return (
    <p className="design-origin">
      {document?.confirmed && (
        <span>
          {document.rewritten && "The desk wrote it into the solution design template"}
          {document.rewritten && document.template && ` v${document.template}`}
          {document.rewritten && ". "}
          {submittedBy.name} confirmed it's correct.
        </span>
      )}
      {!page.textDeleted &&
        files.map((file) => (
          <a
            key={file.sha256}
            href={originalUrl(page.id, page.shown, file.sha256)}
            download={file.name}
          >
            <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
            {files.length > 1 ? `Original: ${file.name}` : "The original"}
          </a>
        ))}
    </p>
  );
}
