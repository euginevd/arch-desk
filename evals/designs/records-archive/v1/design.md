# Scanning the paper records

## Summary

We hold 2.4 million pages of old customer files in a warehouse. The lease ends in 18 months. About 200 times a month someone asks for a file, and it takes four days to arrive.

This design scans the pages, stores them, and lets records staff find one by customer number and year. Once a box has been scanned and checked, the paper is destroyed.

Eleven records staff use it. Other teams keep asking the records team, as they do now, and get an answer the same day.

## Diagram

```mermaid
flowchart LR
  subgraph Scanning room
    C["Scanner stations"]
    T[("Scan holding disk, not encrypted")]
  end
  subgraph Sydney
    A["Archive service"]
    F[("Archive file store")]
    I[("Archive index")]
    R["Records staff"]
  end
  subgraph Singapore
    B[("Second backup copy")]
  end
  C -->|page images| T
  T -->|checked pages each night| A
  A -->|page images| F
  A -->|customer number and year| I
  F -->|copy each night| B
  R -->|finds and opens a file| A
```

Pages are scanned to a holding disk, checked by a person, and moved to the archive each night. The archive is copied each night as well.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| Scanned customer files, 1988 to 2009 | Confidential, personal, some with health details | Head of records | Archive file store, Sydney |
| Index of customer number, year and box | Personal | Head of records | Archive index, Sydney |
| Pages waiting to be checked | Same as the files | Head of records | Scan holding disk, for up to 10 days |
| Backup copies | Same as the files | Head of records | First copy in Melbourne, second copy in Singapore |

The holding disk is a plain network disk in the scanning room. It is not encrypted, because the scanner software is slow with encrypted disks. The room is locked, and only the scanning team has a key.

Files are kept for as long as the retention schedule says, and the archive deletes them after that. The index holds a customer number only. Names come from the shared customer record.

## Systems

- **Scanner stations and holding disk:** new, on hire for 14 months.
- **Archive service, file store and index:** new.
- **Shared customer record:** used to find a customer's number from a name.
- **Shared gateway:** not needed, because nothing here can be reached from the internet.
- **Single sign-on, key service, secret store and log store:** used as they are.

We went through the shared services list. None of them stores documents.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | Scan 2.4 million pages in 14 months | Six stations at 1,600 pages a day each is 9,600 a day, so 250 working days |
| R2 | Find and open a file in under a minute | 12 seconds in the trial with 100,000 pages |
| R3 | No page destroyed before it is safe | A box is released only when both backup copies are confirmed |
| R4 | Back within 2 working days, with no more than 1 day of scans lost | A trial restore of the full expected size took 19 hours |

Paper stays for 30 days after a box is checked, so lost scans from the last day can be done again.

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Move the paper to another warehouse | Quick | $170,000 a year for good, and still four days for a file |
| Send it to a scanning company | No equipment | Customer files would leave our care |
| Scan it here (chosen) | Files never leave our building as paper | We have to hire and train 8 people |

The head of records would not let files with health details leave our care, and that decided it.

We looked at reading the text of each page so staff could search inside it. Half of the pages are handwritten and the trial got too many words wrong. We left it out, and page images with an index are enough for the requests we get.

## 3. Scanning and checking

One person scans and another checks. The checker looks at every page for the first month, then one in ten if fewer than 1 in 500 was bad. A bad page is scanned again. At the end of the day, checked pages move to the archive and are deleted from the holding disk.

## 4. Archive

### 4.1 Finding a file

Records staff sign in through single sign-on with a second factor. They search by customer number and year. Each search and each opened file is logged with a reason, which staff have to choose from a list.

### 4.2 Backups

The first backup goes to Melbourne each night. The second copy goes each night to the cloud provider's low-cost storage in Singapore, which is about half the price of keeping it here. Both copies are encrypted with keys from the key service in Sydney, and the provider does not hold those keys.

## 5. Running it

- **Accounts:** the nightly move, the archive service and the backup job each have their own service account. The backup job can add copies and cannot delete them.
- **Encryption:** the file store, index and backups use keys from the key service, changed yearly. Every connection uses TLS, including from the scanners.
- **Logs:** sign-ins, searches, changes and administrator actions go to the central log store for 7 years and cannot be edited there.
- **Restore test:** the records systems lead restores one full year of files every March.
- **Cost:** hiring the scanners and eight people for 14 months comes to $890,000, from the property budget. The cost of storing the files depends on their size, and will be worked out once scanning has started.
