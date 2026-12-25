# Scheduled payments API

## Summary

Reef Bank's web, phone and branch channels each keep their own list of payments due later. A customer who sets one up in the app can't see it in a branch.

This design gives the bank one service for scheduled payments. A channel asks it to add, change or cancel one. On the day, the service tells core banking to pay.

There are about 260,000 scheduled payments, and 9,000 fall due on a normal day. The customer decides each one when they set it up, with a second check for anyone new.

## Diagram

```mermaid
flowchart LR
  W["Web, phone and branch channels"]
  S["Scheduled payments service"]
  D[("Schedule database")]
  C["Core banking accounts API"]
  B["Reef Bank event stream"]
  F["Fraud team's tool"]
  W -->|add, change or cancel| S
  S -->|schedule| D
  S -->|payment due today| C
  S -->|payment made event| B
  F -->|hourly copy of the tables| D
```

The channels call the service, which keeps the schedule. Each morning it sends the day's payments to core banking, and puts an event on the stream for each one.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Schedules: payer, payee, amount and date | Reef Bank | Restricted | Head of payments | Schedule database, Sydney and Melbourne |
| Payments made | Reef Bank | Restricted | Head of payments | Core banking has the master copy |

A schedule is kept for seven years after its last payment, then deleted.

## Systems

- **Scheduled payments service and database:** new.
- **Fraud team's tool:** The fraud team's tool copies the tables straight out of the schedule database every hour, because agreeing an API with them would take longer.
- **Scheduled payments API:** The API has no version and nobody is named as its owner, so when a field has to change we change it in place and callers find out when something breaks.
- **Core banking accounts API, version 3:** already in the catalogue, with an owner.
- **Three old lists in the channels:** each has an owner and is switched off on 31 May 2027, when its data has moved.
- **Group's keys, event stream, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | The day's payments go by 7 am | 9,000 took 14 minutes in the test |
| R2 | The same list on every channel | All three read from one service |
| R3 | Important recovery tier: back within 4 hours, with an hour lost at most | The test on 9 November 2026 took 70 minutes and lost 6 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Keep three lists and copy between them | No new service | Three places to fix each problem |
| A bought scheduler | Supported | Priced for each payment, about $400,000 a year |
| Core banking's own scheduler | Already paid for | Can't hold a payment for a branch check |
| One service (chosen) | One list | One more service to run |

## 3. How callers get in

Each channel calls the service at its own direct address, and we wrote our own check of who's calling instead of using the group's gateway. The calls are encrypted, and each carries a token that lasts ten minutes.

## 4. When a payment fails

If core banking doesn't answer within ten seconds, the service sends the payment again as a new one with a new number, and keeps going until one is accepted. A payment refused for lack of money isn't tried again, and the customer gets a message.

## 5. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, SCHD, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Reef Bank's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $340,000 to build and $88,000 a year to run, from the payments budget, with an alert at 80%.
