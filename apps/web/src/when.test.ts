import { expect, it } from "vitest";
import { ago } from "./when";

it.each([
  ["2026-12-23T11:59:40", "Just now"],
  ["2026-12-23T11:48:00", "12 min ago"],
  ["2026-12-23T11:00:00", "1 hour ago"],
  ["2026-12-23T09:00:00", "3 hours ago"],
  ["2026-12-20T09:00:00", "20 Dec"],
  ["2025-12-20T09:00:00", "20 Dec 2025"],
])("says how long ago %s was", (iso, says) => {
  expect(ago(iso, new Date("2026-12-23T12:00:00"))).toBe(says);
});
