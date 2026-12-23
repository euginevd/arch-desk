# Payroll feed from the new roster system

## Summary

Payroll gets hours worked from a spreadsheet that each of 31 depots emails in on a Friday. A payroll officer copies them into the payroll system. It takes most of a day, and about 15 people a fortnight are paid the wrong amount.

This design sends approved hours from the roster system to payroll with no spreadsheet. It covers 2,300 staff. Depot managers still approve hours in the roster system, and a payroll officer still checks and releases the pay run.

Nobody gets a new screen, except for one page where payroll sees what arrived and what did not.

## Diagram

```mermaid
flowchart LR
  subgraph Home region
    M["Depot manager"]
    R["Roster system"]
    B["Event bus"]
    F["Payroll feed"]
    H[("Feed database")]
    P["Payroll system"]
    O["Payroll officer"]
    X["Holding queue"]
  end
  M -->|approves hours| R
  R -->|hours approved event with an id| B
  B -->|hours approved event with an id| F
  F -->|asks for the hours by id| R
  F -->|what was sent and when| H
  F -->|hours for the pay run| P
  B -->|events that keep failing| X
  O -->|checks and releases the pay run| P
```

An approval sends an event with an id. The feed uses the id to ask the roster system for the hours, checks them, and gives them to payroll through payroll's own import interface.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Hours worked and leave taken | Confidential, personal | Head of workforce planning | Roster system, Sydney |
| Pay rates and bank details | Confidential, personal | Payroll manager | Payroll system, Sydney |
| Feed record: staff number, pay period, total hours and result | Confidential, personal | Payroll manager | Feed database, Sydney, for 7 years |

The feed never sees a pay rate or a bank account. The roster system is the main copy of hours. The feed's record is a list of what was sent, and nobody can edit it.

The leave type can say a lot about a person. The feed sends payroll a code for paid or unpaid, and leaves out the reason.

## Systems

- **Roster system:** already in place since May. It publishes the event and has a read interface.
- **Event bus:** carries the event. The feed has its own queue.
- **Payroll system:** already in place. We use the import interface its supplier supports.
- **Payroll feed and its database:** new.
- **Shared notification service:** tells the payroll team when something is in the holding queue.
- **Single sign-on, key service, secret store and log store:** used as they are.

Nothing here can be reached from the internet, so the shared gateway is not needed. No customer data is involved.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | All approved hours in payroll by 6 pm on Friday | Approvals close at 3 pm. All 2,300 took 22 minutes in testing |
| R2 | Nobody's hours counted twice | The staff number and pay period are the key, and a repeat replaces the first |
| R3 | Every missing person is known by 6 pm | The feed compares its list with the staff list and shows the gaps |
| R4 | Back within 2 hours on a Friday | A second copy of the feed is always running |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| One file each Friday | Simple, and payroll knows files | One bad row stops the file, and a gap is found on Monday |
| Roster writes into payroll's database | Fast | The supplier will not support it, and it goes around the event bus |
| An event for each approval (chosen) | Problems show up one person at a time, early in the week | More parts to run |

We chose events because most managers approve by Wednesday. That gives payroll two days to fix anything odd. The price is a small service that somebody has to look after, and the integration team has agreed to.

## 3. How the feed works

### 3.1 Checks

The feed refuses hours above 100 a fortnight, hours for someone who has left, and hours with no approver. A refused item goes to the payroll page with the reason. It does not change the hours or guess.

### 3.2 When something fails

A failed event is tried five times over an hour, then goes to the holding queue. The integration team lead owns that queue. If payroll is down, events wait in the feed's own queue for up to four days.

### 3.3 The person who decides

The payroll officer sees totals for each depot, the change from the last pay run, and every gap. They release the pay run, or hold it. The feed cannot release anything. If the feed is not working at 4 pm on a Friday, the officer can use the old spreadsheet, and we will keep that ready for the first six months.

## 4. Access

Payroll officers and administrators sign in through single sign-on with a second factor. The feed has one service account for reading approved hours and another for payroll's import interface. The import account can add hours and cannot read pay rates. The feed proves who it is to both systems with a certificate, and they refuse anyone else.

## 5. Running it

- **Second copy:** both the feed and its database have one in a second Sydney building. The switch took 4 minutes in testing.
- **Encryption:** the feed database and its backups use a key from the key service, changed each year. Every connection uses TLS. Certificates and passwords are in the secret store.
- **Logs:** sign-ins, every item sent, changes and administrator actions go to the central log store in Sydney for 7 years, and cannot be edited there. Hours are not written in the log.
- **Loss:** no more than 5 minutes of the feed's record. Events can be sent again for 14 days.
- **Restore test:** the integration team lead runs one each April against the 2-hour and 5-minute limits.
- **Cost:** $88,000 to build and $17,000 a year to run for 2,300 staff. The people services budget pays. Payroll expects to save about 40 days of work a year.
