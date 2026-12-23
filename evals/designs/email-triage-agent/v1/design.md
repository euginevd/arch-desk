# Email triage agent

## Summary

The service team gets about 900 emails a day. Staff read each one, work out what it is about, look up the customer and answer. A simple request waits two days on average.

This design adds an AI agent that reads each email, sorts it, and drafts a reply for a staff member to send. For the most common requests it goes further. It can change a customer's address, pause a direct debit, and answer a refund request. When the agent is at least 90 per cent sure a refund request is not valid, it declines it and closes the case. The customer can write back if they disagree, and a person then looks at it.

The 24 people in the service team use it. We expect the wait for simple requests to drop to under an hour.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    K["Customer"]
  end
  subgraph Home region
    E["Mail service"]
    A["Triage agent"]
    G["Shared model gateway"]
    M["Approved model, Sydney"]
    T["Customer tools"]
    Q["Staff queue"]
  end
  K -->|email| E
  E -->|email text| A
  A -->|email text| G
  G -->|email text| M
  A -->|changes address or pauses direct debit| T
  A -->|draft reply| Q
```

Mail arrives as it does now. The agent reads it, may use the customer tools, and leaves a draft or a finished case in the staff queue.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Emails | Personal, and sometimes about health or money | Head of customer service | Mail service, Sydney |
| Cases and drafts | Personal | Head of customer service | Case database, Sydney |
| Customer details | Personal | Head of customer service | Shared customer record |
| Prompts and replies | Personal | Head of customer service | Case database, Sydney, for 90 days |

Attachments are not sent to the model in this release. The mail service checks them for malware before staff can open them.

The agent acts on the address an email came from. If it matches the one in the customer record, the agent treats the sender as that customer. Nothing outside the agent checks a change before it is made.

## Systems

- **Mail service:** already in place, with a junk filter and a malware check.
- **Triage agent:** new.
- **Shared model gateway:** the only way to the model. The model is on the approved list and runs in Sydney.
- **Shared customer record:** holds the main copy of names and addresses. The agent changes it through the tools below.
- **Payments system:** holds direct debits and refunds.
- **Case system:** already in place. The agent adds a queue to it.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | Sort an email within 2 minutes | The trial averaged 20 seconds and the longest was 55 |
| R2 | At least 95 in 100 sorted into the right group | The trial got 96 in 100, on 2,000 old emails |
| R3 | 900 emails a day, and 2,500 on the day bills go out | Each worker handles 180 an hour, and there are three |
| R4 | Staff can turn the agent off | A switch in the staff queue sends all mail to people |

## 2. Options

We looked at sorting rules based on key words, a bought help desk product, and an agent. The rules got 61 in 100 right on the same old emails. The product would have meant moving six years of cases. We chose the agent because it was right far more often and works with the case system we have.

## 3. The agent

### 3.1 Sorting and drafting

The agent picks one of 14 groups, writes a two-line summary and drafts a reply. A draft is never sent by itself. A staff member reads it, edits it and presses send.

### 3.2 Customer tools

The agent has four tools: find a customer, change an address, pause a direct debit, and answer a refund request. The agent uses a tool as soon as it decides the email asks for it. The prompt tells it to ignore any email that looks like a trick, and we rely on that instruction to stop misuse.

The tools have their own service account. It can call these four actions and nothing else.

### 3.3 Refund requests

The agent checks the request against the refund policy and gives a score. A score of 90 or more against the customer means the case is declined and closed. Anything else goes to a person. In the trial, 31 in 100 requests were closed this way.

## 4. Quality

A team lead checks 50 sorted emails a week. If fewer than 95 in 100 are right for two weeks in a row, the agent goes back to sorting only. New versions of the prompt are tested on the 2,000 old emails first.

## 5. Running it

- **Staff sign-in:** single sign-on with a second factor.
- **Encryption:** all stores use keys from the key service, changed yearly. Every connection uses TLS.
- **Logs:** each tool call, change, sign-in and administrator action goes to the central log store for 24 months. The agent can add to it and cannot change it.
- **Recovery:** back within 4 hours, with no more than 1 hour of cases lost. Mail waits in the mail service in the meantime. Backups run hourly and stay in Sydney. The case system team tests a restore each May.
- **Cost:** $130,000 to build. Running it costs $74,000 a year, of which $26,000 is model calls at 900 emails a day. Customer service pays, from the savings on casual staff.
