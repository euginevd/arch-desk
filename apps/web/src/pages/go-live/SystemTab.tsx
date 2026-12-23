import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Textarea,
} from "@arch-desk/ui";
import { FolderGit2, Server } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  aibomUrl,
  ApiError,
  type GoLivePageBody,
  type SystemMap,
  type TestingApi,
} from "../../api";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { hostOf } from "./words";

interface SystemTabProps {
  api: TestingApi;
  page: GoLivePageBody;
  onConnect?: (() => void) | undefined;
  /** After a correction to the map. Left out for someone who can't make one. */
  onChanged?: ((words: string) => Promise<void>) | undefined;
}

/** What a review reads and tests, and what the lead analyst saw in it. */
export function SystemTab({ api, page, onConnect, onChanged }: SystemTabProps) {
  const { system, review, design } = page;
  const [correcting, setCorrecting] = useState(false);
  const { endpoint = null, repo = null } = system ?? {};
  const { systemMap: map = null, scope = null, mapEdits = [] } = review?.working ?? {};
  if (!endpoint && !repo && !map) {
    return (
      <EmptyState title="No system connected yet.">
        {onConnect
          ? "Connect a copy to test, never the one people use."
          : `${design.team.name} connects what it built.`}
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="gl-sources" aria-label="What's connected">
        {endpoint && (
          <Source
            icon={<Server strokeWidth={1.7} />}
            name={hostOf(endpoint.baseUrl)}
            badge={
              endpoint.status === "approved" ? (
                <Badge tone="good">Approved</Badge>
              ) : (
                <Badge tone="warn">To approve</Badge>
              )
            }
          >
            {endpoint.profileName ?? endpoint.profile}.{" "}
            {endpoint.approvedBy
              ? `${endpoint.approvedBy} approved it.`
              : `${endpoint.addedBy} added it ${day(endpoint.addedAt)}.`}
          </Source>
        )}
        {repo && (
          <Source icon={<FolderGit2 strokeWidth={1.7} />} name={repo.fullName}>
            {review?.review.commitSha
              ? `Read at ${review.review.commitSha.slice(0, 12)}`
              : `Read from ${repo.ref}`}
          </Source>
        )}
      </ul>
      {onConnect && (
        <LinkButton className="small" onClick={onConnect}>
          Change what&apos;s connected
        </LinkButton>
      )}
      {scope && scope.differences.length > 0 && (
        <section className="gl-part" aria-labelledby="gl-differs">
          <h3 id="gl-differs">What&apos;s different from the design</h3>
          <ul className="gl-differs">
            {scope.differences.map((each) => (
              <li key={each.title}>
                <b>{each.title}</b>
                <dl className="kv">
                  <dt>Designed</dt>
                  <dd>{each.design}</dd>
                  <dt>Built</dt>
                  <dd>{each.built}</dd>
                </dl>
              </li>
            ))}
          </ul>
        </section>
      )}
      {map && review && (
        <section className="gl-part" aria-labelledby="gl-map">
          <h3 id="gl-map">What was built</h3>
          <p>{map.summary}</p>
          <MapPicture map={map} />
          {map.gaps.length > 0 && <p className="muted small">Not clear: {map.gaps.join(" ")}</p>}
          {mapEdits.map((each) => (
            <p key={each.at} className="muted small">
              {each.by.name} corrected it on {day(each.at)}: {each.reason}
            </p>
          ))}
          <p className="gl-map-do">
            <a className="small" href={aibomUrl(review.review.id)} download>
              Download the AI bill of materials
            </a>
            {onChanged && (
              <LinkButton
                className="small"
                onClick={() => {
                  setCorrecting(true);
                }}
              >
                Correct it
              </LinkButton>
            )}
          </p>
          {correcting && onChanged && (
            <Correct
              map={map}
              onClose={() => {
                setCorrecting(false);
              }}
              onSave={async (next, reason) => {
                await api.correctMap(review.review.id, next, reason);
                await onChanged("Corrected");
                setCorrecting(false);
              }}
            />
          )}
        </section>
      )}
    </>
  );
}

function Source({
  icon,
  name,
  badge,
  children,
}: {
  icon: ReactNode;
  name: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li>
      <span className="gl-server" aria-hidden="true">
        {icon}
      </span>
      <div>
        <b className="mono">{name}</b>
        <small>{children}</small>
      </div>
      {badge}
    </li>
  );
}

const ACCESS: Partial<Record<string, string>> = { "read-write": "reads and writes" };

/** Agents, the tools each can use, and the data each tool reaches. */
function MapPicture({ map }: { map: SystemMap }) {
  const names = new Map(map.data.map((each) => [each.id, each.name]));
  const columns: [string, { id: string; name: string; says: string }[]][] = [
    ["Agents", map.agents.map(({ id, name, does }) => ({ id, name, says: does }))],
    [
      "Tools",
      map.tools.map(({ id, name, does, data }) => ({
        ...{ id, name },
        says: data.length
          ? data
              .map(
                (each) =>
                  `${ACCESS[each.access] ?? `${each.access}s`} ${names.get(each.data) ?? each.data}`,
              )
              .join(", ")
          : does,
      })),
    ],
    ["Data", map.data.map(({ id, name, classification }) => ({ id, name, says: classification }))],
  ];
  return (
    <div className="gl-map">
      {columns.map(([title, items]) => (
        <section key={title} aria-label={title}>
          <h4>{title}</h4>
          <ul>
            {items.map((each) => (
              <li key={each.id}>
                <b>{each.name}</b>
                <small>{each.says}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Correct({
  map,
  onClose,
  onSave,
}: {
  map: SystemMap;
  onClose: () => void;
  onSave: (map: unknown, reason: string) => Promise<void>;
}) {
  const change = useChange();
  const [problems, setProblems] = useState<string[]>([]);
  return (
    <Dialog title="Correct what was built" onClose={onClose}>
      <form
        className="finding-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const [text, reason] = ["map", "reason"].map((name) => {
            const value = form.get(name);
            return typeof value === "string" ? value.trim() : "";
          });
          setProblems([]);
          void change.run(async () => {
            let next: unknown;
            try {
              next = JSON.parse(text ?? "");
            } catch {
              throw new ApiError(0, "That isn't valid JSON.");
            }
            await onSave(next, reason ?? "").catch((caught: unknown) => {
              if (caught instanceof ApiError) setProblems(caught.problems);
              throw caught;
            });
          });
        }}
      >
        <Field label="What was built, as JSON">
          <Textarea
            mono
            name="map"
            rows={14}
            required
            spellCheck={false}
            defaultValue={JSON.stringify(map, null, 2)}
          />
        </Field>
        <Field label="Why you're changing it">
          <Input name="reason" required maxLength={500} />
        </Field>
        {change.error && (
          <ErrorNotice>
            {change.error} {problems.join(". ")}
          </ErrorNotice>
        )}
        <span className="actions">
          <Button type="submit" disabled={change.busy}>
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </span>
      </form>
    </Dialog>
  );
}
