import {
  Badge,
  ButtonLink,
  Drawer,
  ErrorNotice,
  LevelBadge,
  Loading,
  Notice,
  StatusBadge,
  Timeline,
} from "@arch-desk/ui";
import { useCallback } from "react";
import { decisionPackUrl, decisionThreatModelUrl, type DecisionsApi, type Trail } from "../../api";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day, when } from "../../when";
import { agentLabel, agentWords } from "../design/words";
import { RuleLink } from "./RuleLink";
import { count, DaysLeft, ResultBadge, STATUS } from "./words";

const by = (ref: string) => `By the ${agentWords(ref)}`;

/** "security-architect@1.1.0" as "Security reviewer 1.1.0". */
const agentAt = (ref: string) => `${agentLabel(ref)} ${ref.split("@")[1] ?? ""}`.trim();

/** What happened to it, oldest first. */
function steps(trail: Trail) {
  const { design, rules, agents, findings, draft, edits, signed, sentBack } = trail;
  return [
    {
      title: "Design submitted",
      detail: `Version ${String(design.version)}${design.submittedBy ? `, by ${design.submittedBy}` : ""}. ${when(design.submittedAt)}`,
    },
    {
      title: trail.origin ? "Reviewed in a coding agent" : `${trail.reviewedBy} reviewed it`,
      detail: `${count(agents.length, "agent")}, on rules version ${String(rules.version ?? "unknown")}`,
    },
    {
      title: findings.length ? `${count(findings.length, "finding")} raised` : "No findings",
      detail: findings.length
        ? (["open", "fixed", "accepted"] as const)
            .map((status) => [findings.filter((each) => each.status === status).length, status])
            .filter(([n]) => n)
            .map(([n, status]) => `${String(n)} ${String(status)}`)
            .join(", ")
        : undefined,
    },
    { title: "Draft decision written", detail: `${by(draft.by)}. ${when(draft.at)}` },
    ...edits.map((edit) => ({
      title: `Draft edited by ${edit.by}`,
      detail: `The ${edit.parts.join(", ")}. ${when(edit.at)}`,
    })),
    signed
      ? {
          title: `${signed.result === "reject" ? "Rejected" : "Signed"} by ${signed.by}`,
          detail: `${when(signed.at)}. Locked since then`,
        }
      : sentBack
        ? { title: `Changes requested by ${sentBack.by}`, detail: when(sentBack.at) }
        : { title: "Waiting for a named architect", detail: "Nobody has signed it yet" },
  ];
}

type Opens = Pick<DecisionDrawerProps, "opensDesigns" | "opensRules">;

function Record({ trail, opensDesigns, opensRules }: Opens & { trail: Trail }) {
  const { design, rules, origin, signed, sentBack, replaces, replacedBy } = trail;
  const reasons = signed?.reasons ?? sentBack?.reasons;
  const others = trail.versions.filter(
    (each) => each.id !== trail.id && each.id !== replaces && each.id !== replacedBy,
  );
  return (
    <div className="dec-record">
      <div className="dec-badges">
        {signed && <ResultBadge result={signed.result} old={trail.status === "superseded"} />}
        <Badge tone={trail.status === "draft" ? "warn" : "neutral"}>{STATUS[trail.status]}</Badge>
        {origin && <Badge tone="info">Coding agent</Badge>}
      </div>
      <h2>{design.name}, design decision</h2>
      <p className="muted small">
        {trail.id}, for {design.projectTeam}
      </p>
      {replacedBy && (
        <Notice>
          A newer decision superseded this one. This record stays on file.{" "}
          <a href={href("decisions", replacedBy)}>
            See the decision that superseded it, {replacedBy}
          </a>
        </Notice>
      )}
      {origin?.rulesNote && <Notice tone="warn">{origin.rulesNote}</Notice>}
      {origin && <Notice tone="info">{origin.says}</Notice>}
      <Timeline label="What happened" items={steps(trail)} />
      {replaces && (
        <p className="dec-note">
          <a href={href("decisions", replaces)}>See the older decision it superseded, {replaces}</a>
        </p>
      )}
      {reasons && (
        <section className="dec-part">
          <h3>
            {!signed
              ? "Why changes were requested"
              : signed.result === "reject"
                ? "Why it was rejected"
                : "Why it was signed"}
          </h3>
          <p>{reasons}</p>
        </section>
      )}
      {trail.findings.length > 0 && (
        <section className="dec-part">
          <h3>Findings</h3>
          <ul className="rows">
            {trail.findings.map((each) => (
              <li key={each.id}>
                <span>
                  {each.title}
                  <small>
                    {each.id}, standard <RuleLink rule={each.rule} opens={opensRules} />
                  </small>
                </span>
                <span className="row-end">
                  <LevelBadge level={each.level} />
                  <StatusBadge status={each.status} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {trail.exceptions.length > 0 && (
        <section className="dec-part">
          <h3>Exceptions</h3>
          <ul className="rows">
            {trail.exceptions.map((each) => (
              <li key={each.id}>
                <span>
                  {each.reason}
                  <small>
                    {each.id}, on {each.findingId}, standard{" "}
                    <RuleLink rule={each.rule} opens={opensRules} />. Approved by{" "}
                    {each.acceptedBy.name} until {day(each.endsOn)}.{" "}
                    {each.riskOwner ? `Risk owner: ${each.riskOwner.name}` : "No risk owner named"}
                    {each.closed && `. Closed by ${each.closed.by}: ${each.closed.reason}`}
                  </small>
                </span>
                <DaysLeft exception={each} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="dec-part">
        <h3>What was used</h3>
        <dl className="dec-facts">
          <dt>Rules</dt>
          <dd>
            {rules.source}, version {rules.version ?? "unknown"}
            {rules.commit && <small className="mono">{rules.commit.slice(0, 12)}</small>}
          </dd>
          <dt>Agents</dt>
          <dd>{trail.agents.map(agentAt).join(", ")}</dd>
          <dt>Models</dt>
          <dd>{trail.models.join(", ")}</dd>
          <dt>Design</dt>
          <dd>
            Version {design.version}, SHA-256 <small className="mono">{design.sha256}</small>
          </dd>
          {signed?.packSha256 && (
            <>
              <dt>Pack</dt>
              <dd>
                SHA-256 <small className="mono">{signed.packSha256}</small>
              </dd>
            </>
          )}
          {trail.threatModel && (
            <>
              <dt>Threat model</dt>
              <dd>
                <a href={decisionThreatModelUrl(trail.id)} download>
                  {trail.threatModel.id}
                </a>
                , {count(trail.threatModel.threats, "threat")}
                {trail.threatModel.own &&
                  ". Written after the decision, so it isn't part of it"}{" "}
                <small className="mono">{trail.threatModel.sha256}</small>
              </dd>
            </>
          )}
        </dl>
      </section>
      {others.length > 0 && (
        <section className="dec-part">
          <h3>Other versions of this design</h3>
          <ul className="rows">
            {others.map((each) => (
              <li key={each.id}>
                <a href={href("decisions", each.id)}>
                  Version {each.version}, {each.id}
                </a>
                <span className="muted small">{STATUS[each.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="actions dec-foot">
        {signed && (
          <ButtonLink href={decisionPackUrl(trail.id)} download>
            Download the evidence pack
          </ButtonLink>
        )}
        {opensDesigns && (
          <ButtonLink variant={signed ? "secondary" : "primary"} href={href("designs", design.id)}>
            {trail.status === "draft" ? "Read it and decide" : "Open the design"}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

interface DecisionDrawerProps {
  api: DecisionsApi;
  id: string;
  opensDesigns: boolean;
  opensRules: boolean;
  onClose: () => void;
}

/** One decision record's trail: the design, the rules, the findings, who drafted and who signed. */
export function DecisionDrawer({ api, id, onClose, ...opens }: DecisionDrawerProps) {
  const { data: trail, error } = useLoaded(useCallback(() => api.trail(id), [api, id]));
  return (
    <Drawer title="Decision record" onClose={onClose}>
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : trail ? (
        <Record trail={trail} {...opens} />
      ) : (
        <Loading>Loading the record…</Loading>
      )}
    </Drawer>
  );
}
