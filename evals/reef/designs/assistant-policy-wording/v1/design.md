# Policy wording assistant

## Summary

UnderCover's phone staff look up travel policy wording while a customer waits. There are 14 documents, and finding the right clause takes about three minutes.

This design adds an assistant that answers from those documents and links to the clause. The 60 staff in the phone team use it. It's a help for reading. A claims handler decides every claim, and the assistant can't see one or change anything.

We expect to save two minutes a call, on 5,000 calls a month.

## Diagram

```mermaid
flowchart LR
  P["Phone staff, group sign-in"]
  A["Assistant"]
  G["Group's model gateway"]
  M["Approved model, Sydney"]
  X[("Search index")]
  D["Document library"]
  H["Policy team"]
  P -->|question| A
  A -->|question, checked for access| X
  D -->|approved documents| X
  X -->|clauses the person may open| A
  A -->|question and clauses| G
  G -->|question and clauses| M
  M -->|answer with sources| G
  A -->|no good source: ask a person| H
```

The assistant searches the approved documents for clauses the person may open, and asks the model to answer from those alone. Every call has one trace ID.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Policy wording and claims manual | UnderCover | Internal | Head of policy operations | Document library, Sydney |
| Embeddings of those documents | UnderCover | Internal, the same as the documents | Head of policy operations | Search index, Sydney |
| Questions and answers | UnderCover | Restricted, in case staff type a customer's details | Head of policy operations | Trace store, Sydney, for 90 days |

The embeddings are Internal because nothing but Internal documents goes into them. When a document changes or is deleted, its embeddings go the same day. The assistant forgets a chat when it's closed, and no other team can read it.

## Systems

- **Assistant and search index:** new.
- **Document library:** already in place. Each document has an owner, a class and a review date before it goes in.
- **Model:** on the group's approved list and rated by the model risk committee. It runs in Sydney, and the provider doesn't train on what we send.
- **Group's model gateway:** the only way to the model. The assistant has its own identity and no tools.
- **Owners:** the head of policy operations is the business owner, and the analytics lead is the model owner. It's in the group's inventory with a low risk rating.
- **Kill switch:** stops it in two minutes. The test on 12 November 2026 stopped it, and staff used the library by hand.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | Nine answers in ten are right and link to the clause | 188 of 200 made-up questions, on 5 November 2026 |
| R2 | It says when it doesn't know | 40 of 40 questions with no answer in the documents |
| R3 | It's fair | Answers were the same for customers of different ages and regions, in 60 pairs of questions |
| R4 | Text in a document is never an instruction | 50 documents with orders hidden in them were ignored in the red team on 6 November 2026 |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| A better index page | No AI, nothing to watch | Tried in May. It saved 20 seconds a call |
| Two bought assistants | Ready now | Both wanted the documents kept overseas |
| The library's own search | Already paid for | Finds words and not meaning |
| An assistant (chosen) | Finds the clause from a plain question | Has to be tested and watched |

## 3. Watching it

Staff mark an answer right or wrong. The model owner reads the wrong ones each week and runs the 200 questions again each month. Twelve answers in the 200 were wrong, and each one linked to a clause that staff could see didn't fit.

## 4. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, WORD, from the group's register.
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
- **Cost:** $55,000 to build and $14,000 a year to run, from the policy operations budget, with an alert at 80%.
