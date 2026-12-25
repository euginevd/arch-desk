# Supplier risk assessment

- **Number:** Not known yet
- **Owner:** Owen (supplier relationship owner)
- **Status:** Accepted
- **Signed by:** Farid (chief risk officer), 5 March 2027, with conditions
- **Good until:** 4 March 2028
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/supplier.md). It's for the Design phase of the [journey](README.md#4-design). There are two suppliers: Anthropic, which makes Claude, and [Amazon Web Services](#amazon-web-services), which would run it for Reef.*

*Reef would reach Claude through Amazon Bedrock, in Sydney and Melbourne, so its contract is with Amazon Web Services. That isn't connected yet, and today's demo calls Anthropic directly. The first part checks Anthropic's direct service, and the second checks Amazon's.*

*From both suppliers' public pages, read on 25 December 2026. Nobody contacted either one. "Not stated" means the pages linked here don't say.*

## Service

The AI models behind every agent in arch-desk. Design reviews at Reef would rely on it.

## Material or not

No. None of Reef's critical operations relies on arch-desk, and people can review a design by hand.

## Data

- **What:** the text of designs, and questions to the assistant. Confidential at Reef, and made up in the demo.
- **At Reef:** processed in Sydney and Melbourne, through Amazon Bedrock.
- **Direct:** stored in the United States. Processing can be held there, or left to run anywhere. There's no Australian choice ([data residency](https://platform.claude.com/docs/en/manage-claude/data-residency)).
- **How long:** deleted within 30 days. What's flagged as misuse can be kept for up to 2 years ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)). An agreement to keep nothing is available on request.

## Security

- **Proof:** its [trust centre](https://trust.anthropic.com) lists SOC 2 Type 2, ISO 27001 and ISO 42001. The SOC 2 report covers 1 October 2025 to 30 September 2026. Reef has to ask for it, and nobody has read it.
- **Encryption:** AES-256 when stored and TLS 1.2 or later when sent ([data processing addendum](https://www.anthropic.com/legal/data-processing-addendum)). Keys held by the customer aren't stated there.

## Behind it

Google Cloud, Amazon Web Services and Microsoft Azure host it, and Cloudflare carries its traffic. The rest are on its [list](https://trust.anthropic.com/subprocessors). The AI is Anthropic's own.

## Contract

What Reef asks for, against Anthropic's standard [terms](https://www.anthropic.com/legal/commercial-terms) and [addendum](https://www.anthropic.com/legal/data-processing-addendum):

| Reef asks for | Anthropic's standard terms | Met? |
| --- | --- | --- |
| Incident notice within 24 hours | Within 48 hours, for personal data | No |
| Audit access | Reports on request. An audit once a year, at the customer's cost | Partly |
| Regulator access | An extra audit if a regulator requires one. Direct access isn't stated | Not known yet |
| Say over subcontractors | Notice of a new one, and 15 days to object | Partly |
| Data returned | Returned on request and deleted within 30 days of the end | Yes |
| No training on the data | Not allowed | Yes |

Also: no uptime promise is stated, its liability is mostly limited to a year's fees, and it can end the contract with 30 days' notice. California law applies.

## Dependence

Reef already uses Claude Code, and its approved AI models include Claude through Amazon Web Services ([Technology](https://github.com/euginevd/reef-architecture/blob/main/docs/technology.md)). A problem at Anthropic could touch all of them.

## Exit plan

- **Where:** not known yet. Moving to Amazon Bedrock changes who runs the models, but they're still Anthropic's. Leaving Claude means another model that passes the same tests ([Architecture 6](../architecture.md#6-models)).
- **How long:** not known yet. Anthropic gives at least [60 days' notice](https://platform.claude.com/docs/en/about-claude/model-deprecations) before it retires a model.
- **Last rehearsed:** not known yet. No rehearsal is recorded.

## Amazon Web Services

Already on Reef's [register](https://github.com/euginevd/reef-architecture/blob/main/risk/service-providers.md#sup-01). It would run Claude through Amazon Bedrock, and arch-desk's accounts.

- **Data:** what's sent and what comes back isn't used for training or shared with the model's maker ([Bedrock questions](https://aws.amazon.com/bedrock/faqs/)). Sonnet 5.5 can be [kept to Sydney and Melbourne](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html).
- **Encryption:** always on, when sent and when stored. Reef can use its own keys, and a private connection.
- **Proof:** Bedrock is on the list assessed for Australian Government data [up to PROTECTED](https://aws.amazon.com/compliance/services-in-scope/IRAP/). Nobody has read its reports.
- **Uptime:** money back below [99.9% a month](https://aws.amazon.com/bedrock/sla/).

| Reef asks for | Amazon's standard [data processing addendum](https://d1.awsstatic.com/legal/aws-dpa/aws-dpa.pdf) | Met? |
| --- | --- | --- |
| Incident notice within 24 hours | "Without undue delay", with no number of hours | Not yet |
| Audit access | Outside auditors' reports, on request | Partly |
| Regulator access | Not checked | Not known yet |
| Say over subcontractors | At least 30 days' notice of a new one | Partly |
| No training on the data | Not used for training | Yes |

Owen (supplier relationship owner) asks for the 24 hours in Reef's own contract, and checks regulator access and how data is returned.

## Result

Approved with conditions.

- **Direct service:** made-up designs only. The data leaves Australia, which [STD-001](https://github.com/euginevd/reef-architecture/blob/main/standards/std-001-residency.md) doesn't allow, and incident notice takes twice as long as Reef asks.
- **Through Amazon Bedrock:** this is what Reef would use. The gaps in Amazon's contract are closed before a real design goes in.
