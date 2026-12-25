# Go-live checklist

- **Number:** Not known yet
- **Owner:** Grace Lim, enterprise architect
- **Status:** Draft
- **Signed by:** Nobody yet. Alex Reid, enterprise security architect, signs it
- **Good until:** Not known yet
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/go-live.md). It's for the last step of the [journey](README.md#go-live).*

**The answer so far: not yet.** The conditions from the first review are open, and much of what's below isn't tested.

## Built as approved

Not known yet. The second review compares it with the [solution design](design.md).

## Must-fix conditions

Three, from the [first review](README.md#first-review). All are open.

## Approvals and assessments

| What | Link and date, or why not |
| --- | --- |
| Threat model | [Written](../threat-model.md). Not signed |
| Privacy impact assessment | [Signed](privacy.md) with conditions, 23 March 2027. The conditions are open |
| AI impact assessment, and the model risk committee's yes | [Signed](impact.md) for the build, 24 March 2027. The yes to use it is still needed |
| Supplier risk assessment | [Signed](supplier.md) with conditions, 5 March 2027. Amazon's check is still needed |
| Exit plan, and when it was rehearsed | Not known yet ([supplier check](supplier.md#exit-plan)). Not rehearsed |
| Kill switch, and when it was last tested | [There is one](impact.md#stopping). The last test is not known yet |
| Residual risk, and who accepted it | Not known yet |
| Exceptions, all in date | No. [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), for running off the landing zone, is a draft |

## Tests

- **Speed, size, tracing and access:** measured on 23 December 2026 ([Requirements](../requirements.md)). A person still has to check access with a screen reader.
- **Location:** partly met. The design has the AI model in Sydney and Melbourne, and it isn't connected yet.
- **AI:** in the [AI impact assessment](impact.md#tests).
- **Single sign-on:** tested against a stand-in, not a real tenant.
- **Recovery:** each daily backup is restored to test it. A restore on another computer isn't recorded.
- **Penetration test:** not known yet. Customers can't reach arch-desk.

## Support

Not known yet. Nobody is named to answer when it breaks.

## Monitoring

Reviews, findings, sign-ins and spending are watched ([Monitoring](../monitoring.md)). Alerts show in the Admin portal only, and none reaches Reef's security team. Proof that one arrived is not known yet.

## Way back

[Releases](../releases.md#2-go-back) has the steps to go back a version. How long that takes, and a dated rehearsal, are not known yet.

## Staff

Not known yet. No training is recorded.

## Records

- **System entry:** [arch-desk](https://github.com/euginevd/reef-architecture/blob/main/systems/arch-desk.md), marked as being built.
- **AI register:** [AIS-04](https://github.com/euginevd/reef-architecture/blob/main/risk/ai-systems.md), with no rating yet.
- **ServiceNow:** not known yet.

## Who said go

Nobody yet. The change advisory board has the last say.
