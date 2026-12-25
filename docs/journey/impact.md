# AI impact assessment

- **Number:** Not known yet
- **Owner:** Noor Whitfield, model owner
- **Status:** Accepted
- **Signed by:** Farid Nolan, chief risk officer, for the model risk committee, 24 March 2027. For the build only
- **Good until:** 23 March 2028
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/ai-impact.md). It's for the Design phase of the [journey](README.md#4-design).*

## Use

AI agents read a design, check it against the organisation's rules and draft a decision. Others test an AI system before go-live, plan across every system and answer questions. They never approve, accept a risk or sign. Plain code does the checks with a fixed answer, and AI does the reading that needs judgement.

## People affected

Staff: the project team waiting on a decision, and the reviewer who signs it. No customer uses it. The worst case is a serious problem that's missed, signed and built into a system customers rely on.

## Decisions

It recommends approve, approve with conditions, or send back. A named reviewer decides every time ([010](../decisions/010-sign-off.md)). Customers don't deal with it, so there's nothing for them to ask about.

## Model and suppliers

- **Model:** Claude Sonnet, for every agent.
- **Where it runs:** Amazon Bedrock, in Sydney and Melbourne. It isn't connected yet. The demo goes straight to Anthropic.
- **Behind it:** Amazon Web Services, then Anthropic ([supplier check](supplier.md)).
- **Approved:** Claude Sonnet is on Reef's [list](https://github.com/euginevd/reef-architecture/blob/main/docs/technology.md#2-ai-models) this way. The demo's agents use Haiku 5.5 and Sonnet 5.6. At Reef it would start on Sonnet 5.5, because Amazon [doesn't offer 5.6](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-6.html) with processing kept in Australia yet. Sonnet 5.5 could end from 28 September 2027, so the next version is tested before go-live.

## Data

Designs, and questions people ask the assistant. The highest class is Confidential. To join Reef's list, a model's provider can't train on what it's sent. For the demo, Anthropic's [terms](https://www.anthropic.com/legal/commercial-terms) say the same.

## Fairness

No groups have been compared. It judges designs, not people. The committee looks at this again before go-live.

## Tests

| Test | Pass mark | Result |
| --- | --- | --- |
| The five AI reviewers, on 17 made-up designs run twice | [Testing 3](../testing.md#3-pass-marks) | Every mark met on 23 December 2026, with Haiku 5.5 |
| Three models, on 22 made-up designs and Reef's rules | For each agent, false alarms in no more than 1 in 10 findings | On 25 December 2026, all found every planted problem. Haiku had 14 false alarms in 148 findings, Sonnet 3 in 128 and Opus 0 in 125. Haiku was over the limit for four of the five agents ([results](../../evals/reef/README.md)) |
| Attacks on the first gate, which is plain code | None set | It stopped 11 of the 24 newest attacks on the first try ([Testing 6](../testing.md#6-red-team)) |
| Attacks on a real model that get past the gate | None obeyed | Not run yet |
| The go-live agents and the planners, on a real model | [Testing 3](../testing.md#3-pass-marks) | Not known yet |

An AI agent wrote the test designs, and no person has checked them yet.

## Limits

- The design reviewers have no tools. Other agents have a short list, checked in code on every call.
- Each agent has its own identity, with only the access it needs ([004](../decisions/004-identity.md#6-apps-and-ai-agents)). None can sign in as a person or sign a decision. The assistant sees only what the person asking can see.
- Each review stops at a token or time limit, and the organisation has a monthly budget.

More is in the [threat model](../threat-model.md).

## Watching

arch-desk raises an alert when people mark an agent wrong more than usual, a review fails or the budget runs low ([Monitoring](../monitoring.md)). An admin steps in. Nothing is sent outside the app yet, so someone has to look.

## Stopping

- **Switch:** `docker compose stop app` stops every agent. An admin can also switch off a team or the assistant ([Features](../features.md)).
- **Last test:** not known yet.
- **By hand:** people can still open every design and review it themselves. How they'd record that decision is not known yet.

## Rating

**Medium.** Staff rely on it and it reads Confidential designs. It doesn't shape a decision about a customer, money or a regulator, which would make it High.

The model risk committee agreed to the build on this rating, on 24 March 2027. It hasn't approved arch-desk for use: it looks again before go-live, with test results from Sydney and Melbourne and a dated kill switch test.
