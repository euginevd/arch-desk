# Journey

arch-desk as a new project at Reef Financial Group, from the first request to go-live. Reef is made up, so **every approval and board review here is an example, and none has been held or signed**.

The steps are in the order Reef asks for. arch-desk was really built first, so some of its papers came late, and each step says where it's up to. The pages describe the design Reef would run, with Claude in Sydney and Melbourne. Today's demo sends designs straight to Anthropic, so it's for made-up ones only. The process itself is in reef-architecture: [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md), [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews) and [templates](https://github.com/euginevd/reef-architecture/blob/main/templates/README.md).

## Need

- **Who raised it:** Reef's enterprise architect, who owns the result.
- **Why:** reviewers spend their time reading and checking, designs wait in a queue, two reviewers can give two answers, and the reasons are hard to find later.
- **Decides:** whether the problem is worth solving.
- **Leaves behind:** the [business requirements](business.md).
- **Now:** drafted, not signed. The date it was raised is not known yet.

## Approval

- **Who:** the enterprise architect backs it as sponsor, and the investment committee approves the money.
- **Decides:** which path it takes, and whether to fund it. It takes the full path, because the whole group would rely on it.
- **Leaves behind:** a funding decision.
- **Now:** not known yet. Running it for three years would cost A$180,000, and the cost to build isn't known.

## Build or buy

- **Who:** the enterprise architect compares, and the architecture review board agrees. The chief risk officer signs the supplier check.
- **Decides:** whether a bought product does the job, and whether the AI model's supplier is safe to use.
- **Leaves behind:** the [comparison](business.md#buy-or-build), the [supplier check on Anthropic](supplier.md) and a decision record.
- **Now:** neither product can do the job today, though one may fit once it's on sale. The supplier check is a draft. The decision record isn't written yet.

## Design

- **Who:** the solution architect designs it, and the solution security architect writes the threat model. The model risk committee signs the AI assessment, and the privacy officer signs the privacy one.
- **Decides:** how it works, where it runs, what could go wrong and who it could affect.
- **Leaves behind:**
  - the design: [Context](../context.md), [Architecture](../architecture.md), [Security](../security.md) and the [decisions](../decisions/README.md)
  - the [threat model](../threat-model.md)
  - the [AI impact assessment](impact.md)
  - the [privacy impact assessment](privacy.md)
- **Now:** all written. Nobody has signed the assessments.

## First review

- **Who:** the architecture review board. The enterprise architect owns arch-desk, so the enterprise security architect takes the chair.
- **Decides:** go, go with conditions, or not yet.
- **Leaves behind:** a signed review, with an owner and a date for each condition.
- **Now:** not held. These are open for it:
  - **AI model:** the design has Claude in Sydney and Melbourne, through Amazon Bedrock, as [STD-001](https://github.com/euginevd/reef-architecture/blob/main/standards/std-001-residency.md) asks. It isn't connected yet.
  - **Hosting:** it runs off Reef's landing zone, and the exception, [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), is a draft.
  - **Build or buy:** the comparison came after the build, and no exception covers that yet.

## Build

- **Who:** the project team.
- **Decides:** the smaller choices, inside the approved design.
- **Leaves behind:** the code and its tests, the [plan](../../PLAN.md) and the [measured results](../requirements.md).
- **Now:** built, and it runs on one machine. [Status](../../README.md#status-and-limitations) says what's tested and what isn't.

## Go-live

- **Who:** the review board looks a second time, and the change advisory board says yes to the change.
- **Decides:** whether it was built as approved, and whether it's safe to switch on.
- **Leaves behind:** a signed [go-live checklist](golive.md), with proof for each answer.
- **Now:** not yet. The checklist is a draft, and nobody at Reef uses arch-desk.
