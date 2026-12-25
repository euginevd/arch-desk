# Business requirements document

- **Number:** Not known yet
- **Owner:** Reef's enterprise architect
- **Status:** Draft
- **Signed by:** Nobody yet
- **Good until:** Not known yet
- **Project:** arch-desk
- **Company:** Group

*A worked example for Reef Financial Group, which is made up. It uses the headings in Reef's [template](https://github.com/euginevd/reef-architecture/blob/main/templates/requirements.md). It's for the Need step of the [journey](README.md#need).*

## Part 1. What's needed

### Need

Reef's architects spend most of their review time on reading, checking and writing up, not on judgement ([Context 2](../context.md#2-drivers)). If nothing changes:

- Designs wait in a queue, and project teams wait with them.
- Two reviewers can give two answers to the same design.
- A year later, the reasons for a decision are hard to find.

### Must have

1. Reviews a whole design: security, data, integration, resilience and cost.
2. Checks it against Reef's own principles, standards and patterns. Each finding names the rule and the place in the design.
3. Leaves the decision to a named person, who signs it.
4. Keeps a record of each decision that nobody can change.
5. Stores and processes designs in Sydney and Melbourne only, AI model included ([STD-001](https://github.com/euginevd/reef-architecture/blob/main/standards/std-001-residency.md)).
6. Lets staff sign in with Microsoft Entra ID.

### Nice to have

1. A draft within 30 minutes of a complete design.
2. Ten reviews at once.
3. Tests an AI system before go-live, from the same design.

### Data

Solution designs and staff names. Reef's class for both is Confidential. No customer data.

### How critical

Recovery tier: Standard, from Reef's [entry for arch-desk](https://github.com/euginevd/reef-architecture/blob/main/systems/arch-desk.md). None of Reef's critical operations relies on it, because people can review a design by hand.

### Limits

- **Budget:** A$60,000 a year to run, a made-up figure from the same entry. The cost to build is not known yet.
- **Dates:** not known yet.
- **Rules:** Reef's [principles and standards](https://github.com/euginevd/reef-architecture/blob/main/docs/standards.md), and its [AI policy](https://github.com/euginevd/reef-architecture/blob/main/policies/pol-002-responsible-ai.md).

### Worth it

- **Cost over three years:** A$180,000 to run. The cost to build is not known yet.
- **What Reef gets back:** less time reading and writing up, the same checks on every design, and reasons an auditor can follow. Nobody has measured the time saved yet.

### Buy or build

**Result:** neither product can do this job today. ArchitectureAI may fit, but it isn't on sale yet. Seezo doesn't fit, because it reviews security only. arch-desk is designed to meet every must have, but it isn't finished: its AI model isn't connected in Australia yet.

This is a desk comparison of public pages, read on 25 December 2026. Nobody contacted a vendor or tried a product. "Not stated" means the pages linked here don't say, not that the product can't do it.

| Must have | Seezo ([product](https://seezo.io/), [price](https://aws.amazon.com/marketplace/pp/prodview-clxugwcqh2r5o)) | [ArchitectureAI](https://www.architectureai.tech/) | arch-desk, built here |
| --- | --- | --- | --- |
| 1. Whole design | No. Security only | Yes: business, data, application, technology and risk | Yes |
| 2. Reef's own rules | Yes, its security ones | Yes | Yes |
| 3. A person signs | Not stated | A person accepts or rejects each finding. Signing isn't stated | Yes |
| 4. Locked record | Citations and a history of each run. Locked isn't stated | Planned for the first release | Yes |
| 5. Sydney and Melbourne only | Not stated | One home region is planned. Australia isn't stated | By design, through Amazon Bedrock. Not connected yet ([Requirements](../requirements.md#location)) |
| 6. Entra ID sign-in | Not stated | Single sign-on is planned. Entra ID isn't stated | Built, not tried on a real tenant |
| Price | US$75,000 a year for 500 scans | Free while it's tested. After that, not stated | A$60,000 a year to run |
| Can Reef use it now? | Yes, it's on sale | No, there's a waitlist | Not yet, it's being built |
| **Fits?** | **No** | **May fit, once it's on sale** | **Yes by design, once 5 is connected** |

Two others came up, and weren't compared in full:

- **[SAP LeanIX](https://help.sap.com/docs/leanix/ea/ai-assisted-architecture-guidance):** its AI guidance looks at the list of applications an organisation runs, not at one new design.
- **[A sample from Amazon Web Services](https://github.com/aws-samples/sample-intelligent-architecture-review):** free code that checks a design document against an organisation's own standards. It's a demonstration, not a product with support, but it's the closest thing to a head start.

**Late:** [PRI-003](https://github.com/euginevd/reef-architecture/blob/main/principles/pri-003-buy-first.md) asks for this before anything is built. arch-desk was built first.

**Open for the review board:**

- Is it worth waiting for ArchitectureAI, or looking again before go-live?
- PRI-003 says to build only what sets a company apart or keeps control of Restricted data. Designs are Confidential, so which reason applies here?

### Who agreed

Nobody yet. The enterprise architect is the business owner, and hasn't signed.

## Part 2. Scoring the answers

Skipped. No tender has been run and nothing is being bought.
