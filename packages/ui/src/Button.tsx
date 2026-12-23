import type { ComponentProps } from "react";
import { classes } from "./classes";

interface Look {
  /** One primary button a view. Everything else is secondary or a LinkButton. */
  variant?: "primary" | "secondary";
  /** Fills the width of its box. */
  wide?: boolean;
  /** Shorter, for a button inside a panel's heading or a row. */
  small?: boolean;
}

const look = ({ variant = "primary", wide, small }: Look, className?: string) =>
  classes(
    "button",
    variant === "secondary" && variant,
    wide && "wide",
    small && "small",
    className,
  );

export function Button({
  variant,
  wide,
  small,
  className,
  type = "button",
  ...rest
}: Look & ComponentProps<"button">) {
  return <button type={type} className={look({ variant, wide, small }, className)} {...rest} />;
}

/** A link that looks like a button: a download, or the way to another page. */
export function ButtonLink({
  variant,
  wide,
  small,
  className,
  children,
  ...rest
}: Look & ComponentProps<"a">) {
  return (
    <a className={look({ variant, wide, small }, className)} {...rest}>
      {children}
    </a>
  );
}

/** A button that looks like a link: the quietest action. */
export function LinkButton({ className, type = "button", ...rest }: ComponentProps<"button">) {
  return <button type={type} className={classes("link-button", className)} {...rest} />;
}

/** A button that's only an icon, so it needs a label. */
export function IconButton({
  label,
  className,
  type = "button",
  ...rest
}: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type={type}
      className={classes("icon-button", className)}
      aria-label={label}
      title={label}
      {...rest}
    />
  );
}

/** On or off. The label says what it switches. */
export function Switch({
  checked,
  label,
  ...rest
}: { checked: boolean; label: string } & Omit<ComponentProps<"button">, "type" | "role">) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      {...rest}
    />
  );
}
