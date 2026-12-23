import { PageHeader, Panel } from "@arch-desk/ui";
import { BookText, FileText, GitBranch, type LucideIcon, Share2, Upload } from "lucide-react";
import { ConnectionState } from "../components/ConnectionState";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { RulesConnection } from "./rules/Connection";
import "./ConnectionsPage.css";

const LATER: readonly { name: string; Icon: LucideIcon; does: string }[] = [
  { name: "Confluence", Icon: BookText, does: "Read standards from a space, and publish to it" },
  { name: "SharePoint", Icon: Share2, does: "Read standards from a folder, and publish to it" },
  { name: "Notion", Icon: FileText, does: "Read standards from a page, and publish to it" },
];

/** Where standards come from and where designs can go: connected once, and used both ways. */
export function ConnectionsPage(props: PageProps) {
  const { data, reload } = useLoaded(props.api.rules.setUp);
  const repo = data?.connection?.repo;
  return (
    <>
      <PageHeader
        title="Connections"
        line={
          <>
            Where your <a href={href("standards")}>standards</a> come from, and where a signed
            design can be published.
          </>
        }
      />
      <div className="conn-page">
        <Panel title="Sources">
          <ul className="conn-list">
            <li>
              <GitBranch size={20} strokeWidth={1.6} aria-hidden="true" />
              <span>
                <b>GitHub</b>
                <small>{repo ?? "Read standards from a repo"}</small>
              </span>
              <ConnectionState on={Boolean(repo)} />
            </li>
            {LATER.map(({ name, Icon, does }) => (
              <li key={name}>
                <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
                <span>
                  <b>{name}</b>
                  <small>{does}</small>
                </span>
                <ConnectionState on={false} />
              </li>
            ))}
            <li className="conn-apart">
              <Upload size={20} strokeWidth={1.6} aria-hidden="true" />
              <span>
                <b>Upload files</b>
                <small>For a document that doesn&apos;t live anywhere else</small>
              </span>
              <span className="muted small">Coming later</span>
            </li>
          </ul>
          <p className="muted small conn-note">
            GitHub is the only one built so far. arch-desk keeps a read-only copy of the standards,
            marked with the commit it came from. Nobody edits them here.
          </p>
        </Panel>
        <RulesConnection {...props} onChanged={reload} />
      </div>
    </>
  );
}
