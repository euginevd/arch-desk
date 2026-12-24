import {
  AssistantMark,
  Button,
  ErrorNotice,
  IconButton,
  LinkButton,
  Textarea,
} from "@arch-desk/ui";
import { Check, ChevronLeft, ChevronRight, ImageUp, PenLine, Quote } from "lucide-react";
import { useId, useState } from "react";
import { type Draft, type DraftSection, type Help, problem } from "../../api";
import { Markdown } from "../design/Markdown";
import { useSaved } from "./use-saved";
import type { Say } from "./words";
import "./NextUp.css";

export interface Place {
  /** Where this question is among the ones that needed an answer. */
  at: number;
  of: number;
  back: string | null;
  next: string | null;
}

interface NextUpProps {
  draft: Draft;
  section: DraftSection;
  place: Place;
  busy: boolean;
  error: string | null;
  onGo: (section: string) => void;
  onWrite: Say;
  onType: Say;
  /** The desk writes it up from a note, or looks in the design when there's none. Saves nothing. */
  onHelp: (section: string, note?: string) => Promise<Help>;
  /** A picture of the diagram. Answers whether it went in. */
  onPicture: (file: File) => Promise<boolean>;
  /** Says nobody knows any of the ones that can wait. Null when a needed one is still open. */
  onRest: (() => void) | null;
}

const quoted = (from: readonly { quote: string; where: string }[]) =>
  from
    .map(({ quote, where }) => `${quote} (${where})`)
    .join("\n")
    .slice(0, 4000);

/** What people read and change has no Markdown bold in it. A drawing's code is left alone. */
const plainly = (text: string) => (text.includes("```") ? text : text.replaceAll("**", ""));

/** Puts the bold back on the labels that had it, so the design keeps the template's look. */
function relabelled(text: string, was: string) {
  const labels = [...was.matchAll(/^- \*\*(.+?)\*\*/gm)].map((each) => each[1] ?? "");
  return text
    .split("\n")
    .map((line) => {
      const label = labels.find((each) => line.startsWith(`- ${each}`));
      return label ? `- **${label}**${line.slice(label.length + 2)}` : line;
    })
    .join("\n");
}

/** An answer from before, with the choices they tapped picked again and the rest as their words. */
function pickedIn(text: string, choices: NonNullable<DraftSection["help"]>["choices"]) {
  const picks: Record<string, readonly string[]> = {};
  const rest = text.split("\n").filter((line) => {
    const choice = choices.find(({ label }) => line.startsWith(`- **${label}:** `));
    if (!choice) return true;
    const said = line.slice(`- **${choice.label}:** `.length);
    const options = choice.options.filter((option) => said.split(", ").includes(option));
    if (options.join(", ") !== said) return true;
    picks[choice.ask] = options;
    return false;
  });
  return { picks, note: rest.join("\n").trim() };
}

/** One gap at a time: the question, what the design says about it already, and choices to tap. */
export function NextUp(props: NextUpProps) {
  const { draft, section, place, busy, error, onGo, onWrite, onType, onHelp, onRest } = props;
  const { id, heading, needed, help } = section;
  const title = useId();
  const diagram = id === "diagram";
  /** Kept from when it opened: once they type, the section isn't empty any more. */
  const [offer] = useState(section.text === null ? (help?.suggested ?? null) : null);
  const [offering, setOffering] = useState(offer !== null);
  const [before] = useState(() => pickedIn(section.text ?? "", help?.choices ?? []));
  const [note, setNote] = useState(before.note);
  const [picks, setPicks] = useState<Record<string, readonly string[]>>(before.picks);
  /** What the desk wrote, until they say it's right. */
  const [wrote, setWrote] = useState<{
    help: Help;
    text: string;
    was: string;
    note: string;
  } | null>(null);
  const [asking, setAsking] = useState<readonly string[]>([]);
  const [writing, setWriting] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  const choices = help?.choices ?? [];
  const lines = choices.flatMap(({ ask, label }) =>
    picks[ask]?.length ? [`- **${label}:** ${picks[ask].join(", ")}`] : [],
  );
  const words = [note.trim(), lines.join("\n")].filter(Boolean).join("\n\n");
  /** The same for the desk, with no Markdown in it. */
  const plain = words.replaceAll("- **", "").replaceAll(":**", ":");
  const saved = useSaved(id, section.text, words, onType, !offering && !wrote && !writing);
  const shut = busy || writing;
  /** Choices on their own already read well, so only words they typed are worth writing up. */
  const writes = draft.writingHelp && note.trim() !== "";
  /** Their own note is a click away, so only words from the documents are shown as the source. */
  const sources = wrote?.help.from.filter(({ where }) => where !== "Your note") ?? [];

  const put = async (what: Parameters<Say>[1]) => {
    await onWrite(id, { ...what, was: await saved.settled() });
  };
  const writeUp = async () => {
    setWriting(true);
    setTrouble(null);
    try {
      const got = await onHelp(id, plain || undefined);
      setAsking(got.ask);
      if (got.text !== null) {
        setWrote({ help: got, text: plainly(got.text), was: got.text, note: plain });
      }
    } catch (caught) {
      setTrouble(problem(caught));
    } finally {
      setWriting(false);
    }
  };
  const pick = (ask: string, many: boolean, option: string) => {
    const now = picks[ask] ?? [];
    const on = now.includes(option);
    setPicks({
      ...picks,
      [ask]: on ? now.filter((each) => each !== option) : many ? [...now, option] : [option],
    });
  };
  const later = (
    <LinkButton
      disabled={shut}
      onClick={() => void put({ notKnown: true, ...(words && { note: words.slice(0, 1000) }) })}
    >
      Not known yet
    </LinkButton>
  );

  return (
    <section className="next-up" aria-labelledby={title}>
      <header>
        <span>
          Question {place.at} of {place.of}
        </span>
        <span className={needed ? "draft-needed" : "next-wait"}>
          {needed ? "Needed" : "Can wait"}
        </span>
        {(["back", "next"] as const).map((way) => (
          <IconButton
            key={way}
            label={way === "back" ? "The one before" : "Skip to the next one"}
            disabled={!place[way]}
            onClick={() => {
              if (place[way]) onGo(place[way]);
            }}
          >
            {way === "back" ? (
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </IconButton>
        ))}
      </header>
      <h2 id={title}>
        <small>{heading}</small>
        {help?.question ?? section.guide}
      </h2>

      {offering && offer ? (
        <>
          <div className="next-offer">
            <p>
              <Quote size={13} strokeWidth={2} aria-hidden="true" />
              {diagram
                ? "Drawn from the systems you listed. Check which way each arrow goes."
                : "Your design already says"}
            </p>
            {diagram ? (
              <Markdown text={offer.text} drawn />
            ) : (
              <ul>
                {offer.from.map(({ quote, where }) => (
                  <li key={quote}>
                    “{quote}” <small>{where}</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="draft-choices">
            <Button
              small
              disabled={shut}
              onClick={() => void put({ text: offer.text, from: quoted(offer.from) })}
            >
              <Check size={15} strokeWidth={2.5} aria-hidden="true" />
              Looks right
            </Button>
            <Button
              small
              variant="secondary"
              onClick={() => {
                setNote(offer.text);
                setOffering(false);
              }}
            >
              Change
            </Button>
            {!diagram && (
              <LinkButton
                onClick={() => {
                  setOffering(false);
                }}
              >
                Answer it myself
              </LinkButton>
            )}
            {!needed && later}
          </div>
          {diagram && <Picture {...props} busy={shut} />}
        </>
      ) : wrote ? (
        <>
          <div className="next-offer">
            <p>
              <AssistantMark size={16} />
              The desk wrote this. Change anything that's not right.
            </p>
            <Textarea
              aria-label={heading}
              rows={7}
              maxLength={60_000}
              value={wrote.text}
              onChange={(event) => {
                setWrote({ ...wrote, text: event.target.value });
              }}
            />
            {sources.length > 0 && (
              <ul>
                {sources.map(({ quote, where }) => (
                  <li key={quote}>
                    “{quote}” <small>{where}</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Asks all={asking} />
          <div className="draft-choices">
            <Button
              small
              disabled={shut || !wrote.text.trim()}
              onClick={() =>
                void put({
                  ...{ text: relabelled(wrote.text.trim(), wrote.was), by: "desk" },
                  from: wrote.note.slice(0, 4000) || quoted(wrote.help.from) || heading,
                })
              }
            >
              <Check size={15} strokeWidth={2.5} aria-hidden="true" />
              Looks right
            </Button>
            <LinkButton
              onClick={() => {
                setWrote(null);
              }}
            >
              Go back to my words
            </LinkButton>
          </div>
        </>
      ) : (
        <>
          {help?.hint && <p className="next-hint">{help.hint}</p>}
          {diagram && <Picture {...props} busy={shut} />}
          {choices.map(({ ask, many, options }) => (
            <fieldset key={ask} className="next-pick">
              {/* The heading asks it already, when there's only the one thing to ask. */}
              <legend className={ask === help?.question ? "visually-hidden" : undefined}>
                {ask}
                {many && <small>Pick any that fit</small>}
              </legend>
              {options.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={picks[ask]?.includes(option) ?? false}
                  disabled={writing}
                  onClick={() => {
                    pick(ask, many, option);
                  }}
                >
                  {picks[ask]?.includes(option) && (
                    <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                  )}
                  {option}
                </button>
              ))}
            </fieldset>
          ))}
          <Asks all={asking} />
          <Textarea
            aria-label={`Your answer: ${heading}`}
            rows={choices.length ? 2 : 4}
            maxLength={60_000}
            placeholder={
              help?.example ??
              (choices.length
                ? "Anything to add? A few words is fine."
                : diagram
                  ? "Or say what the parts are and what talks to what."
                  : "A few words is fine.")
            }
            value={note}
            readOnly={writing}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          {saved.moved && (
            <p className="next-moved">
              Someone else wrote in this section. Theirs is on the right.{" "}
              <LinkButton onClick={saved.keepMine}>Use mine instead</LinkButton>
            </p>
          )}
          {writing ? (
            <p className="draft-working" role="status">
              <AssistantMark size={18} working /> The desk is{" "}
              {words ? "writing it up" : "looking in your design"}…
            </p>
          ) : (
            <div className="draft-choices">
              {writes && (
                <Button small disabled={shut} onClick={() => void writeUp()}>
                  <PenLine size={15} strokeWidth={1.75} aria-hidden="true" />
                  Write it up
                </Button>
              )}
              <Button
                small
                variant={writes ? "secondary" : "primary"}
                disabled={shut || !words || saved.moved}
                onClick={() => void put({ text: words })}
              >
                {writes ? "Use my words" : "Next"}
              </Button>
              {draft.writingHelp && !words && (
                <Button small variant="secondary" disabled={shut} onClick={() => void writeUp()}>
                  Look in my design
                </Button>
              )}
              {!needed && later}
            </div>
          )}
        </>
      )}
      {(trouble ?? error) && <ErrorNotice>{trouble ?? error}</ErrorNotice>}
      {onRest && place.of > 1 && (
        <p className="next-rest">
          What's left can wait.{" "}
          <LinkButton disabled={shut} onClick={onRest}>
            Mark the rest as not known yet
          </LinkButton>
        </p>
      )}
    </section>
  );
}

const Asks = ({ all }: { all: readonly string[] }) =>
  all.length > 0 && (
    <div className="next-asks">
      <p>The desk still needs to know:</p>
      <ul>
        {all.map((each) => (
          <li key={each}>{each}</li>
        ))}
      </ul>
    </div>
  );

/** The diagram's own ways in: a picture, or the one that's in their file already. */
function Picture({ draft, section, busy, onGo, onPicture, onWrite }: NextUpProps) {
  const id = useId();
  const systems = draft.sections.find((each) => each.id === "systems");
  return (
    <div className="next-picture">
      <label htmlFor={id}>
        <ImageUp size={16} strokeWidth={1.75} aria-hidden="true" />
        Upload a diagram
        <input
          id={id}
          type="file"
          className="visually-hidden"
          accept=".png,.jpg,.jpeg,.svg,.mmd"
          disabled={busy || draft.found.length > 0}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onPicture(file);
            event.target.value = "";
          }}
        />
      </label>
      {draft.pictures && (
        <LinkButton
          disabled={busy}
          onClick={() => void onWrite("diagram", { picture: true, was: section.text })}
        >
          It's a picture in my file
        </LinkButton>
      )}
      {systems?.state === "empty" && (
        <LinkButton
          onClick={() => {
            onGo("systems");
          }}
        >
          Say which systems first, and it's drawn for you
        </LinkButton>
      )}
    </div>
  );
}
