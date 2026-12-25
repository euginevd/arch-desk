# Journey

arch-desk as a new project at Reef Financial Group, told as one story from the first idea to switching it off. **Reef, its people, the dates, the record numbers and the approvals are all made up. This is a worked example, and nobody real has signed anything.**

![arch-desk's eight phases: the first four are done, Build and test is under way, and the last three come later](../images/journey.svg)

- **How to read it:** every phase has the same five lines. A gate is who says yes before the next phase starts, and what they sign. What comes out of one phase goes into the next.
- **What it follows:** Reef's [delivery lifecycle](https://github.com/euginevd/reef-architecture/blob/main/docs/lifecycle.md), and its rules for [approvals](https://github.com/euginevd/reef-architecture/blob/main/docs/approvals.md), [suppliers](https://github.com/euginevd/reef-architecture/blob/main/docs/suppliers.md) and [design reviews](https://github.com/euginevd/reef-architecture/blob/main/docs/assurance.md#4-design-reviews). Where Reef doesn't say, it follows what's usual in a large Australian company.

| Phase | When | Who said yes |
| --- | --- | --- |
| [1. Initiate](#1-initiate) | 1 to 5 February 2027 | Grace Lim, sponsor |
| [2. Business case](#2-business-case) | 8 to 19 February | Alex Reid, for the architecture review board, then Margot Tierney, for the investment committee |
| [3. Mobilise](#3-mobilise) | 22 February to 4 March | Grace Lim, sponsor, and Ingrid Solano, head of finance |
| [4. Design](#4-design) | 5 March to 1 April | Alex Reid, for the review board |
| [5. Build and test](#5-build-and-test) | From 6 April, about 16 weeks | Not finished |
| [6. Transition](#6-transition) | About 4 weeks after the build | Nobody yet |
| [7. Operate](#7-operate) | From go-live, year after year | Not started |
| [8. Retire](#8-retire) | About 3 months, once it's replaced | Not started |

## 1. Initiate

*1 to 5 February 2027. Tracked as a demand in ServiceNow, its record for a new idea that needs money.*

| | |
| --- | --- |
| **Inputs** | A problem: designs wait in a queue, and the answer can depend on who reviews them |
| **Activities** | Talk to the architects, and write one paragraph on what's needed and why |
| **Roles** | Grace Lim, enterprise architect: the sponsor. She owns the money and the result<br>The architects: say where their time goes |
| **Outputs** | Demand DMND0010427 |
| **Gate** | Grace backs the idea, so it goes on to a business case. Nothing is signed or spent yet |

## 2. Business case

*8 to 19 February 2027. Tracked in the same demand, which moves to Approved.*

| | |
| --- | --- |
| **Inputs** | The demand |
| **Activities** | Write up what's needed, work out what it costs, settle buy or build, and ask for the money |
| **Roles** | Grace: writes the case and presents it<br>Alex Reid, enterprise security architect: chairs the architecture review board<br>Margot Tierney: chairs the investment committee<br>The committee's secretary: writes the minutes |
| **Outputs** | The signed [business requirements](business.md)<br>[Decision 001](../decisions/001-build-or-buy.md), to build<br>A budget of A$560,000 over three years |
| **Gate** | The architecture review board agrees to build on 18 February<br>The investment committee approves the money on 19 February |

<details>
<summary>How it went</summary>

- **The path:** it takes Reef's full path, because the whole group would rely on arch-desk.
- **12 February:** Grace signs the business requirements. She sends the review board the comparison, and the committee a two-page paper a week ahead.
- **18 February:** the review board asks whether to wait for ArchitectureAI, the closest product, and decides not to, because it has no release date. The answer is to build. Alex chairs, because Grace asked and nobody approves their own request.
- **19 February:** she has 20 minutes: five slides, then questions, mostly about why Reef shouldn't just buy something. Margot sums up.
- **The answer:** yes, but only the design money is released until the first review says go.

</details>

## 3. Mobilise

*22 February to 4 March 2027. Tracked as project PRJ0010112 in ServiceNow, with the money in the finance system.*

| | |
| --- | --- |
| **Inputs** | The approved demand and budget |
| **Activities** | Name a project manager, open the cost code, bring in the team, and plan the work |
| **Roles** | Ravi Menon, delivery director: runs the project management office (PMO), and picks the project manager<br>Petra Novak, project manager: the plan, team, dates and risks<br>Ingrid Solano, head of finance: the money<br>Team managers and procurement: the people<br>Grace: signs the plan |
| **Outputs** | The project plan and list of risks<br>The team<br>Cost code GRP-2714 |
| **Gate** | The head of finance releases the money for the design, on 24 February<br>The sponsor signs the project plan, on 4 March |

Who answers to whom:

```mermaid
flowchart BT
  eng["In-house engineers"] --> tm["Their team managers"]
  eng -. "daily work" .-> petra["Petra Novak, project manager"]
  con["Contractors"] -. "for the contract" .-> petra
  petra --> ravi["Ravi Menon, delivery director"]
  petra -. "the project" .-> grace["Grace Lim, sponsor"]
  grace -. "money and result" .-> ic["Investment committee"]
  grace --> cio["Chief information officer"]
  ravi --> cio
  cio --> ceo["Group chief executive"]
```

A solid line is who someone reports to. A dotted line is who they answer to for this project. Reef's [accountability page](https://github.com/euginevd/reef-architecture/blob/main/compliance/accountability.md) sets the chief information officer's line. It doesn't cover Grace's or Ravi's, so those follow what's usual in a large company, for this example only.


<details>
<summary>How it went</summary>

- **Project manager:** the demand reaches the PMO, and at its weekly intake meeting Ravi picks Petra. The PMO turns the demand into a project and sets how it reports.
- **Cost code:** Grace owns it, and people's time and invoices are charged to it. The A$60,000 a year to run goes in her yearly budget.
- **Team:** Petra lists the skills she needs. Team managers release their engineers for set dates. Procurement runs a small tender between three firms for two senior developers, about A$152,000.
- **Buying:** Petra raises a purchase requisition, and Grace approves it. It becomes a purchase order, and finance pays an invoice only when it matches the order and the work is done. Claude, sign-in and code storage come through suppliers Reef already uses.
- **Meetings:** Grace and Petra catch up every week. Petra reports monthly, and the PMO checks the money, dates and risks before the small steering committee meets.

The money comes in three parts ([the sums](business.md#worth-it)):

| Part | Amount | Released |
| --- | --- | --- |
| Design | A$60,000 | 24 February |
| Build and test | A$257,000 | After the first review says go |
| Allowance for surprises | A$63,000 | Only if the steering committee agrees |

</details>

The architecture review board checks designs. Some companies call it a design authority, or a technical design authority. The change advisory board is a different group: it approves changes to live systems.

## 4. Design

*5 March to 1 April 2027. Tracked in the project plan, with every requirement in one log.*

| | |
| --- | --- |
| **Inputs** | The business requirements<br>The plan<br>The choice to build |
| **Activities** | Agree the detailed requirements, draw the design, compare options, try the risky parts, and have it checked |
| **Roles** | Sam Rivera, solution architect: owns the design and pulls the pack together<br>Imogen Hale, solution security architect: writes the threat model with Sam<br>Hugo Lindqvist, cloud security architect: signs the threat model<br>Leila Brandt, privacy officer: signs the privacy assessment<br>Noor Whitfield, model owner: presents the AI assessment<br>Owen Takahashi, supplier relationship owner: fills in the supplier check<br>Farid Nolan, chief risk officer: signs the AI and supplier checks<br>Alex: chairs the review board |
| **Outputs** | One signed design pack:<br>the [solution design](design.md), with its diagrams<br>the [decision records](../decisions/README.md) for the big choices<br>the [threat model](../threat-model.md)<br>the [privacy](privacy.md), [AI](impact.md) and [supplier](supplier.md) checks<br>the signed requirements log |
| **Gate** | The architecture review board signs the design on 1 April: go, with the three conditions below<br>The same day it signs GEX-13, so the build can start off the landing zone. It's good until 30 September |

Three must-fix conditions, which have to close before go-live:

| Condition | Owner | Due |
| --- | --- | --- |
| Claude runs in Sydney and Melbourne, through Amazon Bedrock, and passes the same tests there | Sam Rivera | 30 April 2027 |
| The kill switch is tested, and people carry on by hand | Noor Whitfield | 14 May 2027 |
| arch-desk moves onto Reef's landing zone. Until then it holds made-up designs only, under [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), the exception for running off it | Grace Lim | 16 July 2027 |


<details>
<summary>How it went, week by week</summary>

| When | What happens |
| --- | --- |
| 5 March | Sam sends a short questionnaire: goals, users, data, the systems it touches, and limits. Grace's team fills it in. The same day, Farid signs the supplier check |
| 9 March | Kickoff. Sam goes through the answers with everyone who has a say |
| 10 to 12 March | Three workshops, of an hour or two each: how people will use it, data and systems, then security and running it. Anyone who can't come gets a one-on-one, or fills in the template |
| 15 March | It all lands in the requirements log, and Grace and the team leads sign it off. Only then does Sam start drawing |
| 18 March | The board takes an early look at the high-level design. It's advice, not a yes |
| 18 to 25 March | The detailed design, with the checks beside it. Leila signs on 23 March. Noor takes the AI assessment to the model risk committee on 24 March, and Farid signs it for the build only. Hugo signs the threat model on 25 March |
| 25 March | The design pack goes to the board's members, a week ahead |
| 1 April | The first review |

</details>


<details>
<summary>How Sam puts a design together</summary>

1. **Starts from what's there:** the signed requirements, then Reef's [blueprints](https://github.com/euginevd/reef-architecture/blob/main/blueprints/README.md), patterns, standards and past decisions. For arch-desk that's the [web app blueprint](https://github.com/euginevd/reef-architecture/blob/main/blueprints/web-app.md) with its AI part.
2. **Fills the gaps:** Amazon's guidance, the suppliers' documents, the security, data and platform teams, and what he has learnt on other projects.
3. **Compares:** two or three options for each big choice, with a decision record saying why one won.
4. **Tries the risky parts:** in a small Amazon sandbox account, with made-up data, such as whether Claude on Amazon Bedrock reads a design well enough. Everywhere else in the cloud he can look, but not change anything.
5. **Draws and writes:** diagrams in a tool like Lucidchart, Visio or draw.io, and the words on Reef's [solution design form](https://github.com/euginevd/reef-architecture/blob/main/templates/solution-design.md).
6. **Hands over:** once the board signs, the pack goes to the engineers. They build and test it, and Sam checks that what they built matches.

</details>


<details>
<summary>How the review works</summary>

1. **Book it:** Sam raises a review request in ServiceNow for the board's next meeting. It meets every two weeks.
2. **Send it:** the design pack goes to the members a week ahead.
3. **Present it:** about ten slides, then Reef's review questions. Most of the time goes on where Claude runs, and how to switch it off.
4. **The answer:** go, go with conditions, or not yet. Alex sums up.
5. **Write it down:** the minutes, and each condition with an owner and a date.

Tess Moroney, the head of cloud, and Hugo are there too. arch-desk goes to the board like any other design, because it can't review itself. Once it's live, later projects go through arch-desk first. When the reviewer signs there, arch-desk makes an evidence pack: the design, the findings and the decision in one file. This project ends its design phase with the signed design pack only.

</details>

## 5. Build and test

*From 6 April 2027, for about 16 weeks. That's the developers' 80 days each. Tracked as issues on the team's board, with the money and dates in ServiceNow. It isn't finished.*

| | |
| --- | --- |
| **Inputs** | The signed design pack and its conditions<br>The build money, released after the first review |
| **Activities** | Build in two-week blocks, review every change, test each piece, fix the faults, and write the support guides |
| **Roles** | Petra: runs it<br>The engineers and contractors: build and test it<br>Sam: checks the build matches the design<br>Security engineer: attacks it<br>Noor: closes the kill switch condition<br>Grace: tries it, and accepts the results |
| **Outputs** | The code and its automatic tests<br>Dated test results<br>Support guides<br>The three conditions, closed |
| **Gate** | Grace signs the test results. Not signed yet |

**So far:** [Status](../../README.md#status-and-limitations) says what works today, and [Requirements](../requirements.md) has what's been measured. All three conditions are open.

<details>
<summary>How it runs, from day one</summary>

| When | What it looks like |
| --- | --- |
| Day one | The contractors get their logins. The team asks the platform team for three accounts, `arch-dev`, `arch-test` and `arch-prod`, but Reef's landing zone isn't due until 30 June. So the build starts in its own containers, with made-up designs only, and calls Claude from the sandbox account. The board signed GEX-13 for this on 1 April. The repo is set up so nothing goes in without passing tests and a second person's yes |
| Weeks 1 and 2 | An almost empty app goes through the pipeline and starts up: someone signs in with their work login and sees a page. Every later change takes the same road |
| Weeks 3 to 12 | Two-week blocks. Each ends with Grace trying something that works: sending in a design, then the AI reviewers, then signing. Claude in Australia is due by 30 April, and the kill switch by 14 May |
| Weeks 13 to 15 | The landing zone opens. arch-desk moves into `arch-dev` and `arch-test` by 16 July, and the third condition closes |
| Weeks 14 to 16 | Full testing in `arch-test`, then Grace's team tries it. The next version of Claude Sonnet that Amazon keeps in Australia gets the same tests |

**How one change gets in:** a developer picks up an issue, makes the change on a branch and opens a pull request. The pipeline runs the tests and looks for leaked secrets and known holes. Someone else reads it and says yes. It goes to dev by itself, then to test once it works there. Until the landing zone opens, both are containers kept apart from each other. Nobody changes a cloud account by hand.

**The next model:** Sonnet 5.5 could end from [28 September 2027](https://github.com/euginevd/reef-architecture/blob/main/docs/costs.md#31-published-dates), about a month after go-live. Amazon gives six months' notice, and none has come. The team still tests the next one now, so it can switch without a rush.

**Kinds of testing:**

| Test | Who | What it shows |
| --- | --- | --- |
| Automatic tests | The developers, on every change | Each part works, and nothing old broke |
| The AI's accuracy | The team, on made-up designs | It finds the serious problems, with few false alarms ([Testing](../testing.md)) |
| Attacks | Security engineer | It can't be tricked, and nobody sees what they shouldn't |
| Speed and size | The developers | A draft within 30 minutes, with ten reviews at once |
| Recovery | Cloud engineer | A backup can be restored |
| People trying it | Grace's architects and one project team | It does the job they asked for |

**When something's wrong:** the fault becomes an issue with a level. Serious ones are fixed and tested again before go-live. Grace can accept a small one, with a date to fix it.

**Along the way:** the steering committee sees the spending every month. A change to the design goes back to the review board.

</details>

## 6. Transition

*About 4 weeks after the build. Tracked as a normal change in ServiceNow. It hasn't started, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | The tested system and its results<br>The support guides |
| **Activities** | Train people, hand over to support, pass the second review, and go live |
| **Roles** | Petra: the go-live plan and the change request<br>The support team, not named yet: learns to run it<br>The model risk committee: decides whether the AI can be used<br>Alex: chairs the second review<br>The change advisory board: says when it goes in |
| **Outputs** | The signed [go-live checklist](golive.md)<br>The approved change<br>A live system, with an owner and a support team |
| **Gate** | Alex signs the checklist, for the review board<br>The change advisory board approves the change. Neither has happened |

<details>
<summary>How it will run</summary>

- **Training:** an hour for architects, on reading the findings and signing. A short guide for project teams, on sending in a design.
- **Handover:** the support team works beside the builders for two weeks, and uses the guides to fix practice faults. It isn't handed over until they can.
- **AI model:** the team goes live on whichever tested version of Sonnet has longer to run.
- **Second review:** Petra sends the checklist a week ahead, with proof for each answer. The board checks it was built as approved. Nothing goes live while a must-fix condition is open.
- **Change request:** the change advisory board asks when it goes in, who's watching and how to go back.
- **The day:** it goes in on a quiet morning. The team checks that sign-in, one review and one signature work. If one doesn't, they [go back a version](../releases.md#2-go-back) and try again another day.
- **First weeks:** one project team starts, then everyone. For four weeks the builders stay on to help, with a short catch-up each day. Then the contractors finish.

</details>

## 7. Operate

*From go-live, year after year. Tracked as incidents and changes in ServiceNow. It hasn't started, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | The live system<br>The support guides |
| **Activities** | Fix faults, patch it, check access, test recovery, watch the cost, and review it every year |
| **Roles** | Grace: owns it, and pays from her yearly budget<br>The support team: answers when it breaks<br>Noor: watches the AI<br>Owen: watches the suppliers |
| **Outputs** | Incident and change records<br>Dated test results<br>The new sign-offs beside the old ones |
| **Gate** | Every year Grace decides to keep it, replace it or retire it |

<details>
<summary>What happens, and how often</summary>

| When | What |
| --- | --- |
| Any day | A fault comes in as an incident, and support fixes it or calls the engineers. A serious one gets a review afterwards. A leak has its own [runbook](../incidents/leak-or-break-in.md) |
| Any day | Known holes are patched within Reef's times: 48 hours for a critical one, and a month for most ([STD-049](https://github.com/euginevd/reef-architecture/blob/main/standards/std-049-vulnerability-management.md)) |
| When needed | A change goes back through the change advisory board. A new version of Claude passes the team's own tests first, and the team starts on one at least six months before the old one could end |
| Every month | Grace sees the cost against the A$60,000 a year. Alerts go out before the budget is gone |
| Every quarter | Managers check who has which role |
| Every year | The kill switch and a full restore are tested. The model risk committee looks at the AI again, and the supplier and privacy checks are signed again |
| About six months in | Grace tells the investment committee whether reviews got faster |

The project itself closes once the first weeks are over. Petra hands back what's left of the budget, and writes up what was learnt.

</details>

## 8. Retire

*About 3 months, once Reef chooses to stop using it. Tracked as a small project in ServiceNow. No date is set, so this is how it will run.*

| | |
| --- | --- |
| **Inputs** | The choice to retire it, such as when a product on sale does the whole job |
| **Activities** | Move people off, keep or destroy the records, cut access, and close the costs |
| **Roles** | Grace: decides, and signs that it's done<br>The support team: switches it off<br>Leila: checks what's kept and what's destroyed<br>Owen: ends the contracts<br>Ingrid's team: closes the cost code |
| **Outputs** | Proof that the data and access are gone<br>The signed decisions, in Reef's archive<br>The system marked as retired<br>What was learnt |
| **Gate** | The change advisory board approves the switch-off<br>Grace signs the proof |

<details>
<summary>How it will run</summary>

1. **Tell people:** the date, and where to send designs instead. No new designs go in after that, and open reviews are finished.
2. **Keep what's needed:** signed decisions and the audit log move to Reef's archive, where people can still read them. A few are opened to check they work.
3. **Switch it off:** first for two weeks with nothing deleted, in case someone still needs it.
4. **Destroy the rest:** designs, messages, staff details and backups are deleted once their time is up, and the keys with them.
5. **Cut access:** sign-in, the GitHub connection and the AI agents' identities are removed, and the three accounts are closed.
6. **Close the costs:** Owen ends what was only for arch-desk, and finance closes the cost code.
7. **Update the records:** Reef's register, its AI list and its supplier list.

</details>
