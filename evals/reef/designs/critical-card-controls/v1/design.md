# Card lock service

## Summary

A Reef Bank customer who loses a card can lock it in the app, but the lock takes up to 20 minutes to reach the payments system. Thieves use that time.

This design makes the lock work within two seconds. A new service keeps the list of locked cards, and payments asks it before every card payment. It runs in Sydney and Melbourne and is in the Critical recovery tier.

Customers lock about 1,300 cards a day. Unlocking one needs a second check.

## Diagram

```mermaid
flowchart LR
  C["Customer app, signed in with a passkey"]
  E["Group's edge and central way in"]
  G["Group's API gateway, both regions"]
  S["Lock service, Sydney"]
  M["Lock service, Melbourne"]
  D[("Lock store, both regions")]
  P["Payments system"]
  C -->|lock or unlock| E
  E -->|checked request| G
  G -->|lock or unlock| S
  G -->|lock or unlock| M
  S -->|locked card| D
  M -->|locked card| D
  P -->|is this card locked| G
```

The app and the payments system both come through the gateway. One region at a time owns each card's record, and the store copies changes to the other.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Locked cards, by a reference | Reef Bank | Restricted | Head of payments | Lock store, Sydney and Melbourne |
| Who locked it and when | Reef Bank | Restricted | Head of payments | Lock store, for 7 years |

The service never holds a card number. It has a reference that only the payments system can match to a card.

## Systems

- **Lock service and store:** new. Owner: head of payments. The test on 23 November 2026 cut Sydney off, and Melbourne took over in 8 minutes with one minute of data lost.
- **Changes:** A developer can approve and merge their own change to production, and the scan for leaked secrets warns them but doesn't block it.
- **Queue software:** The servers pull the queue's image straight from a public site each time they start, and nobody checks a signature.
- **Lock API, version 1:** in the catalogue, with an owner and documentation.
- **Payments system:** already in place. Its own lock list is switched off on 31 March 2027, by the payments platform lead.
- **Group's edge, gateway, keys, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A lock works in two seconds | 0.6 seconds in the test |
| R2 | Back within 15 minutes, with 5 minutes lost at most | 8 minutes and one minute, as above |
| R3 | A customer can lock a card without the app | The phone team does it at any hour |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Send the old list more often | Small change | Every two minutes is the limit |
| The card supplier's own lock | Ready now | One region only |
| A lock service (chosen) | Quick, in both regions | One more critical service |

## 3. How a release is made

The lead developer builds each release on their own laptop and uploads it to production. It saves waiting for the pipeline, which takes 25 minutes. The upload is written in the change record.

## 4. When something fails

Each lock carries its own number, so sending it twice locks the card once. If the service doesn't answer, payments uses the last list it had, which is at most a minute old.

## 5. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, LOCK, from the group's register.
- **Access:** Staff use the group's one sign-in, with a passkey, on a managed laptop. Managers approve access and review it every quarter. Nobody holds a standing admin role.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Reef Bank's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** Services sign in to each other with tokens that last minutes.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $450,000 to build and $160,000 a year to run, from the payments budget, with an alert at 80%.
