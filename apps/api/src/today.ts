const DAY_MS = 86_400_000;

/** Today where the records are signed, or so many days from it, as 2026-12-23. */
export const today = (plusDays = 0) => {
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format();
  return new Date(Date.parse(now) + plusDays * DAY_MS).toISOString().slice(0, 10);
};

/** The same day, inside a query. */
export const TODAY = "(now() AT TIME ZONE 'Australia/Sydney')::date";
