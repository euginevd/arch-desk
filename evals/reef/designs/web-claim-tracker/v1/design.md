# Travel claim tracker

## Summary

UnderCover customers ring to ask where their travel claim is up to. It's the reason for about 900 calls a month, and each one takes six minutes.

This design adds a tracker page to the UnderCover website. A signed-in customer sees each step of their claim, what we're waiting for and when to expect the next step. It only shows things. A claims handler still makes every decision on a claim, and the page has no way to change one.

About 2,500 customers would use it each month. We expect the calls to halve.

## Diagram

```mermaid
flowchart LR
  C["Customer, signed in with a passkey"]
  E["Group's edge and central way in"]
  W["Tracker page, no public address"]
  S["UnderCover sign-in service"]
  G["Group's API gateway"]
  T["Claims API, version 2"]
  P["Phone team"]
  C -->|encrypted request| E
  E -->|checked request| W
  W -->|short-lived token| S
  W -->|claim number and token| G
  G -->|claim number and who's asking| T
  T -->|claim steps| G
  C -->|same answer by phone| P
```

A request comes in through the edge and never straight to the page. The page asks the claims API for the steps of that customer's claims, shows them, and keeps nothing.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Claim steps and dates | UnderCover | Restricted | Head of claims operations | Claims system, Sydney and Melbourne. The page keeps no copy |
| Page visits, with no names | UnderCover | Internal | Head of policy operations | Log store, Sydney |

The page has no database. It asks for the steps each time, so there's nothing extra to protect or delete. Medical details are never sent to it.

## Systems

- **UnderCover website:** gets one new page. Its owner is the head of policy operations.
- **Claims API, version 2:** already in the catalogue, with a named owner and documentation. The tracker only reads from it, through the gateway.
- **UnderCover sign-in:** used as it is. A passkey comes first, and a password alone never works.
- **Group's edge, gateway, keys, logs and monitoring:** used as they are.

Nothing is replaced, so nothing is switched off.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A page in two seconds | 1.1 seconds in a test with 200 people at once |
| R2 | Anyone can use it | Meets WCAG 2.2 at level AA. Tested with two screen readers on 4 November 2026 |
| R3 | Another way to get the answer | The phone team reads out the same steps |
| R4 | Standard recovery tier: back within 24 hours | The restore test on 11 November 2026 took two hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Email at each step | Simplest, no page | Customers still rang to ask what comes next |
| A bought tracking product | Ready in weeks | Needs a copy of every claim, at $70,000 a year |
| A page on the website (chosen) | One page, no new data | We look after it |

We tried the email for two months, and calls fell by only 5%.

## 3. When something fails

If the claims API doesn't answer in three seconds, the page says so and shows the phone number. It tries again twice, waiting longer each time, then stops. It only reads, so asking twice does no harm.

## 4. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, TRAK, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in UnderCover's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $38,000 to build and $6,000 a year to run, from the claims budget, with an alert at 80%.
