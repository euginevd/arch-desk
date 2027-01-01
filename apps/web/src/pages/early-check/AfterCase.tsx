import { Button, ButtonLink, ErrorNotice, Field, Input, LinkButton } from "@arch-desk/ui";
import { useState } from "react";
import { type ApprovalStep, type RequestsApi, stagePageUrl, type WorkRequest } from "../../api";
import { go, href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { lower, stepNow, yourPart } from "./words";

/** Each step, and what's asked. Without `who`, it's their own word, under their own name. */
const STEPS: Record<
  ApprovalStep,
  { ask: string; who?: string; says: string; yes?: string; no?: string | null; note?: string }
> = {
  board: {
    ask: "Did the review board agree to buy or build it?",
    ...{ who: "The review board", says: "agreed" },
  },
  money: { ask: "Was the money approved?", who: "", says: "approved the money" },
  team: {
    ask: "Who's on the team?",
    ...{ who: "", says: "", yes: "Record the team", no: null },
  },
  plan: { ask: "Has the sponsor signed the plan?", who: "", says: "signed the plan" },
  release: { ask: "Has the money been released?", who: "", says: "released the money" },
  results: {
    ask: "Do the test results show it does the job?",
    ...{ says: "accepted the test results", yes: "Accept the results", no: "Not yet" },
    note: "What's missing, if anything (optional)",
  },
  live: {
    ask: "Is it live?",
    ...{ says: "put it live", yes: "It's live", no: null, note: "Anything to note (optional)" },
  },
  benefits: {
    ask: "Did it deliver what the business case promised?",
    ...{ says: "said it delivered", yes: "Yes, it delivered", no: "No, it didn't" },
    note: "What changed, against what the case said",
  },
};

/** What changes when the request is to retire a system. */
const RETIRING: Partial<typeof STEPS> = {
  board: { ...STEPS.board, ask: "Did the review board agree how to retire it?" },
  live: { ...STEPS.live, ask: "Is it switched off?", says: "switched it off", yes: "It's off" },
};

const stepsFor = ({ kind }: WorkRequest): typeof STEPS =>
  kind === "retire" ? { ...STEPS, ...RETIRING } : STEPS;

const STEP_ORDER = Object.keys(STEPS) as ApprovalStep[];

/** What's left once the case is signed: the approvals, the requirements, then the design. */
export function AfterCase({
  api,
  request,
  confirms,
  onChange,
}: {
  api: RequestsApi;
  request: WorkRequest;
  /** This person is a reviewer, so they confirm what the delivery lead shows. */
  confirms: boolean;
  onChange: (request: WorkRequest) => void;
}) {
  const { id, approvals, records, requirementsNeed: needs, architect } = request;
  const { busy, error, run } = useChange();
  /** The recorder can put the last one right. */
  const [again, setAgain] = useState(false);
  const act = (work: () => Promise<WorkRequest>) =>
    void run(async () => {
      onChange(await work());
      setAgain(false);
    });
  const now = stepNow(request);
  const parts = yourPart(request, confirms);
  /** Nothing waits for these, and only the architect can fill them in. */
  const unlinked = request.delivery?.links
    ? (request.delivery.build?.musts.filter(({ section }) => !section).length ?? 0)
    : 0;
  const last = approvals.find(({ step }) => step === records);
  // In the order they happen, whatever order they were saved in.
  const inOrder = STEP_ORDER.flatMap((each) => approvals.filter(({ step }) => step === each));
  return (
    <div className="request-next">
      {records && (!last || again) ? (
        <Record
          key={records}
          step={records}
          words={stepsFor(request)[records]}
          likely={likely(request, records)}
          busy={busy}
          onRecord={(said) => {
            act(() => api.recordApproval(id, { step: records, ...said }));
          }}
        />
      ) : request.takes ? (
        <>
          <p>
            {request.takes === "build"
              ? "The design is signed. The build pack has it, with its conditions and the standards it has to follow."
              : "The money is approved. The starter pack has what it's for, what it costs and the risks to manage."}{" "}
            <a href={stagePageUrl(id, request.takes === "build" ? "build" : "starter")} download>
              Download it
            </a>
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              const what = request.takes;
              if (what) act(() => api.take(id, what));
            }}
          >
            Pick it up
          </Button>
        </>
      ) : request.designs ? (
        <>
          <p>
            The money is there. The request, the business case and the start of the requirements are
            here for you.
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              act(() => api.pickUp(id));
            }}
          >
            Pick it up
          </Button>
        </>
      ) : request.finishes ? (
        <>
          {needs.length > 0 && (
            <div>
              <b>Before anyone can design from it</b>
              <ul className="case-needs">
                {needs.map((each) => (
                  <li key={each}>{each}</li>
                ))}
              </ul>
            </div>
          )}
          <p>
            Go through the requirements with{" "}
            {request.designing ? (request.case?.writer ?? "the analyst") : architect}. Once
            they&apos;re finished, they&apos;re locked, and the design starts from them.
          </p>
          <Button
            disabled={busy || needs.length > 0}
            onClick={() => {
              act(() => api.finishRequirements(id));
            }}
          >
            Finish the requirements
          </Button>
        </>
      ) : request.designId && !request.delivery?.build ? (
        <>
          <p>
            {now?.you
              ? "The reviewer wants changes. Your design says what they are."
              : now && now.state === "now"
                ? `${now.who} ${now.who.endsWith("s") ? "have" : "has"} it now, to ${lower(now.name)}. There's nothing for you to do yet.`
                : "Your design has everything that was said and decided."}
          </p>
          <ButtonLink href={href("requests", request.designId)}>Open your design</ButtonLink>
        </>
      ) : request.designing && !request.delivery?.build ? (
        <>
          <p>
            {request.draftId
              ? "Your draft has what the earlier stages found. Check each part."
              : "The draft starts with what's already known: the need, data, costs, rules and why this option won. Each part is marked for you to check."}
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              void run(async () => {
                go("requester", "draft", request.draftId ?? (await api.startDesign(id)));
              });
            }}
          >
            {request.draftId ? "Open your draft" : "Start the design"}
          </Button>
        </>
      ) : (
        (now?.state !== "now" && request.delivery?.liveAt && (
          <p>
            {request.kind === "retire" ? "It's switched off." : "It's live."} There&apos;s nothing
            left to do for now.
          </p>
        )) ||
        (now?.state === "now" &&
          (parts.length > 0 ? (
            <div>
              <ul className="case-needs">
                {parts.map((each) => (
                  <li key={each}>{each}</li>
                ))}
              </ul>
              <small>
                Each has its own box under{" "}
                {request.kind === "retire" ? "The switch-off" : "The build"}.
              </small>
            </div>
          ) : request.waits ? (
            <p>It&apos;s with you: {lower(now.name)}.</p>
          ) : (
            <p>
              Next, {lower(now.who)}: {lower(now.name)}.{" "}
              {unlinked === 0 && "There's nothing for you to do."}
            </p>
          )))
      )}
      {now?.state === "now" && unlinked > 0 && (
        <p>
          When you can, pick where the design does each must-have ({unlinked} left). Nothing waits
          for it.
        </p>
      )}
      {records && last && !again && (
        <LinkButton
          onClick={() => {
            setAgain(true);
          }}
        >
          {last.agreed ? "That's not right" : "They've changed their answer"}
        </LinkButton>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <details className="agreed-so-far">
        <summary>What&apos;s been agreed so far ({inOrder.length + 1})</summary>
        <ul className="approvals">
          <li>
            <b>{request.sponsor} signed the case</b>
            <small>{request.caseSignedAt && day(request.caseSignedAt)}</small>
          </li>
          {inOrder.map(({ step, agreed, who, note, by, at }) => (
            <li key={step}>
              <b>
                {step === "team"
                  ? `The team: ${who}`
                  : `${who} ${
                      agreed
                        ? stepsFor(request)[step].says
                        : step === "benefits"
                          ? "said it didn't deliver"
                          : "said no"
                    }`}
              </b>
              {note && <span>{note}</span>}
              <small>
                {day(at)}
                {STEPS[step].who !== undefined && `, written down by ${by}`}
              </small>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Whoever most likely decided it, to start with. The sponsor signs the plan, and whoever approved the money releases it. */
const likely = ({ sponsor, approvals }: WorkRequest, step: ApprovalStep): string | undefined =>
  step === "plan"
    ? (sponsor ?? undefined)
    : step === "release"
      ? approvals.find((each) => each.step === "money")?.who
      : undefined;

/** Someone outside arch-desk decides this. Here, it's only written down. */
function Record({
  step,
  words,
  likely: first,
  busy,
  onRecord,
}: {
  step: ApprovalStep;
  words: (typeof STEPS)[ApprovalStep];
  likely: string | undefined;
  busy: boolean;
  onRecord: (said: { agreed: boolean; who?: string; note: string }) => void;
}) {
  const { ask, who: usual, yes, no, note: noting } = words;
  const theirs = usual === undefined;
  const [who, setWho] = useState(first ?? usual ?? "");
  const [note, setNote] = useState("");
  const record = (agreed: boolean) => () => {
    onRecord({ agreed, note: note.trim(), ...(!theirs && { who: who.trim() }) });
  };
  return (
    <>
      <p>
        <b>{ask}</b>{" "}
        {!theirs &&
          (step === "team"
            ? "Write them down here so everyone can see who's on it."
            : "It's decided outside arch-desk. Write it down here so everyone can see it.")}
      </p>
      {!theirs && (
        <Field label={step === "team" ? "The team" : "Who decided"}>
          <Input
            maxLength={120}
            placeholder={step === "team" ? "Names or job titles" : "A name or a job title"}
            value={who}
            onChange={({ target }) => {
              setWho(target.value);
            }}
          />
        </Field>
      )}
      <Field label={noting ?? "Anything they said (optional)"}>
        <Input
          maxLength={1000}
          value={note}
          onChange={({ target }) => {
            setNote(target.value);
          }}
        />
      </Field>
      <div className="request-act">
        <Button disabled={busy || (!theirs && !who.trim())} onClick={record(true)}>
          {yes ?? "Yes, record it"}
        </Button>
        {no !== null && (
          <Button
            variant="secondary"
            disabled={busy || (!theirs && !who.trim())}
            onClick={record(false)}
          >
            {no ?? "They said no"}
          </Button>
        )}
        {!theirs && !who.trim() && (
          <small>{step === "team" ? "Say who's on it first." : "Say who decided first."}</small>
        )}
      </div>
    </>
  );
}
