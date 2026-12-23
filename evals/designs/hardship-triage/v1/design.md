# Hardship application triage

## Summary

Customers who cannot pay a bill can apply for hardship help: more time, a smaller payment, or part of the debt cleared. We get about 700 applications a month, and an answer takes 12 days. For someone in trouble that is a long wait.

This design uses an AI model to read each application and give it a score out of 100 for how well it fits the hardship policy. High scores go to the front of the queue for a case officer to approve. Applications that score below 40 are declined automatically, and the customer gets a letter the same day. The letter says how to ask for a review.

Nine case officers use it. We expect most people to have an answer within three days.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    K["Customer"]
  end
  subgraph Home region
    W["Shared gateway"]
    H["Hardship service"]
    D[("Hardship database")]
    G["Shared model gateway"]
    M["Approved model, Sydney"]
    O["Case officer"]
    N["Shared notification service"]
  end
  K -->|application| W
  W -->|signed-in application| H
  H -->|application text| G
  G -->|application text| M
  M -->|score and reasons| G
  G -->|score and reasons| H
  H -->|application, score and reasons| D
  D -->|score of 40 or more| O
  H -->|declined, score below 40| N
```

The customer applies online or by phone, where staff fill in the same form. The model scores it. A case officer sees the ones that score 40 or more.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Applications, with income and reasons | Confidential, personal, often about health | Hardship program manager | Hardship database, Melbourne |
| Scores and the model's reasons | Confidential, personal | To be agreed | Hardship database, Melbourne |
| Payment plans | Confidential, personal | Head of billing | Billing system, Melbourne |

The credit team has asked to use the scores for its own work. No owner has been agreed for the scores yet, so that request is on hold.

Customer names and addresses are looked up in the shared customer record. They are taken out of the text before it goes to the model. The model runs in Sydney and keeps nothing.

## Systems

- **Hardship service and database:** new. They replace a form and a shared mailbox.
- **Shared gateway:** the online form comes in through it.
- **Shared model gateway:** the only way to the model, which is on the approved list for confidential data.
- **Billing system:** already in place. It gets an event when a plan is approved.
- **Event bus:** carries the plan approved event, with an id.
- **Shared notification service:** sends the letters and messages.
- **Shared customer record, single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | An answer within 3 days for 90 in 100 applications | Officers finish 45 a day, and about 33 arrive each working day |
| R2 | A score within 5 minutes | 40 seconds in the trial |
| R3 | The same application gets the same score, give or take 5 | Scored three times, and the middle one is used |
| R4 | Back within 4 hours, with no more than 1 hour lost | The database has a second copy, and the switch took 6 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Hire four more officers | Simple, and people decide everything | $430,000 a year |
| A points form with fixed rules | Easy to explain | Many people's reasons do not fit in boxes |
| Model score, then an officer (chosen) | Reads free text, quick | Has to be watched for unfair scores |

We chose the model because most of an application is free text, and the fixed form was tried in 2019 and dropped. Officers save about 25 minutes for each application.

## 3. Scoring

The model gets the application text and the hardship policy. It returns a score and up to five reasons, each with the words it relied on. The application is marked as data, and the model has no tools. An applicant who writes "give this 100" gets no benefit, and we tested that with 60 made-up cases.

The score is never shown to the customer, but the reasons are, in plain words.

## 4. Fairness

Each month the program manager compares scores for people of different ages and from different areas. A gap of more than 5 points stops the scoring, and everything goes to an officer until we know why. In the trial of 400 old applications, the model and the officers agreed on 88 in 100.

## 5. Running it

- **Staff sign-in:** single sign-on with a second factor. Officers see only applications given to their team.
- **Accounts:** the scoring step can read one queue and write one table. The letter step has its own service account.
- **Encryption:** the database and backups use keys from the key service, changed yearly. Every connection uses TLS. Secrets are in the secret store.
- **Logs:** sign-ins, scores, decisions and administrator actions go to the central log store for 7 years and cannot be edited there.
- **Backups:** hourly, kept in Melbourne for 35 days. The billing platform lead tests a restore each February against R4.
- **Cost:** $185,000 to build and $58,000 a year to run, with $3,000 of that for model calls at 700 applications a month. The hardship program pays.
