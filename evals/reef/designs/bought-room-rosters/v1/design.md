# Call centre rosters

## Summary

Health Assist's 140 phone staff get their roster in a spreadsheet every second Friday. Swaps are done by email, and about 15 shifts a month end up with nobody on them.

This design buys a roster product that the supplier runs. Staff see their shifts and ask for a swap, and a team leader approves it. The product suggests a roster, and the team leader decides.

It holds staff names and shifts, and nothing about members.

## Diagram

```mermaid
flowchart LR
  S["Phone staff, managed device"]
  I["Group's sign-in, with a passkey"]
  R["Roster product, supplier's site in Sydney"]
  P["People system"]
  L["Group's security monitoring"]
  B[("Group's copy of the data")]
  S -->|sign in| I
  I -->|short-lived token| R
  P -->|staff list, through an API| R
  R -->|sign-ins and admin changes| L
  R -->|nightly export| B
```

Staff sign in with the group's sign-in, and local accounts are off. The product sends its logs to the group and a copy of the data to a store the supplier can't reach.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Staff names, teams and shifts | Health Assist | Confidential | Head of people | Supplier's site in Sydney, with its backup in Melbourne |
| Nightly copy | Health Assist | Confidential | Head of people | The group's locked store, Sydney and Melbourne |

Support staff who can see the data are in Australia. It's never used to train AI. Shifts are kept for seven years, because they're part of staff time records.

## Systems

- **Roster product:** bought. It's in the group's register under ROST, and its owner is the head of member services.
- **Supplier:** risk checked the assessment on 14 September 2026, before anyone used it. The contract has 24-hour notice of an incident and the right to audit.
- **People system:** already in place. It holds the master list of staff, and the product asks for it through version 2 of its API.
- **Admins:** two named ones. Their access is asked for and ends by itself after four hours.
- **Way out:** the data comes back as plain files. We tried it on 2 November 2026 with made-up staff, and every row came back.
- **Old spreadsheet:** the workforce planning lead archives it on 29 January 2027.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A swap is settled in a day | Two hours in the trial, with made-up staff |
| R2 | Staff can use it on a phone | Through the protected work app |
| R3 | Standard recovery tier: back within 24 hours | The supplier's test on 8 October 2026 took five hours, and we saw the report |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| The people system's roster module | Already paid for | Can't handle shifts shorter than four hours |
| Product A | $9 a person a month | Keeps data in Singapore |
| Product B (chosen) | $11 a person a month, data in Australia | Fewer reports |

## 3. Settings

The product has no way to keep settings as code. They're written down in Git, and compared with the product on the first of each month. They follow the supplier's security guide.

## 4. When something fails

The team leader prints the week's roster every Monday. If the staff list can't be read, the product tries three times, then the workforce planning lead gets a message and yesterday's list stays.

## 5. Running it

- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in Health Assist's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** The two links use tokens that last an hour.
- **Testing:** The supplier's test site has made-up staff only.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Holes:** The contract gives the supplier the group's times for fixing a hole: 48 hours for one that's critical or being attacked, and two weeks for the rest.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $18,500 a year, from the member services budget, with an alert at 80%.
