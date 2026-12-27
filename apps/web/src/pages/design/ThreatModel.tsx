import {
  Badge,
  Button,
  ButtonLink,
  ErrorNotice,
  LevelBadge,
  LinkButton,
  Notice,
  StatusBadge,
  Steps,
  Table,
} from "@arch-desk/ui";
import { useState } from "react";
import type { ModelledThreat, ReviewApi, ReviewedDesign, ThreatModel } from "../../api";
import { threatModelUrl } from "../../api/review";
import { AgentIcon } from "../../components/AgentIcon";
import { useChange } from "../../use-loaded";
import { Markdown } from "./Markdown";
import { ThreatForm } from "./ThreatForm";
import { ThreatPicture } from "./ThreatPicture";
import "./threats.css";
import { agentLabel, at } from "./words";

const AGENT = "security-architect";
const LEVELS = ["high", "medium", "low"] as const;

/** One that's being written now. */
const writing = ({ threatModel }: ReviewedDesign) => {
  const status = threatModel?.asked?.status;
  return status === "waiting" || status === "running" ? status : null;
};
/** Whether this person can ask for one on this version. An older one is only for reading. */
const askOf = ({ threatModel, shown, version }: ReviewedDesign) =>
  shown === version ? (threatModel?.ask ?? null) : null;

/** The tab is there when there's something in it, or when this person can start one. */
export function hasThreats(page: ReviewedDesign): boolean {
  const { threatModel } = page;
  if (!threatModel) return false;
  const ask = askOf(page);
  return (
    threatModel.kept !== null ||
    writing(page) !== null ||
    (ask !== null && (ask.open || threatModel.asked?.status === "failed"))
  );
}

function Threat({ threat, open, onToggle, onChange }: ThreatProps) {
  const { id, title, level, stops, missing, rule, findings, owasp, maestro } = threat;
  return (
    <li id={id} tabIndex={-1} className={missing ? `fcard fcard-${level}` : "fcard fcard-shut"}>
      <div className="fcard-head">
        <LevelBadge level={level} />
        <h3>{title}</h3>
        <Badge tone={missing ? "warn" : "good"}>{missing ? "Still open" : "Answered"}</Badge>
        {onChange && (
          <LinkButton aria-label={`Change ${id}`} onClick={onChange}>
            Change
          </LinkButton>
        )}
        <span className="mono fcard-id">{id}</span>
      </div>
      <p className={open || level === "high" ? "tm-need" : "tm-need tm-need-short"}>
        <b>{missing ? "Still needed" : "Answered by"}</b>{" "}
        {missing ?? stops.map((each) => each.control).join(", ")}
      </p>
      <details
        className="tm-more"
        open={open}
        onToggle={(event) => {
          onToggle(event.currentTarget.open);
        }}
      >
        <summary>How it happens, and how to check it</summary>
        <p className="fcard-evidence">
          <small>Quoted from the design</small>
          <q>{threat.quote}</q>
        </p>
        <dl className="kv">
          <dt>What answers it</dt>
          <dd>
            {stops.length ? (
              <ul>
                {stops.map((each) => (
                  <li key={`${each.control} ${each.quote}`}>
                    {each.control}
                    <small>
                      <q>{each.quote}</q>
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              "Nothing in the diagram or the data."
            )}
          </dd>
          <dt>Where</dt>
          <dd>{threat.where}</dd>
          <dt>How it happens</dt>
          <dd>{threat.how}</dd>
          <dt>How to check it</dt>
          <dd>{threat.test}</dd>
          <dt>Why this level</dt>
          <dd>
            Likelihood {threat.likelihood}, impact {threat.impact}
          </dd>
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
interface ThreatProps {
  threat: ModelledThreat;
  open: boolean;
  onToggle: (open: boolean) => void;
  /** Only for the security reviewer, until it's signed. */
  onChange?: () => void;
}

/** What's worth protecting, and the design's own words behind each part of the picture. */
function Parts({ model: { assets, boundaries, flows } }: { model: ThreatModel }) {
  const parts = [
    ...assets.map(({ id, name, why, quote }) => ({ id, name, says: why, quote })),
    ...boundaries.map(({ id, name, crosses, quote }) => ({ id, name, says: crosses, quote })),
    ...flows.map(({ id, from, to, carries, quote }) => ({
      ...{ id, name: `${from} to ${to}`, says: carries, quote },
    })),
  ];
  return (
    <details className="tm-more tm-parts">
      <summary>What&apos;s worth protecting, and where each part is in the design</summary>
      <Table label="The parts">
        <thead>
          <tr>
            <th scope="col">Part</th>
            <th scope="col">What it is</th>
            <th scope="col">In the design</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((each) => (
            <tr key={each.id}>
              <th scope="row">
                <span className="mono">{each.id}</span> {each.name}
              </th>
              <td>{each.says}</td>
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

interface KeptProps {
  api: ReviewApi;
  model: ThreatModel;
  page: ReviewedDesign;
  onDone: (says: string) => Promise<void>;
}

function Kept({ api, model, page, onDone }: KeptProps) {
  const change = useChange();
  const [form, setForm] = useState<ModelledThreat | "new" | null>(null);
  const edits = page.threatModel?.edit === true && page.shown === page.version;
  const [open, setOpen] = useState<readonly string[]>([]);
  const [lit, setLit] = useState<string | null>(null);
  const { threats, lockedWith, own } = model;
  const left = threats.filter((each) => each.missing !== null).length;
  const show = (id: string) => {
    setOpen((all) => [...new Set([...all, id])]);
    setLit(id);
    const card = document.getElementById(id);
    card?.scrollIntoView({ block: "center" });
    card?.focus({ preventScroll: true });
  };
  return (
    <>
      <header className="tm-head">
        <AgentIcon agent={AGENT} />
        <p>
          <b>{agentLabel(model.writtenBy)}</b>, {at(model.writtenAt)},{" "}
          {model.edits ? "changed by" : "for"} {model.askedBy}
          <small>
            {model.ranOn.startsWith("No AI model") && `${model.ranOn}. `}
            {model.signed
              ? `Checked and signed by ${model.signed.by}, ${at(model.signed.at)}.`
              : "Threat models haven't been evaluated yet, so a person checks it."}
          </small>
        </p>
        <ButtonLink
          variant="secondary"
          small
          href={threatModelUrl(page.id, page.shown)}
          aria-label="Download the threat model"
          download
        >
          Download
        </ButtonLink>
      </header>
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {edits && (
        <div className="actions tm-sign">
          <Button
            disabled={change.busy}
            onClick={() =>
              void change.run(async () => {
                await api.signThreatModel(page.id, model.id);
                await onDone("Signed the threat model");
              })
            }
          >
            Sign the threat model
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setForm("new");
            }}
          >
            Add a threat
          </Button>
          <span className="muted small">
            Signing says you&apos;ve checked it. Nobody can change it after that.
          </span>
        </div>
      )}
      {form && (
        <ThreatForm
          {...{ api, model, onDone }}
          design={page.id}
          threat={form === "new" ? null : form}
          onClose={() => {
            setForm(null);
          }}
        />
      )}
      <div className="tm-summary">
        <Markdown text={model.summary} />
      </div>
      <p className="tm-counts">
        {LEVELS.map((level) => {
          const n = threats.filter((each) => each.level === level).length;
          return (
            n > 0 && (
              <span key={level} className={`tm-count tm-count-${level}`}>
                <b>{n}</b> {level}
              </span>
            )
          );
        })}
        <span className="tm-count">
          <b>{left}</b> still open
        </span>
      </p>
      <ThreatPicture
        model={model}
        lit={threats.find((each) => each.id === lit)?.at ?? []}
        onOpen={show}
      />
      <ul className="fcards tm-threats" aria-label="Threats, the highest level first">
        {threats.map((each) => (
          <Threat
            key={each.id}
            threat={each}
            open={open.includes(each.id)}
            onChange={
              edits
                ? () => {
                    setForm(each);
                  }
                : undefined
            }
            onToggle={(now) => {
              // What's open lights up in the picture.
              setLit((id) => (now ? each.id : id === each.id ? null : id));
              setOpen((all) =>
                now ? [...new Set([...all, each.id])] : all.filter((id) => id !== each.id),
              );
            }}
          />
        ))}
      </ul>
      <Parts model={model} />
      {lockedWith && (
        <p className="muted small tm-foot">Locked with {lockedWith}, so it never changes.</p>
      )}
      {own && (
        <p className="muted small tm-foot">
          Written after the decision, so it isn&apos;t part of it. It never changes.
        </p>
      )}
    </>
  );
}

/** The two things that happen: the agent writes it, and code checks what it wrote. */
function Progress({ status }: { status: "waiting" | "running" }) {
  return (
    <div className="tm-start" role="status">
      <AgentIcon agent={AGENT} large />
      <h3>
        {status === "running"
          ? "The security reviewer is writing it."
          : "Waiting for the engine to start it."}
      </h3>
      <Steps
        label="How the threat model is going"
        steps={["Asked for", "Written and checked", "Ready"]}
        current={status === "running" ? 1 : 0}
      />
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <p className="muted small">This page updates by itself. It can take a few minutes.</p>
    </div>
  );
}

interface ThreatsProps {
  api: ReviewApi;
  page: ReviewedDesign;
  onAsked: (says: string) => Promise<void>;
}

/** The security reviewer's threat model of this version, and the way to start one. */
export function Threats({ api, page, onAsked }: ThreatsProps) {
  const change = useChange();
  const { threatModel } = page;
  if (!threatModel) return null;
  const { kept, asked } = threatModel;
  const status = writing(page);
  const fixed = kept !== null && (kept.signed !== null || kept.lockedWith !== null || kept.own);
  const ask = status || fixed ? null : askOf(page);
  const start = () =>
    void change.run(async () => {
      await api.askThreatModel(page.id, page.shown);
      await onAsked("The security reviewer is on it");
    });
  return (
    <div className="threat-model">
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {ask && asked?.status === "failed" && (
        <Notice tone="warn">{asked.problem ?? "It couldn't be finished. Ask again."}</Notice>
      )}
      {status && <Progress status={status} />}
      {!kept && ask && (
        <div className="tm-start">
          <AgentIcon agent={AGENT} large />
          <h3>No threat model yet.</h3>
          <p>
            The security reviewer draws how data moves, marks each trust boundary, and lists what
            could go wrong there.
          </p>
          <Button variant="secondary" disabled={change.busy || !ask.open} onClick={start}>
            Start the threat model
          </Button>
          {ask.says && <p className="muted small">{ask.says}</p>}
        </div>
      )}
      {kept && <Kept api={api} model={kept} page={page} onDone={onAsked} />}
      {kept && ask?.open && (
        <p className="tm-foot small">
          Has something changed?{" "}
          <LinkButton disabled={change.busy} onClick={start}>
            Write it again
          </LinkButton>
        </p>
      )}
    </div>
  );
}
