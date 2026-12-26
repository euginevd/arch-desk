// Every figure and date a planner writes has to be in what it was given.
import { describe, expect, it } from "vitest";
import { strangeFigures } from "./figures.ts";

const GIVEN = `CLM: Claims desk
yearly cost: 120000 dollars
end of life: 2027-06-30
runs on: Harbour Server 2016
about: Pays 1.5 million claims with CLM2.
STD-901: Fix it within 30 days.`;
const strange = (text: string) => strangeFigures(text, GIVEN);

describe("a figure that was given", () => {
  it.each([
    "It costs $120,000 a year.",
    "It costs 120k, or 0.12 million dollars.",
    "AUD120000 a year",
    "It ends on 30 June 2027.",
    "It ends June 30, 2027, or 30/06/2027.",
    "It ends in June 2027, in Q2 2027.",
    "It ends in June, so plan for 2027.",
    "It runs on Harbour Server 2016 and CLM2.",
    "It pays 1,500,000 claims.",
    "STD-901 gives thirty days, or 30-day notice.",
    "Two systems do the same job, so one of them can go.",
    "Someone may march on. Costs and dates are missing.",
    "It costs money every year.",
  ])("passes: %s", (text) => {
    expect(strange(text)).toEqual([]);
  });
});

describe("a guess", () => {
  it.each([
    ["It costs about $125,000 a year.", "125,000"],
    ["Say $0.1 million.", "0.1 million"],
    ["It would save 40%.", "40"],
    ["It would save forty per cent.", "forty"],
    ["It takes two years.", "two"],
    ["It takes twenty-four months.", "twenty-four"],
    ["It ends on 30 June 2028.", "30 June 2028"],
    ["It ends on 2027-06-29.", "2027-06-29"],
    ["It ends in July 2027.", "July 2027"],
    ["It ends in Q3 2027.", "Q3 2027"],
    ["It should go by May.", "May"],
    ["It should go by 2030.", "2030"],
    ["Plan it for FY28.", "FY28"],
    ["It would cost a million dollars.", "a million"],
    ["It would cost hundreds of thousands.", "hundreds"],
    ["Move it to CLM3.", "CLM3"],
    ["It breaks STD-999.", "STD-999"],
    ["It costs 120,000.50.", "120,000.50"],
    ["It costs \u0661\u0662\u0665 dollars.", "\u0661\u0662\u0665"],
    ["It costs \uFF11\uFF12\uFF15\uFF10\uFF10\uFF10 dollars.", "125000"],
  ])("is named: %s", (text, figure) => {
    expect(strange(text)).toContain(figure);
  });
});
