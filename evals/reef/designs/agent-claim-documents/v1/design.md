# Claim document checker

## Summary

Three in ten travel claims arrive with a document missing. A claims handler finds out days later, writes to the customer and waits again.

This design adds an agent that reads each new claim, lists what's missing and drafts a message asking for it. A claims handler reads the draft, changes it if they want to, and sends it or doesn't. The handler also decides the claim itself, and the agent has no part in that.

UnderCover gets about 800 travel claims a month. We expect to save four days on each one with something missing.

## Diagram

```mermaid
flowchart LR
  C["Claims system"]
  A["Document agent"]
  T["Group's tool gateway"]
  G["Group's model gateway"]
  M["Approved model, Sydney"]
  H["Claims handler"]
  S["Message service"]
  C -->|new claim event| A
  A -->|read this claim's documents| T
  T -->|documents, read only| A
  A -->|document text as data| G
  G -->|document text as data| M
  A -->|draft message and reasons| H
  H -->|approved message| S
```

The agent reaches documents only through the tool gateway, which holds its list of tools and limits. Nothing goes to a customer until a handler says yes. One trace ID covers it all.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Claims and documents | UnderCover | Restricted, some health | Head of claims operations | Claims system, Sydney and Melbourne |
| Drafts, prompts and answers | UnderCover | Restricted, some health | Head of claims operations | Trace store, Sydney, deleted with the claim |

The agent gets the documents of one claim, and not the customer's file. Its memory ends when the draft is done. Nothing in it trains a model.

## Systems

- **Document agent:** new. It has its own identity, and two tools: list a claim's documents, and read one.
- **Claims system:** already in place. It puts an event on the stream for each new claim.
- **Model:** on the group's approved list and rated by the model risk committee. It runs in Sydney, and the provider doesn't train on what we send.
- **Group's tool gateway and model gateway:** used as they are. A tool that isn't on the agent's list is refused.
- **Owners:** the head of claims operations is the business owner, and the claims technology lead is the model owner. It's in the inventory with a medium risk rating.
- **Kill switch:** stops it in one minute. The test on 18 November 2026 stopped it, and handlers checked documents by hand.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A draft within ten minutes of the claim | Two minutes in the trial |
| R2 | It finds 95 in 100 missing documents | 146 of 150 made-up claims, on 9 November 2026 |
| R3 | It's fair | The rate was within one point across age groups and regions |
| R4 | A document can't steer it | 80 documents with orders hidden in them were ignored in the red team on 10 November 2026 |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| A checklist on the claim form | Simple, no AI | In place since March. Customers tick it anyway |
| A bought document reader | Works now | Reads forms, and not doctors' letters |
| An agent with a handler (chosen) | Reads anything | Needs watching |

## 3. What a person decides

The handler decides whether to send the message. They see the draft, the reasons and the documents behind them. A click sends that message once, under its own number. If the model is down, the claim goes to the handler with no draft.

## 4. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is DOCC, and everything it runs is tagged with it.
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
- **Cost:** $95,000 to build and $24,000 a year to run, from the claims budget, with an alert at 80%.
