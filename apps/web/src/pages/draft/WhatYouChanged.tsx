import { Button, LinkButton } from "@arch-desk/ui";
import type { Draft } from "../../api";
import { Differences } from "../../components/Differences";
import { count } from "../../design-words";
import "./WhatChanged.css";

type Returned = NonNullable<Draft["returned"]>;

/** An edited copy that came back: what they changed in it, and where someone else got there first. */
export function WhatYouChanged({
  returned: { from, latest, changes },
  busy,
  onPick,
}: {
  returned: Returned;
  busy: boolean;
  onPick: (heading: string, use: "mine" | "theirs") => void;
}) {
  const clashes = changes.filter((each) => each.clash);
  const left = clashes.filter((each) => !each.use).length;
  const now = `Version ${String(latest)}`;
  return (
    <section className="changed" aria-labelledby="you-changed">
      <header>
        <h2 id="you-changed">What you changed</h2>
        <p>Your copy of version {from}</p>
      </header>
      <p className="changed-says" role="status">
        {!changes.length
          ? `Nothing. This copy says the same as version ${String(latest)}.`
          : left
            ? `${now} changed ${count(left, "section")} you changed too. Pick which one to keep.`
            : `${count(changes.length, "section")}. Everything else is as it is in version ${String(latest)}.`}
      </p>
      <Differences
        // The ones to pick come first.
        changes={[...clashes, ...changes.filter((each) => !each.clash)].map((each) => ({
          ...each,
          before: each.now,
        }))}
        labels={[now, "Your copy"]}
        open={(each) => each.clash || changes.length <= 2}
      >
        {(each) =>
          each.clash && !each.use ? (
            <div className="differences-pick">
              <p>Both changed since version {from}.</p>
              <Pick {...{ busy, onPick }} heading={each.heading} use="theirs">
                Keep version {latest}
              </Pick>
              <Pick {...{ busy, onPick }} heading={each.heading} use="mine">
                Keep yours
              </Pick>
            </div>
          ) : (
            <div className="differences-pick">
              <p>{each.use === "mine" ? "Yours is in." : `${now}'s is in.`}</p>
              <LinkButton
                disabled={busy}
                aria-label={`${each.use === "mine" ? `Use version ${String(latest)} instead` : "Use yours instead"}: ${each.heading}`}
                onClick={() => {
                  onPick(each.heading, each.use === "mine" ? "theirs" : "mine");
                }}
              >
                {each.use === "mine"
                  ? `Use version ${String(latest)} instead`
                  : "Use yours instead"}
              </LinkButton>
            </div>
          )
        }
      </Differences>
    </section>
  );
}

const Pick = ({
  heading,
  use,
  busy,
  onPick,
  children,
}: {
  heading: string;
  use: "mine" | "theirs";
  busy: boolean;
  onPick: (heading: string, use: "mine" | "theirs") => void;
  children: React.ReactNode;
}) => (
  <Button
    small
    variant="secondary"
    disabled={busy}
    onClick={() => {
      onPick(heading, use);
    }}
  >
    {children}
  </Button>
);
