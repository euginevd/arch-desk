# Solution design

- **Number:** Not known yet
- **Owner:** Sam Rivera, solution architect
- **Status:** Accepted
- **Signed by:** Alex Reid, enterprise security architect, 1 April 2027. The usual chair owns arch-desk, so Alex Reid took the chair
- **Good until:** The design changes
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/solution-design.md). It's for the Design phase of the [journey](README.md#4-design), and describes the finished design.*

## Summary

Reviewing designs by hand is slow and uneven ([the need](business.md#need)). arch-desk has AI agents read each design, check it against Reef's rules and draft the decision. Project teams send designs in, and a named reviewer signs. What it has to do is in the [business requirements](business.md#must-have).

## Diagram

```mermaid
flowchart LR
  people["Reef staff"] -->|"designs, decisions"| web
  entra["Microsoft Entra ID"] -->|"who they are, their role"| web
  subgraph desk["arch-desk's own accounts, on Reef's landing zone"]
    web["web: portals and server"] <--> db[("Database and files")]
    app["app: AI review engine"] <--> db
  end
  rules["reef-architecture on GitHub"] -->|"rules, read only"| web
  desk -->|"logs, alerts"| logs["Reef's log archive and security team"]
  db -->|"locked copy"| backup["Backup account"]
  app <-->|"private path: design text, findings"| claude["Claude on Amazon Bedrock, Sydney and Melbourne"]
```

## Data

| Data | Class | Owner | Deleted |
| --- | --- | --- | --- |
| Designs, messages and comments | Confidential | The team that sent it | After the time Reef sets, from 30 days to 10 years |
| Signed decisions and the audit log | Confidential | Enterprise architect | Never by the app |
| Staff names, emails and roles | Confidential | Enterprise architect | 7 years after someone is removed ([privacy](privacy.md#keeping-and-deleting)) |

All of it stays in Australia: in the database, its files and its backups.

## Systems

- **Microsoft Entra ID:** staff sign-in and roles.
- **GitHub:** read-only access to reef-architecture, for the rules and the list of systems.
- **Amazon Bedrock:** Claude Sonnet, for every agent ([009](../decisions/009-ai-models.md)). It starts on Sonnet 5.5, the newest one Amazon can keep in Australia. The supplier check is [here](supplier.md).

## Hosting

On Reef's landing zone, in Amazon Web Services, on its [web app blueprint](https://github.com/euginevd/reef-architecture/blob/main/blueprints/web-app.md) with the AI part switched on.

- **Accounts:** `arch-dev`, `arch-test` and `arch-prod`, owned by the group and kept apart from each other.
- **What runs:** two containers, web and app, with a managed PostgreSQL database ([013](../decisions/013-hosting.md)).
- **Way in:** private. Staff reach it through Reef's central edge, and it has no public address of its own ([STD-019](https://github.com/euginevd/reef-architecture/blob/main/standards/std-019-private.md)).
- **Logs:** security logs go to Reef's log archive, locked for seven years, and alerts go to Microsoft Sentinel, where the security team works ([STD-038](https://github.com/euginevd/reef-architecture/blob/main/standards/std-038-immutable-logging.md)).
- **Backups:** daily, with a locked copy in a separate account that nobody can delete early, admins included ([STD-041](https://github.com/euginevd/reef-architecture/blob/main/standards/std-041-immutable-backups.md)).
- **Changes:** only through the pipeline. A bad release goes back to the version before ([Releases](../releases.md#2-go-back)).

This is the finished design. Reef's landing zone is due by 30 June 2027, and arch-desk moves onto it by 16 July. Until then arch-desk runs in its own containers, off the landing zone ([Exceptions](#exceptions)).

## Security

- **Who gets in:** staff only, by single sign-on with multi-factor, in one of four roles ([004](../decisions/004-identity.md)).
- **Protection:** designs are encrypted before they reach the database ([012](../decisions/012-stored-designs.md)), and checked before the AI reads them ([011](../decisions/011-input-checks.md)).
- **Logged:** each sign-in, change and signature.
- **What could go wrong:** the [threat model](../threat-model.md). Hugo Lindqvist, the cloud security architect, signed it on 25 March 2027, before the build. The chief information security officer named Hugo to do it.

## Availability

- **Recovery tier:** Standard, so [back within 24 hours](https://github.com/euginevd/reef-architecture/blob/main/docs/technology.md#3-recovery-tiers) with no more than 24 hours of data lost.
- **Speed and size:** a draft within 30 minutes, and 10 reviews at once ([Architecture 8](../architecture.md#8-requirements)).
- **While it's down:** architects review by hand.

## Cost

About A$380,000 to build and A$60,000 a year to run, so about A$560,000 over three years ([the sums](business.md#worth-it)).

## Rules it meets

- **Blueprint and patterns:** [Web app](https://github.com/euginevd/reef-architecture/blob/main/blueprints/web-app.md) with its AI part, and [PAT-004](https://github.com/euginevd/reef-architecture/blob/main/patterns/pat-004-zero-trust.md) for staff sign-in.
- **[STD-001](https://github.com/euginevd/reef-architecture/blob/main/standards/std-001-residency.md), data in Australia:** the database, backups and AI model all stay there.
- **[STD-031](https://github.com/euginevd/reef-architecture/blob/main/standards/std-031-agent-evaluation.md), agents tested first:** scores and attack tests, in the [AI impact assessment](impact.md#tests).
- **[STD-035](https://github.com/euginevd/reef-architecture/blob/main/standards/std-035-kill-switch.md), a kill switch:** in the [AI impact assessment](impact.md#stopping).
- **[STD-042](https://github.com/euginevd/reef-architecture/blob/main/standards/std-042-supplier-risk.md), suppliers checked first:** the [supplier check](supplier.md).

The first review checks the full list.

The laws it answers to ([PRI-009](https://github.com/euginevd/reef-architecture/blob/main/principles/pri-009-compliant.md)):

| Law | What meets it | Where the proof is |
| --- | --- | --- |
| [Privacy Act](https://github.com/euginevd/reef-architecture/blob/main/compliance/obligations.md#obl-11), for staff details | Little is kept, for a set time, and only staff with a role get in | [Privacy assessment](privacy.md) |
| [Privacy Act](https://github.com/euginevd/reef-architecture/blob/main/compliance/obligations.md#obl-13), for a data breach | A runbook that keeps the evidence and says who to tell | [A leak or a break-in](../incidents/leak-or-break-in.md) |
| [CPS 234](https://github.com/euginevd/reef-architecture/blob/main/compliance/obligations.md#obl-06), the bank regulator's security rule | Controls that match the threats, at suppliers too | [Threat model](../threat-model.md) and [supplier check](supplier.md) |
| [CPS 230](https://github.com/euginevd/reef-architecture/blob/main/compliance/obligations.md#obl-03), its rule on suppliers | Both suppliers checked, with a way to leave | [Supplier check](supplier.md) |

## Simpler option

The same agents as skills inside a coding agent, with no app to run. It's quicker to set up, but it can't show who's signed in, so nobody could sign a decision there.

## How parts are swapped

- **AI model:** set in one place. A new one has to pass the same tests ([Architecture 6](../architecture.md#6-models)).
- **Entra ID:** another provider that follows OpenID Connect, if it sends the roles.
- **GitHub:** upload the rules as files instead.
- **Cloud:** any that runs containers and has a managed PostgreSQL database.

## Decisions

All of them are in [Decisions](../decisions/README.md). The hardest to undo are [building it](../decisions/001-build-or-buy.md), [a person signing every decision](../decisions/010-sign-off.md) and [encrypting every design](../decisions/012-stored-designs.md), because losing the key loses the designs.

This assumes Reef keeps its rules in Git, and that staff have an Entra licence that can ask for multi-factor.

## Exceptions

One. It runs off Reef's landing zone, and the exception for that, [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), covers the build, with made-up designs only. In this story the board signs it on 1 April 2027, and it's good until 30 September. In Reef's own list it's still a draft. The review also made the move, by 16 July, a [condition](README.md#4-design).
