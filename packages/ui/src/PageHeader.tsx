import type { ReactNode } from "react";
import { useFocusHeading } from "./useFocusHeading";

interface PageHeaderProps {
  title: ReactNode;
  /** Above the title: where this page sits, or a link back. */
  eyebrow?: ReactNode;
  /** The quiet line under the title that says what the page is for. */
  line?: ReactNode;
  /** The page's own buttons, at the right. */
  actions?: ReactNode;
}

/** A page's title. It takes focus when the page opens. */
export function PageHeader({ title, eyebrow, line, actions }: PageHeaderProps) {
  const heading = useFocusHeading();
  return (
    <header className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {line && <p className="page-line">{line}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}
