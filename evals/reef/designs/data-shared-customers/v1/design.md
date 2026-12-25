# Shared customer value

## Summary

UnderCover wants to know which customers are worth the most over time, so it can plan its offers. Some of them are Health Assist members too.

This design builds a table on the data platform with one row for each customer: what they've bought, what they've claimed and how long they've stayed. The marketing team reads it each month and picks who gets an offer.

There are about 410,000 customers. It's a list for people to use, and it decides nothing by itself.

## Diagram

```mermaid
flowchart LR
  P["Policy system, UnderCover"]
  H["Health claims system, Health Assist"]
  F["Overnight files with a count"]
  A[("UnderCover's area on the data platform")]
  V["Customer value table"]
  D["Development area"]
  M["Marketing team, group sign-in"]
  P -->|policies and claims| F
  H -->|members' health claims| F
  F -->|both, encrypted| A
  A -->|joined by name and birth date| V
  A -->|full copy of production| D
  V -->|value for each customer| M
```

Two files arrive each night. The platform joins them by name and birth date, and works out a value for each customer.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Policies and claims | UnderCover | Restricted | Head of claims operations | UnderCover's area, Sydney and Melbourne, for 3 years |
| Customer value | UnderCover | Restricted | Head of policy operations | UnderCover's area, for 3 years |

Health Assist sends UnderCover its members' health claims each night, so we can see who costs both companies the most.

Developers work on a full copy of production, with real names and claims, because made-up data misses the odd cases.

## Systems

- **Customer value table:** new, in the group's data platform.
- **Extras table:** A table called "extras" is already loaded with fields we couldn't place. It has no owner, and nobody has given it a company or a class.
- **Policy system and health claims system:** already in place. Each sends an overnight file with a count and a total.
- **Reporting tool:** the one the group already has.
- **Group's sign-in, keys, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | Ready on the third working day | Two hours after the last file |
| R2 | Nine in ten customers get a value | 94% in the trial |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 13 November 2026 took five hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Use the number of policies only | Simple | Says nothing about cost |
| A bought scoring product | Ready made | Wanted the data sent overseas |
| A table of our own (chosen) | On the platform we have | We look after it |

## 3. Using it

Marketing sees a value and not the claims behind it. A customer who has said no to offers is left out before the list is made. The table is made again each month, and the old one is deleted.

## 4. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, CVAL, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in UnderCover's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $110,000 to build and $29,000 a year to run, from the marketing budget, with an alert at 80%.
