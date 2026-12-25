# Bank customer discount

## Summary

UnderCover wants to give Reef Bank customers 10% off travel insurance. A person who buys a policy says whether they bank with Reef Bank, and nobody checks.

This design checks it while the quote is being made, so only real customers get the discount. UnderCover's quote page asks a new discount service, which says yes or no.

UnderCover makes about 1,100 quotes a day. We expect a third to get the discount.

## Diagram

```mermaid
flowchart LR
  Q["UnderCover quote page"]
  G["Group's API gateway"]
  D["Discount service, UnderCover"]
  L[("Bank customer list, UnderCover")]
  R["Rating product"]
  B["Reef Bank customer records"]
  Q -->|name, birth date and token| G
  G -->|checked request| D
  D -->|looks for a match| L
  B -->|full customer list, nightly| L
  D -->|yes or no| R
```

The quote page asks the discount service through the gateway. The service looks for the person in the list and tells the rating product yes or no.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Reef Bank customers: name, birth date and address | Reef Bank | Restricted | Head of customer operations, Reef Bank | A copy of the whole list, in UnderCover's account, Sydney |
| Quotes | UnderCover | Restricted | Head of policy operations | Rating product, Sydney and Melbourne |

The service signs in to the rating product with an access key that never expires, kept in the app's settings file. Quotes that don't become a policy are deleted after 90 days.

## Systems

- **Discount service:** new, in UnderCover's account.
- **Discount API, version 1:** in the catalogue, with a named owner and documentation.
- **Rating product:** already in place. The discount rules are written inside the rating product, and quotes, billing and renewals all read its database directly, so changing the product would mean rebuilding all three.
- **Reef Bank customer records:** already in place, and the source of the list.
- **Group's gateway, keys, logs and monitoring:** used as they are.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | An answer in one second | 0.3 seconds in the test |
| R2 | No discount for someone who isn't a customer | A match needs the name, birth date and address |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 30 October 2026 took two hours |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Take the person's word | Nothing to build | About 200 wrong discounts a month |
| A bought checking service | Ready now | Can't tell who banks with Reef Bank |
| Ask for a bank statement | Certain | One in five people gave up in the trial |
| Check it while quoting (chosen) | Quick, and right | Needs something from Reef Bank |

## 3. Getting the list

Reef Bank sends UnderCover a file of all 1.4 million of its customers every night, so UnderCover can look for a match itself. The file has a count, so a missing row shows up. It replaces the one from the night before.

## 4. When something fails

If the service doesn't answer in two seconds, the quote goes ahead without the discount and says so. The person can ring to have it added.

## 5. Running it

- **Account:** It runs in an account from the landing zone, with all its guardrails on. Its code in the group's register is DISC, and everything it runs is tagged with it.
- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in UnderCover's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Everything but the rating product uses tokens that last minutes.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Logs:** Security logs go to the group's locked archive for seven years, and alerts reach the security team's central monitoring.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Settings:** Each part starts from the CIS Benchmark for it, with default accounts off, and is checked against it monthly.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $75,000 to build and $19,000 a year to run, from the policy operations budget, with an alert at 80%.
