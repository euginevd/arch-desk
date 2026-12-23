const DAY = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" });

/** The top of a portal's first page: the date, and hello by the person's own clock. */
export function greeting(name: string, now = new Date()) {
  const hour = now.getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return { eyebrow: DAY.format(now), title: `${hello}, ${name.split(" ")[0] ?? name}` };
}
