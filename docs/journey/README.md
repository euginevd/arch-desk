# Journey

arch-desk as a new project at Reef Financial Group, from the first request to go-live. **Reef is made up and this is a worked example, so no approval or review here is real.**

It shows how Reef's process runs, with each step finished before the next one starts. Every form is filled in and waiting for a signature. The process itself is in reef-architecture: [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md), [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews) and [templates](https://github.com/euginevd/reef-architecture/blob/main/templates/README.md).

## Need

- **Who raised it:** Reef's enterprise architect, who owns the result.
- **Why:** reviewers spend their time reading and checking, designs wait in a queue, two reviewers can give two answers, and the reasons are hard to find later.
- **Decides:** whether the problem is worth solving.
- **Leaves behind:** the [business requirements](business.md).
- **Still needed:** a signature, and the date it was raised.

## Approval

- **Who:** the enterprise architect backs it as sponsor, and the investment committee approves the money.
- **Decides:** which path it takes, and whether to fund it. It takes the full path, because the whole group would rely on it.
- **Leaves behind:** a funding decision.
- **Still needed:** the cost to build. Running it for three years would cost A$180,000.

## Build or buy

- **Who:** the enterprise architect compares, and the architecture review board agrees. The chief risk officer signs the supplier check.
- **Decides:** whether a bought product does the job, and whether the AI model's supplier is safe to use.
- **Leaves behind:** the [comparison](business.md#buy-or-build), the [supplier check on Anthropic](supplier.md) and the decision to [build](../decisions/001-build-or-buy.md).
- **Result:** build. Neither product can do the job today, though one may fit once it's on sale.
- **Still needed:** a signed supplier check.

## Design

- **Who:** the solution architect designs it, and the solution security architect writes the threat model. The model risk committee signs the AI assessment, and the privacy officer signs the privacy one.
- **Decides:** how it works, where it runs, what could go wrong and who it could affect.
- **Leaves behind:**
  - the [solution design](design.md), and the [decisions](../decisions/README.md) behind it
  - the [threat model](../threat-model.md)
  - the [AI impact assessment](impact.md)
  - the [privacy impact assessment](privacy.md)
- **Still needed:** signatures on both assessments.

## First review

- **Who:** the architecture review board. The enterprise architect owns arch-desk, so the enterprise security architect takes the chair.
- **Decides:** go, go with conditions, or not yet.
- **Leaves behind:** a signed review, with an owner and a date for each condition.
- **For it to settle:**
  - **Hosting:** it runs off Reef's landing zone, and the exception, [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), is a draft.
  - **AI model:** the model risk committee hasn't rated Claude Sonnet, or arch-desk's use of it.

## Build

- **Who:** the project team.
- **Decides:** the smaller choices, inside the approved design.
- **Leaves behind:** the code and its tests, the [plan](../../PLAN.md) and the [measured results](../requirements.md).
- **Still needed:** Claude in Sydney and Melbourne has to be connected before a real design goes in. [Status](../../README.md#status-and-limitations) has the rest.

## Go-live

- **Who:** the review board looks a second time, and the change advisory board says yes to the change.
- **Decides:** whether it was built as approved, and whether it's safe to switch on.
- **Leaves behind:** a signed [go-live checklist](golive.md), with proof for each answer.
- **Still needed:** everything the checklist marks as not signed, not tested or not known yet.
