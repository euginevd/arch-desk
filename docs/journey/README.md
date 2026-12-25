# Journey

arch-desk as a new project at Reef Financial Group, from the first request to go-live. **Reef, its people, the dates and the approvals are all made up. This is a worked example, and nobody real has signed anything.**

It shows how Reef's process runs, with each step finished before the next one starts. The process itself is in reef-architecture: [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md), [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews) and [templates](https://github.com/euginevd/reef-architecture/blob/main/templates/README.md).

| Step | Who said yes | When |
| --- | --- | --- |
| [Need](#need) | Grace Lim, enterprise architect | 12 February 2027 |
| [Approval](#approval) | Margot Tierney, investment committee's chair | 19 February 2027 |
| [Build or buy](#build-or-buy) | Alex Reid, enterprise security architect | 4 March 2027 |
| [Design](#design) | Leila Brandt, privacy officer, and Farid Nolan, chief risk officer | 24 March 2027 |
| [First review](#first-review) | Alex Reid, enterprise security architect | 1 April 2027 |
| [Build](#build) | Not finished | |
| [Go-live](#go-live) | Nobody yet | |

## Need

- **Who raised it:** Grace Lim, Reef's enterprise architect, on 1 February 2027. The enterprise architect owns the result.
- **Why:** designs wait in a queue, and the answer can depend on who reviews them.
- **Decides:** whether the problem is worth solving.
- **Leaves behind:** the [business requirements](business.md).

## Approval

- **Who:** Grace Lim backs it as sponsor. Margot Tierney approves the money for the investment committee, because nobody approves their own request.
- **Decides:** which path it takes, and whether to fund it. It takes the full path, because the whole group would rely on it.
- **Leaves behind:** A$560,000 over three years: A$380,000 to build and A$180,000 to run ([the sums](business.md#worth-it)).

## Build or buy

- **Who:** Grace Lim compares, and the architecture review board agrees. Alex Reid chairs it, because Grace Lim asked. Farid Nolan, the chief risk officer, signs the supplier check.
- **Decides:** whether a bought product does the job, and whether the AI model's supplier is safe to use.
- **Leaves behind:** the [comparison](business.md#buy-or-build), the [supplier check on Anthropic](supplier.md) and the decision to [build](../decisions/001-build-or-buy.md).
- **Result:** build. Neither product can do the job today, though one may fit once it's on sale.

## Design

- **Who:** Sam Rivera, the solution architect, designs it. The solution security architect writes the threat model. Leila Brandt, the privacy officer, signs the privacy assessment on 23 March, and Farid Nolan signs the AI one for the model risk committee on 24 March.
- **Decides:** how it works, where it runs, what could go wrong and who it could affect.
- **Leaves behind:**
  - the [solution design](design.md), and the [decisions](../decisions/README.md) behind it
  - the [threat model](../threat-model.md)
  - the [AI impact assessment](impact.md)
  - the [privacy impact assessment](privacy.md)

## First review

- **Who:** the architecture review board, with Alex Reid in the chair. Tess Moroney, the head of cloud, and Hugo Lindqvist, the cloud security architect, are there too.
- **Decides:** go, go with conditions, or not yet.
- **Result:** go, with three must-fix conditions. All have to be closed before go-live:

| Condition | Owner | Due |
| --- | --- | --- |
| Claude runs in Sydney and Melbourne, through Amazon Bedrock, and passes the same tests there | Sam Rivera | 30 April 2027 |
| The kill switch is tested, and people carry on by hand | Noor Whitfield | 14 May 2027 |
| arch-desk moves to Reef's landing zone, or [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), the exception for running off it, is signed | Grace Lim | 30 June 2027 |

## Build

- **Who:** Sam Rivera and the project team.
- **Decides:** the smaller choices, inside the approved design.
- **Leaves behind:** the code and its tests, the [plan](../../PLAN.md) and the [measured results](../requirements.md).
- **Still needed:** the three conditions above. [Status](../../README.md#status-and-limitations) says what works today.

## Go-live

- **Who:** Alex Reid chairs the second review. Then the change advisory board says yes to the change.
- **Decides:** whether it was built as approved, and whether it's safe to switch on.
- **Leaves behind:** a signed [go-live checklist](golive.md), with proof for each answer.
- **Still needed:** everything the checklist marks as not signed, not tested or not known yet.
