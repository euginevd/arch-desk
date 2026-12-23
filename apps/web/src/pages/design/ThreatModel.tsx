import {
  Badge,
  Button,
  ButtonLink,
  ErrorNotice,
  LevelBadge,
  Loading,
  Notice,
  Panel,
  StatusBadge,
  Table,
} from "@arch-desk/ui";
import { ChevronDown } from "lucide-react";
import type { ModelledThreat, ReviewApi, ReviewedDesign, ThreatModel } from "../../api";
import { threatModelUrl } from "../../api/review";
import { useChange } from "../../use-loaded";
import { agentLabel, at, plural } from "./words";

const FINISHED = ["drafted", "sent-back", "signed"];

function Threat({ threat }: { threat: ModelledThreat }) {
  const { stops, missing, rule, findings, owasp, maestro } = threat;
  return (
    <li>
      <details className="threat">
        <summary>
          <LevelBadge level={threat.level} />
          <span>
            {threat.title}
            <small>
              {threat.id}, {threat.where}
            </small>
          </span>
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
        </summary>
        <dl className="kv">
          <dt>How likely</dt>
          <dd>
            {agentLabel(threat.likelihood)}. How bad: {threat.impact}
          </dd>
          <dt>In the design</dt>
          <dd>
            <q>{threat.quote}</q>
          </dd>
          <dt>How it happens</dt>
          <dd>{threat.how}</dd>
          <dt>What stops it</dt>
          <dd>
            {stops.length ? (
              <ul className="threat-stops">
                {stops.map((each) => (
                  <li key={`${each.control} ${each.quote}`}>
                    {each.control}: <q>{each.quote}</q>
                  </li>
                ))}
              </ul>
            ) : (
              "The diagram and the data show nothing."
            )}
          </dd>
          <dt>What&apos;s missing</dt>
          <dd>{missing ?? "Nothing. What's there is enough."}</dd>
          <dt>How to test it</dt>
          <dd>{threat.test}</dd>
          {rule && (
            <>
              <dt>Rule</dt>
              <dd className="mono">{rule}</dd>
            </>
          )}
          {findings.length > 0 && (
            <>
              <dt>Findings</dt>
              <dd>
                <ul>
                  {findings.map((each) => (
                    <li key={each.id}>
                      {each.id}
                      {each.title && `, ${each.title}`}{" "}
                      {each.status && <StatusBadge status={each.status} />}
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
          {owasp && (
            <>
              <dt>OWASP</dt>
              <dd>{owasp}</dd>
            </>
          )}
          {maestro && (
            <>
              <dt>MAESTRO</dt>
              <dd>{maestro}</dd>
            </>
          )}
        </dl>
      </details>
    </li>
  );
}

/** What the threats are about: the assets, the trust boundaries and the data flows. */
function Parts({ model }: { model: ThreatModel }) {
  const { assets, boundaries, flows } = model;
  const boundary = (id: string | null) =>
    id === null ? "None" : (boundaries.find((each) => each.id === id)?.name ?? id);
  return (
    <details className="threat-parts">
      <summary>
        {plural(assets.length, "asset")},{" "}
        {plural(boundaries.length, "trust boundary", "trust boundaries")} and{" "}
        {plural(flows.length, "data flow")}
      </summary>
      <h3>Assets</h3>
      <Table label="Assets">
        <thead>
          <tr>
            <th scope="col">Asset</th>
            <th scope="col">Why it matters</th>
            <th scope="col">In the design</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((each) => (
            <tr key={each.id}>
              <td>{each.name}</td>
              <td>{each.why}</td>
              <td>
                <q>{each.quote}</q>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {boundaries.length > 0 && (
        <>
          <h3>Trust boundaries</h3>
          <Table label="Trust boundaries">
            <thead>
              <tr>
                <th scope="col">Boundary</th>
                <th scope="col">What crosses it</th>
                <th scope="col">In the design</th>
              </tr>
            </thead>
            <tbody>
              {boundaries.map((each) => (
                <tr key={each.id}>
                  <td>{each.name}</td>
                  <td>{each.crosses}</td>
                  <td>
                    <q>{each.quote}</q>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
      <h3>Data flows</h3>
      <Table label="Data flows">
        <thead>
          <tr>
            <th scope="col">From and to</th>
            <th scope="col">What moves</th>
            <th scope="col">Boundary it crosses</th>
            <th scope="col">In the design</th>
          </tr>
        </thead>
        <tbody>
          {flows.map((each) => (
            <tr key={each.id}>
              <td>
                {each.from} to {each.to}
              </td>
              <td>{each.carries}</td>
              <td>{boundary(each.boundary)}</td>
              <td>
                <q>{each.quote}</q>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </details>
  );
}

function Kept({ model }: { model: ThreatModel }) {
  return (
    <>
      <p>{model.summary}</p>
      <p className="muted small">
        Written by the {agentLabel(model.writtenBy).toLowerCase()}, {at(model.writtenAt)}, for{" "}
        {model.askedBy}. It hasn&apos;t been scored for accuracy at this job yet, so check it before
        you rely on it.
      </p>
      <ul className="threats" aria-label="Threats, the highest level first">
        {model.threats.map((each) => (
          <Threat key={each.id} threat={each} />
        ))}
      </ul>
      <Parts model={model} />
    </>
  );
}

interface ThreatModelPanelProps {
  api: ReviewApi;
  page: ReviewedDesign;
  onAsked: (says: string) => Promise<void>;
}

/** The security architect's full threat model of this version, and the way to ask for one. */
export function ThreatModelPanel({ api, page, onAsked }: ThreatModelPanelProps) {
  const change = useChange();
  const { review, threatModel } = page;
  if (!threatModel || !review || !FINISHED.includes(review.status)) return null;
  const { kept, asked, ask } = threatModel;
  const writing = asked?.status === "waiting" || asked?.status === "running";
  // An older version is only for reading.
  const mayAsk = ask !== null && page.shown === page.version && !writing;
  if (!kept && !asked && !mayAsk) return null;
  const fixed = kept !== null && (kept.lockedWith !== null || kept.own);
  return (
    <Panel
      title="Threat model"
      className="threat-model"
      note={kept && <Badge>{plural(kept.threats.length, "threat")}</Badge>}
      actions={
        <>
          {mayAsk && !fixed && (
            <Button
              variant="secondary"
              small
              disabled={change.busy || !ask.open}
              onClick={() =>
                void change.run(async () => {
                  await api.askThreatModel(page.id, page.shown);
                  await onAsked("The security architect is on it");
                })
              }
            >
              {kept ? "Write it again" : "Ask for a threat model"}
            </Button>
          )}
          {kept && (
            <ButtonLink
              variant="secondary"
              small
              href={threatModelUrl(page.id, page.shown)}
              download
            >
              Download
            </ButtonLink>
          )}
        </>
      }
    >
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {writing && (
        <Loading>
          {asked.status === "running"
            ? "The security architect is writing it. This page updates by itself."
            : "Waiting for the engine to start it. This page updates by itself."}
        </Loading>
      )}
      {asked?.status === "failed" && !fixed && (
        <Notice tone="warn">{asked.problem ?? "It couldn't be finished. Ask again."}</Notice>
      )}
      {mayAsk && !fixed && ask.says && <p className="muted small">{ask.says}</p>}
      {!kept && !writing && mayAsk && (
        <p>
          The security architect can write out what&apos;s worth protecting, where data crosses a
          trust boundary, and each threat with how to test it. It uses the design&apos;s diagram and
          data, and the findings here.
        </p>
      )}
      {kept?.lockedWith && (
        <Notice>Locked with {kept.lockedWith} when the decision was made. It never changes.</Notice>
      )}
      {kept?.own && (
        <Notice>
          Written after the decision, so it&apos;s a record of its own. It isn&apos;t part of what
          was decided, and it never changes.
        </Notice>
      )}
      {kept && <Kept model={kept} />}
    </Panel>
  );
}
