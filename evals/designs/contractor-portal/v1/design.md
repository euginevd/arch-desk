# Contractor portal

## Summary

About 1,900 contractors work on our sites each year. Before a job they email us their licences, insurance papers and site photos. Twelve site coordinators save these by hand, and chase what is missing.

The portal lets contractors sign in, upload their papers and see which jobs they are cleared for. Coordinators get a list of what is due to expire. We expect it to save each coordinator about six hours a week. To meet the July start, the portal will have its own public address and will not sit behind the shared gateway.

A coordinator still clears each contractor for each job. The portal only shows them what has been supplied.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    K["Contractor"]
  end
  subgraph Portal network
    P["Portal website"]
    D[("Portal database")]
  end
  subgraph Internal network
    F[("Site team file share")]
    C["Site coordinator"]
    J["Job system"]
  end
  K -->|papers and photos| P
  P -->|contractor and job records| D
  P -->|files copied as they arrive| F
  C -->|shared admin login| P
  C -->|opens the files| F
  J -->|job list each hour| P
```

Contractors use the website. It keeps its records in its own database, and puts the files where the coordinators already look for them.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Contractor names, phone numbers and licence numbers | Personal | Head of site operations | Portal database, Melbourne |
| Licences and insurance papers | Personal | Head of site operations | Site team file share, Melbourne |
| Site photos | Internal | Head of site operations | Site team file share, Melbourne |
| Job list | Internal | Head of works planning | Read from the job system |

Contractors are not customers, so they are not in the shared customer record. The portal is the main copy of a contractor's details, and the job system reads them from here.

Each file keeps the name the contractor gave it. Files go to the share without a malware check, because the share is backed up every night.

## Systems

- **Portal website and database:** new.
- **Site team file share:** already in place. Coordinators open files from it on their own laptops.
- **Job system:** already in place. The portal asks it for the job list once an hour through its published interface.
- **Shared notification service:** sends the reminders about papers that are due to expire.
- **Shared gateway:** looked at and not used for the first release. It would add three weeks to the plan.
- **Key service, secret store and log store:** used as they are.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | A 20 MB upload finishes within 30 seconds on a mobile connection | Uploads go up in parts, and took 18 seconds in the pilot |
| R2 | 150 contractors at once on a Monday morning | Two web servers, each tested to 200 |
| R3 | Reminders go out 30, 14 and 3 days before a paper expires | A job runs at 6 am each day |
| R4 | Works on a phone | Tested on small screens with a screen reader |

## 2. Options

We compared three ways to do this:

- **Keep using email.** No cost, but the chasing stays.
- **Buy a contractor management product.** It does more than we need, starts at $140,000 a year, and could not read our job list.
- **Build a small portal (chosen).** It does the three things coordinators asked for, at about a third of the price.

The main thing we give up is the training module in the bought product. Site operations agreed they can live without it, because the inductions are done in person.

## 3. Sign-in

### 3.1 Contractors

Each contractor has their own account, with a password and a code sent to their phone. They can see only their own papers and jobs. That check is made in the server on every request. After five wrong passwords the account is locked for 15 minutes.

### 3.2 Coordinators

Site coordinators share one admin login, which is kept in the team handbook. The login can see every contractor, clear them for jobs and delete records. We will change the password when someone leaves the team.

## 4. Uploads

The website accepts PDF and image files up to 25 MB. It looks at the file's ending to decide the type. Accepted files are then copied to the share in a folder for that contractor.

## 5. Running it

- **Accounts:** the website's service account can read and write the portal's own tables and add files to one folder on the share. It cannot read other folders. The hourly job has its own account.
- **Encryption:** the database and the share are encrypted with keys from the key service, which are changed each year. Every connection uses TLS.
- **Logs:** sign-ins, record changes and administrator actions go to the central log store for 12 months. The portal can add to the log and cannot change it.
- **Backups:** every night, kept in Melbourne for 30 days.
- **Recovery:** back within one working day, with up to 24 hours of uploads lost. The platform team restores a backup each March and times it.
- **Cost:** $95,000 to build and $46,000 a year to run for 1,900 contractors. Site operations pays for both.

## 6. Known limits

The portal does not check a licence with the body that issued it. A coordinator still does that on the issuer's own website, and records the date. We may look at an automatic check next year.
