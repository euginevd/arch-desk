# Policy document server

## Summary

UnderCover keeps 310,000 policy documents on a server in the Sydney data centre. The software is nine years old, and support ends in May 2027.

This design moves the documents to the newer version of the same product, on a new server beside the old one. Staff open documents the same way as before. The policy system is due to leave the data centre in 2029, and this goes with it.

About 240 staff use it. It holds documents and decides nothing.

## Diagram

```mermaid
flowchart LR
  S["UnderCover staff, managed device"]
  F["New firewall"]
  N["New document server"]
  O["Old document server"]
  D[("Documents")]
  P["Policy system"]
  M["Standby, Melbourne"]
  S -->|encrypted, signed in with a passkey| F
  F -->|open a document| N
  O -->|one move of every document| N
  N -->|document| D
  P -->|new document, through an API| N
  D -->|copied every hour| M
```

Staff reach the new server through a new firewall. The policy system adds documents through an API. Melbourne has a copy, updated every hour.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Policy documents | UnderCover | Restricted, some health | Head of policy operations | New server, Sydney and Melbourne data centres |
| Who opened what | UnderCover | Restricted | Head of policy operations | Group's log archive, for seven years |

The new firewall in front of the documents still has its factory password, and its old sign-in methods are on. Documents are deleted when the policy record is.

## Systems

- **New document server:** the next version of the product we have. Owner: head of policy operations.
- **Known holes:** The scanner found a critical hole in the product in August 2026, and a fix has been out since then. It's still open, and nobody has set a date.
- **Old document server:** The old server stays on after the move, just in case. It has no switch-off date, and nobody is named to do it.
- **Policy system:** already in place. It uses version 1 of the document API, which has an owner.
- **Group's sign-in, keys, scanner and security monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A document opens in three seconds | 1.2 seconds in the test, with masked documents |
| R2 | Every document arrives | A count and a checksum for each one |
| R3 | Important recovery tier: back within 4 hours, with an hour lost at most | The switch to Melbourne on 14 November 2026 took 80 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Pay for longer support | No move | $130,000, for one year |
| A document service in the cloud | Where it ends up | The policy system can't use it before 2029 |
| The next version (chosen) | Staff know it | Stays in the data centre |

## 3. The move

All 310,000 documents and all 240 staff move over one weekend in April, and there's no way back once it starts. We've booked the supplier for both days. The counts are checked on the Sunday night.

## 4. When something fails

If the server is down, the policy system keeps new documents in a queue and sends them again with the same number. A person looks at the queue each morning.

## 5. Running it

- **Account:** The system carries its code, PDOC, in the group's register.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are in the group's key modules in the same building, and the algorithms are set to change by the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** A locked copy sits outside both data centres, and nobody can delete it early.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $165,000 once and $40,000 a year, from the policy operations budget.
