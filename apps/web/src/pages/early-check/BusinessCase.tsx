import {
  Button,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Panel,
  Select,
  Table,
  Textarea,
} from "@arch-desk/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { CaseOption, CasePage, RequestsApi, WorkRequest } from "../../api";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import { AfterCase } from "./AfterCase";
import { Build } from "./Build";
import { Notes } from "./Notes";
import { Facts, WholeCheck } from "./parts";
import { Requirements } from "./Requirements";
import { answered, costWords, dollars, dollarsIn, OPTIONS, overThree, picksUp } from "./words";

const EMPTY: CaseOption = {
  ...{ kind: "buy", name: "", about: "", risks: "" },
  ...{ once: null, yearly: null, saves: null },
};
/** How long they stop typing for before it saves. */
const PAUSE_MS = 700;
const NUMBERS = [
  ["once", "To set up"],
  ["yearly", "To run, a year"],
  ["saves", "Saves, a year"],
] as const;

/**
 * The business case for a request its sponsor backed. Whoever writes it types straight into the page,
 * and it saves as they go. Everyone else reads the same page.
 */
export function BusinessCase({
  api,
  request,
  first,
  name,
  confirms,
  factory,
  onChange,
  onGone,
}: {
  api: RequestsApi;
  request: WorkRequest;
  /** The case as it opened. */
  first: CasePage;
  name: string;
  /** They're a reviewer. */
  confirms: boolean;
  /** Software Factory, above the build, while it's on. */
  factory?: ReactNode;
  onChange: (request: WorkRequest) => void;
  /** It isn't theirs any more. */
  onGone: () => void;
}) {
  const { id, case: at } = request;
  const [mine, setMine] = useState(first);
  const saved = useRef(first);
  const [back, setBack] = useState("");
  const saving = useChange();
  const change = useChange();
  const writes = at?.status === "open" && at.writes && !at.drafting;
  // Only its writer has anything unsaved. Everyone else sees what the server has.
  const page = writes ? mine : first;
  const edit = (over: Partial<CasePage>) => {
    setMine((now) => ({ ...now, ...over }));
  };
  const option = (place: number, over: Partial<CaseOption>) => {
    edit({ options: mine.options.map((each, n) => (n === place ? { ...each, ...over } : each)) });
  };
  const save = async (now: CasePage) => {
    const kept = await api.saveCase(id, now);
    saved.current = now;
    onChange(kept);
    return kept;
  };
  const run = (work: () => Promise<WorkRequest>) => {
    void change.run(async () => {
      onChange(await work());
    });
  };
  // It saves once they stop typing for a moment.
  const keep = useRef(save);
  useEffect(() => {
    keep.current = save;
  });
  const { run: saves } = saving;
  useEffect(() => {
    if (!writes || mine === saved.current) return;
    const soon = setTimeout(() => {
      void saves(async () => {
        await keep.current(mine);
      });
    }, PAUSE_MS);
    return () => {
      clearTimeout(soon);
    };
  }, [mine, saves, writes]);
  /** Saves what's typed, then goes on if nothing is missing. What's missing shows either way. */
  const finish = (next: () => Promise<WorkRequest>) => {
    run(async () => {
      const kept = await save(mine);
      return kept.caseNeeds.length ? kept : next();
    });
  };
  const notes = request.notes.filter(({ onCase }) => onCase);
  const costs = request.costs && costWords(request.costs);
  const signed = at?.status === "signed";
  const { requirements, architect } = request;
  /** The writer asks whoever raised it. Later the architect asks the writer. */
  const asks =
    writes && !request.own
      ? request.by
      : signed && architect && !request.requirementsDoneAt && architect !== at.writer
        ? request.designing
          ? at.writer
          : at.writes
            ? architect
            : null
        : null;
  const needed = requirements && (
    <Requirements api={api} request={request} first={requirements} onChange={onChange} />
  );
  const theCase = (
    <Panel
      title="The business case"
      note={
        at?.status === "signed"
          ? "Signed"
          : saving.busy
            ? "Saving…"
            : writes
              ? "Saves itself"
              : "Draft"
      }
      as="article"
      className="business-case"
    >
      {at?.drafting ? (
        <p className="request-advice" role="status">
          Claude is drafting it from the request. It takes about a minute.
        </p>
      ) : (
        <>
          <Words
            label="The problem"
            hint={costs ? `Today: ${costs.says}. ${costs.sum}` : undefined}
            value={page.problem}
            rows={3}
            onChange={
              writes
                ? (problem) => {
                    edit({ problem });
                  }
                : undefined
            }
          />
          <Table label="The options" stacks className="case-options">
            <thead>
              <tr>
                <th scope="col">Option</th>
                {NUMBERS.map(([key, says]) => (
                  <th key={key} scope="col">
                    {says}
                  </th>
                ))}
                <th scope="col">Over three years</th>
              </tr>
            </thead>
            <tbody>
              {page.options.map((each, n) => (
                // An option has no id of its own: its place is what picks it.
                <tr key={n} className={page.pick === n ? "is-picked" : undefined}>
                  <th scope="row" data-label="Option">
                    {writes ? (
                      <label>
                        <input
                          type="radio"
                          name="recommended"
                          checked={page.pick === n}
                          onChange={() => {
                            edit({ pick: n });
                          }}
                        />
                        <span>
                          {each.name || "New option"}
                          <small>{page.pick === n ? "Recommended" : OPTIONS[each.kind]}</small>
                        </span>
                      </label>
                    ) : (
                      <span>
                        {each.name}
                        <small>{page.pick === n ? "Recommended" : OPTIONS[each.kind]}</small>
                      </span>
                    )}
                  </th>
                  {NUMBERS.map(([key, says]) => (
                    <td key={key} data-label={says}>
                      {writes && each.kind !== "nothing" ? (
                        <Money
                          label={`${each.name || "New option"}: ${says.toLowerCase()}, in dollars`}
                          value={each[key]}
                          onChange={(amount) => {
                            option(n, { [key]: amount });
                          }}
                        />
                      ) : (
                        dollars(each[key])
                      )}
                    </td>
                  ))}
                  <td data-label="Over three years">
                    <b>{overThree(each).says}</b>
                    <small>{overThree(each).means}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="case-why">
            <Words
              label="Why the recommended one"
              value={page.why}
              rows={4}
              onChange={
                writes
                  ? (why) => {
                      edit({ why });
                    }
                  : undefined
              }
            />
            <Words
              label="How we'll know it worked"
              hint={writes ? "It's checked again after go-live." : undefined}
              value={page.measures}
              rows={4}
              max={1000}
              onChange={
                writes
                  ? (measures) => {
                      edit({ measures });
                    }
                  : undefined
              }
            />
          </div>
          {(writes || page.options.some(({ kind }) => kind !== "nothing")) && (
            <section className="request-part">
              <h3>What each option means</h3>
              <ul>
                {page.options.map((each, n) =>
                  each.kind === "nothing" ? null : (
                    <li key={n}>
                      <details open={writes && !each.name ? true : undefined}>
                        <summary>
                          <b>{each.name || "New option"}</b>
                          <span>{each.about}</span>
                        </summary>
                        {writes ? (
                          <div className="case-option">
                            <Field label="Name">
                              <Input
                                maxLength={120}
                                value={each.name}
                                onChange={({ target }) => {
                                  option(n, { name: target.value });
                                }}
                              />
                            </Field>
                            <Field label="Kind">
                              <Select
                                value={each.kind}
                                onChange={({ target }) => {
                                  option(n, { kind: target.value as CaseOption["kind"] });
                                }}
                              >
                                {(["reuse", "buy", "build", "other"] as const).map((kind) => (
                                  <option key={kind} value={kind}>
                                    {OPTIONS[kind]}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                            <Words
                              label="What it is"
                              value={each.about}
                              max={600}
                              onChange={(about) => {
                                option(n, { about });
                              }}
                            />
                            <Words
                              label="What could go wrong"
                              value={each.risks}
                              max={600}
                              onChange={(risks) => {
                                option(n, { risks });
                              }}
                            />
                            <LinkButton
                              onClick={() => {
                                const { pick } = mine;
                                edit({
                                  options: mine.options.filter((_, place) => place !== n),
                                  pick:
                                    pick === null || pick === n ? null : pick > n ? pick - 1 : pick,
                                });
                              }}
                            >
                              Remove this option
                            </LinkButton>
                          </div>
                        ) : (
                          each.risks && (
                            <p>
                              <b>What could go wrong:</b> {each.risks}
                            </p>
                          )
                        )}
                      </details>
                    </li>
                  ),
                )}
              </ul>
              {writes && page.options.length < 5 && (
                <LinkButton
                  onClick={() => {
                    edit({ options: [...mine.options, EMPTY] });
                  }}
                >
                  Add an option
                </LinkButton>
              )}
            </section>
          )}
          {saving.error && <ErrorNotice>{saving.error}</ErrorNotice>}
        </>
      )}
      {!signed && !at?.drafting && needed && (
        <details className="request-whole">
          <summary>
            {request.editsRequirements
              ? "Start the business requirements"
              : "See the business requirements so far"}
          </summary>
          <p className="muted small">
            What the recommended option has to do. They&apos;re finished with a solution architect
            once the money is approved, so a start is enough for now.
          </p>
          {needed}
        </details>
      )}
      <details className="request-whole">
        <summary>See the request and its early architecture check</summary>
        <p className="request-words">{request.words}</p>
        <Facts of={request.facts} />
        <p className="muted small">
          {request.by} asked on {day(request.at)}.{" "}
          {answered(request)
            .map(({ ask, says }) => `${ask} ${says}.`)
            .join(" ")}
        </p>
        {request.decided && (
          <p>
            <b>{request.sponsor} backed it:</b> {request.decided.reasons}
          </p>
        )}
        <Notes
          notes={request.notes.filter(({ onCase }) => !onCase)}
          to={null}
          busy={false}
          onSend={() => Promise.resolve(false)}
        />
        <WholeCheck page={request.page} />
      </details>
    </Panel>
  );
  return (
    <div className="request-both is-sponsor">
      {signed ? (
        <div className="request-side">
          {factory}
          <Build api={api} request={request} onChange={onChange} confirms={confirms} />
          {request.delivery?.build ? (
            // The build has each must-have already, so the rest is there when someone wants it.
            <details className="panel request-folded">
              <summary>See the business requirements</summary>
              {needed}
            </details>
          ) : (
            <Panel
              title="Business requirements"
              note={
                request.requirementsDoneAt
                  ? `Finished ${day(request.requirementsDoneAt)}`
                  : request.editsRequirements
                    ? "Saves itself"
                    : "Draft"
              }
              as="article"
            >
              {request.editsRequirements && !request.finishes && (
                <p className="muted small">
                  A start is enough for now. You finish them with a solution architect once the
                  money is approved.
                </p>
              )}
              {needed}
            </Panel>
          )}
          <details className="panel request-folded">
            <summary>See the signed business case</summary>
            {theCase}
          </details>
        </div>
      ) : (
        theCase
      )}
      <div className="request-side">
        <Panel
          title={
            request.waits
              ? "What you need to do"
              : picksUp(request)
                ? "Ready for you"
                : "What's next"
          }
        >
          {signed ? (
            <AfterCase api={api} request={request} confirms={confirms} onChange={onChange} />
          ) : (
            <div className="request-next">
              {at?.takes ? (
                <>
                  <p>
                    {request.sponsor} backed this, and nobody is writing the case yet.{" "}
                    {at.drafting
                      ? "Claude's draft is on its way."
                      : request.caseFailed
                        ? "There's no draft yet."
                        : "Claude has drafted it. The numbers are for you to fill in."}
                  </p>
                  <Button
                    disabled={change.busy}
                    onClick={() => {
                      run(() => api.takeCase(id));
                    }}
                  >
                    {request.backs ? "Write it myself" : "Pick it up"}
                  </Button>
                  {request.backs && at.analysts && (
                    <small>Or leave it for an analyst to pick up.</small>
                  )}
                </>
              ) : writes ? (
                <>
                  {at.returned && (
                    <p className="request-after is-yours">
                      {request.sponsor} sent it back. What to change is under Messages.
                    </p>
                  )}
                  {request.caseFailed && (
                    <>
                      <p>The case is empty. Write it yourself, or have Claude draft it first.</p>
                      <Button
                        variant="secondary"
                        disabled={change.busy}
                        onClick={() => {
                          run(() => api.draftCase(id));
                        }}
                      >
                        Draft it with Claude
                      </Button>
                    </>
                  )}
                  {request.caseNeeds.length > 0 && (
                    <div>
                      <b>
                        Before {request.backs ? "you sign" : `${request.sponsor ?? "it"} can sign`}
                      </b>
                      <ul className="case-needs">
                        {request.caseNeeds.map((each) => (
                          <li key={each}>{each}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!at.returned && !request.caseFailed && request.caseNeeds.length === 0 && (
                    <p>
                      Every part is filled in. Read it through
                      {page.gaps.length > 0 && ", settle what's still to find out"}, then{" "}
                      {request.backs
                        ? "sign it. Signing says you stand behind the numbers."
                        : `send it to ${request.sponsor ?? "its sponsor"} to sign.`}
                    </p>
                  )}
                  <Button
                    disabled={change.busy}
                    onClick={() => {
                      finish(() => (request.backs ? api.signCase(id) : api.sendCase(id)));
                    }}
                  >
                    {request.backs
                      ? `Sign as ${name}`
                      : `Send it to ${request.sponsor ?? "its sponsor"}`}
                  </Button>
                  {at.analysts && (
                    <LinkButton
                      disabled={change.busy}
                      onClick={() => {
                        void change.run(async () => {
                          await save(mine);
                          await api.releaseCase(id);
                          onGone();
                        });
                      }}
                    >
                      {request.backs ? "Leave it for an analyst" : "Put it back in the queue"}
                    </LinkButton>
                  )}
                </>
              ) : at?.status === "sent" && request.backs ? (
                <>
                  <p>
                    {at.writer} finished it. Signing says you stand behind the numbers. It spends
                    nothing.
                  </p>
                  <Button
                    disabled={change.busy}
                    onClick={() => {
                      run(() => api.signCase(id));
                    }}
                  >
                    Sign as {name}
                  </Button>
                  <Field
                    label="Or send it back"
                    hint={`${at.writer ?? "Its writer"} gets an email.`}
                  >
                    <Textarea
                      rows={2}
                      maxLength={2000}
                      placeholder="What needs to change?"
                      value={back}
                      onChange={({ target }) => {
                        setBack(target.value);
                      }}
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    disabled={change.busy || !back.trim()}
                    onClick={() => {
                      run(() => api.returnCase(id, back.trim()));
                    }}
                  >
                    Send it back
                  </Button>
                </>
              ) : (
                <p>
                  {at?.status === "sent"
                    ? `${request.sponsor ?? "The sponsor"} has it to sign.`
                    : at?.drafting
                      ? "You can fill it in once the draft is here."
                      : `${at?.writer ?? "Someone"} is writing it.`}
                </p>
              )}
              {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
            </div>
          )}
        </Panel>
        {page.gaps.length > 0 && !at?.drafting && !signed && (
          <Panel title="Still to find out">
            <ul className="case-gaps">
              {page.gaps.map((gap, n) => (
                <li key={gap}>
                  {gap}
                  {writes && (
                    <LinkButton
                      aria-label={`Done: ${gap}`}
                      onClick={() => {
                        edit({ gaps: mine.gaps.filter((_, place) => place !== n) });
                      }}
                    >
                      Done
                    </LinkButton>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {(notes.length > 0 || asks) && (
          <Panel title={notes.length ? "Messages" : `Ask ${asks ?? request.by} something`}>
            <Notes
              notes={notes}
              to={asks}
              busy={change.busy}
              onSend={(words) =>
                change.run(async () => {
                  onChange(await api.note(id, words));
                })
              }
              starter={signed ? null : (page.gaps[0] ?? null)}
            />
          </Panel>
        )}
      </div>
    </div>
  );
}

/** A heading and what's under it: a box for its writer, and plain words for everyone else. */
/** Dollars as someone types them. It's tidied once they leave it, so "22k" can be finished first. */
function Money({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (amount: number | null) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const unclear = typed !== null && typed.trim() !== "" && dollarsIn(typed) === null;
  return (
    <Input
      inputMode="text"
      placeholder="$"
      aria-label={label}
      aria-invalid={unclear || undefined}
      title={unclear ? "Type an amount, such as 22,000 or 22k" : undefined}
      value={typed ?? value?.toLocaleString("en-AU") ?? ""}
      onChange={({ target }) => {
        setTyped(target.value);
        onChange(dollarsIn(target.value));
      }}
      onBlur={() => {
        if (!unclear) setTyped(null);
      }}
    />
  );
}

function Words({
  label,
  hint,
  value,
  rows = 2,
  max = 2000,
  onChange,
}: {
  label: string;
  hint?: string | undefined;
  value: string;
  rows?: number;
  max?: number;
  onChange?: ((words: string) => void) | undefined;
}) {
  if (onChange) {
    return (
      <Field label={label} hint={hint}>
        <Textarea
          rows={rows}
          maxLength={max}
          value={value}
          onChange={({ target }) => {
            onChange(target.value);
          }}
        />
      </Field>
    );
  }
  return (
    <section className="request-step">
      <h3>{label}</h3>
      <p className="case-words">{value || "Not written yet."}</p>
      {hint && <small>{hint}</small>}
    </section>
  );
}
