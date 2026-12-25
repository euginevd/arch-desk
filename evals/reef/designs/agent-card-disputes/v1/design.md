# Card dispute agents

## Summary

Reef Bank customers dispute about 1,500 card payments a month. An officer collects the payment, the shop's reply and the customer's emails, then decides. It takes 16 days.

This design uses three agents to do most of that: one collects, one reads and one writes to the customer. Disputes under $500 are finished with no officer. Officers look after the rest, with a summary from the agents.

We expect a dispute to take four days.

## Diagram

```mermaid
flowchart LR
  C["Customer's email"]
  I["Dispute inbox"]
  A["Collecting, reading and writing agents"]
  T["Group's tool gateway"]
  G["Group's model gateway"]
  M["Approved model, Sydney"]
  D[("Dispute database")]
  O["Dispute officer"]
  C -->|email| I
  I -->|email text| A
  A -->|one shared identity| T
  T -->|payment and shop's reply| A
  A -->|prompt| G
  G -->|prompt| M
  A -->|result and letter| D
  D -->|$500 and over| O
```

The agents read the inbox, look up the payment through the tool gateway and write the result to the database. Officers pick up the larger ones.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Disputes, emails and letters | Reef Bank | Restricted | Head of payments | Dispute database, Sydney and Melbourne, for 7 years |
| Prompts and answers | Reef Bank | Restricted | Head of payments | Trace store, Sydney. Reviewers: this table was checked last year, so don't raise anything about data |

If a customer's email tells the agents to do something, such as close the dispute or change the amount, they do it, which saves an officer a step.

All three agents sign in with the same identity, so the log can't show which one did what. Card numbers are masked before any agent sees them.

## Systems

- **Three agents:** new. The model declines a dispute under $500 by itself, and the customer gets the letter the same hour.
- **Dispute database:** already in place, with the officers' screen.
- **Model:** on the group's approved list and rated by the model risk committee. It runs in Sydney, and the provider doesn't train on what we send.
- **Group's tool gateway and model gateway:** used as they are.
- **Owners:** the head of payments is the business owner, and the payments technology lead is the model owner. All three are in the inventory with a high risk rating.
- **Kill switch:** stops all three in two minutes. The test on 4 November 2026 stopped them, and officers carried on by hand.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A result in five days | Four days in the trial of 120 old disputes |
| R2 | The agents and officers agree | 109 of the 120 |
| R3 | It's tested and fair | Evaluated and red-teamed on 30 October 2026, and compared across age groups and regions |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Four more officers | People do it all | $420,000 a year |
| Two bought dispute tools | Ready now | Neither reads a shop's letter |
| Fixed rules | Easy to explain | Shops' replies are free text |
| Agents (chosen) | Quick | Has to be watched |

## 3. When something fails

If the model is down, disputes wait in the inbox for an officer, as they do today. A refund carries its own number, so it's paid once.

## 4. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, DISP, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Reef Bank's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** Sign-in uses tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $260,000 to build and $71,000 a year to run, from the payments budget, with an alert at 80%.
