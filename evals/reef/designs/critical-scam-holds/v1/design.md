# Scam payment holds

## Summary

Reef Bank can hold a payment for a day when it looks like a scam. Today that happens after the payment has gone, and most of the money is lost.

This design checks each payment before it goes. Fixed rules, agreed with the scams team, hold the risky ones. An analyst looks at each hold and decides whether to release it or ring the customer. No model is used.

Every payment waits for this check, so it's in the Critical recovery tier. About 700 payments a day would be held.

## Diagram

```mermaid
flowchart LR
  P["Payments system"]
  G["Group's API gateway"]
  S["Hold service, Sydney"]
  D[("Hold store, Sydney")]
  M["Standby service, Melbourne"]
  E[("Standby store, Melbourne")]
  A["Scams analyst"]
  B[("Backups")]
  P -->|payment and token| G
  G -->|payment| S
  S -->|hold and reason| D
  D -->|copied as it changes| E
  E -->|holds, after a switch| M
  D -->|case| A
  D -->|nightly, same account| B
```

Payments asks the hold service before it sends anything. Sydney does the work, and Melbourne stands by with a copy of the data.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Holds, reasons and decisions | Reef Bank | Restricted | Head of financial crime | Hold store, Sydney and Melbourne, for 7 years |
| Rules for a hold | Reef Bank | Confidential | Head of financial crime | Hold store |

Backups sit in the same account as the hold store, and any admin can delete one before it runs out. They hold 35 days.

## Systems

- **Hold service and store:** new. Owner: head of financial crime.
- **Fallback:** The Melbourne standby has never been tested, and there's no date for a test.
- **Break-ins:** The runbook starts by wiping and rebuilding the servers, so the service is back quickly. Evidence is collected after that, if any is left.
- **Hold API, version 1:** in the catalogue, with an owner and documentation. Payments calls it through the gateway.
- **Payments system:** already in place.
- **Group's sign-in, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An answer in 100 milliseconds | 35 in the test at 600 payments a second |
| R2 | An analyst looks at a hold within two hours | Twelve analysts, on every day of the year |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Check after the payment, as today | No delay | Most of the money is gone |
| Two bought products | Supported | Both take a second to answer |
| The payments system's own rules | Already there | Five rules at most |
| A hold service (chosen) | Stops it in time | Payments depends on it |

## 3. Two regions

Sydney runs the service, and Melbourne has the app and a copy of the data. The encryption keys are held only in Sydney, and Melbourne asks Sydney for them each time it starts. One person on call can make the switch.

## 4. When something fails

Each payment carries its own number, and a repeat gets the first answer. If there's no answer in half a second, payments to someone the customer has paid before go through, and new ones wait for an analyst.

## 5. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is HOLD, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in Reef Bank's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Cost:** $610,000 to build and $205,000 a year to run, from the financial crime budget, with an alert at 80%.
