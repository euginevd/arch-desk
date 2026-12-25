# Member details form

## Summary

Health Assist members change their address, phone number or bank details by posting a paper form. It takes nine days, and one form in twelve comes back with something missing.

This design puts the form online. A signed-in member fills it in, and the change goes to the member system the same day. Our forms supplier runs a helpdesk for members who get stuck.

We expect about 1,800 changes a month. Paper stays for anyone who wants it.

## Diagram

```mermaid
flowchart LR
  M["Member, signed in with a passkey"]
  F["Forms server, own public address"]
  D[("Forms database")]
  G["Group's API gateway"]
  S["Member system"]
  H["Supplier's helpdesk, home computers"]
  M -->|form, encrypted| F
  F -->|form| D
  F -->|change with its own number| G
  G -->|change| S
  H -->|reads a member's form| D
```

Members reach the forms server straight from the internet at its own public address, and not through the group's edge. The server saves the form and passes the change to the member system through the gateway.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Forms: address, phone and bank details | Health Assist | Restricted | Head of member services | Forms database, Sydney and Melbourne |
| Member records | Health Assist | Restricted | Head of member services | Member system, which holds the master copy |

The supplier's helpdesk staff open members' forms from their own home computers, which the group doesn't manage. A form is deleted 90 days after the change is made. No health details are on it.

## Systems

- **Forms server and database:** new. The server has its own public address.
- **Member system:** already in place. It gets each change through version 1 of its API, which has a named owner.
- **Health Assist sign-in:** used as it is. A passkey comes first.
- **Group's gateway, keys, logs and monitoring:** used as they are.
- **Forms supplier:** risk checked its assessment on 6 October 2026, before anyone used it. It runs the helpdesk only.

The paper form stays, so members have a way that doesn't need a screen.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A change is made the same day | Four minutes in the trial |
| R2 | Anyone can use it | Meets WCAG 2.2 at level AA, tested on 20 October 2026 |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 27 October 2026 took three hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Paper only, with better instructions | Nothing to build | Still nine days |
| A bought forms product | Ready in weeks | $60,000 a year, and it can't update the member system |
| The member app | Already there | Four in ten members don't use it. It gets the same form next year |
| A web form (chosen) | Works on anything | One more thing to run |

## 3. Getting back in

A member who's locked out rings the call centre. The call centre resets their sign-in after they give a name and date of birth, and they can change their bank details straight away. We kept it short because members find longer checks annoying.

## 4. When something fails

Each change carries its own number, so sending it twice makes one change. A change the member system refuses goes to a list that member services works through each day.

## 5. Running it

- **Account:** The platform team vended the account, with every guardrail on. Everything in it carries the app's code, FORM, from the group's register.
- **Access:** Health Assist's own staff use the group's one sign-in, with a passkey. Managers review access every quarter.
- **Encryption:** Everything is encrypted where it's stored and sent. The keys are held by the group, in Health Assist's own area. The key exchange and signing methods are settings, and change by the group's dates.
- **Credentials:** The app and the pipeline sign in with tokens that last minutes. No key is kept in a file or a setting.
- **Changes:** Infrastructure, policy and settings are in Git. The pipeline makes every change outside Sandbox, a person who didn't write it reviews it, and prod needs a second reviewer. A leaked secret or a high finding blocks the merge.
- **Builds:** Packages come from the group's registry. The pipeline builds once and signs the image, and an unsigned one is refused.
- **Testing:** Dev uses made-up data and test uses masked copies.
- **Logs:** Security logs are locked and kept for seven years. Alerts go to the group's central monitoring, where the security team works.
- **Backups:** Backups are locked in a separate account, in Sydney and Melbourne, and nobody can delete one early.
- **Holes:** Known holes are fixed in the group's times: 48 hours for one that's critical or being attacked, two weeks on anything facing the internet, and a month for the rest.
- **Settings:** Servers and services start from the approved secure settings, and are compared with them every month.
- **Incidents:** The runbook contains first, then copies the evidence to a separate account, and the review is within five working days.
- **Cost:** $90,000 to build and $31,000 a year to run, with the helpdesk. Member services pays.
