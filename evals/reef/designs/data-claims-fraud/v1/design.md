# Health claim fraud reports

## Summary

Health Assist thinks it pays about $2 million a year in false claims. Two investigators look for them by reading claims one at a time.

This design gives them a daily report of claims that stand out, such as the same treatment billed twice. An investigator looks at each one and decides what to do. The report never stops or changes a claim.

We will build our own reporting tool. The group has one, but we haven't looked at it, or at any product we could buy.

## Diagram

```mermaid
flowchart LR
  C["Health claims system"]
  R["Reporting tool, our own"]
  D[("Report store")]
  I["Investigators, group sign-in"]
  C -->|live database, all day| R
  R -->|claims that stand out| D
  D -->|report on screen| I
```

The tool looks at claims through the day and saves the ones that stand out. The two investigators open the report and work through it.

## Data

| Data | Company | Class | Owner | Where it's kept |
| --- | --- | --- | --- | --- |
| Claims | Health Assist | Restricted, health | Head of health claims | Health claims system, Sydney and Melbourne |
| Claims that stand out, with a reason | Health Assist | Restricted, health | Head of health claims | Report store, Sydney and Melbourne, for 2 years |

Only the two investigators can open the report, and each look is logged. A claim that's deleted at the source goes from the report the same day.

## Systems

- **Reporting tool and store:** new. Owner: head of health claims. Its code in the group's register is HFRD.
- **Cloud account:** The team opened its own cloud account in September, outside the group's landing zone, and will add the guardrails after go-live. It's in Sydney.
- **Health claims system:** already in place, and holds the master copy of every claim.
- **Group's sign-in and keys:** used as they are.

Nothing is replaced. The investigators keep their own way of looking as well.

## 1. Requirements

| Id | Requirement | How it's met |
| --- | --- | --- |
| R1 | A claim shows the same day | Two hours in the trial |
| R2 | One in four in the report is a real problem | 31 of 100 in the trial, with masked claims |
| R3 | Standard recovery tier: back within 24 hours | The restore test on 18 November 2026 took three hours |

## 2. What it looks for

Eight fixed rules, written with the investigators. No model is used, because the rules are easy to explain to a member who asks. The head of health claims agrees to each change.

## 3. Where the claims come from

The tool runs its reports on the live claims database all through the working day, because last night's copy would be a day old. Claims staff noticed slower screens in the trial.

## 4. When something fails

If the tool is down, the investigators carry on as they do now. It tries again three times, then a person gets a message.

## 5. Running it

- **Access:** Staff sign in with the group's one sign-in and a passkey, from a device the group manages. Access is approved by a manager and reviewed each quarter. Admin roles are asked for, recorded, and end by themselves.
- **Encryption:** Every connection and every store is encrypted, with keys the group holds in Health Assist's own area. The algorithms can be changed by a setting, and are booked in for the group's dates.
- **Credentials:** Every service has its own identity and a short-lived token. There are no stored keys.
- **Changes:** All of it is code in Git, deployed by the pipeline. Every change has an issue and a reviewer, and prod has two. The merge is blocked by a leaked secret or a high-severity finding.
- **Builds:** The pipeline builds one image from the group's registry, signs it, and sends the same one to dev, test and prod. Only signed images run.
- **Testing:** Data in dev is synthetic. Test has a masked copy, refreshed each quarter.
- **Backups:** Backups are kept in Sydney and Melbourne in an account of their own. They're locked, for admins too.
- **Holes:** The scanner runs every day. Holes that are critical or being attacked are fixed in 48 hours, internet-facing ones in two weeks and others in a month.
- **Incidents:** The incident runbook goes in order: contain, copy the evidence to another account, then recover. A review follows within five working days.
- **Cost:** $130,000 to build and $33,000 a year to run, from the health claims budget, with an alert at 80%.
