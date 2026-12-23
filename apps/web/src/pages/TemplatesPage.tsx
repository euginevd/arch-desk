import { ErrorNotice, Loading, PageHeader, Panel, Switch, Table } from "@arch-desk/ui";
import { templateUrl } from "../api";
import type { PageProps } from "../menu";
import "./TemplatesPage.css";
import { useChange, useLoaded } from "../use-loaded";

/** The documents people start from, the version of each, and whether the prompt can be copied. */
export function TemplatesPage({ api }: PageProps) {
  const { data: templates, error } = useLoaded(api.templates.list);
  const copying = useLoaded(api.settings.copyPrompt);
  const { busy, error: refused, run } = useChange();
  const problem = error ?? copying.error ?? refused;
  return (
    <>
      <PageHeader
        title="Templates"
        line="The blank documents requesters start from. A design keeps the version it was written in."
      />
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
      {!templates && !error && <Loading>Loading the templates…</Loading>}
      {templates && (
        <Table label="Templates" stacks>
          <thead>
            <tr>
              <th scope="col">Template</th>
              <th scope="col">Version</th>
              <th scope="col">Download</th>
            </tr>
          </thead>
          <tbody>
            {templates.map(({ id, name, about, version }) => (
              <tr key={id}>
                <th scope="row">
                  {name}
                  <small className="templates-about">{about}</small>
                </th>
                <td data-label="Version">v{version}</td>
                <td data-label="Download" className="templates-get">
                  <a href={templateUrl(id, "markdown")} download aria-label={`${name} as Markdown`}>
                    Markdown
                  </a>
                  {", "}
                  <a href={templateUrl(id, "word")} download aria-label={`${name} as Word`}>
                    Word
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="muted small templates-note">
        These come with arch-desk. Editing them here, with approval, is coming later.
      </p>
      {copying.data && (
        <Panel
          title="Let people copy the solution design prompt"
          actions={
            <Switch
              checked={copying.data.copyPrompt}
              label="Let people copy the solution design prompt"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  copying.set(await api.settings.letCopyPrompt(!copying.data?.copyPrompt));
                })
              }
            />
          }
        >
          <p className="muted small">
            It puts the template and its instructions on the clipboard, for an AI tool your company
            approves.
          </p>
        </Panel>
      )}
    </>
  );
}
