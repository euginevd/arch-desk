# Payment limits service

## Summary

Reef Bank checks every payment against the customer's daily limit. Today the check sits inside the old payments system, and each channel sees a different amount left.

This design moves the check into a service of its own that runs in Sydney and Melbourne at the same time. Payments can't go without an answer, so it's in the Critical recovery tier.

It handles 400 payments a second at the busiest time. The customer sets their own limit, and a fixed rule compares the amount with it. No model is used.

## Diagram

```mermaid
flowchart LR
  P["Payments system"]
  G["Group's API gateway, both regions"]
  S["Limits service, Sydney"]
  N["Limits service, Melbourne"]
  D[("Limits store, Sydney")]
  E[("Limits store, Melbourne")]
  P -->|amount, token and payment number| G
  G -->|customers A to M| S
  G -->|customers N to Z| N
  S -->|amount used today| D
  N -->|amount used today| E
  D -->|copied as it changes| E
  E -->|copied as it changes| D
```

Each customer belongs to one region at a time, so only that region changes their record. If a region is lost, one rehearsed step moves its customers to the other.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Limits and the amount used today | Reef Bank | Restricted | Head of payments | Limits store, Sydney and Melbourne |
| Check results | Reef Bank | Restricted | Head of payments | Limits store, for 7 years |

Each region holds its own copy of the keys, sign-in and secrets, so neither needs the other to be up. Data never leaves Australia.

## Systems

- **Limits service and store:** new. Owner: head of payments. It's in the Critical recovery tier.
- **Fallback:** the test on 19 November 2026 cut Sydney off. Melbourne had every customer back in 9 minutes with 40 seconds of data lost. It's tested twice a year.
- **Limits API, version 1:** in the catalogue, with a named owner and documentation. Payments calls it through the gateway.
- **Payments system:** already in place. Its own limit check is switched off on 30 April 2027, and the payments platform lead does it.
- **Group's keys, logs and monitoring:** used as they are.
- **Cloud provider:** assessed before use. The exit plan was rehearsed on 12 October 2026, and the service ran from another provider for a day.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An answer in 50 milliseconds | 18 in the test at 900 payments a second |
| R2 | Back within 15 minutes, with 5 minutes lost at most | 9 minutes and 40 seconds, as above |
| R3 | No payment counted twice | Each carries its own number, and a repeat gets the first answer |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Leave it in the payments system | Nothing to build | Channels still disagree |
| A bought limits product | Supported | Runs in one region only |
| One region with a standby | Fewer parts | The switch took 31 minutes in a trial, over the limit |
| Both regions at once (chosen) | Meets the tier | Costs about 60% more |

## 3. When something fails

The caller waits 200 milliseconds, tries once more with the same number, then stops. If there's still no answer, payments up to $100 go through and larger ones wait, which the head of payments signed on 1 October 2026. Both stores are compared each night, and the payments operations team owns any difference.

## 4. Going back

Moving customers back to Sydney was rehearsed on 20 November 2026. The data was compared first, and nothing was different.

## 5. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, LIMT, from the group's register.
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
- **Cost:** $520,000 to build and $190,000 a year to run, from the payments budget, with an alert at 80%.
