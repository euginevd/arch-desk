import { AssistantMark, Avatar } from "@arch-desk/ui";
import { useEffect, useState } from "react";

// The left of the sign-in page. The card is a sample review going round: the architects read the
// design, their evidence shows, a draft waits for a person, and the person signs. It's decoration,
// so screen readers skip it, and with reduced motion it stays on the signed frame.
const FRAMES = [
  {
    title: "Five architects are reading it",
    detail: "Diagram, data and systems",
    pill: "Checking",
    tone: "",
  },
  {
    title: "Five architects are reading it",
    detail: "Diagram, data and systems",
    pill: "Checking",
    tone: "",
  },
  {
    title: "Approve with 1 condition",
    detail: "The photo store needs an owner",
    pill: "Your call",
    tone: "warn",
  },
  {
    title: "Approve with 1 condition",
    detail: "The photo store needs an owner",
    pill: "Signed",
    tone: "good",
  },
] as const;
const LAST = FRAMES.length - 1;
const FRAME_MS = 2400;

const POINTS = [
  { figure: "5", unit: "architects", text: "Check every design" },
  { figure: "100", unit: "%", text: "Findings show evidence" },
  { figure: "1", unit: "person", text: "Signs each decision" },
];

function still(): boolean {
  return (
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function SampleReview() {
  const [at, setAt] = useState(() => (still() ? LAST : 0));
  useEffect(() => {
    if (still()) return;
    const loop = window.setInterval(() => {
      setAt((now) => (now + 1) % FRAMES.length);
    }, FRAME_MS);
    return () => {
      window.clearInterval(loop);
    };
  }, []);
  const frame = FRAMES[at] ?? FRAMES[3];

  return (
    <div className="scene" aria-hidden="true">
      <span className="scene-chip">Sample design</span>
      <div className="scene-back two" />
      <div className="scene-back" />
      <div className="scene-front">
        <div className="scene-head">
          <div>
            <p className="scene-id">Claims team · Version 1</p>
            <p className="scene-title">Claim photo reader</p>
          </div>
          <span className="scene-count">
            2 <small>findings</small>
          </span>
        </div>
        <div className="scene-draft">
          <AssistantMark size={26} />
          <span key={frame.title} className="scene-words">
            <b>{frame.title}</b>
            <small>{frame.detail}</small>
          </span>
          <span className={`scene-pill ${frame.tone}`}>{frame.pill}</span>
        </div>
        <div className={at >= 1 ? "scene-sources on" : "scene-sources"}>
          <span>The rule</span>
          <span>The quote</span>
          <span>The fix</span>
        </div>
        <p className={at === LAST ? "scene-signed on" : "scene-signed"}>
          <Avatar name="Alex Reid" />
          Signed by Alex Reid, named architect
        </p>
      </div>
    </div>
  );
}

export function SignInHero() {
  return (
    <section className="signin-hero">
      <h1>
        Agents check the design.{" "}
        <span>
          <em>You</em> make the call.
        </span>
      </h1>
      <p className="signin-lede">
        AI architects read each design against your organisation's own rules. The draft comes to
        you, with the rule and the evidence behind every finding.
      </p>
      <SampleReview />
      <ul className="signin-points">
        {POINTS.map(({ figure, unit, text }) => (
          <li key={text}>
            <span className="signin-figure">
              {figure} <small>{unit}</small>
            </span>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
