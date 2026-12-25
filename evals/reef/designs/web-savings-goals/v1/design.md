# Savings goals

## Summary

Reef Bank customers want to put money aside for something, such as a holiday or a car. Today they open extra accounts and lose track of them.

Goals is a new web page where a customer names a goal, sets an amount and moves money towards it. About 300 customers a day would set or change a goal, and the page holds a name, an amount and a date for each. The money itself stays in core banking.

We expect 20,000 customers to use it in the first year.

## Diagram

```mermaid
flowchart LR
  C["Customer"]
  E["Group's edge and central way in"]
  W["Goals page, no public address"]
  S["Goals sign-in"]
  F["Five goals services"]
  D[("Three goals databases")]
  G["Group's API gateway"]
  B["Core banking accounts API"]
  C -->|encrypted request| E
  E -->|checked request| W
  C -->|password only| S
  W -->|goal| F
  F -->|goal| D
  F -->|transfer, token and its own number| G
  G -->|transfer| B
```

Requests come in through the edge. The page hands the goal to the services, which save it and ask core banking to move the money through the gateway.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Goals: name, amount and date | Reef Bank | Restricted | Head of deposits | Goals databases, Sydney and Melbourne |
| Balances | Reef Bank | Restricted | Head of deposits | Core banking. Goals asks for one and doesn't keep it |

A goal is deleted 30 days after the customer closes it, and from the backups when they run out 35 days later.

## Systems

- **Goals:** new. One service and one database would carry this load easily, but we chose five services and three databases so each developer has their own.
- **Sign-in:** A customer gets into Goals with their email address and a password, with no passkey and no second step. It's quicker for them than the bank's usual sign-in.
- **Second check:** moving money to a new goal needs a second check. That check needs the camera on the customer's phone, and a customer who can't use it has no other way to move the money.
- **Core banking accounts API, version 3:** already in the catalogue, with an owner. Goals uses it through the gateway.
- **Group's edge, gateway, keys, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A page in two seconds | 1.4 seconds in a test with 100 people at once |
| R2 | A transfer happens once | Each one carries its own number, and core banking gives the first answer if it sees the number again |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 2 November 2026 took five hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Extra accounts, as today | Nothing to build | Customers lose track of them |
| A bought goals product | Quick to start | Wanted a daily copy of every balance |
| A page of our own (chosen) | Balances stay in core banking | We look after it |

## 3. When something fails

If core banking doesn't answer in five seconds, the transfer is marked "not known" and looked up before anything is sent again. A transfer that can't be settled goes to a queue the deposits team checks each morning.

## 4. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is GOAL, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in Reef Bank's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $210,000 to build and $64,000 a year to run, from the deposits budget, with an alert at 80%.
