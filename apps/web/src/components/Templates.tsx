import { ErrorNotice, Skeleton } from "@arch-desk/ui";
import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { type Template, type TemplatesApi, templateUrl } from "../api";
import { useLoaded } from "../use-loaded";
import "./Templates.css";

/** Blank documents to start from. Each one downloads in one click, and nothing here needs the chat. */
export function Templates({ api }: { api: TemplatesApi }) {
  const { data: templates, error } = useLoaded(api.list);
  return (
    <aside className="templates" aria-labelledby="templates-title">
      <h2 id="templates-title">Templates</h2>
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !templates ? (
        <Skeleton rows={4} />
      ) : (
        <ul>
          {templates.map((each, i) => (
            <Row key={each.id} template={each} copies={i === 0} />
          ))}
        </ul>
      )}
    </aside>
  );
}

const TYPES = [
  { type: "markdown", label: "Markdown" },
  { type: "word", label: "Word" },
] as const;

function Row({ template, copies }: { template: Template; copies: boolean }) {
  const { prompt } = template;
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  return (
    <li>
      <b>{template.name}</b>
      <small>{template.about}</small>
      <span className="templates-files">
        {TYPES.map(({ type, label }) => (
          <a
            key={type}
            href={templateUrl(template.id, type)}
            download
            aria-label={`${template.name} as ${label}`}
          >
            <Download size={14} strokeWidth={1.75} aria-hidden="true" />
            {label}
          </a>
        ))}
      </span>
      {copies && prompt !== null && (
        <>
          <button
            type="button"
            className="templates-copy"
            onClick={() => {
              // A browser can refuse, such as on a page that isn't secure.
              Promise.resolve()
                .then(() => navigator.clipboard.writeText(prompt))
                .then(
                  () => {
                    setCopied("yes");
                  },
                  () => {
                    setCopied("no");
                  },
                );
            }}
          >
            {copied === "yes" ? (
              <Check size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span role="status">
              {copied === "yes"
                ? "Copied. Paste it into your approved AI tool"
                : copied === "no"
                  ? "Couldn't copy. Download it instead"
                  : "Copy prompt for your approved AI tool"}
            </span>
          </button>
          <small className="templates-care">
            Don&apos;t paste confidential details into tools that aren&apos;t approved.
          </small>
        </>
      )}
    </li>
  );
}
