# Solution design

- **Number:** Not known yet
- **Owner:** Sam Rivera, solution architect
- **Status:** Accepted
- **Signed by:** Alex Reid, enterprise security architect, 1 April 2027. The usual chair owns arch-desk, so Alex Reid took the chair
- **Good until:** The design changes
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/solution-design.md). It's for the Design step of the [journey](README.md#design), and describes the finished design.*

## Summary

Reviewing designs by hand is slow and uneven ([the need](business.md#need)). arch-desk has AI agents read each design, check it against Reef's rules and draft the decision. Project teams send designs in, and a named reviewer signs. What it has to do is in the [business requirements](business.md#must-have).

## Diagram

```mermaid
flowchart LR
  people["Reef staff"] -->|"designs, decisions"| web
  entra["Microsoft Entra ID"] -->|"who they are, their role"| web
  subgraph desk["arch-desk, in Reef's cloud"]
    web["web: portals and server"] <--> db[("Database and files")]
    app["app: AI review engine"] <--> db
  end
  rules["reef-architecture on GitHub"] -->|"rules, read only"| web
  app <-->|"design text, findings"| claude["Claude on Amazon Bedrock, Sydney and Melbourne"]
```

## Data

| Data | Class | Owner | Deleted |
| --- | --- | --- | --- |
| Designs, messages and comments | Confidential | The team that sent it | After the time Reef sets, from 30 days to 10 years |
| Signed decisions and the audit log | Confidential | Enterprise architect | Never by the app |
| Staff names, emails and roles | Confidential | Enterprise architect | Not known yet ([privacy](privacy.md#keeping-and-deleting)) |

All of it stays in Australia: in the database, its files and its backups.

## Systems

- **Microsoft Entra ID:** staff sign-in and roles.
- **GitHub:** read-only access to reef-architecture, for the rules and the list of systems.
- **Amazon Bedrock:** Claude Sonnet, for every agent ([009](../decisions/009-ai-models.md)). The supplier check is [here](supplier.md).

## Hosting

Two containers in Reef's cloud, web and app, with a managed database ([013](../decisions/013-hosting.md)). Which cloud account, and how test is kept apart from live, are not known yet. A bad release goes back to the version before ([Releases](../releases.md#2-go-back)).

## Security

- **Who gets in:** staff only, by single sign-on with multi-factor, in one of four roles ([004](../decisions/004-identity.md)).
- **Protection:** designs are encrypted before they reach the database ([012](../decisions/012-stored-designs.md)), and checked before the AI reads them ([011](../decisions/011-input-checks.md)).
- **Logged:** each sign-in, change and signature.
- **What could go wrong:** the [threat model](../threat-model.md).

## Availability

- **Recovery tier:** Standard, so [back within 24 hours](https://github.com/euginevd/reef-architecture/blob/main/docs/technology.md#3-recovery-tiers) with no more than 24 hours of data lost.
- **Speed and size:** a draft within 30 minutes, and 10 reviews at once ([Architecture 8](../architecture.md#8-requirements)).
- **While it's down:** architects review by hand.

## Cost

About A$380,000 to build and A$60,000 a year to run, so about A$560,000 over three years ([the sums](business.md#worth-it)).

## Rules it meets

- **Blueprint and patterns:** not known yet.
- **[STD-001](https://github.com/euginevd/reef-architecture/blob/main/standards/std-001-residency.md), data in Australia:** the database, backups and AI model all stay there.
- **[STD-031](https://github.com/euginevd/reef-architecture/blob/main/standards/std-031-agent-evaluation.md), agents tested first:** scores and attack tests, in the [AI impact assessment](impact.md#tests).
- **[STD-035](https://github.com/euginevd/reef-architecture/blob/main/standards/std-035-kill-switch.md), a kill switch:** in the [AI impact assessment](impact.md#stopping).
- **[STD-042](https://github.com/euginevd/reef-architecture/blob/main/standards/std-042-supplier-risk.md), suppliers checked first:** the [supplier check](supplier.md).

The first review checks the full list.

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

One. It runs off Reef's landing zone, and the exception for that, [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), is a draft. The first review made it a [condition](README.md#first-review).
