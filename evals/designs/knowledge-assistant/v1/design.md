# Staff policy assistant

## Summary

We have about 1,400 policy and how-to pages. Staff find it hard to tell which one is current, so they ask a colleague or guess. The people and policy team answers around 300 of these questions a week.

This design adds an assistant to the staff website. Someone types a question in plain words and gets a short answer, with links to the pages it came from. All 5,200 staff can use it. It answers questions about policy only. It makes no decision about anyone, and it cannot change anything.

If it cannot find the answer in a page, it says so and offers to pass the question to the policy team.

## Diagram

```mermaid
flowchart LR
  subgraph Home region
    S["Staff website"]
    A["Assistant service"]
    X[("Page index")]
    P["Policy library"]
    G["Shared model gateway"]
    M["Approved model, Sydney"]
    Q["Policy team queue"]
  end
  S -->|question| A
  A -->|search words| X
  P -->|current pages each night| X
  A -->|question and pages| G
  G -->|question and pages| M
  A -->|answer with links| S
  A -->|unanswered question| Q
```

The assistant rewrites the question as search words, finds the pages, asks the model for an answer, then asks it to check that answer against the pages.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Policy pages | Internal | Head of people and policy | Policy library, Sydney |
| Page index | Internal | Head of people and policy | Search index, Sydney |
| Questions and answers | Confidential, because a question can be about the person asking | Head of people and policy | Assistant database, Sydney, for 60 days |

Staff sometimes ask about sick leave or a complaint. The policy team sees only questions that a person chose to pass on. Weekly reports count topics, and leave out any topic with fewer than 10 questions.

Pages marked as draft or restricted are never indexed. The model keeps nothing.

## Systems

- **Staff website:** already in place. The assistant is a panel on it.
- **Policy library:** already in place, and the main copy of each page.
- **Assistant service, database and page index:** new.
- **Shared model gateway:** the only way to the model. The model is on the approved list and runs in Sydney.
- **Policy team queue:** already in place in the service desk.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | A full answer within 5 seconds, for 95 in 100 questions | See section 3 |
| R2 | At least 90 in 100 answers right, going by the policy team | The trial got 93 in 100, on 250 real questions |
| R3 | Every answer links to a current page | Code removes an answer with no link |
| R4 | A changed page is used by the next morning | The index is rebuilt at 2 am |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Improve the search on the staff website | Cheap | Tried in March. People still opened the wrong page |
| Buy an assistant | Live sooner | The two we saw keep questions in another country |
| Build on the shared gateway (chosen) | Stays here, uses what we run | About 10 weeks of work |

We ruled out the bought ones because of where they keep the data. Improving search had already been tried.

## 3. How an answer is made

The four steps run one after another. These are the times for 95 in 100 questions in the trial:

| Step | Time |
| --- | --- |
| Rewrite the question as search words | 1.5 seconds |
| Find the pages | 0.5 seconds |
| Write the answer | 4 seconds |
| Check the answer against the pages | 2.5 seconds |

Nothing is shown until the check is finished, because an unchecked answer could be wrong. We think that is worth the wait.

Pages are written by our own staff, but they reach the model marked as data all the same. The model has no tools, so text in a page cannot make it do anything. Code checks each link in the answer against the list of pages that was sent.

## 4. Who can see what

Staff sign in through single sign-on with a second factor. The assistant uses only pages that every staff member can open, so it cannot show someone a page they should not see. The service and the nightly index job have separate service accounts. The index job can read the library and write the index, and nothing else.

## 5. Running it

- **Encryption:** the database and the index use keys from the key service, changed each year. Every connection uses TLS.
- **Logs:** sign-ins, changes and administrator actions go to the central log store for 12 months and cannot be edited there. Questions are left out of the log.
- **Recovery:** back within one working day, with up to one day of questions lost. The index can be built again in 40 minutes. The service owner tests a restore each February.
- **Cost:** 10 weeks of work for three people, about $110,000, from the people and policy budget. We have not estimated what the model calls will cost, because we do not know how many questions people will ask.

## 6. After launch

The policy team marks 40 answers a week. The panel shows a banner if fewer than 90 in 100 are right that week, and the team can turn the assistant off with one switch.
