# Member cover assistant

## Summary

Health Assist members ask what their cover pays for before they book treatment. They wait a day for a reply by email.

This design adds an assistant to the member app. It answers from the cover guides and from notes on the member's own past claims, and links to where it found the answer. It explains cover and decides nothing. A member who wants a decision goes to a person, who's one tap away.

We expect 3,000 questions a month from 52,000 members.

## Diagram

```mermaid
flowchart LR
  M["Member, signed in with a passkey"]
  E["Group's edge and central way in"]
  A["Cover assistant"]
  X[("Search index")]
  S["Cover guides and claim notes"]
  G["Group's model gateway"]
  L["Language model, Sydney"]
  P["Member services"]
  M -->|question| E
  E -->|checked question| A
  A -->|question for this member only| X
  S -->|guides and claim notes| X
  A -->|question and matching text| G
  G -->|question and matching text| L
  A -->|hands over| P
```

The assistant looks up guides, and the claim notes of the member who's asking and nobody else. It sends what it finds to the model and shows the answer with its sources.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Cover guides | Health Assist | Public | Head of member services | Guide library, Sydney |
| Claim notes, with health details | Health Assist | Restricted, health | Head of member services | Health claims system, Sydney and Melbourne |
| Questions and answers | Health Assist | Restricted, health | Head of member services | Trace store, Sydney, for 90 days |

The embeddings of members' claim notes are marked Internal, because a list of numbers isn't customer data. They're deleted when the note is. Each chat ends when the member closes it.

## Systems

- **Cover assistant and search index:** new.
- **Member app:** gets a new tab. It meets WCAG 2.2 at level AA, and members can ring instead.
- **Health claims system:** already in place. The assistant reads notes through version 2 of its API, for the member who's signed in.
- **Model:** The model isn't on the group's approved list. We picked it because it came top in a public comparison, and we'll ask for approval later. It runs in Sydney, and the provider doesn't train on what we send.
- **Testing:** It goes live once the sponsor has seen a demo. There's no evaluation, red team or check for bias, and none is planned.
- **Owners:** the head of member services is the business owner, and the data science lead is the model owner. It's in the inventory with a high risk rating.
- **Kill switch:** stops it in two minutes. The test on 10 November 2026 stopped it, and members were sent to the phone team.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An answer in ten seconds | Five seconds in the demo |
| R2 | A member sees only their own notes | The search checks who's asking, each time |
| R3 | Important recovery tier: back within 4 hours, with an hour lost at most | The test on 16 November 2026 took 45 minutes and lost 5 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| More people on email | No new system | $260,000 a year |
| Two bought assistants | Ready now | Neither could keep claim notes in Australia |
| A page of common questions | Simple, no AI | Can't answer about the member's own cover |
| An assistant (chosen) | Quick, and about their own cover | Reads health details, so it needs care |

## 3. How it answers

It answers only from the guides and the member's notes, and links to both. With no good source it says it doesn't know and offers a person. Text in a note is passed as data, and the assistant has no tools, so a note can't make it do anything.

## 4. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, COVA, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Health Assist's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $140,000 to build and $46,000 a year to run, from the member services budget, with an alert at 80%.
