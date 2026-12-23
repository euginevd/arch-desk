# Half-hourly meter readings

## Summary

We read 40,000 water meters by hand, four times a year. New meters with a small radio are being fitted now. This design collects a reading from each one every 30 minutes, stores it, and passes a daily total to billing.

Billing staff use the daily totals. The network team uses the half-hourly readings to find leaks. Customers do not see anything new in this release.

What changes: a bill is based on real use and not an estimate, and a leak shows up in hours and not months.

## Diagram

```mermaid
flowchart LR
  subgraph Street
    M["Meters"]
  end
  subgraph Home region
    W["Shared gateway"]
    C["Collector"]
    R[("Readings database")]
    T["Daily totals job"]
    B["Event bus"]
    S["Support engineer"]
  end
  L["Billing system"]
  M -->|signed reading| W
  W -->|reading| C
  C -->|one account with full rights| R
  T -->|one account with full rights| R
  T -->|totals ready event| B
  B -->|totals ready event| L
  S -->|corrects readings by hand| R
```

Meters send readings to the shared gateway, which checks each meter's certificate. The collector checks the reading makes sense and stores it. A job adds up the day at 1 am and tells billing through the event bus.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Half-hourly readings | Personal, because they show when someone is home | Head of network operations | Readings database, Sydney |
| Daily totals | Personal | Head of billing | Readings database, Sydney |
| Meter list with each meter's place id | Internal | Head of network operations | Asset system, read each night |

Readings are kept for two years, then only the daily totals stay. The database holds no names or addresses. Billing joins a meter to a customer through the shared customer record.

A meter sometimes sends nonsense, such as a reading that goes backwards. Support engineers fix bad readings straight in the database, and those changes are not logged. There are about 20 a week.

The collector's settings hold the database address, the database password and the limits for a sensible reading.

## Systems

- **Meters:** each has its own certificate, fitted at the factory.
- **Shared gateway:** the only way in from the street.
- **Collector, readings database and daily totals job:** new.
- **Asset system:** already in place, read only.
- **Event bus:** carries the totals ready event, with the date and an id. Billing then reads the totals through a published interface.
- **Billing system:** already in place, with a small change by its own team.
- **Single sign-on, key service and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | Take 40,000 readings every 30 minutes | That is about 22 a second on average. The collector was tested at 400 |
| R2 | Cope when every meter sends at once after an outage | Meters wait a random time of up to 10 minutes, so the peak is about 70 a second |
| R3 | Daily totals ready by 5 am | The job starts at 1 am and takes 40 minutes |
| R4 | No reading counted twice | The meter's id and the time are the key |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Readings once a day | Batteries last 15 years | Leaks take days to see |
| Every 30 minutes (chosen) | Finds leaks the same day | Batteries last 11 years |
| Every minute | Best for finding leaks | Batteries last 3 years |

Thirty minutes is the shortest gap that still outlasts the meter's 10-year warranty, so we chose that.

We picked a database made for readings over time instead of the general one we usually use. It holds the same data in about a tenth of the space, and the platform team already runs one for the pump stations.

## 3. Collector

The collector runs as two copies. If one stops, the other takes the full load. Bad readings go to a holding table, and the network team looks at them each morning.

The password for the readings database sits in the collector's settings file, beside the code. The file is in our private repository, so only the team can see it.

## 4. Accounts

To keep the set-up simple, the collector, the daily totals job and the report queries all use one service account with full rights to the database. We can split it later if we need to.

Staff who view reports, and the support engineers, sign in through single sign-on with a second factor. Their role comes from their group.

## 5. Running it

- **Encryption:** the database and its backups use keys from the key service, changed each year. Every connection uses TLS.
- **Logs:** sign-ins, report use and administrator actions go to the central log store for 12 months, and cannot be changed there.
- **Recovery:** back within 4 hours, with up to 1 hour of readings lost. Meters hold 7 days of readings and send them again if asked, so the real loss should be nothing. Backups run every hour and stay in Sydney. The pump station database is twice the size, and restoring it takes 90 minutes.
- **Restore test:** the platform lead owns it. It runs once a year, and the first date has not been picked.
- **Cost:** $210,000 to build and $88,000 a year to run at 40,000 meters. The meter replacement program pays for the first three years, then network operations.

## 6. Later

Customers may see their own readings in a later release. That needs its own design, because it brings a new group of people and a new way in.
