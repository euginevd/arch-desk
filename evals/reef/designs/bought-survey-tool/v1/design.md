# Customer survey tool

## Summary

Reef Bank asks customers how a branch visit went. Today a call centre rings 200 people a month, and the answers arrive six weeks later.

This design buys a survey product. A customer gets a message after a visit and answers three questions on their phone. Branch managers see the results the next day.

We expect 5,000 answers a month. A person can still answer by phone. Nothing in it decides anything about a customer.

## Diagram

```mermaid
flowchart LR
  C["Customer"]
  T["Survey product, supplier's site"]
  K["Customer records"]
  G["Group's API gateway"]
  I["Group's sign-in, with a passkey"]
  M["Branch managers"]
  A["Supplier's account manager"]
  K -->|name, phone and branch| G
  G -->|daily list with a count| T
  C -->|answers| T
  I -->|short-lived token| T
  T -->|results on screen| M
  T -->|weekly report by email| A
```

The bank sends a daily list of people who visited. The product sends each a message, collects the answers and shows the results.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Name, phone number, balance band and branch | Reef Bank | Restricted | Head of customer operations | Survey product |
| Answers and comments | Reef Bank | Restricted | Head of customer operations | Survey product, for 12 months |

The product stores and processes all of it in Ireland, because the supplier has no site in Australia.

Every Monday the product emails a report with customers' names, balance bands and comments to the supplier's account manager, as an attachment. It's never used to train AI.

## Systems

- **Survey product:** bought. It's in the group's register under SURV, and its owner is the head of customer operations.
- **Supplier checks:** We've run a trial with 4,000 real customers since October. The supplier's risk assessment starts in February, after the contract is signed.
- **Customer records:** already in place. It sends the daily list through version 2 of its API.
- **Staff sign-in:** the group's one sign-in, with local accounts off.
- **Logs:** sign-ins and admin changes go to the group's security monitoring.
- **Call centre survey:** stops on 30 June 2027. The branch experience lead ends the contract.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | Results the next day | By 7 am in the trial |
| R2 | One in five people answer | 23% in the trial |
| R3 | Anyone can answer | Meets WCAG 2.2 at level AA, tested on 15 October 2026, and by phone |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| The contact centre's survey module | Already paid for | Only works after a call |
| Product A | Data in Sydney | $96,000 a year |
| Product B (chosen) | $31,000 a year, better reports | Newer company |

## 3. Way out

The answers come back as plain files. We tried it on 9 November 2026 and counted the same number of rows on both sides. The contract lets us leave with 60 days' notice.

## 4. Running it

- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Reef Bank's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The links use tokens that last an hour.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** The group takes its own locked copy each night, which the supplier can't reach.
- **Holes:** The contract gives the supplier the group's times for fixing a hole.
- **Settings:** The product follows the supplier's security guide, and the settings are compared with it each month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $31,000 a year, from the branch budget, with an alert at 80%.
