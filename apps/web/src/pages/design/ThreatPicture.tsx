import {
  Box,
  Database,
  FileText,
  LockKeyhole,
  type LucideIcon,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import type { ModelledThreat, ThreatModel } from "../../api";
import { layOut } from "./threat-layout";
import { list } from "./words";

/** A picture for each kind of system, from its name. The name is always beside it. */
const PICTURES: [RegExp, LucideIcon][] = [
  [/\b(app|phone|website|screen|browser|portal)s?\b/i, Smartphone],
  [/\b(store|database|library|warehouse|bucket|record|list)s?\b/i, Database],
  [/\b(ai|model|agent|assistant|reading|summary)s?\b/i, Sparkles],
  [/\b(form|document|letter|report|file)s?\b/i, FileText],
  [/\b(staff|member|customer|user|people|person|team|analyst)s?\b/i, Users],
];

/** The marks there's room for on one line, highest level first. The list below has them all. */
const MOST = 4;

/** One threat's number, in the colour of its level. It opens the threat. */
export function ThreatMark({
  threat,
  onOpen,
}: {
  threat: ModelledThreat;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className={`tm-mark tm-mark-${threat.level}`}
      title={threat.title}
      aria-label={`${threat.id}, ${threat.level}: ${threat.title}`}
      onClick={() => {
        onOpen(threat.id);
      }}
    >
      {threat.id}
    </button>
  );
}

interface ThreatPictureProps {
  model: ThreatModel;
  /** The parts to light up: those of the threat someone is looking at. */
  lit: readonly string[];
  onOpen: (id: string) => void;
}

/** How data moves between the systems, each trust boundary it crosses, and the threats there. */
export function ThreatPicture({ model, lit, onOpen }: ThreatPictureProps) {
  const { flows, boundaries, threats } = model;
  const { boxes, lines, height, columns } = layOut(flows);
  const at = (ids: readonly string[]) =>
    threats.filter((each) => each.at.some((id) => ids.includes(id)));
  const drawn = lines.map((line) => {
    const ids = [...line.flows.map((each) => each.id), ...line.crosses];
    return { ...line, threats: at(ids), on: ids.some((id) => lit.includes(id)) };
  });
  const carries = (line: (typeof drawn)[number]) => line.flows.map((each) => each.carries);
  const crossed = (line: (typeof drawn)[number]) =>
    boundaries.filter((each) => line.crosses.includes(each.id));

  return (
    <>
      <div className="tm-picture">
        <div
          className={lit.length ? "tm-canvas lit" : "tm-canvas"}
          style={{ height, minWidth: columns * 190 - 80 }}
        >
          <svg viewBox={`0 0 100 ${String(height)}`} preserveAspectRatio="none" aria-hidden="true">
            {drawn.map(({ path, on }) => (
              <g key={path} className={on ? "on" : undefined}>
                <path className="tm-line" d={path} />
                <path className="tm-moving" d={path} />
              </g>
            ))}
          </svg>
          {drawn.map(({ path, end, on }) => (
            <i
              key={path}
              className={["tm-arrow", end.up && "up", on && "on"].filter(Boolean).join(" ")}
              style={{ left: `${String(end.x)}%`, top: end.y }}
              aria-hidden="true"
            />
          ))}
          {boxes.map(({ name, left, width, y }) => {
            const Icon = PICTURES.find(([words]) => words.test(name))?.[1] ?? Box;
            return (
              <div
                key={name}
                className="tm-box"
                style={{ left: `${String(left)}%`, width: `${String(width)}%`, top: y }}
                aria-hidden="true"
              >
                <Icon size={18} strokeWidth={1.7} />
                {name}
              </div>
            );
          })}
          <ul aria-label="How data moves">
            {drawn.map((line) => (
              <li
                key={line.path}
                className={["tm-spot", line.crosses.length && "wall", line.on && "on"]
                  .filter(Boolean)
                  .join(" ")}
                style={{ left: `${String(line.x)}%`, top: line.y }}
              >
                <span className="visually-hidden">
                  {line.flows[0]?.from} to {line.flows[0]?.to}: {list(carries(line))}
                  {crossed(line).map((each) => `. Crosses ${each.id}, ${each.name}`)}
                </span>
                {line.crosses.length > 0 && (
                  <span className="tm-wall" aria-hidden="true">
                    <LockKeyhole size={11} strokeWidth={2.2} />
                    {line.crosses.join(", ")}
                  </span>
                )}
                <span className="tm-marks">
                  {line.threats.slice(0, MOST).map((each) => (
                    <ThreatMark key={each.id} threat={each} onOpen={onOpen} />
                  ))}
                  {line.threats.length > MOST && (
                    <small>and {line.threats.length - MOST} more</small>
                  )}
                </span>
                <span className="tm-carries" aria-hidden="true">
                  {carries(line).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* A phone has no room for the picture, so it gets the same in rows. */}
      <ol className="tm-rows" aria-label="How data moves">
        {drawn.map((line) => (
          <li key={line.path}>
            <b>
              {line.flows[0]?.from} to {line.flows[0]?.to}
            </b>
            <span>{carries(line).join(", ")}</span>
            <span className="tm-marks">
              {line.crosses.length > 0 && (
                <span className="tm-wall">
                  <LockKeyhole size={11} strokeWidth={2.2} aria-hidden="true" />
                  {line.crosses.join(", ")}
                </span>
              )}
              {line.threats.map((each) => (
                <ThreatMark key={each.id} threat={each} onOpen={onOpen} />
              ))}
            </span>
          </li>
        ))}
      </ol>
      {boundaries.length > 0 && (
        <ul className="tm-walls" aria-label="Trust boundaries">
          {boundaries.map(({ id, name, crosses }) => (
            <li key={id} className={lit.includes(id) ? "on" : undefined}>
              <span className="tm-wall">
                <LockKeyhole size={11} strokeWidth={2.2} aria-hidden="true" />
                {id}
              </span>
              <span>
                <b>{name}</b>
                <small>{crosses}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
