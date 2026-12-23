export interface Figure {
  /** A number, or a few words such as "99.9%". */
  n: string | number;
  says: string;
  /** Where it leads. Without it, it's only to read. */
  to?: string;
  hot?: boolean;
}

/** A row of large figures, each with what it counts. */
export function Figures({
  items,
  label = "At a glance",
}: {
  items: readonly Figure[];
  label?: string;
}) {
  return (
    <nav className="figures" aria-label={label}>
      {items.map(({ n, says, to, hot }) => {
        const inside = (
          <>
            <b>{n}</b> <small>{says}</small>
          </>
        );
        return to ? (
          <a key={says} href={to} className={hot ? "hot" : undefined}>
            {inside}
          </a>
        ) : (
          <div key={says}>{inside}</div>
        );
      })}
    </nav>
  );
}
