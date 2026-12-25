# Go-live checklist

- **Number:** Not known yet
- **Owner:** Grace Lim, enterprise architect
- **Status:** Draft
- **Signed by:** Nobody yet. Alex Reid, enterprise security architect, signs it
- **Good until:** Not known yet
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/go-live.md). It's for the Transition phase of the [journey](README.md#6-transition).*

**The answer so far: not yet.** The conditions from the first review are open, and much of what's below isn't tested.

## Built as approved

Not known yet. The second review compares it with the [solution design](design.md).

## Must-fix conditions

Three, from the [first review](README.md#4-design). All are open.

## Approvals and assessments

| What | Link and date, or why not |
| --- | --- |
| Threat model | [Signed](design.md#security), 25 March 2027 |
| Privacy impact assessment | [Signed](privacy.md) with conditions, 23 March 2027. The conditions are open |
| AI impact assessment, and the model risk committee's yes | [Signed](impact.md) for the build, 24 March 2027. The yes to use it is still needed |
| Supplier risk assessment | [Signed](supplier.md) with conditions, 5 March 2027. Amazon's contract is still being checked |
| Exit plan, and when it was rehearsed | Not known yet ([supplier check](supplier.md#exit-plan)). Not rehearsed |
| Kill switch, and when it was last tested | [There is one](impact.md#stopping). The last test is not known yet |
| Residual risk, and who accepted it | Not known yet |
| Exceptions, all in date | Not yet. [GEX-13](https://github.com/euginevd/reef-architecture/blob/main/risk/exceptions/gex-13.md), for running off the landing zone, was signed on 1 April 2027 in this story, and is still a draft in Reef's own list. It closes once arch-desk has moved, which is due by 16 July 2027 |

## Tests

- **Speed, size, tracing and access:** measured, with the dates in [Requirements](../requirements.md), and tested again in `arch-test` before this is signed. A person still has to check access with a screen reader.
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
- **AI register:** [AIS-04](https://github.com/euginevd/reef-architecture/blob/main/risk/ai-systems.md), rated Medium, which the committee confirms before go-live.
- **ServiceNow:** project PRJ0010112. The change request is raised once this is signed.

## Who said go

Nobody yet. The change advisory board has the last say.
