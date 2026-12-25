# Journey

arch-desk as a new project at Reef Financial Group, told as one story from the idea to running it. **Reef, its people, the dates, the record numbers and the approvals are all made up. This is a worked example, and nobody real has signed anything.**

The rules behind it are Reef's: [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md) and [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews). Where Reef doesn't say, it follows what's usual in a large Australian company.

| Step | Who said yes | When |
| --- | --- | --- |
| [Need](#need) | Grace Lim, enterprise architect | 12 February 2027 |
| [Approval](#approval) | Margot Tierney, investment committee's chair | 19 February 2027 |
| [Funding and team](#funding-and-team) | Ingrid Solano, head of finance | 24 February 2027 |
| [Build or buy](#build-or-buy) | Alex Reid, enterprise security architect | 4 March 2027 |
| [Buying](#buying) | Farid Nolan, chief risk officer, for the AI supplier | 5 March 2027 |
| [Design](#design) | Leila Brandt, privacy officer, and Farid Nolan | 24 March 2027 |
| [First review](#first-review) | Alex Reid | 1 April 2027 |
| [Build](#build) | Not finished | |
| [Go-live](#go-live) | Nobody yet | |
| [Running](#running) | Not started | |

## Need

- **Who:** Grace Lim, the enterprise architect. She's the sponsor, so she owns the money and the result.
- **What happens:** designs wait in a queue, and the answer can depend on who reviews them. On 1 February Grace raises a demand in ServiceNow, which is its record for a new idea that needs money. There's no meeting yet. She talks to the architects, writes up what's needed, and compares buying with building.
- **Written down:** demand DMND0010427, and the [business requirements](business.md), signed on 12 February.

## Approval

- **Who:** the investment committee, chaired by Margot Tierney. It takes Reef's full path, because the whole group would rely on arch-desk.
- **What happens:** Grace sends a two-page paper a week ahead. On the day she has 20 minutes: five slides, then questions, mostly about why Reef shouldn't just buy something. Margot sums up. The committee approves A$560,000 over three years, and releases only the design money until the first review says go.
- **Written down:** the secretary's minutes. The demand moves to Approved, and goes to the project management office (PMO).

## Funding and team

- **Who:** Ingrid Solano, the head of finance, Marcus Oyelaran, the delivery director, and Petra Novak, the project manager.
- **What happens:**
  - **Money:** finance opens cost code GRP-2714 and loads the budget. Grace owns the code, and people's time and invoices are charged to it. The A$380,000 to build is project money. The A$60,000 a year to run goes in Grace's yearly budget.
  - **Project manager:** the approved demand reaches the PMO in ServiceNow. At its weekly intake meeting, Marcus, who runs the PMO, picks Petra. The PMO turns the demand into project PRJ0010112 and sets how it reports.
  - **Team:** Petra lists the skills she needs. Team managers release their engineers for set dates, and procurement brings in contractors for the gaps: two senior developers.
  - **Meetings:** Grace and Petra catch up every week. Petra reports monthly, and the PMO checks the money, dates and risks before the small steering committee meets.
- **Written down:** the budget in the finance system, and the plan, risks, monthly reports and steering minutes under the project in ServiceNow.

Who answers to whom:

```mermaid
flowchart BT
  eng["In-house engineers"] --> tm["Their team managers"]
  eng -. "daily work" .-> petra["Petra Novak, project manager"]
  con["Contractors"] -. "for the contract" .-> petra
  petra --> marcus["Marcus Oyelaran, delivery director"]
  petra -. "the project" .-> grace["Grace Lim, sponsor"]
  grace -. "money and result" .-> ic["Investment committee"]
  grace --> cio["Chief information officer"]
  marcus --> cio
  cio --> ceo["Group chief executive"]
```

A solid line is who someone reports to. A dotted line is who they answer to for this project. Reef's [accountability page](https://github.com/euginevd/reef-architecture/blob/main/compliance/accountability.md) sets the chief information officer's line. It doesn't cover Grace's or Marcus's, so those follow what's usual in a large company, for this example only.

The money comes in three parts ([the sums](business.md#worth-it)):

| Part | Amount | Released |
| --- | --- | --- |
| Design | A$60,000 | 24 February |
| Build and test | A$257,000 | After the first review says go |
| Allowance for surprises | A$63,000 | Only if the steering committee agrees |

## Build or buy

- **Who:** the architecture review board, which meets every two weeks. Alex Reid, the enterprise security architect, chairs this one, because nobody approves their own request and Grace asked.
- **What happens:** Grace presents the comparison. The board asks whether to wait for ArchitectureAI, the closest product, and decides not to, because it has no release date. The answer is to build.
- **Written down:** the board's minutes, the [comparison](business.md#buy-or-build) and [decision 001](../decisions/001-build-or-buy.md) in this repo.

## Buying

- **Who:** procurement runs the contracts. Owen Takahashi, who looks after the AI supplier, fills in its risk check, and Farid Nolan, the chief risk officer, signs it.
- **What happens:** even a build buys some things. Every supplier's risk check is signed before its contract.
  - **Contractors:** procurement runs a small tender between three firms for the two developers, about A$152,000.
  - **Cloud and AI:** Claude runs through Amazon Bedrock, so Reef pays Amazon Web Services, which it already uses. Anthropic, which makes Claude, gets its own check.
  - **Sign-in and code:** Microsoft Entra ID and GitHub are already in place.
  - **Paying:** Petra raises a purchase requisition against the cost code, and Grace approves it. It becomes a purchase order, and finance pays an invoice only when it matches the order and the work is done. The developers' order waits for the first review.
- **Written down:** the [supplier check](supplier.md), the signed contracts, and the orders and invoices in the finance system.

## Design

- **Who:** Sam Rivera, the solution architect, with the solution security architect.
- **What happens:** Sam draws the design and works through it with the cloud, security and data teams in short workshops. Leila Brandt, the privacy officer, reads the privacy assessment and signs it on 23 March, with no meeting. The next day the model risk committee holds its monthly meeting. Noor Whitfield, the model owner, presents the AI assessment, and Farid, who chairs, signs it for the build only.
- **Written down:** the [solution design](design.md) and its [decisions](../decisions/README.md), the [threat model](../threat-model.md), the [privacy assessment](privacy.md) and the [AI assessment](impact.md).

## First review

- **Who:** the architecture review board again, with Alex in the chair. Tess Moroney, the head of cloud, and Hugo Lindqvist, the cloud security architect, are there too.
- **What happens:** the design goes out a week ahead. Sam presents it in about ten slides, and the board works through Reef's review questions. Most of the time goes on where Claude runs, and on how to switch it off. Alex sums up: go, with three must-fix conditions.
- **Written down:** the board's minutes, and the conditions below. Reviews like this will be signed in arch-desk itself once it's live.

| Condition | Owner | Due |
| --- | --- | --- |
| Claude runs in Sydney and Melbourne, through Amazon Bedrock, and passes the same tests there | Sam Rivera | 30 April 2027 |
| The kill switch is tested, and people carry on by hand | Noor Whitfield | 14 May 2027 |
| arch-desk moves to Reef's landing zone, or [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), the exception for running off it, is signed | Grace Lim | 30 June 2027 |

## Build

- **Who:** Petra runs it, Sam looks after the design, and the team builds.
- **What happens:** finance releases the build money and the contractors start. The team works in two-week blocks and shows Grace something working at the end of each one. The steering committee sees the spending every month. A change to the design goes back to the review board.
- **Written down:** the code, its tests, the [plan](../../PLAN.md) and the [measured results](../requirements.md).
- **Still needed:** the three conditions above. [Status](../../README.md#status-and-limitations) says what works today.

## Go-live

This hasn't happened, so it's how it will run.

- **Who:** the model risk committee, the architecture review board with Alex in the chair, then the change advisory board.
- **What happens:** Petra sends the [checklist](golive.md) a week ahead, with proof for each answer. The model risk committee decides whether arch-desk can be used. The review board checks it was built as approved, and nothing goes live while a must-fix condition is open. Petra then raises a normal change in ServiceNow, and the change advisory board asks when it goes in, who's watching and how to go back.
- **Written down:** the signed checklist, both sets of minutes, and the approved change request.
- **Still needed:** everything the checklist marks as not signed, not tested or not known yet.

## Running

This hasn't started either.

- **Who:** Grace stays the owner. The support team isn't named yet.
- **What happens:** the project closes, and running costs move to Grace's yearly budget. Faults come in as ServiceNow incidents, and changes go back through the change advisory board. A new version of Claude needs the team's own tests first. The model risk committee and the supplier checks both come round every year. About six months in, Grace tells the investment committee whether reviews got faster.
- **Written down:** the incidents and changes in ServiceNow, and the new sign-offs beside the old ones.
