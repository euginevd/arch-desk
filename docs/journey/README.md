# Journey

How arch-desk goes through Reef Financial Group as a new project, from the first idea to switching it off. **Reef, its people, the dates, the record numbers and the approvals are all made up. This is a worked example, and nobody real has signed anything.**

![arch-desk's eight phases: the first four are done, Build and test is under way, and the last three come later](../images/journey.svg)

- **The rules every project follows** are on Reef's [delivery lifecycle](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md). This page has only what happens on arch-desk: its people, dates, money and choices.
- **How to read it:** every phase has the same five lines. A gate is who says yes before the next phase starts. Who everyone is, by first name, is in Reef's [cast](https://github.com/euginevd/reef-architecture/blob/main/docs/roles.md#4-cast).

| Phase | When | Who said yes |
| --- | --- | --- |
| [1. Initiate](#1-initiate) | 1 to 5 February 2027 | Grace (enterprise architect) |
| [2. Business case](#2-business-case) | 8 to 19 February | Alex (enterprise security architect) for the review board, then Margot (investment committee's chair) |
| [3. Mobilise](#3-mobilise) | 22 February to 4 March | Ingrid (head of finance), then Grace (enterprise architect) |
| [4. Design](#4-design) | 5 March to 1 April | Alex (enterprise security architect) for the review board |
| [5. Build and test](#5-build-and-test) | From 6 April, about 16 weeks | Not finished |
| [6. Transition](#6-transition) | About 8 weeks after the build, with go-live halfway | Nobody yet |
| [7. Operate](#7-operate) | From go-live, year after year | Not started |
| [8. Retire](#8-retire) | About 3 months, once it's replaced | Not started |

## 1. Initiate

*1 to 5 February 2027. Tracked as a demand in ServiceNow, its record for a new idea that needs money.*

| | |
| --- | --- |
| **Inputs** | A problem: designs wait in a queue, and the answer can depend on who reviews them |
| **Activities** | Talk to the architects, and write one paragraph on what's needed and why |
| **Roles** | Grace (enterprise architect): the sponsor. She owns the money and the result<br>The architects: say where their time goes |
| **Outputs** | Demand DMND0010427 |
| **Gate** | Grace (enterprise architect) backs the idea. Nothing is signed or spent yet |

## 2. Business case

*8 to 19 February 2027. Tracked in the same demand, which moves to Approved.*

| | |
| --- | --- |
| **Inputs** | Demand DMND0010427 |
| **Activities** | Write up what's needed, work out what it costs, settle buy or build, and ask for the money |
| **Roles** | Grace (enterprise architect): writes the case and presents it<br>Alex (enterprise security architect): chairs the architecture review board<br>Margot (investment committee's chair): chairs the investment committee |
| **Outputs** | The signed [business requirements](business.md)<br>[Decision 001](../decisions/001-build-or-buy.md), to build<br>A budget of A$560,000 over three years |
| **Gate** | 18 February: the architecture review board agrees to build<br>19 February: the investment committee approves the money |

<details>
<summary>How it went</summary>

- **The path:** Reef's [full one](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), because the whole group would rely on arch-desk.
- **12 February:** Grace (enterprise architect) signs the business requirements. She sends the review board the comparison, and the committee a two-page paper.
- **18 February:** the board asks whether to wait for ArchitectureAI, the closest product. It decides not to, because it has no release date. Alex (enterprise security architect) chairs, because Grace (enterprise architect) asked, and nobody approves their own request.
- **19 February:** she has 20 minutes: five slides, then questions, mostly about why Reef shouldn't just buy something. Margot (investment committee's chair) sums up: yes, but only the design money is released for now.

</details>

## 3. Mobilise

*22 February to 4 March 2027. Tracked as project PRJ0010112 in ServiceNow, with the money in the finance system.*

| | |
| --- | --- |
| **Inputs** | The approved demand and budget |
| **Activities** | Name a project manager, open the cost code, bring in the team, and plan the work |
| **Roles** | Marcus (delivery director): runs the project management office, and picks the project manager<br>Petra (project manager): the plan, team, dates and risks<br>Ingrid (head of finance): the money<br>Grace (enterprise architect): owns the cost code, and signs the plan |
| **Outputs** | The project plan and list of risks<br>The team<br>Cost code GRP-2714 |
| **Gate** | 24 February: Ingrid (head of finance) releases the money for the design<br>4 March: Grace (enterprise architect) signs the project plan |

Who answers to whom:

```mermaid
flowchart BT
  eng["In-house engineers"] --> tm["Their team managers"]
  eng -. "daily work" .-> petra["Petra (project manager)"]
  con["Contractors"] -. "for the contract" .-> petra
  petra --> marcus["Marcus (delivery director)"]
  petra -. "the project" .-> grace["Grace (enterprise architect)"]
  grace -. "money and result" .-> ic["Investment committee"]
  grace --> cio["Chief information officer"]
  marcus --> cio
  cio --> ceo["Group chief executive"]
```

A solid line is who someone reports to. A dotted line is who they answer to for this project. Reef's [accountability page](https://github.com/euginevd/reef-architecture/blob/main/compliance/accountability.md) sets the chief information officer's line. It doesn't cover the lines for Grace (enterprise architect) or Marcus (delivery director), so those follow what's usual in a large company, for this example only.

<details>
<summary>How it went</summary>

- **Team:** Petra (project manager) lists the skills the work needs, and team managers release their people for set dates. Procurement runs a small tender between three firms for the two engineers, about A$152,000.
- **Suppliers:** Claude, sign-in and code storage come through ones Reef already uses, so there's nothing new to buy.
- **Meetings:** Grace (enterprise architect) and Petra (project manager) catch up every week. Petra reports to the project management office every month, before the small steering committee meets.
- **Running costs:** the A$60,000 a year goes in the yearly budget Grace (enterprise architect) holds.

The money comes in three parts ([the sums](business.md#worth-it), and [how Reef releases it](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md#3-mobilise)):

| Part | Amount | Released |
| --- | --- | --- |
| Design | A$60,000 | 24 February |
| Build and test | A$257,000 | After the first review says go |
| Allowance for surprises | A$63,000 | Only if the steering committee agrees |

</details>

## 4. Design

*5 March to 1 April 2027. Tracked in the project plan, with every requirement in one log.*

| | |
| --- | --- |
| **Inputs** | The business requirements<br>The plan<br>The choice to build |
| **Activities** | Agree the detailed requirements, draw the design, compare options, try the risky parts, and have it checked |
| **Roles** | Sam (solution architect): owns the design, and pulls the pack together<br>Imogen (solution security architect): writes the threat model with Sam<br>Hugo (cloud security architect): signs the threat model<br>Leila (privacy officer): signs the privacy assessment<br>Noor (model owner): presents the AI assessment<br>Owen (supplier relationship owner): fills in the supplier check<br>Farid (chief risk officer): signs the AI and supplier checks<br>Alex (enterprise security architect): chairs the review board |
| **Outputs** | One signed design pack:<br>the [solution design](design.md), with its diagrams<br>the [decision records](../decisions/README.md) for the big choices<br>the [threat model](../threat-model.md)<br>the [privacy](privacy.md), [AI](impact.md) and [supplier](supplier.md) checks<br>the signed requirements log |
| **Gate** | 1 April: the architecture review board says go, with the three conditions below<br>The same day it signs GEX-13, so the build can start off the landing zone. It's good until 30 September |

Three must-fix conditions, which have to close before go-live:

| Condition | Owner | Due |
| --- | --- | --- |
| Claude runs in Sydney and Melbourne, through Amazon Bedrock, and passes the same tests there | Sam (solution architect) | 30 April 2027 |
| The kill switch is tested, and people carry on by hand | Noor (model owner) | 14 May 2027 |
| arch-desk moves onto Reef's landing zone. Until then it holds made-up designs only, under [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), the exception for running off it | Grace (enterprise architect) | 16 July 2027 |

<details>
<summary>How it went, week by week</summary>

| When | What happens |
| --- | --- |
| 5 March | Sam (solution architect) sends a short questionnaire, and the team under Grace (enterprise architect) fills it in. The same day, Farid (chief risk officer) signs the supplier check |
| 9 March | Kickoff. Sam (solution architect) goes through the answers with everyone who has a say |
| 10 to 12 March | Three workshops, of an hour or two each. Anyone who can't come gets a one-on-one, or fills in the template |
| 15 March | Grace (enterprise architect) and the team leads sign the requirements log. Only then does Sam (solution architect) start drawing |
| 18 March | The board takes an early look at the high-level design. It's advice, not a yes |
| 18 to 25 March | The detailed design, with the checks beside it. Leila (privacy officer) signs on 23 March |
| 24 March | Noor (model owner) takes the AI assessment to the model risk committee, and Farid (chief risk officer) signs it for the build only |
| 25 March | Hugo (cloud security architect) signs the threat model, and the pack goes to the board a week ahead |
| 1 April | The first review: about ten slides, then questions, mostly on where Claude runs and how to switch it off. Tess (head of cloud) and Hugo (cloud security architect) are there too |

- **What Sam (solution architect) starts from:** Reef's [web app blueprint](https://github.com/euginevd/reef-architecture/blob/main/blueprints/web-app.md) with its AI part. The [steps](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md#4-design) are the same on every project.
- **What gets tried first:** in a small Amazon sandbox account, whether Claude on Amazon Bedrock reads a design well enough.
- **Who reviews the reviewer:** arch-desk goes to the board like any other design, because it can't review itself. Once it's live, later projects go through arch-desk first. When the reviewer signs there, arch-desk makes an evidence pack: the design, the findings and the decision in one file. This project ends its design phase with the signed design pack only.

</details>

## 5. Build and test

*From 6 April 2027, for about 16 weeks. That's the two engineers' 80 days each. Tracked as issues on the team's board, with the money and dates in ServiceNow. It isn't finished.*

| | |
| --- | --- |
| **Inputs** | The signed design pack and its conditions<br>The build money, released after the first review |
| **Activities** | Get the cloud accounts, build in two-week blocks, review every change, test each piece, and fix the faults |
| **Roles** | Petra (project manager): the plan, money and risks<br>Ravi (tech lead): owns how it's built, and reviews the code<br>Tara (engineer): builds the AI agents and the backend<br>A second engineer: builds the portals<br>A platform engineer, part-time: the cloud accounts and pipelines<br>A security engineer, part-time: attacks it, and signs off its security<br>A tester: the test plans, and people trying it<br>Sam (solution architect) and Imogen (solution security architect), part-time: check the build matches the design<br>Noor (model owner): closes the kill switch condition<br>Grace (enterprise architect): tries it, and accepts the results |
| **Outputs** | A tested release in `arch-test`<br>Dated test results, and the security sign-off<br>Support guides, and the start of the handover<br>The updated design and decisions<br>The change request for go-live, ready to raise |
| **Gate** | Grace (enterprise architect) signs the test results. Not signed yet<br>All three conditions have to be closed. None is yet |

**So far:** [Status](../../README.md#status-and-limitations) says what works today, and [Requirements](../requirements.md) has what's been measured.

<details>
<summary>How the team gets its cloud accounts</summary>

| Step | Who | What happens |
| --- | --- | --- |
| Ask | Ravi (tech lead) | On 6 April, asks in ServiceNow for `arch-dev`, `arch-test` and `arch-prod`, with a budget for each |
| Approve | Grace (enterprise architect) | Says yes as the system's owner. Security and risk do too, because the designs are Confidential |
| Check | The pipeline in landing-zones | Checks the request, recommends Amazon Web Services and estimates the cost |
| Merge | The platform team | Reviews the request and merges it |
| Create | The pipeline | Makes the accounts. `arch-prod` also waits for an approved change and a production approval |
| Hand over | The pipeline | Checks each account, and closes the ticket |

**What Ravi (tech lead) gets back:** the three accounts, a deploy role that trusts only arch-desk's repo, read-only access to look around, a budget with alerts, and Reef's guardrails already on. The full steps are in landing-zones' [Workload vending](https://github.com/euginevd/landing-zones#workload-vending) and its [ServiceNow guide](https://github.com/euginevd/landing-zones/blob/main/docs/guides/servicenow.md). The ServiceNow part is designed there, not built.

**Until the accounts arrive:** Reef's landing zone is due by 30 June, so the request waits for it. The build starts in the team's own containers, with made-up designs only, and calls Claude from the sandbox account. GEX-13 covers that. The team starts in its own repo, and [names it on the request](https://github.com/euginevd/landing-zones/blob/main/docs/decisions/0067-team-repo-names.md), so nothing moves later.

</details>

<details>
<summary>How it runs, from day one</summary>

| When | What it looks like |
| --- | --- |
| Day one | Everyone gets their login. Ravi (tech lead) sets up the repo so nothing goes in without passing tests and a second person's yes, and asks for the accounts |
| Weeks 1 and 2 | An almost empty app goes through the pipeline and starts up: someone signs in with their work login and sees a page. Every later change takes the same road |
| Weeks 3 to 12 | Two-week blocks. Each ends with Grace (enterprise architect) trying something that works: sending in a design, then the AI reviewers, then signing. Claude in Australia is due by 30 April, and the kill switch by 14 May |
| Weeks 13 to 15 | The landing zone opens. arch-desk moves into `arch-dev` and `arch-test` by 16 July, and the third condition closes |
| Weeks 14 to 16 | Full testing in `arch-test`, then Grace (enterprise architect) and the architects try it. The next version of Claude Sonnet that Amazon keeps in Australia gets the same tests |

**One change:** an engineer picks up an issue, works on their own computer with made-up designs, and opens a pull request. The scans and tests run, and Ravi (tech lead) reads it and says yes. When it's Ravi's own change, Tara (engineer) does. The pipeline takes it to dev, then to test.

**The next model:** Sonnet 5.5 could end from [28 September 2027](https://github.com/euginevd/reef-architecture/blob/main/docs/costs.md#31-published-dates), about a month after go-live. That's the earliest it could end, not a set date. The team tests the next one now, so it can switch without a rush.

| Test | Who | What it shows |
| --- | --- | --- |
| Automatic tests | The engineers, on every change | Each part works, and nothing old broke |
| The AI's accuracy | The tester and Tara (engineer), on made-up designs | It finds the serious problems, with few false alarms ([Testing](../testing.md)) |
| Attacks | A security engineer | It can't be tricked, and nobody sees what they shouldn't |
| Speed and size | The engineers | A draft within 30 minutes, with ten reviews at once |
| Recovery | The platform engineer | A backup can be restored |
| People trying it | The architects and one project team | It does the job they asked for |

</details>

<details>
<summary>When work goes back a phase</summary>

Reef's page has [the rule](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md#delivery-lifecycle) for each one. On arch-desk it looks like this:

- **A library is swapped:** Sam (solution architect) signs it off, and updates the design or the decision record.
- **arch-desk would send designs to a new supplier:** back to the architecture review board before anyone builds it.
- **The attack tests find something the design missed:** Sam (solution architect) and Imogen (solution security architect) fix the design first.
- **It runs late or costs more:** Petra (project manager) takes it to the steering committee. If the A$63,000 allowance isn't enough, Grace (enterprise architect) goes back to the investment committee.

</details>

## 6. Transition

*About 8 weeks after the build: four to get ready, then four of extra help. Tracked as a normal change in ServiceNow. It hasn't started, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | The tested release and its results<br>The support guides |
| **Activities** | Set up production, train people, hand over to support, pass the second review, and go live |
| **Roles** | Petra (project manager): the go-live plan<br>Ravi (tech lead): raises the change request, and runs the day<br>Joel (support lead): leads the support team, and takes arch-desk on<br>Jordan (platform admin): loads Reef's standards, and gives people their roles<br>Noor (model owner): takes the AI back to the model risk committee<br>Alex (enterprise security architect): chairs the second review |
| **Outputs** | The signed [go-live checklist](golive.md)<br>The approved change<br>A live system, with an owner and a support team<br>The signed handover |
| **Gate** | Alex (enterprise security architect) signs the checklist, for the review board<br>The model risk committee says the AI can be used<br>The change advisory board approves the change<br>None of these has happened |

<details>
<summary>How it will run</summary>

| When | What happens |
| --- | --- |
| Weeks 1 and 2 | The pipeline puts the release in `arch-prod`, with nobody using it yet. Jordan (platform admin) sets it up. The support team under Joel (support lead) works beside Ravi (tech lead) and Tara (engineer), and fixes practice faults from the guides |
| Week 1 | Ravi (tech lead) and Joel (support lead) rehearse [going back a version](../releases.md#2-go-back), and time it. Someone sets off a test alert, and Reef's security team confirms it arrived |
| Week 2 | Petra (project manager) sends the checklist to the board a week ahead, with proof for each answer |
| Week 3 | Training: an hour for architects, on reading the findings and signing, and a short guide for project teams. The team picks whichever tested version of Sonnet has longer to run |
| Week 3 | The board holds its second review |
| Week 4 | Ravi (tech lead) raises the change request. The change advisory board approves it, or asks for more |
| The day | It opens on a quiet morning. The team checks that sign-in, one review and one signature work |
| The next four weeks | One project team starts, then everyone. Ravi (tech lead) and Tara (engineer) stay on to fix what breaks, with a short catch-up each day |
| The end | Joel (support lead) and Grace (enterprise architect) sign that support has taken arch-desk on. The contract for Tara (engineer) finishes, Petra (project manager) hands back what's left of the budget, and the project closes |

**What it costs:** the second engineer's contract ends with the build. Tara (engineer) stays the eight weeks, about A$38,000 from the allowance, once the steering committee agrees.

**If it goes wrong:** a failed check on the day goes back a version, and the team picks another day. An open must-fix condition sends it back to [Build and test](#5-build-and-test).

</details>

## 7. Operate

*From go-live, year after year. Tracked as incidents and changes in ServiceNow. It hasn't started, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | The live system<br>The support guides |
| **Activities** | Fix faults, patch it, check access, test recovery, watch the cost and the AI, and review it every year |
| **Roles** | Grace (enterprise architect): owns it, and pays from her yearly budget<br>Joel (support lead): the support team answers when it breaks<br>Jordan (platform admin): runs arch-desk day to day: users, settings and the AI screens<br>Noor (model owner): watches how well the AI does<br>Owen (supplier relationship owner): watches Amazon and the other suppliers<br>Farid (chief risk officer): signs the AI and supplier checks again each year<br>Leila (privacy officer): signs the privacy check again each year |
| **Outputs** | Incident and change records<br>Dated test results<br>The new sign-offs beside the old ones |
| **Gate** | Every year Grace (enterprise architect) decides to keep it, replace it or retire it |

<details>
<summary>What happens, and how often</summary>

The dates for tests and reviews are Reef's ([Operate](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md#7-operate)). This is what they mean for arch-desk:

| When | What |
| --- | --- |
| Any day | Joel (support lead) and the support team fix a fault, or call the engineers. A leak has its own [runbook](../incidents/leak-or-break-in.md) |
| Every month | Grace (enterprise architect) and Joel (support lead) look at the cost against the A$60,000 a year, whether it was up when people needed it, and open risks. Noor (model owner) shows how often reviewers disagreed with the AI |
| Every quarter | Managers check who has which role |
| Every year | Noor (model owner) tests the kill switch, and Joel (support lead) restores a full backup |
| About six months in | Grace (enterprise architect) tells the investment committee whether reviews got faster |

**What a change looks like here:**

- **Small:** a new version of Claude Sonnet. It passes the team's own tests, then goes in as a standard change. The team starts at least six months before the old one could end.
- **Medium:** designs come in from a new tool. Sam (solution architect) checks the design first.
- **Big:** a second AI supplier, or a major redesign. That's a new idea, back at Initiate.

</details>

## 8. Retire

*About 3 months, once Reef chooses to stop using it. Tracked as a small project in ServiceNow. No date is set, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | Grace (enterprise architect) decides on retire at the yearly review, or a new project has replaced arch-desk |
| **Activities** | Move people off, keep or destroy the records, cut access, and close the costs |
| **Roles** | Grace (enterprise architect): decides, and signs that it's done<br>Joel (support lead): the support team switches it off<br>Leila (privacy officer): signs that personal data is gone<br>Owen (supplier relationship owner): ends the contracts<br>Ingrid (head of finance): closes the cost code |
| **Outputs** | Proof that the data and access are gone<br>The signed decisions, in Reef's archive<br>The system marked as retired<br>What was learnt |
| **Gate** | Grace (enterprise architect) decides to retire it<br>The change advisory board approves the switch-off |

<details>
<summary>How it will run</summary>

It follows Reef's [six steps](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md#8-retire). What's particular to arch-desk:

- **If a product replaces it,** such as ArchitectureAI once it's on sale, that's a project of its own from Initiate. Teams move across in waves, and arch-desk keeps running until the last one has.
- **Open reviews are finished first.** No new designs go in after the date.
- **Kept:** signed decisions and the audit log, in Reef's archive. A few are opened to check they work.
- **Switched off for two weeks** before anything is deleted.
- **Destroyed:** designs, messages, staff details and backups, once their time is up, and the keys with them.
- **Cut:** sign-in, the GitHub connection and the AI agents' identities. Then the three accounts are closed.
- **Updated:** Reef's [systems page](https://github.com/euginevd/reef-architecture/blob/main/systems/arch-desk.md), its AI list and its supplier list.

</details>
