import { Badge, Timeline, type Tone } from "@arch-desk/ui";
import type { ReviewedDesign } from "../../api";
import { href } from "../../route";
import { eventsOf } from "./events";

const IS: Record<string, { tone: Tone; says: string }> = {
  queued: { tone: "info", says: "In line" },
  running: { tone: "info", says: "In review" },
  stopped: { tone: "bad", says: "Stopped" },
  drafted: { tone: "warn", says: "To be signed" },
  "sent-back": { tone: "warn", says: "Sent back" },
  signed: { tone: "good", says: "Signed" },
};

/** What happened to this version, and the versions before and after it. */
export function History({ page, base }: { page: ReviewedDesign; base: string }) {
  return (
    <>
      <Timeline label="What happened" items={eventsOf(page)} />
      {page.versions.length > 1 && (
        <section className="history-versions" aria-labelledby="history-versions">
          <h3 id="history-versions">Versions</h3>
          <ul>
            {page.versions.map(({ version, review }) => {
              const is = review ? IS[review.status] : null;
              return (
                <li key={version}>
                  {version === page.shown ? (
                    <b>Version {version}, open now</b>
                  ) : (
                    <a
                      href={href(
                        base,
                        page.id,
                        ...(version === page.version ? [] : [String(version)]),
                      )}
                    >
                      Version {version}
                    </a>
                  )}
                  <Badge tone={is?.tone ?? "neutral"}>{is?.says ?? "Not reviewed"}</Badge>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
