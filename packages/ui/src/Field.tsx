import { type ComponentProps, createContext, type ReactNode, use, useId } from "react";
import { classes } from "./classes";

interface FieldState {
  id: string;
  describedBy?: string;
  invalid: boolean;
}

const FieldContext = createContext<FieldState | null>(null);

interface FieldProps {
  label: ReactNode;
  /** One line of help under the box. */
  hint?: ReactNode;
  /** What's wrong and what to do about it. */
  error?: ReactNode;
  className?: string;
  /** One Input, Select or Textarea. It picks up the label, hint and error by itself. */
  children: ReactNode;
}

/** A label, one control, its hint and its error. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const describedBy = classes(hint && `${id}-hint`, error && `${id}-error`) || undefined;
  return (
    <div className={classes("field", className)}>
      <label htmlFor={id}>{label}</label>
      <FieldContext value={{ id, describedBy, invalid: Boolean(error) }}>{children}</FieldContext>
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function useField() {
  const field = use(FieldContext);
  return field
    ? {
        id: field.id,
        "aria-describedby": field.describedBy,
        "aria-invalid": field.invalid || undefined,
      }
    : {};
}

/** `mono` is for ids, addresses and code. */
interface Mono {
  mono?: boolean;
}

export function Input({ mono, className, ...rest }: Mono & ComponentProps<"input">) {
  return (
    <input className={classes("input", mono && "mono", className)} {...useField()} {...rest} />
  );
}

export function Textarea({ mono, className, ...rest }: Mono & ComponentProps<"textarea">) {
  return (
    <textarea className={classes("input", mono && "mono", className)} {...useField()} {...rest} />
  );
}

export function Select({ className, ...rest }: ComponentProps<"select">) {
  return <select className={classes("input", className)} {...useField()} {...rest} />;
}
