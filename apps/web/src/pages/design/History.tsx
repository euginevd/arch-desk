import { Badge, Timeline } from "@arch-desk/ui";
import type { ReviewedDesign } from "../../api";
import { badgeOf } from "../../design-words";
import { href } from "../../route";
import { when } from "../../when";
import { eventsOf } from "./events";

/** What happened to this version, who had it, and its other versions. */
export function History({ page, base }: { page: ReviewedDesign; base: string }) {
  return (
    <>
      <Timeline label="What happened" items={eventsOf(page)} />
      {page.handovers.length > 0 && (
        <section className="history-versions" aria-labelledby="history-handovers">
          <h3 id="history-handovers">Handed over</h3>
          <ul>
            {page.handovers.map(({ from, to, by, at }) => (
              <li key={at}>
                <span>
                  {from ? `${from} to ${to}` : `Given to ${to}`}
                  {by !== from && `, by ${by}`}
                </span>
                <small>{when(at)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {page.versions.length > 1 && (
        <section className="history-versions" aria-labelledby="history-versions">
          <h3 id="history-versions">Versions</h3>
          <ul>
            {page.versions.map(({ version, status }) => {
              const is = badgeOf(status);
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
                  <Badge tone={is.tone}>{is.says}</Badge>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
