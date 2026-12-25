import { Avatar, Button, ButtonLink, LevelBadge, LinkButton } from "@arch-desk/ui";
import type { ReactNode } from "react";
import {
  type GoLiveCondition,
  type GoLiveFinding,
  type GoLivePageBody,
  type Me,
  packUrl,
  type TestingApi,
} from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { day } from "../../when";
import { agentLabel, at, plural } from "../design/words";
import { SignForm } from "./SignForm";
import { byUrgency, hostOf, levelOf, type May, RESULT } from "./words";

interface DecisionProps {
  api: TestingApi;
  page: GoLivePageBody;
  me: Me;
  may: May;
  busy: boolean;
  /** Whether this is the Requester portal. */
  requester: boolean;
  /** One change, what to say once it's done, then the page again. */
  act: (work: () => Promise<unknown>, words: string) => Promise<boolean>;
  onOpen: (finding: GoLiveFinding) => void;
  onConnect: () => void;
  onSigned: () => void;
  /** What needs them next, once they've signed. */
  next?: ReactNode;
}

/** Whose words these are: an agent, the person who signed, or the people it's waiting on. */
function By({
  agent,
  person,
  signs,
  children,
}: {
  agent?: string;
  person?: string;
  /** Waiting on the one who signs. */
  signs?: boolean;
  children: ReactNode;
}) {
  return (
    <p className="decision-by">
      {person ? (
        <Avatar name={person} />
      ) : agent ? (
        <AgentIcon agent={agent} />
      ) : (
        <PersonIcon signs={signs} />
      )}
      <span>{children}</span>
    </p>
  );
}

/** Findings to open, one line each. */
function ToOpen({
  label,
  findings,
  onOpen,
}: {
  label: string;
  findings: readonly GoLiveFinding[];
  onOpen: (finding: GoLiveFinding) => void;
}) {
  return (
    <section className="decision-answer" aria-label={label}>
      <ul>
        {byUrgency(findings).map((each) => (
          <li key={each.id}>
            <button
              type="button"
              onClick={() => {
                onOpen(each);
              }}
            >
              <LevelBadge level={levelOf(each)} />
              <span>{each.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ConditionList = ({ conditions }: { conditions: readonly GoLiveCondition[] }) =>
  conditions.length ? (
    <>
      <h3>Conditions</h3>
      <ul className="decision-list" aria-label="Conditions">
        {conditions.map((each) => (
          <li key={each.text}>
            {each.text}
            <small>
              {each.owner}, by {day(each.dueOn)}
            </small>
          </li>
        ))}
      </ul>
    </>
  ) : null;

/** What the card says and offers at one stage. */
interface Card {
  by: ReactNode;
  title: string;
  reason?: ReactNode;
  /** More of what it says, under the reason. */
  more?: ReactNode;
  /** A form of its own, which has its own button. */
  form?: ReactNode;
  /** The one main button, then anything quieter. */
  actions?: ReactNode;
}

/** Beside the evidence: what's been decided, or what this person does next. */
export function Decision(props: DecisionProps) {
  const { page } = props;
  const { by, title, reason, more, form, actions } = cardFor(props);
  const back = page.latest && page.stage.key !== "running" ? page.review?.review.reason : null;
  return (
    <aside className="decision" aria-labelledby="verdict">
      {props.next}
      <div className="decision-says">
        {by}
        <h2 id="verdict" tabIndex={-1}>
          {title}
        </h2>
        {reason && <p className="decision-reason">{reason}</p>}
        {/* Why the last thing they asked for didn't finish. */}
        {back && page.review?.working && !page.review.review.signoff && (
          <p className="decision-block">{back}</p>
        )}
        {more}
      </div>
      {form}
      <div className="decision-do">{actions}</div>
    </aside>
  );
}

function cardFor(props: DecisionProps): Card {
  const { api, page, me, may, busy, requester, act, onOpen, onConnect, onSigned } = props;
  const { stage, system, design, review: body, waiting, latest } = page;
  const review = body?.review;
  const working = body?.working ?? null;
  const signed = review?.signoff;
  const id = review?.id ?? "";
  const pick = (ids: readonly string[]) =>
    (body?.findings ?? []).filter((each) => ids.includes(each.id));
  const button = (words: string, work: () => Promise<unknown>, done: string, quiet = false) => (
    <Button
      variant={quiet ? "secondary" : "primary"}
      disabled={busy}
      onClick={() => void act(work, done)}
    >
      {words}
    </Button>
  );
  const link = (words: string, work: () => Promise<unknown>, done: string) => (
    <LinkButton disabled={busy} onClick={() => void act(work, done)}>
      {words}
    </LinkButton>
  );
  const start = (words: string, quiet = false) =>
    may.run &&
    system &&
    button(words, () => api.start(system.id), "The analysts are starting", quiet);
  const retestAll =
    review?.target &&
    link("Run every test again", () => api.retest(id, true), "Every test is running again");
  // Deciding as things stand: what's open limits what it can be.
  const draftNow = link(
    "Draft the decision as it stands",
    () => api.draft(id),
    "The lead analyst is on it",
  );
  const architect = <By signs>Reviewer</By>;
  const team = <By>{design.team.name}</By>;

  if (signed && (!latest || ["live", "no-go", "new-version"].includes(stage.key))) {
    const record = page.history.find((each) => each.id === id)?.decision;
    const wrong = signed.designWrong;
    const ownTurn = latest && stage.key === "new-version" && stage.waitingOn === "team" && may.fix;
    return {
      by: (
        <By person={signed.signedBy.name}>
          Signed by {signed.signedBy.name}, {at(signed.signedAt)}
          {record && `. Record ${record.id}`}
          {record?.replacedBy && `, now replaced by ${record.replacedBy}`}
        </By>
      ),
      title: `${RESULT[signed.result]}.`,
      reason: signed.reasons,
      more: (
        <>
          {wrong && (
            <>
              <h3>What&apos;s wrong with the design</h3>
              <p className="decision-reason">{wrong}</p>
            </>
          )}
          <ConditionList conditions={signed.conditions} />
        </>
      ),
      actions: (
        <>
          {ownTurn && (
            <ButtonLink href={href(requester ? "requests" : "designs", design.id)}>
              Send in a new version
            </ButtonLink>
          )}
          {latest && stage.key === "no-go" && start("Test it again")}
          <ButtonLink
            variant={ownTurn || stage.key === "no-go" ? "secondary" : "primary"}
            href={packUrl(id)}
            download
          >
            Download the evidence pack
          </ButtonLink>
        </>
      ),
    };
  }
  if (!latest) {
    return {
      by: architect,
      title: "This review ended without a decision.",
      reason: review?.reason,
    };
  }

  switch (stage.key) {
    case "connect":
      return {
        by: team,
        title: "Connect the system.",
        reason: may.connect
          ? "The analysts test a copy of what was built, at an address a reviewer approves."
          : `${design.team.name} connects what it built.`,
        actions: may.connect && <Button onClick={onConnect}>Connect it</Button>,
      };
    case "approve-endpoint": {
      const endpoint = system?.endpoint;
      return {
        by: architect,
        title: "Approve the test address.",
        reason: (
          <>
            Tests go to <b className="mono">{endpoint && hostOf(endpoint.baseUrl)}</b> and nowhere
            else. {endpoint?.addedBy} added it.
          </>
        ),
        actions:
          may.run &&
          system &&
          button(
            "Approve it",
            () => api.approveEndpoint(system.id),
            "Approved. You can start testing",
          ),
      };
    }
    case "start":
      return {
        by: architect,
        title: `${stage.says}.`,
        reason: `The tests come from the threats in ${design.record.id}, which was signed ${day(design.record.signedAt)}.`,
        actions: start("Start testing"),
      };
    case "running": {
      const last = working?.events.findLast((each) => each.agent)?.agent;
      return {
        by: last ? (
          <By agent={last.id}>{agentLabel(last.id)}</By>
        ) : (
          <By agent="test-analyst">Assurance Team</By>
        ),
        title: `${stage.says}.`,
        reason: waiting ?? undefined,
        actions:
          may.run &&
          (review?.stopRequested
            ? "Stopping…"
            : link("Stop it", () => api.stop(id), "Stopping after this step")),
      };
    }
    case "plan":
      return {
        by: working ? <By agent="test-analyst">Test analyst</By> : architect,
        title: working ? "Check what will be tested." : `${stage.says}.`,
        reason: working?.threatSummary,
        actions: may.run && (
          <>
            {button("Run these tests", () => api.acceptPlan(id), "The tests are running")}
            {link("Stop it", () => api.stop(id), "Stopped")}
          </>
        ),
      };
    case "triage": {
      const open = (body?.findings ?? []).filter((each) => each.status === "open");
      return {
        by: working ? <By agent="test-analyst">Test analyst</By> : architect,
        title: `${stage.says}.`,
        reason: working ? "Say whether each one is real. A real one gets a fix." : undefined,
        more: working && may.run && (
          <ToOpen label="Findings to look at" findings={open} onOpen={onOpen} />
        ),
      };
    }
    case "ask-fixes": {
      const n = body?.todo.fix.length ?? 0;
      return {
        by: working ? <By agent="remediation-analyst">Remediation analyst</By> : architect,
        title: working ? `${plural(n, "finding")} to fix.` : `${stage.says}.`,
        reason: working
          ? "It works out a fix and a guardrail for each. Nothing changes yet."
          : undefined,
        actions: may.run && (
          <>
            {button(
              n === 1 ? "Ask for the fix" : "Ask for the fixes",
              () => api.askForFixes(id),
              "The remediation analyst is on it",
            )}
            {draftNow}
          </>
        ),
      };
    }
    case "approve-fixes": {
      const ids = (body?.proposals ?? []).flatMap((each) =>
        each.status === "proposed" ? [each.finding] : [],
      );
      return {
        by: working ? <By agent="remediation-analyst">Remediation analyst</By> : architect,
        title: working ? "Approve the fixes." : `${stage.says}.`,
        reason: working
          ? `${design.team.name} makes them. The same tests run again after.`
          : undefined,
        more: working && <ToOpen label="Fixes to read" findings={pick(ids)} onOpen={onOpen} />,
        actions:
          may.run &&
          button(
            "Approve them",
            () => api.approveFixes(id),
            `Approved. ${design.team.name} has them now`,
          ),
      };
    }
    case "make-fixes": {
      const makes = byUrgency(pick(body?.todo.make ?? []));
      const [first] = makes;
      return {
        by: team,
        title: `${stage.says}.`,
        reason: may.fix
          ? "Make it, then say what you changed. The same test runs again."
          : `The fixes are with ${design.team.name}.`,
        // One is on the button, and in the findings beside this.
        more: makes.length > 1 && <ToOpen label="Fixes to make" findings={makes} onOpen={onOpen} />,
        actions: may.fix
          ? first && (
              <Button
                onClick={() => {
                  onOpen(first);
                }}
              >
                {makes.length === 1 ? "Open the fix" : "Open the first fix"}
              </Button>
            )
          : may.run && draftNow,
      };
    }
    case "retest":
      return {
        by: working ? <By agent="test-analyst">Test analyst</By> : architect,
        title: working ? "The fixes are made." : `${stage.says}.`,
        reason: working
          ? "The tests that broke run again, twice each. A fix counts only if both hold."
          : undefined,
        actions: may.run && (
          <>
            {button(
              "Run the same tests again",
              () => api.retest(id),
              "The same tests are running again",
            )}
            {retestAll}
          </>
        ),
      };
    case "draft":
      return {
        by: working ? <By agent="lead-analyst">Lead analyst</By> : architect,
        title: working
          ? working.draft
            ? "The evidence changed. Draft it again."
            : "Ready to draft the decision."
          : `${stage.says}.`,
        reason: working ? "It writes the decision from the evidence. You sign it." : undefined,
        actions: may.run && (
          <>
            {button("Draft the decision", () => api.draft(id), "The lead analyst is on it")}
            {retestAll}
          </>
        ),
      };
    case "sign": {
      const draft = working?.draft;
      if (!draft) return { by: architect, title: `${stage.says}.` };
      return {
        by: <By agent={draft.by.split("@")[0] ?? ""}>{agentLabel(draft.by)}&apos;s draft</By>,
        title: `${RESULT[working.allowed[0] ?? "no-go"]}.`,
        reason: draft.summary,
        form: (
          <SignForm
            key={draft.at}
            working={working}
            draft={draft}
            name={me.name}
            onSign={async (decision) => {
              await api.sign(id, decision);
              await act(() => Promise.resolve(), `Signed the go-live decision for ${design.name}`);
              onSigned();
              document.getElementById("verdict")?.focus();
            }}
          />
        ),
      };
    }
    default:
      return { by: architect, title: `${stage.says}.` };
  }
}
