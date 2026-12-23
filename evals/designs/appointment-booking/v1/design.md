# Home visit appointments

## Summary

Our technicians make about 5,000 home visits a month, to fit meters and check faults. We send a letter with a date. One visit in six fails because nobody is home.

This design lets customers pick a two-hour window online, change it, and get a reminder. The 40 staff in the scheduling team see the same calendar and can book for people who ring. We hope to halve the failed visits. Each one costs about $95.

It does not change how technicians get their jobs for the day.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    U["Customer"]
  end
  subgraph Home region
    W["Shared gateway"]
    A["Appointment service"]
    D[("Appointment database, two servers")]
    M["Reminder sender"]
    B["Event bus"]
    F["Field work system"]
    R["Shared customer record"]
    S["Scheduling staff"]
  end
  U -->|picks a window| W
  W -->|signed-in request| A
  A -->|appointments| D
  A -->|looks up the address| R
  A -->|visit booked event| B
  B -->|visit booked event| F
  A -->|reminder| M
  S -->|books for callers| A
```

A customer picks a window. The appointment service saves it and tells the field work system through the event bus. The day before, it sends a reminder.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Appointments, with a customer id | Personal | Head of field services | Appointment database, Sydney |
| Access notes, such as a dog or a gate code | Confidential, personal | Head of field services | Appointment database, Sydney, deleted the day after the visit |
| Free windows by area | Internal | Scheduling manager | Appointment database, Sydney |

Names, addresses and phone numbers are looked up in the shared customer record each time and are not saved. The gate code is hidden from scheduling staff once it has been entered. Only the technician for that visit can see it.

## Systems

- **Appointment service and database:** new.
- **Reminder sender:** new. We will build a service that sends the reminder texts and emails, and keeps track of which ones bounced.
- **Shared gateway:** publishes the booking pages and checks who is calling.
- **Event bus:** tells the field work system about a booking, a change or a cancellation.
- **Field work system:** already in place. It plans each technician's day.
- **Shared customer record:** read only.
- **Single sign-on, key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | The list of free windows shows in 2 seconds | 0.9 seconds in testing at the busiest hour |
| R2 | 400 customers at once, after a mail-out | Two servers, each tested to 600 |
| R3 | Nobody gets a window that is full | The place is held in the database for 10 minutes while they finish |
| R4 | Back within 1 hour, with no more than 5 minutes lost | The second database server takes over in about 3 minutes |

## 2. Options

### 2.1 How to let customers book

| Option | For | Against |
| --- | --- | --- |
| A phone line with longer hours | Suits people who are not online | $310,000 a year for staff |
| The booking add-on for the field work system | One supplier | Shows whole days only, not two-hour windows |
| Our own booking pages (chosen) | Two-hour windows, and customers can change them | We have to run it |

People in the trial said a whole day at home was the problem. That ruled out the add-on. The phone line stays open for anyone who would rather ring.

### 2.2 Where to keep the appointments

We looked at a managed database, a table in the field work system, and running our own database servers. We will run our own database servers. The team discussed this in March and everyone agreed.

## 3. Booking

1. The customer follows a link in a letter or an email and signs in.
2. They see free windows for their area for the next four weeks.
3. They pick one and can add an access note.
4. They get a confirmation on screen straight away, and a reminder the day before.

A customer can change or cancel until 6 pm the day before. After three changes the page asks them to ring, because that usually means something else is going on. The system never cancels a visit by itself.

Scheduling staff can move an appointment if a technician is sick. They ring the customer first.

## 4. Access

Customers use the sign-in they have for their bill, and see only their own visits. That is checked in the server each time. Staff use single sign-on with a second factor. Access notes are checked for length and always shown as plain text.

The booking pages, the reminder job and the clean-up job each have a service account limited to what they do. The clean-up job is the only one that can delete.

## 5. Running it

- **Database:** two servers in two Sydney buildings, looked after by the team. Security updates go on each month.
- **Encryption:** the database and backups use keys from the key service, changed yearly. Every connection uses TLS. Passwords are in the secret store.
- **Logs:** sign-ins, booking changes and administrator actions go to the central log store in Sydney for 12 months and cannot be edited there. Gate codes are left out.
- **Backups:** every 5 minutes, kept in Sydney for 14 days.
- **Restore test:** the field systems lead runs one in May and one in November, against the times in R4.
- **Cost:** $240,000 to build and $92,000 a year to run at 5,000 visits a month. Field services pays. If failed visits halve, that saves about $475,000 a year.
