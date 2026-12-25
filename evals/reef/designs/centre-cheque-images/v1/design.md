# Branch cheque images

## Summary

Reef Bank's branches scan about 1,900 cheques a day. The pictures sit on a server in each branch, and staff ring each other to find one.

This design puts all the pictures on one system in the Sydney data centre, so any branch can find a cheque in seconds. It stays there until cheques end, which the bank expects in 2030.

The servers and the network are set up by hand in test and in production, and we'll keep changing them by hand. Nothing is in Git. Branch staff see pictures and can't change them.

## Diagram

```mermaid
flowchart LR
  B["Branch staff, managed device"]
  F["Data centre firewall"]
  W["Image service"]
  D[("Production cheque database")]
  T["Test system"]
  M["Standby, Melbourne"]
  C["Core banking"]
  B -->|cheque number| F
  F -->|cheque number| W
  W -->|plain HTTP| D
  T -->|reads production| D
  D -->|copied every hour| M
  W -->|account name, through an API| C
```

Staff search by cheque number. The image service finds the picture and gets the account name from core banking through its API.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Cheque pictures and details | Reef Bank | Restricted | Head of banking operations | Cheque database, Sydney and Melbourne data centres, for 7 years |
| Who looked at what | Reef Bank | Restricted | Head of banking operations | Group's log archive, for seven years |

The test system reads the production cheque database directly, so testers always have fresh cheques to try.

The image service and the database talk over plain HTTP, because they're in the same room.

## Systems

- **Image service and cheque database:** new parts on servers the bank has. Owner: head of banking operations.
- **Admins:** Eleven people hold a standing admin role on these servers, all day, every day, and nobody reviews the list.
- **Core banking:** already in place. The service uses version 3 of its accounts API, which has an owner.
- **Branch servers:** the branch technology lead wipes and removes the last one on 30 July 2027.
- **Group's sign-in, scanner and security monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A cheque is found in five seconds | Two seconds in the test |
| R2 | Important recovery tier: back within 4 hours, with an hour lost at most | The switch to Melbourne on 21 November 2026 took 95 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Leave them in the branches | Nothing to do | Two branch servers failed this year |
| A bought image service | No servers | $150,000 a year for something that ends in 2030 |
| One system in the data centre (chosen) | Uses servers we have | Stays until 2030 |

## 3. Moving the pictures

Branches move in groups of ten, and each group runs side by side for a week while the counts are compared. A branch can go back to its own server until its group is signed off.

## 4. When something fails

If the service is down, a branch scans to its own disk, which is encrypted, and sends the pictures later with the same numbers.

## 5. Running it

- **Account:** The system carries its code, CHQI, in the group's register.
- **Access:** Branch staff use the group's one sign-in, with a passkey, on a managed laptop.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** A locked copy sits outside both data centres, and nobody can delete it early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $58,000 once and $17,000 a year, from the banking operations budget.
