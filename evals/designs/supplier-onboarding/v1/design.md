# Supplier onboarding

## Summary

Adding a new supplier takes 17 days on average. The buyer fills in a form, procurement checks it, someone looks up the business number, and finance types it all into the finance system. About 60 suppliers a month go through this. In June, two were entered with the wrong bank account.

This design replaces the form with an onboarding service. The supplier fills in their own details, the service checks what it can, and a procurement officer approves or refuses. Approved suppliers are ready to pay the same day.

The 9 people in procurement and the 14 in accounts payable use it, plus about 700 new suppliers a year.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    S["Supplier"]
    R["Public business register"]
  end
  subgraph Home region
    W["Shared gateway"]
    O["Onboarding service"]
    D[("Onboarding database")]
    F[("Finance system database")]
    P["Procurement officer"]
  end
  S -->|details and documents| W
  W -->|details and checked documents| O
  O -->|business number| R
  O -->|application| D
  P -->|approves or refuses| O
  O -->|new supplier row, using the administrator account| F
```

The supplier gets a one-time link from the buyer. The service checks the business number, and the officer decides. An approved supplier is then added to finance.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Applications and documents | Confidential, some personal | Head of procurement | Onboarding database, Melbourne |
| Supplier bank details | Confidential | Finance controller | Finance system, Melbourne |
| Approvals and reasons | Internal | Head of procurement | Onboarding database, Melbourne |

The finance system stays the main copy of every supplier. The onboarding service deletes the bank details from an application once the supplier is in finance. Applications that were refused are deleted after 12 months.

Suppliers are not customers, so the shared customer record does not hold them.

## Systems

- **Shared gateway:** suppliers reach the service only through it.
- **Onboarding service and database:** new.
- **Finance system:** already in place, and also the main copy of invoices and payments. When a supplier is approved, the onboarding service writes the new supplier straight into the finance system's database. The finance team's next upgrade is in March, and we will check that our writing still works after it.
- **Public business register:** a free lookup of business numbers. We send it a business number and nothing else.
- **Event bus:** not used by this design.
- **Shared notification service:** sends the link and the outcome.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | A supplier can finish the form in 15 minutes | Eight suppliers tried it, and the slowest took 13 |
| R2 | An approved supplier can be paid the same day | The new row is there within a minute |
| R3 | Bank details are checked by a second person | Accounts payable rings the supplier on a number from the register |
| R4 | 60 suppliers a month, and 200 in the month of a big tender | One server handles 50 an hour, and a spare is ready |

## 2. Options

Three forms tools were compared over two weeks, along with building our own form. We went with building our own. The full comparison is with the project team.

## 3. Application

### 3.1 The supplier's part

The link works once and lasts 14 days. The supplier proves they have the email address with a code, then fills in the form. They can upload up to six documents. The gateway checks each file for malware and refuses anything that is not a PDF or an image.

### 3.2 Checks

The service looks up the business number and compares the name. A mismatch does not stop the application. It shows as a warning for the officer, because trading names are often different.

### 3.3 The decision

The procurement officer sees the form, the documents and the warnings, and approves or refuses with a reason. The service never refuses anyone by itself. For a contract over $250,000, a second officer has to agree.

## 4. Adding the supplier to finance

The onboarding service signs in to the finance database with that database's administrator account, because no other account can write to the supplier table today. The password is in the secret store.

It adds one row to the supplier table and one to the bank details table. If the second one fails, both are undone.

## 5. Running it

- **Staff sign-in:** single sign-on with a second factor.
- **Accounts:** the onboarding service has its own service account for its own database, which can use only its own tables.
- **Encryption:** both databases use keys from the key service, changed yearly. Every connection uses TLS.
- **Logs:** sign-ins, approvals, data changes and administrator actions go to the central log store for 7 years, because finance records need that. Nobody on the project can change them.
- **Recovery:** back within 8 hours, with up to 1 hour of applications lost. Backups run hourly and stay in Melbourne. The finance platform team tests a restore in August each year.
- **Cost:** $150,000 to build and $31,000 a year to run for about 700 suppliers. Procurement pays.
