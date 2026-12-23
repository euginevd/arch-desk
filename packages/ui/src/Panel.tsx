import { type ReactNode, useId } from "react";
import { classes } from "./classes";

interface PanelProps {
  /** Names the panel. Without one, give it a `label`. */
  title?: ReactNode;
  label?: string;
  /** Beside the title: a count, a version or a state. */
  note?: ReactNode;
  /** The panel's own buttons, at the right. */
  actions?: ReactNode;
  /** An article stands on its own, like one system or one agent. */
  as?: "section" | "article";
  className?: string;
  children?: ReactNode;
}

/** A white card with a double ring. */
export function Panel({
  title,
  label,
  note,
  actions,
  as: Tag = "section",
  className,
  children,
}: PanelProps) {
  const id = useId();
  return (
    <Tag
      className={classes("panel", className)}
      aria-labelledby={title ? id : undefined}
      aria-label={title ? undefined : label}
    >
      {(title || note || actions) && (
        <div className="panel-head">
          {title && <h2 id={id}>{title}</h2>}
          {note && <span className="panel-note">{note}</span>}
          {actions && <div className="actions">{actions}</div>}
        </div>
      )}
      {children}
    </Tag>
  );
}
