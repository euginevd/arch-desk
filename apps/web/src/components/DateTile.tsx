import { Check } from "lucide-react";
import { day } from "../when";
import "./DateTile.css";

/** A date as a small calendar page. Red once it's past, and a tick once it's done. */
export function DateTile({ on, late, done }: { on: string; late?: boolean; done?: boolean }) {
  const [date, month] = day(on).split(" ");
  return (
    <time className={`date-tile${done ? " done" : late ? " late" : ""}`} dateTime={on}>
      <span className="visually-hidden">
        {done ? "Done, was due " : late ? "Late, was due " : "By "}
        {day(on)}
      </span>
      <span aria-hidden="true">
        {done ? (
          <Check size={17} strokeWidth={2.2} />
        ) : (
          <>
            <b>{date}</b>
            {month}
          </>
        )}
      </span>
    </time>
  );
}
