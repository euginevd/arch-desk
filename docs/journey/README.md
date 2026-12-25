# Journey

arch-desk as a new project at Reef Financial Group, told as one story from the first idea to switching it off. **Reef, its people, the dates, the record numbers and the approvals are all made up. This is a worked example, and nobody real has signed anything.**

It follows Reef's [delivery lifecycle](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md), and its rules for [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md) and [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews). Where Reef doesn't say, it follows what's usual in a large Australian company.

What comes out of one phase goes into the next.

| Phase | When | What comes out | Who said yes |
| --- | --- | --- | --- |
| [1. Initiate](#1-initiate) | 1 to 5 February 2027 | The request | Grace Lim, enterprise architect |
| [2. Business case](#2-business-case) | 8 to 19 February | [Business requirements](business.md), and the budget | Margot Tierney, investment committee's chair |
| [3. Mobilise](#3-mobilise) | 22 February to 4 March | The plan, team and cost code, and the [choice to build](../decisions/001-build-or-buy.md) | Ingrid Solano, head of finance, and Alex Reid, enterprise security architect |
| [4. Design](#4-design) | 5 March to 1 April | [Solution design](design.md), and its checks | Alex Reid, for the review board |
| [5. Build and test](#5-build-and-test) | From 6 April, about 16 weeks | The tested system | Not finished |
| [6. Transition](#6-transition) | After the build, about 4 weeks | [Go-live checklist](golive.md) | Nobody yet |
| [7. Operate](#7-operate) | From go-live, year after year | Yearly reviews | Not started |
| [8. Retire](#8-retire) | When it's replaced, about 3 months | Proof that it's gone | Not started |

## 1. Initiate

*1 to 5 February 2027. Tracked as a demand in ServiceNow, which is its record for a new idea that needs money.*

- **In:** a problem. Designs wait in a queue, and the answer can depend on who reviews them.
- **Who:** Grace Lim, the enterprise architect. She's the sponsor, so she owns the money and the result.
- **What happens:** Grace raises the demand and talks to the architects. There's no formal meeting yet.
- **Out:** demand DMND0010427, with one paragraph on what's needed and why.

## 2. Business case

*8 to 19 February 2027. Tracked in the same demand, which moves to Approved.*

- **In:** the demand.
- **Who:** Grace, then the investment committee, chaired by Margot Tierney. It takes Reef's full path, because the whole group would rely on arch-desk.
- **What happens:** Grace writes up what's needed, what it costs and whether Reef could just buy it, and signs that on 12 February, the day she sends the committee a two-page paper. On 19 February she has 20 minutes: five slides, then questions, mostly about buying. Margot sums up. The committee approves A$560,000 over three years, and releases only the design money until the first review says go.
- **Out:** the signed [business requirements](business.md), the approved budget and the secretary's minutes.

## 3. Mobilise

*22 February to 4 March 2027. Tracked as project PRJ0010112 in ServiceNow, with the money in the finance system.*

- **In:** the approved demand and the budget.
- **Who:** Ingrid Solano, the head of finance, Marcus Oyelaran, the delivery director, and Petra Novak, the project manager.
- **What happens:**
  - **Project manager:** the demand reaches the project management office (PMO). At its weekly intake meeting, Marcus, who runs it, picks Petra. The PMO turns the demand into a project.
  - **Money:** on 24 February finance opens cost code GRP-2714 and loads the budget. Grace owns the code, and people's time and invoices are charged to it. The A$60,000 a year to run goes in her yearly budget.
  - **Team:** Petra lists the skills she needs. Team managers release their engineers for set dates. Procurement runs a small tender between three firms for two senior developers, about A$152,000.
  - **Buying:** Petra raises a purchase requisition against the cost code, and Grace approves it. It becomes a purchase order, and finance pays an invoice only when it matches the order and the work is done. Claude, sign-in and code storage come through suppliers Reef already uses.
  - **Build or buy:** on 4 March the architecture review board asks whether to wait for ArchitectureAI, the closest product, and decides not to, because it has no release date. Alex Reid, the enterprise security architect, chairs, because Grace asked and nobody approves their own request.
  - **Meetings:** from here Grace and Petra catch up every week. Petra reports monthly, and the PMO checks the money, dates and risks before the small steering committee meets.
- **Out:** the plan, the team, the cost code, the list of project risks, and [decision 001](../decisions/001-build-or-buy.md), to build.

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

## 4. Design

*5 March to 1 April 2027. Tracked in the project plan, with every requirement in one log.*

- **In:** the business requirements, the plan and the choice to build.
- **Who:** Sam Rivera, the solution architect, with the solution security architect.

| When | What happens |
| --- | --- |
| 5 March | Sam sends a short questionnaire: goals, users, data, the systems it touches, and limits. Grace's team fills it in. The same day, Farid Nolan, the chief risk officer, signs the [supplier check](supplier.md) |
| 9 March | Kickoff. Sam goes through the answers with everyone who has a say |
| 10 to 12 March | Three workshops, of an hour or two each: how people will use it, data and systems, then security and running it. Anyone who can't come gets a one-on-one, or fills in the template |
| 15 March | It all lands in the requirements log, and Grace and the team leads sign it off. Only then does Sam start drawing |
| 18 March | The review board takes an early look at the high-level design. It's advice, not a yes |
| 18 to 25 March | Sam works out the detailed design, with the checks beside it. Leila Brandt, the privacy officer, signs the [privacy assessment](privacy.md) on 23 March. Noor Whitfield, the model owner, takes the [AI assessment](impact.md) to the model risk committee on 24 March, and Farid signs it for the build only. Hugo Lindqvist, the cloud security architect, signs the [threat model](design.md#security) on 25 March. The design then goes to the board |
| 1 April | First review. Sam presents the design in about ten slides, and the board works through Reef's questions. Most of the time goes on where Claude runs, and how to switch it off. Alex sums up: go, with three must-fix conditions |

- **Out:** the signed requirements log, the signed [solution design](design.md) and its [decisions](../decisions/README.md), the four checks above, and these conditions:

| Condition | Owner | Due |
| --- | --- | --- |
| Claude runs in Sydney and Melbourne, through Amazon Bedrock, and passes the same tests there | Sam Rivera | 30 April 2027 |
| The kill switch is tested, and people carry on by hand | Noor Whitfield | 14 May 2027 |
| arch-desk moves to Reef's landing zone, or [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), the exception for running off it, is signed | Grace Lim | 30 June 2027 |

## 5. Build and test

*From 6 April 2027, for about 16 weeks. That's the developers' 80 days each. Tracked as issues on the team's board, with the money and dates in ServiceNow. It isn't finished.*

- **In:** the signed design, its three conditions, and the build money, which finance releases after the first review.
- **Who:** Petra runs it, Sam looks after the design, and the team builds.

| When | What it looks like |
| --- | --- |
| Day one | The contractors get their logins. The team asks the platform team for three accounts, `arch-dev`, `arch-test` and `arch-prod`. The repo is set up so every change needs its tests to pass and a second person's yes |
| Weeks 1 and 2 | An almost empty app goes all the way to dev: someone signs in with their work login and sees a page. Every later change takes the same road |
| Weeks 3 to 12 | Two-week blocks. Each one ends with Grace trying something that works: sending in a design, then the AI reviewers, then signing. The first two conditions fall due along the way: Claude in Australia by 30 April, and the kill switch by 14 May |
| Weeks 13 to 16 | Testing in `arch-test`, with made-up designs: how accurate the AI is, attacks on it, speed, and a restore from backup. Grace's team tries it, and she accepts the results |

- **Along the way:** the steering committee sees the spending every month. A change to the design goes back to the review board.
- **Out:** the code and its tests, the test results, and the support guides.
- **So far:** [Status](../../README.md#status-and-limitations) says what works today, and [Requirements](../requirements.md) has what's been measured. The three conditions are still open.

## 6. Transition

*About 4 weeks after the build. Tracked as a normal change in ServiceNow. It hasn't started, so this is how it will run.*

- **In:** the tested system, its results and the support guides.
- **Who:** the support team, the model risk committee, the review board with Alex in the chair, then the change advisory board.
- **What happens:**
  - **Handover:** the support team works beside the builders for two weeks. Architects and project teams get a short training session.
  - **Second review:** Petra sends the [checklist](golive.md) a week ahead, with proof for each answer. The model risk committee decides whether arch-desk can be used. The board checks it was built as approved, and nothing goes live while a must-fix condition is open.
  - **Go-live:** the change advisory board asks when it goes in, who's watching and how to go back. One team starts, then everyone.
- **Out:** the signed checklist, the approved change, and a live system with an owner and a support team.

## 7. Operate

*From go-live, year after year. Tracked as incidents and changes in ServiceNow. It hasn't started.*

- **In:** the live system.
- **Who:** Grace stays the owner. The support team isn't named yet.
- **What happens:** the project closes, and running costs move to Grace's yearly budget. Faults come in as incidents, and changes go back through the change advisory board. A new version of Claude needs the team's own tests first. Access is reviewed every quarter. The AI and supplier checks come round every year. About six months in, Grace tells the investment committee whether reviews got faster.
- **Out:** the incidents and changes, the new sign-offs beside the old ones, and a yearly choice to keep it, replace it or retire it.

## 8. Retire

*About 3 months, once Reef chooses to stop using it. Tracked as a small project in ServiceNow. No date is set.*

- **In:** the choice to retire it, such as when a product on sale does the whole job.
- **Who:** Grace decides, and the change advisory board approves the switch-off.
- **What happens:** new designs go to whatever replaces it, and reviews already open are finished. Signed decisions move to Reef's archive, where people can still read them. Then access, keys and the three accounts are closed, and the contracts end.
- **Out:** proof that the data and access are gone, the system marked as retired in Reef's register, and what was learnt.
