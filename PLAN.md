# Plan

arch-desk uses artificial intelligence (AI) agents to review architecture designs the way an architecture team would. The agents check each design against the organisation's own rules and draft the decision. A named reviewer signs it. When the design is an AI system, a second team of agents tests what was built before it goes live. A third team plans across every system the organisation runs.

This page says what's built today, what's still planned and the order of work.

## 1. Built and planned

| Part | Built today | Planned |
| --- | --- | --- |
| What it reviews | Any design, up to a person's signature. An AI system, before go-live. Every system at once, as one plan | |
| Agents | Architecture Team's five, Assurance Team's five and Portfolio Team's five, each in its own versioned folder | |
| Rules | The organisation's own, read from its GitHub repo or uploaded as files, and published in the web app | Rules from Confluence or SharePoint |
| Decision | A drafted decision record for each design. Go, go with conditions or no-go for an AI system. A plan for the whole organisation. Signed records are locked | |
| Sign-in | Passkeys, five roles checked by the server, and a demo with one-click sign-in. Single sign-on with Microsoft Entra ID, as code | A try on a real tenant |
| Web app | One app with a portal for project teams, one for reviewers and one for administrators, with Ask the desk, a Portfolio page and a demo | |
| Coding agents | The same design review as skills, tested in Claude Code | |
| Engine | Its own container, with 10 reviews side by side | More kinds of review |
| Where it runs | One machine, with Docker, daily tested backups and a version to go back to | The organisation's own cloud too |

## 2. Scope

**In:** any design, from intake to a signed decision. For AI systems, testing before go-live too, once the design is approved. Later, a plan across all of an organisation's systems.

**Out:**

- **Decisions:** the agents never approve a design, accept a risk or sign.
- **Fixing the design:** they say what has to change, and the project team changes it.

## 3. Goals

- **Faster reviews:** the reviewer opens a design that's already read, checked and written up.
- **One standard:** every design is checked against the same rules in the same way.
- **Proof for auditors:** they can trace a decision to a rule, the evidence and the person who signed.
- **Room to grow:** new agents and teams are added without rebuilding the core.

## 4. Limits every part follows

- **Always a person:** what an agent writes stays marked as a draft until the reviewer signs.
- **Rules are loaded:** each organisation connects its own, and arch-desk ships with none. Every review names the version it used.
- **Code checks first:** plain code tests what has a fixed answer, such as a missing section. Agents handle the judgement.
- **Made-up data only:** the repo holds no real customer data, companies or designs.

## 5. Risks

| Risk | Answer |
| --- | --- |
| A wrong finding gets trusted | Each finding shows its place in the design and the rule it breaks, so the reviewer can check it |
| Someone signs without reading | Open findings and disagreements come first in the draft |
| A design carries planted instructions | The agents treat everything in a design as something to review, never as an instruction |
| A confidential design leaks | The organisation chooses which AI model its designs are sent to |

## 6. Stages

![What each team can do at each stage](docs/images/roadmap.svg)

There are no dates. A stage starts once the one before it works.

1. **First:** design review by Architecture Team, as skills and as a container.
2. **Next:** Assurance Team, which tests what was built, and threat modelling.
3. **Later:** Portfolio Team, which is built and not scored yet.

These have no steps yet: traceability, impact assessment, health check, reporting, third-party risk, pull request reviews, tool links and rule imports.

## 7. Steps

One GitHub issue for each step holds what to build and its "Done when". Steps run in order.

### Repo

| Step | What it does |
| --- | --- |
| [ARC-01](https://github.com/euginevd/arch-desk/issues/71) | Clean up (done) |
| [ARC-02](https://github.com/euginevd/arch-desk/issues/72) | Move the code into the new folders (done) |
| [ARC-03](https://github.com/euginevd/arch-desk/issues/73) | Write the docs (done) |
| [ARC-04](https://github.com/euginevd/arch-desk/issues/74) | Check the full history for keys and private notes (done) |

### Core

| Step | What it does |
| --- | --- |
| [ARC-06](https://github.com/euginevd/arch-desk/issues/76) | Split the core from Assurance Team (done) |
| [ARC-07](https://github.com/euginevd/arch-desk/issues/77) | Define the formats (done) |
| [ARC-08](https://github.com/euginevd/arch-desk/issues/78) | Store designs, findings, exceptions and records (done) |
| [ARC-09](https://github.com/euginevd/arch-desk/issues/79) | Give the engine its own container (done) |
| [ARC-10](https://github.com/euginevd/arch-desk/issues/80) | Load rules from a Git repo or a folder (done) |
| [ARC-11](https://github.com/euginevd/arch-desk/issues/81) | Take in any design (done) |
| [ARC-12](https://github.com/euginevd/arch-desk/issues/82) | Add the five roles (done) |

### Agents

| Step | What it does |
| --- | --- |
| [ARC-13](https://github.com/euginevd/arch-desk/issues/83) | Load agents from their own folders (done) |
| [ARC-14](https://github.com/euginevd/arch-desk/issues/84) | Choose a model (done), with a second provider ([retired](https://github.com/euginevd/arch-desk/issues/121)) |
| [ARC-15](https://github.com/euginevd/arch-desk/issues/85) | Write the test designs (done) |
| [ARC-16](https://github.com/euginevd/arch-desk/issues/86) | Build the Security reviewer (done) |
| [ARC-17](https://github.com/euginevd/arch-desk/issues/87) | Build the Domain reviewer (done) |
| [ARC-18](https://github.com/euginevd/arch-desk/issues/88) | Build the Solution reviewer (done) |
| [ARC-19](https://github.com/euginevd/arch-desk/issues/89) | Build the Enterprise reviewer (done) |
| [ARC-20](https://github.com/euginevd/arch-desk/issues/90) | Build the Chief reviewer (done) |
| [ARC-21](https://github.com/euginevd/arch-desk/issues/91) | Score every agent and gate releases (done) |

### Web app

| Step | What it does |
| --- | --- |
| [ARC-22](https://github.com/euginevd/arch-desk/issues/92) | Copy the design and add the logo (done) |
| [ARC-23](https://github.com/euginevd/arch-desk/issues/93) | One app, the menu and Settings (done) |
| [ARC-24](https://github.com/euginevd/arch-desk/issues/94) | Build Home and Designs (done) |
| [ARC-25](https://github.com/euginevd/arch-desk/issues/95) | Build the review page (done) |
| [ARC-26](https://github.com/euginevd/arch-desk/issues/96) | Build Decisions (done) |
| [ARC-27](https://github.com/euginevd/arch-desk/issues/97) | Build Agents, Standards and the last Settings sections (done) |
| [ARC-28](https://github.com/euginevd/arch-desk/issues/98) | Build Ask the desk (done) |
| [ARC-29](https://github.com/euginevd/arch-desk/issues/99) | Add the demo (done) |
| [ARC-30](https://github.com/euginevd/arch-desk/issues/100) | Mark findings right or wrong (done) |

### Skills

| Step | What it does |
| --- | --- |
| [ARC-31](https://github.com/euginevd/arch-desk/issues/101) | Package the reviews as skills (done) |
| [ARC-32](https://github.com/euginevd/arch-desk/issues/102) | Load a skill's draft for signing (done) |

### Release

| Step | What it does |
| --- | --- |
| [ARC-33](https://github.com/euginevd/arch-desk/issues/103) | Add single sign-on (done) |
| [ARC-34](https://github.com/euginevd/arch-desk/issues/104) | Close the security gaps (done) |
| [ARC-35](https://github.com/euginevd/arch-desk/issues/105) | Add monitoring, budgets and the administrator's Home (done) |
| [ARC-36](https://github.com/euginevd/arch-desk/issues/106) | Add backups, releases that go back and incident guides (done) |
| [ARC-37](https://github.com/euginevd/arch-desk/issues/107) | Publish the containers (written, retired before publishing) |
| [ARC-38](https://github.com/euginevd/arch-desk/issues/108) | Check the requirements (done) |
| [ARC-39](https://github.com/euginevd/arch-desk/issues/109) | Review the three Reef designs (retired) |

### Assurance

| Step | What it does |
| --- | --- |
| [ARC-40](https://github.com/euginevd/arch-desk/issues/110) | Build the lead and test analysts |
| [ARC-41](https://github.com/euginevd/arch-desk/issues/111) | Build the remediation analyst and the retest |
| [ARC-42](https://github.com/euginevd/arch-desk/issues/112) | Draft and sign the go-live decision |
| [ARC-43](https://github.com/euginevd/arch-desk/issues/113) | Build Compliance mapping |
| [ARC-44](https://github.com/euginevd/arch-desk/issues/114) | Build Threat modelling |
| [ARC-45](https://github.com/euginevd/arch-desk/issues/115) | Remove the six old agents |

### Self-hosted

| Step | What it does |
| --- | --- |
| [ARC-46](https://github.com/euginevd/arch-desk/issues/116) | Reference setups for Azure, AWS and Google Cloud (retired) |

### Portfolio

| Step | What it does |
| --- | --- |
| [ARC-47](https://github.com/euginevd/arch-desk/issues/117) | Load the list of systems (done) |
| [ARC-48](https://github.com/euginevd/arch-desk/issues/118) | Build the application, technology and cost planners (built, and now one portfolio planner) |
| [ARC-49](https://github.com/euginevd/arch-desk/issues/119) | Build the roadmap and lead planners (done, and now one lead planner) |
| [ARC-50](https://github.com/euginevd/arch-desk/issues/120) | Add the Portfolio page and signing (done) |
