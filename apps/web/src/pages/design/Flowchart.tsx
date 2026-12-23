import { useId } from "react";
import { BOX, type Flowchart as Chart, twoLines } from "./chart-layout";

/** A finding's number, put on the box it's about. */
export interface Pin {
  n: number;
  tone: "bad" | "warn" | "good";
  /** Where the finding says it is. The box whose name is in it gets the pin. */
  about: string;
}

/** Each pin with its box. One that names no box has no place in the picture. */
const placed = (pins: readonly Pin[], boxes: Chart["boxes"]) =>
  pins.flatMap((pin) => {
    const about = pin.about.toLowerCase();
    const box = boxes.find((each) => about.includes(each.label.toLowerCase()));
    return box ? [{ ...pin, box }] : [];
  });

/** A design's own flowchart, drawn. What it shows is said in words too, for a screen reader. */
export function Flowchart({ chart, pins = [] }: { chart: Chart; pins?: readonly Pin[] }) {
  const id = useId();
  const { boxes, arrows, width, height } = chart;
  const says = arrows
    .map(({ from, to, label }) => `${from.label} to ${to.label}${label ? `: ${label}` : ""}`)
    .join(". ");
  return (
    <svg
      className="chart"
      role="img"
      aria-label={`Diagram. ${says || boxes.map((each) => each.label).join(", ")}`}
      viewBox={`-2 -14 ${String(width + 4)} ${String(height + 28)}`}
      style={{ maxWidth: width + 4 }}
    >
      <defs>
        <marker
          id={id}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M0 0.5 7.5 4 0 7.5z" fill="var(--ink-3)" />
        </marker>
      </defs>
      {arrows.map(({ from, to, label, dotted }, i) => {
        const ahead = to.x > from.x;
        const middle = BOX.height / 2;
        const [x1, y1] = [
          from.x + (ahead ? BOX.width : BOX.width / 2),
          from.y + (ahead ? middle : BOX.height),
        ];
        const [x2, y2] = [to.x + (ahead ? 0 : BOX.width / 2), to.y + (ahead ? middle : BOX.height)];
        const bend = ahead ? (x2 - x1) / 2 : 0;
        const path = ahead
          ? `M${String(x1)} ${String(y1)}C${String(x1 + bend)} ${String(y1)} ${String(x2 - bend)} ${String(y2)} ${String(x2 - 2)} ${String(y2)}`
          : `M${String(x1)} ${String(y1)}q0 14 ${String((x2 - x1) / 2)} 14t${String((x2 - x1) / 2)} ${String(y2 - y1 - 12)}`;
        return (
          <g key={i}>
            <path
              d={path}
              className="chart-line"
              strokeDasharray={dotted ? "4 4" : undefined}
              markerEnd={`url(#${id})`}
            />
            {label && (
              <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 7} className="chart-says">
                {twoLines(label, 16).map((line, n, all) => (
                  <tspan key={line} x={(x1 + x2) / 2} dy={n ? 12 : all.length > 1 ? -12 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
            )}
          </g>
        );
      })}
      {boxes.map((each) => {
        const lines = twoLines(each.label);
        return (
          <g key={each.id}>
            <rect
              x={each.x}
              y={each.y}
              width={BOX.width}
              height={BOX.height}
              rx={each.round ? 25 : 11}
              className="chart-box"
            />
            <text
              x={each.x + BOX.width / 2}
              y={each.y + BOX.height / 2 + 4.5}
              className="chart-name"
            >
              {lines.map((line, n) => (
                <tspan key={n} x={each.x + BOX.width / 2} dy={n ? 15 : lines.length > 1 ? -7.5 : 0}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
      {placed(pins, boxes).map(({ n, tone, box }, i, all) => {
        // Two on one box sit side by side.
        const before = all.slice(0, i).filter((each) => each.box === box).length;
        const [x, y] = [box.x + BOX.width - 6 - before * 34, box.y];
        return (
          <g key={n} className={`chart-pin chart-pin-${tone}`}>
            <circle cx={x} cy={y} r={15.5} />
            <text x={x} y={y + 5.5}>
              {n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
