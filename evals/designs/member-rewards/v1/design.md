# Member rewards

## Summary

Members have asked for years to get something back for staying with us. This design adds a rewards program. Members earn points for paying on time and for using less at busy times, and swap them for bill credits or gift cards.

About 310,000 members are expected to join in the first year. They use it in the existing member app. The rewards team, six people, sets the offers and answers questions.

What changes: a new rewards service, a new tab in the member app, and a monthly points message by email or text.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    U["Member app"]
  end
  subgraph Home region
    W["Shared gateway"]
    R["Rewards service"]
    D[("Rewards database")]
    N["Rewards message sender"]
    B["Event bus"]
    L["Billing system"]
    Z["Rewards team screen"]
  end
  U -->|join, view and swap points| W
  W --> R
  R -->|member profile and points| D
  L -->|bill paid event| B
  B -->|bill paid event| R
  R -->|credit asked for event| B
  B -->|credit asked for event| L
  R -->|monthly points message| N
  Z -->|offers| R
```

A paid bill sends an event, and the rewards service adds points. When a member swaps points for a credit, the service sends an event and billing applies the credit.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Member profile | Personal | Head of member services | Rewards database, Sydney |
| Points history | Personal | See below | Rewards database, Sydney |
| Offers | Public | Rewards manager | Rewards database, Sydney |
| Gift card codes | Confidential | Rewards manager | Rewards database, Sydney, encrypted a second time |

When a member joins, they enter their name, address, email and phone number. The rewards service keeps its own profile with these details, and members can change them in the rewards tab. This is separate from the shared customer record, which has its own copy.

Points history belongs to the business as a whole. It will be useful to several teams, so we have not tied it to one role.

## Systems

- **Member app:** already in place. Its team adds the rewards tab.
- **Shared gateway:** all app traffic comes in through it.
- **Rewards service and database:** new, with its own member profiles.
- **Rewards message sender:** new. The rewards team will build a small service that sends email and text messages, with its own templates and its own list of people who opted out.
- **Shared customer record:** used once, to check a person is a member when they join.
- **Event bus:** carries the bill paid and credit asked for events.
- **Billing system:** already in place. It decides nothing about points and only applies a credit.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | The rewards tab opens in 2 seconds for 95 in 100 members | Tested at 1.1 seconds with 2,000 members on at once |
| R2 | 2,000 members on at once, which is the most the app has seen | Three servers, and any two can carry it |
| R3 | Points show within 10 minutes of a payment | The event arrives in seconds, and a slow one is tried again for an hour |
| R4 | No credit is given twice | Billing keeps the id of each event it has handled |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Buy a rewards product | Live in 8 weeks | Starts at $0.90 a member each year, so about $279,000 |
| Add points to billing | One system | Billing changes ship twice a year |
| Build a small service (chosen) | Fits our app, changes any time | We have to run it |

We chose to build because the yearly price of the product is about twice what the service costs to run, and the offers change every month.

## 3. How points work

A member gets 10 points for a bill paid on time and up to 20 for lower use in busy hours. A hundred points is worth one dollar. Points last three years. The rules sit in a table, so the rewards manager can change them with a second person's agreement.

Swapping points for a bill credit up to $50 happens straight away. The member asked for it, and the amount comes from a fixed table, so nobody has to decide anything. A larger credit goes to the rewards team to confirm.

## 4. Sign-in and access

Members use the sign-in they already have in the app. The gateway checks it on every call, and the rewards service checks that the points belong to that member. The rewards team signs in through single sign-on with a second factor.

The rewards service, the message sender and the nightly expiry job each have their own service account, limited to the tables they need. Only the swap step can read a gift card code.

## 5. Running it

- **Encryption:** the database uses a key from the key service, changed yearly. Every connection uses TLS.
- **Logs:** sign-ins, points changes, offer changes and administrator actions go to the central log store for 24 months and cannot be edited.
- **Recovery:** back within 2 hours with no more than 15 minutes of data lost. The database has a second copy in Melbourne, and moving to it took 9 minutes in the trial. The platform team tests a full restore every six months.
- **Cost:** $340,000 to build and $145,000 a year to run at 310,000 members, plus the rewards themselves. The member services budget pays, and the board agreed to it in May.
