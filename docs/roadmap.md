# Roadmap

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

arch-desk grows in three stages: a core review an organisation can trust, then testing and proof, then links to the rest of the business and a plan across every system.

The stages and their order are *proposed*. There are no dates. A stage starts once the one before it works.

![A new team or a new job arrives at each stage. What each team can do · three stages](images/roadmap.svg)

Everything else in the tables is part of the app every team shares, a link to another tool or a deployment option.

## 1. First

The core review, available as Skills and as a Container ([Context 1.2](context.md#12-deployment-options)).

| Item | What it does | Why it matters |
| --- | --- | --- |
| Design review | Takes any design, has Architecture Team review it, and drafts a decision record for a person to sign | Architects spend their time on the decision, not the write-up |
| Sign-in and roles | Single sign-on (SSO), with separate roles to submit, review and sign | People use their work login, and each role does only its own job |
| Choice of model | Lets an organisation pick its AI model, including one in its own cloud | A bank decides where its designs are sent |
| Rule sets | Loads the organisation's own rules, with a version on every review | An old decision can be checked against the rules of its day |
| Accuracy scores | Tests each agent on designs with known problems, and keeps the score for each version | An architect can see how far to trust a finding |
| Assistant | Answers questions about designs, rules and decisions, and shows its sources | A project team gets an answer without opening a review |
| Messages | Lets a project team and a reviewer write to each other on a design | A question gets settled before the decision, beside the design it's about |
| Exceptions | Records each one with an owner and an end date, and gives a reminder before it expires | A temporary exception doesn't quietly become permanent |

## 2. Next

Assurance Team tests what was built, and arch-desk keeps track of what was decided. AI assurance and Compliance mapping are built, and so is the first part of Third-party risk. How well their agents do on a real model isn't measured yet.

| Item | What it does | Why it matters |
| --- | --- | --- |
| AI assurance | Tests an AI system before go-live, once its design is approved | The design was sound, and now there's proof the build is too |
| Threat modelling | Builds a full threat model from what the Security reviewer finds | Weak spots are found before anything is built |
| Compliance mapping | Maps findings to the Australian Prudential Regulation Authority's (APRA) standards, the Information Security Manual (ISM) and ASD Essentials, from the Australian Signals Directorate (ASD) | One review answers several sets of rules |
| Traceability | Links each requirement to the design, the control and the proof, in a requirements traceability matrix | An auditor can follow one line from start to finish |
| Impact assessment | Shows which designs and decisions a change would touch | Fewer surprises after a change goes in |
| Health check | Looks each month for old reviews and records still in draft | The records stay true |
| Reporting | Shows open reviews, overdue exceptions and problems that keep coming back. It also counts designs fixed before the build, the days from intake to signature, and how early each design comes in: as an idea, a design or a build already under way | Leaders see where designs get stuck, and what architecture is worth |

## 3. Later

Links to the rest of the business and the Self-hosted option. Portfolio Team is built.

| Item | What it does | Why it matters |
| --- | --- | --- |
| Third-party risk | Built: checks the suppliers a signed design names against the published rules, before go-live. Later: checks material service providers against Cross-industry Prudential Standard (CPS) 230 | A bank has to show it manages the suppliers it relies on |
| Pull request reviews | Reviews a change to a design in Git on its own pull request, and leaves the findings there | A problem gets caught before the change goes in |
| Tool links | Connects to Jira, Confluence and Wiz | Teams keep working where they already are |
| Rule imports | Loads rules from Confluence or SharePoint. GitHub and file upload, zips included, are built | Some organisations don't keep their rules in Git |
| Self-hosted | Runs the containers in an organisation's own cloud. The reference setups for Azure, Amazon Web Services and Google Cloud are retired | Designs and records stay in an account the organisation controls |
| Application portfolio | Portfolio Team lists every application with its owner, cost and technical debt, then plans the order of change ([built](planners.md), not scored yet) | Leaders can see what to keep, improve, replace or retire |
