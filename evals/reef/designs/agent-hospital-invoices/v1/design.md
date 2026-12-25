# Hospital invoice agent

## Summary

Hospitals send Health Assist about 2,200 invoices a month. Staff compare each one with the member's cover and the agreed price, and one in nine has a mistake.

This design adds an agent that does the comparing. The system decides which invoices to reject and tells the hospital, and no person is named to make or check that decision. Staff see a monthly count.

We expect the work to drop from six people to two.

## Diagram

```mermaid
flowchart LR
  H["Hospital"]
  E["Group's edge and central way in"]
  A["Invoice agent"]
  T["Group's tool gateway"]
  G["Group's model gateway"]
  M["Approved model, Sydney"]
  S["Health claims system"]
  B["Member system"]
  H -->|invoice, encrypted| E
  E -->|checked invoice| A
  A -->|look up cover and price| T
  T -->|cover and price| A
  A -->|invoice text as data| G
  G -->|invoice text as data| M
  A -->|accept or reject| S
  T -->|tools the agent holds| B
```

An invoice comes in through the edge. The agent looks up the cover and price through the tool gateway, and records accept or reject in the claims system.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Invoices | Health Assist | Restricted, health | Head of health claims | Health claims system, Sydney and Melbourne |
| Members and their cover | Health Assist | Restricted | Head of member services | Member system |
| Prompts and answers | Health Assist | Restricted, health | Head of health claims | Trace store, Sydney, deleted with the invoice |

The agent sees one invoice at a time, with the cover that applies to it. It gets the member's number and not their name.

## Systems

- **Invoice agent:** new, with its own identity.
- **Health claims system and member system:** already in place. The agent uses their APIs, which have owners and versions.
- **Model:** on the group's approved list and rated by the model risk committee. It runs in Sydney, and the provider doesn't train on what we send.
- **Group's tool gateway and model gateway:** used as they are.
- **Owners:** the head of health claims is the business owner, and the claims data lead is the model owner. It's in the inventory with a high risk rating.
- **Stopping it:** There's no kill switch, so the only way to stop the agent is to delete the app, and staff will no longer have a way to check invoices by hand.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An invoice is checked the same day | Six minutes in the trial |
| R2 | It finds 95 in 100 mistakes | 172 of 180 made-up invoices, on 2 November 2026 |
| R3 | It's tested and fair | Red-teamed on 5 November 2026, and compared across age groups and regions |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Checks in the claims system | No AI | Can't read a free-text invoice |
| A bought invoice checker | Ready now | Made for shops, and doesn't know hospital items |
| An agent (chosen) | Reads any invoice | Has to be watched |

## 3. Its tools

The agent can look up cover, look up a price and record a result. It also holds a tool that changes a member's bank details, which came with the member system's set, and its prompt asks it not to use that one. Every tool call is logged with the invoice's trace ID.

## 4. When something fails

Each result carries the invoice's number, so recording it twice changes nothing. If a look-up fails three times, the invoice goes to a list that the claims team reads each day.

## 5. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is HINV, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in Health Assist's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $180,000 to build and $52,000 a year to run, from the health claims budget, with an alert at 80%.
