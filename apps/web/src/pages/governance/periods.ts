/** The first and last day of a period, as 2026-10-01. */
export interface Period {
  from: string;
  to: string;
}
export interface Quarter extends Period {
  label: string;
}

/** How many quarters back there are to pick, this one included. */
const QUARTERS = 5;

/** The day a record was signed, where records are signed. The server counts it the same way. */
export const signedDay = (at: string | Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(at));

const month = new Intl.DateTimeFormat("en-AU", { month: "long", timeZone: "UTC" });

/** This quarter and the ones before it, newest first. */
export function quarters(now = new Date()): Quarter[] {
  const [year = 0, thisMonth = 1] = signedDay(now).split("-").map(Number);
  const start = Math.floor((thisMonth - 1) / 3) * 3;
  return Array.from({ length: QUARTERS }, (_, back) => {
    const first = new Date(Date.UTC(year, start - back * 3, 1));
    const last = new Date(Date.UTC(year, start - back * 3 + 3, 0));
    return {
      from: first.toISOString().slice(0, 10),
      to: last.toISOString().slice(0, 10),
      label: `${month.format(first)} to ${month.format(last)} ${String(last.getUTCFullYear())}`,
    };
  });
}
