import { Button, ButtonLink, ErrorNotice, Field, Input, LinkButton } from "@arch-desk/ui";
import { useState } from "react";
import type { ApprovalStep, RequestsApi, WorkRequest } from "../../api";
import { go, href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { lower, stepNow } from "./words";

const STEPS: Record<ApprovalStep, { ask: string; who: string }> = {
  board: { ask: "Did the review board agree to buy or build it?", who: "The review board" },
  money: { ask: "Was the money approved?", who: "" },
};

/** What's left once the case is signed: the approvals, the requirements, then the design. */
export function AfterCase({
  api,
  request,
  onChange,
}: {
  api: RequestsApi;
  request: WorkRequest;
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
  const last = approvals.find(({ step }) => step === records);
  return (
    <div className="request-next">
      <ul className="approvals">
        <li>
          <b>{request.sponsor} signed the case</b>
          <small>{request.caseSignedAt && day(request.caseSignedAt)}</small>
        </li>
        {approvals.map(({ step, agreed, who, note, by, at }) => (
          <li key={step}>
            <b>
              {who} {agreed ? (step === "board" ? "agreed" : "approved the money") : "said no"}
            </b>
            {note && <span>{note}</span>}
            <small>
              {day(at)}, written down by {by}
            </small>
          </li>
        ))}
      </ul>
      {records && (!last || again) ? (
        <Record
          key={records}
          step={records}
          busy={busy}
          onRecord={(said) => {
            act(() => api.recordApproval(id, { step: records, ...said }));
          }}
        />
      ) : request.designs ? (
        <>
          <p>
            The money is approved. The request, the business case and the start of the requirements
            are here for you.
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
      ) : request.designId ? (
        <ButtonLink href={href("requests", request.designId)}>Open your design</ButtonLink>
      ) : request.designing ? (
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
        now?.state === "now" && (
          <p>
            Next, {lower(now.who)}: {lower(now.name)}. There&apos;s nothing for you to do.
          </p>
        )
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
    </div>
  );
}

/** Someone outside arch-desk decides this. Here, it's only written down. */
function Record({
  step,
  busy,
  onRecord,
}: {
  step: ApprovalStep;
  busy: boolean;
  onRecord: (said: { agreed: boolean; who: string; note: string }) => void;
}) {
  const { ask, who: usual } = STEPS[step];
  const [who, setWho] = useState(usual);
  const [note, setNote] = useState("");
  const record = (agreed: boolean) => () => {
    onRecord({ agreed, who: who.trim(), note: note.trim() });
  };
  return (
    <>
      <p>
        <b>{ask}</b> It&apos;s decided outside arch-desk. Write it down here so everyone can see it.
      </p>
      <Field label="Who decided">
        <Input
          maxLength={120}
          placeholder="A name or a job title"
          value={who}
          onChange={({ target }) => {
            setWho(target.value);
          }}
        />
      </Field>
      <Field label="Anything they said (optional)">
        <Input
          maxLength={500}
          value={note}
          onChange={({ target }) => {
            setNote(target.value);
          }}
        />
      </Field>
      <div className="request-act">
        <Button disabled={busy || !who.trim()} onClick={record(true)}>
          Yes, record it
        </Button>
        <Button variant="secondary" disabled={busy || !who.trim()} onClick={record(false)}>
          They said no
        </Button>
      </div>
    </>
  );
}
