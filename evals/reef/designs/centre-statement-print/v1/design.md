# Statement printing

## Summary

Reef Bank posts 85,000 paper statements a month. The print system in the Sydney data centre reads customer addresses from an old overnight file, and about 600 go to the wrong address each month.

This design keeps the system where it is until it moves in 2028. It swaps the old file for an event that says when an address changes. Nothing else about printing changes.

Customers who want paper keep getting it. It decides nothing about a customer.

## Diagram

```mermaid
flowchart LR
  R["Customer records"]
  E["Reef Bank event stream"]
  P["Print system, Sydney data centre"]
  S["Standby, Melbourne data centre"]
  D[("Print database")]
  H["Print house"]
  F["Data centre firewall"]
  R -->|address changed event| E
  E -->|address changed event| P
  P -->|address| D
  D -->|copied every hour| S
  P -->|encrypted print file with a count| F
  F -->|encrypted print file with a count| H
```

Customer records puts an event on the stream when an address changes. The print system updates its copy, and sends each night's file to the print house through the firewall.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Addresses | Reef Bank | Restricted | Head of customer operations | Customer records has the master copy. The print database has a copy, kept current by event |
| Statements | Reef Bank | Restricted | Head of deposits | Print database, Sydney and Melbourne data centres, for 90 days. Core banking keeps the record |

Each print file has a count and a total, so a missing statement shows up. The print house deletes its copy after seven days and sends proof.

## Systems

- **Print system:** already in place, owned by the head of customer operations. It gets one new part that reads the event.
- **Customer records:** already in place. It owns the address, and nothing reads its database.
- **Old overnight file:** switched off on 26 February 2027 by the print platform lead, after a month side by side.
- **Print house:** risk assessed on 3 August 2026 and used since. It's in Sydney.
- **Around it:** it can only talk to the four systems it needs. Test has its own copy of everything.
- **Group's sign-in, privileged access, scanner and security monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An address change shows by the next night | One minute in the test |
| R2 | Fewer than 20 wrong addresses a month | None in 10,000 masked statements |
| R3 | Standard recovery tier: back within 24 hours | The switch to Melbourne on 7 November 2026 took three hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Run the old file twice a day | No new part | Still wrong for half a day |
| Move printing to the cloud now | Has to happen by 2028 | A year's work for one fault |
| Read the event (chosen) | Small, and moves with us later | One new part on an old system |

## 3. Moving over

The file and the event run side by side for a month, and the addresses are compared every day. Customers move in four groups. The old file can be turned back on in ten minutes until the switch-off date.

## 4. When something fails

The same event twice changes nothing. One that can't be read goes to a queue that the print team checks each morning. If the stream is down, printing goes ahead with the addresses it has.

## 5. Running it

- **Account:** The system carries its code, PRNT, in the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Admins ask for access, it's recorded, and it ends by itself.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are in the group's key modules in the same building, and the algorithms are set to change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** The new part is code in Git, and the pipeline deploys it. Each change is reviewed by someone who didn't write it, and prod has two reviewers. Older settings go into Git when they next change.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** A locked copy sits outside both data centres, and nobody can delete it early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $46,000 to build and nothing extra to run, from the customer operations budget.
