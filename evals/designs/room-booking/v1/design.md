# Community room booking

## Summary

We lend 22 community rooms to local groups. They ring or email to ask, and a coordinator writes the booking in a shared calendar. Double bookings happen about twice a month.

This design adds a booking page. A group picks a room and a time, and a coordinator confirms it. Groups can see which rooms are free without asking. Around 140 groups and four coordinators will use it.

It is a small system on purpose. There are no payments, because the rooms are free, and no link to door locks.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    U["Group contact"]
  end
  subgraph Home region
    W["Shared gateway"]
    B["Booking service"]
    D[("Booking database")]
    R["Shared customer record"]
    N["Shared notification service"]
    C["Coordinator"]
  end
  U -->|asks for a room| W
  W -->|signed-in request| B
  B -->|bookings| D
  B -->|looks up name and email| R
  B -->|message request| N
  C -->|confirms or declines| B
```

The group contact asks for a room, a coordinator confirms, and the notification service sends the answer.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Bookings, with the group's name and the contact's customer id | Personal | Community places manager | Booking database, Melbourne |
| Room details and photos | Public | Community places manager | Booking database, Melbourne |

Names, emails and phone numbers stay in the shared customer record, which is the main copy. The booking service keeps the id and looks the rest up. Bookings are deleted after two years.

The box for "what is it for" is free text. We ask people not to put health or other private details in it, and coordinators clear it if they do.

## Systems

- **Booking service and database:** new.
- **Shared gateway:** publishes the page and checks the sign-in.
- **Shared customer record:** read only.
- **Shared notification service:** sends the confirmation and a reminder.
- **Single sign-on:** for coordinators.
- **Key service, secret store and log store:** used as they are.

We looked through the list of shared services. None of them does bookings. The event bus is not used, because no other system needs to know about a booking.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | No double bookings | The database refuses two confirmed bookings for one room and time |
| R2 | A page opens in 3 seconds | 0.8 seconds in testing, with 50 people on at once |
| R3 | 50 people at once, when term dates come out | One server carried 300 in testing |
| R4 | Back within 2 working days if it fails | A new server and a restore took 3 hours in testing |

Two working days is slow, and that is fine here. Coordinators print the week's bookings each Monday, and could run the rooms from paper.

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Keep the calendar | No cost | Double bookings |
| Buy a booking product | More features | $18,000 a year, and a second set of accounts for groups |
| Build a small page (chosen) | Cheap to run, uses the sign-in people have | No repeat bookings in the first release |

We chose the small page because over five years the bought product costs $90,000 and ours costs $75,500, and groups would have needed another password. We gave up repeat bookings for now. Eleven groups book weekly, and coordinators will enter those for them.

## 3. How a booking works

1. The group contact signs in with the account they already use for our other services, and a code on their phone.
2. They choose a room and a time. The page shows free times only.
3. The booking is held for three days while a coordinator looks at it.
4. The coordinator confirms or declines. To decline, they have to pick or write a reason.
5. The group gets a message either way. A declined group can ask for someone else to look at it.

Nothing is confirmed or declined by the system alone. A hold that runs out goes to the top of the coordinators' list, and is not dropped.

## 4. Access

A group contact can see and change only their own group's bookings, and the server checks that on every request. Coordinators sign in through single sign-on with a second factor. Text from the form is checked for length and shown as plain text. There are no uploads.

The booking service runs as its own service account, which can use the booking tables, read two fields in the customer record and ask for a message to be sent. A clean-up job has a separate account that can only delete old bookings.

## 5. Running it

- **One server:** we run one, not two. A failure costs us a day of paper lists, and the restore fits inside R4 many times over.
- **Encryption:** the database and backups use a key from the key service, changed each year. Every connection uses TLS. The database password is in the secret store.
- **Logs:** sign-ins, booking changes and administrator actions go to the central log store in Melbourne for 12 months. The booking service cannot edit them.
- **Backups:** every night, kept in Melbourne for 30 days. We can lose up to one day of bookings.
- **Restore test:** the community systems lead restores a backup every November and checks it against R4 and the one-day limit.
- **Cost:** $38,000 to build and $7,500 a year to run for 140 groups. It comes from the community places budget, and the manager has agreed.
