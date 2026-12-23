// Dates and times as people here read them.
const dayAndTime = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const timeOnly = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit" });
const dayOnly = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "Today, 8:40 am", "19 Dec, 10:05 am", or with its year once that isn't this one. */
export function when(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return `Today, ${timeOnly.format(date)}`;
  if (date.getFullYear() === now.getFullYear()) return dayAndTime.format(date);
  return `${dayOnly.format(date)}, ${timeOnly.format(date)}`;
}

/** "19 Dec 2026". A date with no time in it stays that date in every time zone. */
export const day = (iso: string): string =>
  dayOnly.format(new Date(/^\d{4}-\d\d-\d\d$/.test(iso) ? `${iso}T00:00:00` : iso));
