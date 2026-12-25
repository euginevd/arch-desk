# Business requirements document

- **Number:** Not known yet
- **Owner:** Grace (enterprise architect)
- **Status:** Accepted
- **Signed by:** Grace (enterprise architect), 12 February 2027
- **Good until:** The need changes
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up. It uses the headings in Reef's [template](https://github.com/euginevd/reef-architecture/blob/main/templates/requirements.md). It's for the Business case phase of the [journey](README.md#2-business-case).*

## Part 1. What's needed

### Need

Reef Financial Group runs a bank, a travel insurance business and a health fund, and every new design goes to the same small group of architects. Designs wait in a queue, and the answer can depend on who reviews it. Grace (enterprise architect) asked for a faster, more consistent way to review designs, with a person still signing every decision.

Most of the architects' review time goes on reading, checking and writing up, and a year later the reasons for a decision are hard to find ([Context 2](../context.md#2-drivers)).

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

- **Budget:** A$380,000 to build and A$60,000 a year to run ([the sums](#worth-it)).
- **Dates:** the first review on 1 April 2027. Go-live is not known yet.
- **Rules:** Reef's [principles and standards](https://github.com/euginevd/reef-architecture/blob/main/docs/standards.md), and its [AI policy](https://github.com/euginevd/reef-architecture/blob/main/policies/pol-002-responsible-ai.md).

### Worth it

An estimate for the worked example, in Australian dollars:

| Work | Days | Day rate | Cost |
| --- | --- | --- | --- |
| Solution architect | 40 | A$1,448 | A$57,920 |
| Two senior engineers, 80 days each | 160 | A$950 | A$152,000 |
| Platform engineer | 40 | A$1,050 | A$42,000 |
| Security engineer | 25 | A$1,075 | A$26,875 |
| Testing, the AI's accuracy included | 40 | A$950 | A$38,000 |
| Allowance for surprises, 20% | | | A$63,359 |
| **To build** | | | **A$380,154, or about A$380,000** |
| To run for three years, at A$60,000 a year | | | A$180,000 |
| **Three years in all** | | | **About A$560,000** |

- **Rates:** the middle of the Sydney ranges in [Re:Sourced's 2026 guide](https://www.resourced.com.au/articles/contractor-day-rates-australia-guide-2026), which leave out GST. The architect's is the Australian average for a cloud architect from [Talent](https://www.talentinternational.com/blog/top-tech-contractor-day-rates-australia/). The engineers' rate is the guide's one for senior developers, and the platform engineer's is the one for cloud engineers. Testing uses the developer rate, because neither gives one. Read on 25 December 2026.
- **Days:** our own estimate. Reef's own people on the team are counted at the same rates, apart from the project manager and the tech lead. They're on Reef's staff, and no project pays for them in this example. Time in meetings and reviews isn't counted.
- **Running:** a made-up figure, from Reef's [entry for arch-desk](https://github.com/euginevd/reef-architecture/blob/main/systems/arch-desk.md).
- **What Reef gets back:** less time reading and writing up, the same checks on every design, and reasons an auditor can follow. Nobody has measured the time saved yet.

### Buy or build

**Result:** neither product can do this job today. ArchitectureAI may fit, but it isn't on sale yet. Seezo doesn't fit, because it reviews security only. Building arch-desk would meet every must have.

This is a desk comparison of public pages, read on 25 December 2026. Nobody contacted a vendor or tried a product. "Not stated" means the pages linked here don't say, not that the product can't do it.

| Must have | Seezo ([product](https://seezo.io/), [price](https://aws.amazon.com/marketplace/pp/prodview-clxugwcqh2r5o)) | [ArchitectureAI](https://www.architectureai.tech/) | Build arch-desk |
| --- | --- | --- | --- |
| 1. Whole design | No. Security only | Yes: business, data, application, technology and risk | Yes |
| 2. Reef's own rules | Yes, its security ones | Yes | Yes |
| 3. A person signs | Not stated | A person accepts or rejects each finding. Signing isn't stated | Yes |
| 4. Locked record | Citations and a history of each run. Locked isn't stated | Planned for the first release | Yes |
| 5. Sydney and Melbourne only | Not stated | One home region is planned. Australia isn't stated | Yes, with Claude through Amazon Bedrock |
| 6. Entra ID sign-in | Not stated | Single sign-on is planned. Entra ID isn't stated | Yes |
| Price | US$75,000 a year for 500 scans, or about A$115,000 | Free while it's tested. After that, not stated | About A$380,000 to build, then A$60,000 a year |
| Can Reef use it now? | Yes, it's on sale | No, there's a waitlist | No, it has to be built first |
| **Fits?** | **No** | **May fit, once it's on sale** | **Yes, by plan** |

The Australian price uses the Reserve Bank's [rate](https://www.rba.gov.au/statistics/frequency/exchange-rates.html) for 24 December 2026, A$1 to US$0.6519. Over three years Seezo would cost about A$345,000, which is less than building, but it does only part of the job.

Two others came up, and weren't compared in full:

- **[SAP LeanIX](https://help.sap.com/docs/leanix/ea/ai-assisted-architecture-guidance):** its AI guidance looks at the list of applications an organisation runs, not at one new design.
- **[A sample from Amazon Web Services](https://github.com/aws-samples/sample-intelligent-architecture-review):** free code that checks a design document against an organisation's own standards. It's a demonstration, not a product with support, but it's the closest thing to a head start.

**What the review board said:** build, because nothing on sale covers the whole job. Look again when ArchitectureAI goes on sale. [PRI-003](https://github.com/euginevd/reef-architecture/blob/main/principles/pri-003-buy-first.md) says to build only what sets a company apart or keeps control of Restricted data, and designs are Confidential, so the board wrote its reason down.

### Who agreed

- **The requirements:** Grace (enterprise architect), 12 February 2027.
- **Building it:** Alex (enterprise security architect), for the architecture review board, 18 February 2027.
- **The money:** Margot (investment committee's chair), for the investment committee, 19 February 2027.

## Part 2. Scoring the answers

Skipped. No product is being bought, so there were no answers to score. The [contractors](README.md#3-mobilise) go through their own small tender.
