import {
  arrowPath,
  BOX,
  type Flowchart as Chart,
  inWords,
  short,
  twoLines,
} from "@arch-desk/diagrams";
import { useId } from "react";
import "./flowchart.css";

/** A design's own flowchart, drawn. What it shows is said in words too, for a screen reader. */
export function Flowchart({ chart }: { chart: Chart }) {
  const id = useId();
  const { boxes, arrows, width, height } = chart;
  return (
    <svg
      className="chart"
      role="img"
      aria-label={`Diagram. ${inWords(chart)}`}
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
      {arrows.map((arrow, i) => {
        const { label, dotted } = arrow;
        const { path, x, y } = arrowPath(arrow, chart);
        return (
          <g key={i}>
            <path
              d={path}
              className="chart-line"
              strokeDasharray={dotted ? "4 4" : undefined}
              markerEnd={`url(#${id})`}
            />
            {label && (
              <text x={x} y={y} className="chart-says">
                {twoLines(label, 16).map((line, n, all) => (
                  <tspan key={line} x={x} dy={n ? 12 : all.length > 1 ? -12 : 0}>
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
            {each.zone && (
              <text x={each.x + 4} y={each.y - 5} className="chart-zone">
                {short(each.zone)}
              </text>
            )}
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
    </svg>
  );
}
