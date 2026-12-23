# Public outage map

## Summary

When the power goes out, people want to know two things: whether we know about it, and when it will be back. Today they ring us. In the last big storm, 6 in 10 callers hung up before anyone answered.

This design puts a public map on our website. It shows each area that is out, the cause if we know it, and when we expect it to be fixed. Anyone can use it, and nobody signs in. Control room staff see the same map with nothing extra on it.

On a normal day we expect about 3,000 visitors. In a big storm we expect up to 120,000 at once, going by the last three.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    V["Visitor"]
  end
  subgraph Home region
    W["Shared gateway"]
    S["Map servers"]
    D[("Map database, one server")]
    B["Event bus"]
    N["Network control system"]
  end
  N -->|outage event| B
  B -->|outage event| S
  S -->|areas and times| D
  V -->|opens map| W
  W -->|anonymous request| S
```

The network control system sends an event when an outage starts, changes or ends. The map servers save it, and build each page from the database.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Outage areas, causes and times | Public | Control room manager | Map database, Melbourne |
| Map pictures | Public | Head of digital | File store, Melbourne |
| Visit counts | Internal, no names or addresses | Head of digital | Log store, Melbourne |

An area is never smaller than 20 homes, so the map cannot show that one house is out. The map has no personal data. If a visitor searches for a street, the search happens in their browser and is not sent to us.

## Systems

- **Network control system:** already in place. It publishes outage events. The map can never send anything back to it.
- **Event bus:** carries the events. The map has its own queue.
- **Shared gateway:** publishes the map, limits how often each caller can ask, and marks requests as anonymous.
- **Map servers and database:** new.
- **Website:** already in place, with a link to the map on every page.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | Number |
| --- | --- | --- |
| R1 | The map opens quickly in a storm | Within 2 seconds, with 120,000 visitors at once |
| R2 | The map is current | A change shows within 3 minutes |
| R3 | The map comes back quickly if it fails | Within 15 minutes, at any hour |
| R4 | Works for everyone | A list of areas with the same facts, for people who cannot use a map |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Keep a page that staff update by hand | No cost | Two hours behind in the last storm |
| Buy an outage map | Ready in 6 weeks | Needs a direct connection to the control system, which the control room will not allow |
| Build a map fed by events (chosen) | Always current, and nothing connects to the control system | We have to build and run it |

The control room's rule about direct connections decided it.

## 3. Map servers

Each map server builds the page fresh for every visitor, so people always see the latest facts. In the load test, one map server answered 8,000 visitors at once within 2 seconds, and slowed down badly after that. We start with two servers and add more as visits grow. The most we can run is six, because of the limit on database connections.

If a map server stops, the gateway sends its visitors to the others.

## 4. Database

The map database runs on one server. A second one would double its cost for something that is idle most of the year. If the server fails, the on-call engineer builds a new one from the last backup, which takes about 90 minutes.

Backups run every 10 minutes. After a rebuild, the control system can send the last day's events again, so nothing should be missing.

## 5. Running it

- **Accounts:** the map servers' account can read one queue and use the map tables. Administrators use single sign-on with a second factor.
- **Encryption:** the database and file store use keys from the key service, changed yearly. Every connection uses TLS, including from the visitor.
- **Logs:** administrator sign-ins, actions and data changes go to the central log store for 12 months and cannot be edited there.
- **Restore test:** the digital platform lead restores a backup each September, before storm season, and writes down how long it took.
- **Loss:** up to 10 minutes of data, and it can be sent again.
- **Cost:** $120,000 to build and $39,000 a year to run, with $6,000 set aside for extra servers in storms. The digital budget pays.

## 6. Wording on the map

Times are written as "we expect power back by 6 pm" and never as a promise. The cause is picked from a list of nine, so nobody types free text into a public page during a storm.
