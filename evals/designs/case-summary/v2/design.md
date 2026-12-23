# Case summaries for payment alerts

Version 2. The review of version 1 found that customer data left Australia in section 4.2. The model has moved to Sydney. Sections 2 and 5 have the change in cost.

## Summary

When a payment looks unusual, the monitoring system raises an alert and an analyst opens a case. Today the analyst reads the payment list, the customer's history and any earlier cases before they can start. That takes about 25 minutes a case.

This design adds a short case summary at the top of each case, written by an AI model. The 38 analysts in the financial crime team use it. The summary says who the customer is, which payments raised the alert and what is unusual about them, with a link to each payment. The analyst still reads the evidence and decides what happens to the case. Nothing is closed, reported or blocked by the model.

We expect reading time to drop to about 10 minutes a case, at 1,200 cases a month.

## Diagram

```mermaid
flowchart LR
  subgraph Home region
    A["Alert monitoring"]
    B["Event bus"]
    C["Case service"]
    D[("Case database")]
    G["Shared model gateway"]
    S["Analyst screen"]
    M["Summary model, Sydney"]
  end
  A -->|alert id| B
  B -->|alert id| C
  C -->|case and summary| D
  C -->|name and payment details| G
  G -->|name and payment details| M
  M -->|summary text| G
  G -->|summary text| C
  D -->|case with its evidence| S
```

Monitoring sends an alert event. The case service builds the case, asks the model for a summary through the shared gateway, and saves both. The analyst reads the case on the existing case screen.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Cases and analyst notes | Confidential, personal | Head of financial crime | Case database, Sydney |
| Payment details for each alert | Confidential, personal | Head of payments | Main copy in monitoring, with a read-only copy in the case |
| Case summaries | Confidential, personal | Head of financial crime | Case database, Sydney |
| Text sent to the model | Confidential, personal | Head of financial crime | Not kept by the model host, which is in Sydney |

Customer names come from the shared customer record each time a case opens. The case stores only the customer's id.

## Systems

- **Alert monitoring:** already in place. It publishes an alert event with an id.
- **Event bus:** carries the alert event. The case service has its own queue.
- **Case service and case database:** already in place. This design adds one step and one table.
- **Shared customer record:** read only.
- **Shared model gateway:** the only way to a model.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | A summary is ready within 60 seconds of the alert | Building the case takes 6 seconds and the model call takes 14 at most |
| R2 | 1,200 cases a month, and up to 200 in a day | One worker handles 200 cases in about 70 minutes, and a second one starts when more than 3 are waiting |
| R3 | Every claim in a summary links to a payment | Code drops any sentence with no payment id |
| R4 | The case opens even when the model is down | The summary box says it is not available |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| A fixed template with no model | Cheap, always the same | Analysts tried one last year and skipped it |
| Summary on request | Fewer model calls | Analysts wait each time |
| Summary with every case (chosen) | Ready when the case opens | We pay for some that nobody reads |

We chose the third because the wait was the main complaint in the trial, and an unread summary costs seven cents.

The Sydney model is a smaller one, and it is slower and dearer than the one in version 1. We tested both on 100 old cases. Analysts marked 4 summaries wrong from the first and 6 from the second. The team lead accepted that, because no customer data leaves the country.

## 3. People

Analysts sign in through single sign-on with a second factor. The case screen shows the summary in a box marked as written by AI. An analyst can mark a summary wrong, and the team lead looks at those each week. The analyst writes their own reason for every outcome, and the screen does not let them paste the summary into it.

## 4. Steps

### 4.1 Build the case

The case service reads the alert from its queue, collects the last 90 days of payments and saves the case. Reading the same alert twice does no harm, because the alert's id is the key.

### 4.2 Case summary step

The case summary step sends the customer's name and payment details to a model hosted in Sydney. The gateway sends the text to that region only, and refuses the call if the region is not available. The model is on the approved list and is called through the shared model gateway. The host has agreed not to keep the text or train on it.

Payment descriptions are typed by strangers, so they go to the model marked as data. The model has no tools. All it can do is return text, and code checks that text before it is saved.

### 4.3 Show the case

The analyst sees the summary above the evidence. Each payment in it is a link to the row in the payment list.

## 5. Running it

- **Accounts:** the summary step has its own service account. It can read one queue and write one table.
- **Encryption:** the database uses a key from the key service, changed each year. Every connection uses TLS.
- **Logs:** sign-ins, case changes and administrator actions go to the central log store for 18 months. The case service cannot change them there.
- **Recovery:** the service has to be back within 8 hours and can lose up to 24 hours of cases, which can be raised again from monitoring. Backups run every night and stay in the Sydney data centre for 35 days. Nobody has restored one yet, and no test is planned.
- **Cost:** about $60,000 to build and $10,000 a year to run. Of that, about $1,000 is model calls at seven cents a case. The financial crime budget pays.
