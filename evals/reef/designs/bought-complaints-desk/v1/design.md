# Complaints desk

## Summary

UnderCover gets about 260 complaints a month. They sit in four mailboxes, and a third get a late reply.

This design buys a complaints product that the supplier runs. Each complaint gets a number, a due date and a handler. The handler writes the reply and decides what to offer the customer.

Compliance will be asked which laws and deadlines apply in the week before go-live. We go live on 1 March 2027.

## Diagram

```mermaid
flowchart LR
  C["Customer, by email, phone or letter"]
  H["Complaints handler, office network"]
  P["Complaints product, supplier's site in Sydney"]
  S["Policy system"]
  G["Group's API gateway"]
  B["Complaints team's shared mailbox"]
  L[("Group's locked copy")]
  C -->|complaint| H
  H -->|complaint and reply| P
  S -->|policy details| G
  G -->|policy details| P
  P -->|security alerts| B
  P -->|nightly copy| L
```

A handler records each complaint. The product looks up the policy through the gateway and keeps track of the due date.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Complaints and replies | UnderCover | Restricted, some health | Head of claims operations | Supplier's site in Sydney, with its backup in Melbourne |
| Nightly copy | UnderCover | Restricted, some health | Head of claims operations | The group's locked store |

The product keeps its security log for 90 days and then deletes it, and its security alerts go to the complaints team's shared mailbox. Support staff are in Australia, and nothing trains AI. Keys are held by the group.

## Systems

- **Complaints product:** bought from a supplier that risk assessed on 21 September 2026, before anyone used it.
- **Register:** The product isn't in the group's register. It has no code, and nobody has been named as its owner.
- **Policy system:** already in place. The product reads from version 2 of its API, through the gateway.
- **Group's gateway, keys and locked store:** used as they are.
- **Four mailboxes:** closed on 31 March 2027 by the complaints manager, once open complaints have moved.
- **Way out:** the data comes back as plain files. We tried it on 26 October 2026.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | Every complaint has a due date | Set when it's recorded |
| R2 | A late one is seen | The manager gets a list each morning |
| R3 | Important recovery tier: back within 4 hours | The supplier's test on 12 October 2026 took two hours, and we saw the report |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| One shared mailbox with rules | Free | No due dates, and no record of who did what |
| The service desk tool the group has | Already paid for | Every technician could read complaints |
| A complaints product (chosen) | Made for this | $44,000 a year |

## 3. Getting in

Anyone on the office network can open the product without signing in, because the network is trusted. From outside the office it can't be reached at all.

## 4. When something fails

If the product is down, handlers use a paper form and type it in later. If the policy look-up fails, the handler sees that and rings the policy team.

## 5. Running it

- **Encryption:** Every connection and every store is encrypted, with keys the group holds in UnderCover's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** The two links use tokens that last an hour.
- **Testing:** The supplier's test site has made-up complaints only.
- **Backups:** The group takes its own locked copy each night, which the supplier can't reach.
- **Holes:** The contract gives the supplier the group's times for fixing a hole.
- **Settings:** The product follows the supplier's security guide, and the settings are compared with it each month.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $44,000 a year, from the claims budget.
