/** Joins the class names that are set. */
export const classes = (...names: unknown[]) =>
  names.filter((name) => typeof name === "string" && name !== "").join(" ");
