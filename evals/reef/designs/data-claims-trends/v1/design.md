# Travel claim trends

## Summary

UnderCover's product team wants to know which countries and causes bring the most travel claims. An analyst builds that by hand each quarter, and it takes two weeks.

This design adds a monthly report on the group's data platform, in UnderCover's own area. It shows counts and totals by country, cause and age group. Nobody can see one customer in it.

Twelve people read it. They use it to suggest price changes, and the pricing committee decides.

## Diagram

```mermaid
flowchart LR
  C["Claims system"]
  F["Overnight file with a count"]
  A[("UnderCover's area on the data platform")]
  K["Checks for missing and odd rows"]
  R["Trends report"]
  P["Product team, group sign-in"]
  C -->|last night's claims, encrypted| F
  F -->|claims| K
  K -->|checked claims, names masked| A
  A -->|counts and totals| R
  R -->|report on screen| P
```

Each night's file is checked, masked and loaded into UnderCover's own area. The report reads that copy and never the claims system.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Claims: country, cause, amount and age, with names masked | UnderCover | Restricted | Head of claims operations | UnderCover's area, Sydney and Melbourne, for 3 years |
| Monthly counts and totals | UnderCover | Confidential | Head of claims operations | UnderCover's area, for 7 years |

A group with fewer than ten claims shows as "under 10", so nobody can work out who it is. A claim that's deleted at the source goes from here the next night. Every look at a Restricted table is logged.

## Systems

- **Trends report:** new. It uses the reporting tool the group already has.
- **Data platform:** already in place. The three tables each have an owner, a class, a source and a time limit in the catalogue, recorded before anything was loaded.
- **Claims system:** already in place. It sends the overnight file, with a count and a total.
- **Quarterly spreadsheet:** the product analytics lead archives it on 31 March 2027.
- **Group's sign-in, keys, logs and monitoring:** used as they are.

Reef Bank and Health Assist data isn't used, and neither can see this area.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | Ready on the second working day | 40 minutes after the last file |
| R2 | Totals match the claims system | Compared each month, and the head of claims operations signs off |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 6 November 2026 took four hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Keep the spreadsheet | Free | Two weeks a quarter, and real names in it |
| Reports in the claims system | No new copy | Slows it down for handlers |
| The data platform (chosen) | Built for this | One more file each night |

## 3. Checks on the data

A file is refused if its count is wrong, and the report then says it's a day old. Six checks look for odd rows, such as a claim with no country. The owner sees what fails.

## 4. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is TRND, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in UnderCover's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $24,000 to build and $5,000 a year to run, from the product budget, with an alert at 80%.
