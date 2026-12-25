# Policy cover API

## Summary

Four UnderCover systems need to know whether a policy covers a trip on a date. Each one works it out by itself from its own rules, and they gave different answers 40 times last year.

This design adds one service that answers the question. It takes a policy number and a date, and says what's covered. The four systems stop working it out for themselves, and move over one at a time by June 2027.

It doesn't decide a claim. A claims handler does that, with this answer in front of them.

## Diagram

```mermaid
flowchart LR
  A["Claims, website, phone team and billing"]
  G["Group's API gateway"]
  C["Cover service"]
  P["Policy system"]
  B["UnderCover event stream"]
  D[("Cover store")]
  A -->|policy number, date and short-lived token| G
  G -->|checked request| C
  P -->|policy changed event| B
  B -->|policy changed event| C
  C -->|policy terms| D
  C -->|what's covered| G
```

Every call comes through the gateway, which checks the token, and the service checks it again. The policy system says when a policy changes by putting an event on the stream.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Policy terms and dates | UnderCover | Restricted | Head of claims operations | Policy system has the master copy. The cover store has a copy, kept current by event, in Sydney and Melbourne |
| Call log, with no customer data | UnderCover | Internal | Head of policy operations | Log store, Sydney |

A policy that's deleted at the source is deleted here the same hour. The two sides are compared every night, and the policy operations team owns any difference.

## Systems

- **Cover service and store:** new. Owner: head of policy operations.
- **Cover API, version 1:** in the catalogue, with its owner, documentation and class. A change that would break a caller becomes version 2, and version 1 gets an end date.
- **Policy system:** already in place. It keeps the master copy, and nothing else reads its database.
- **Group's gateway, event stream, keys, logs and monitoring:** used as they are.

The four old copies of the rules have an owner in each team and a switch-off date of 30 June 2027.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An answer in half a second | 0.2 seconds at 50 calls a second. The busiest hour so far had 12 a second |
| R2 | A policy change shows within five minutes | 20 seconds in the test |
| R3 | Important recovery tier: back within 4 hours, with an hour lost at most | The test on 17 November 2026 took 50 minutes and lost 4 minutes |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| A shared list of rules in each system | No new service | Tried in 2025. Two systems fell behind within a month |
| The policy system's own cover module | Bought and supported | Can't answer for a date in the past, which claims need |
| One small service (chosen) | One answer for everyone | One more service to run |

## 3. When something fails

A call has a two-second limit. Callers try twice more, waiting longer each time, then stop and show "ask the phone team". The same event twice does no harm, because each carries the policy's version number. An event that can't be read goes to a queue that a person looks at each morning.

## 4. Changing it later

Cover rules are in a file of their own, apart from the service. The store sits behind one small part of the code, so it can be swapped without touching the API.

## 5. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is COVR, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in UnderCover's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $120,000 to build and $27,000 a year to run, from the policy operations budget, with an alert at 80%.
