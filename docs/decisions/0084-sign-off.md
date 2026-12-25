# 0084. Sign-off

**Status:** Accepted, 25 December 2026

Replaces [0008](archive/0008-use-three-finding-levels.md), [0020](archive/0020-sign-only-in-the-web-app.md), [0021](archive/0021-one-role-signs-all-three.md), [0022](archive/0022-keep-a-superseded-record.md), [0033](archive/0033-let-design-cards-move-by-themselves.md), [0034](archive/0034-accept-a-finding-until-an-end-date.md), [0065](archive/0065-let-a-reviewer-reject-a-design.md), [0066](archive/0066-close-a-condition-with-evidence.md) and [0067](archive/0067-keep-one-decision-register.md).

## Context

AI agents draft findings and a decision, but a person is accountable for it. We had to settle who decides, what holds up a signature and what happens afterwards.

## Risks

A design goes ahead with a serious problem, or nobody can show later who accepted it and why.

## Decision

A reviewer signs the decision record, the go-live decision and the portfolio plan. Signing happens only in the web app.

- **Findings:** high, medium or low. A high one is fixed, or accepted by a reviewer, before signing.
- **Exceptions:** an accepted finding has an end date. Its risk owner is never the person who approved it.
- **Conditions:** one closes only when the project team gives evidence and a reviewer confirms it.
- **Rejecting:** a reviewer can reject a design, with a reason and a signature. It's separate from sending one back, and an agent never suggests it.
- **Design cards:** they move by themselves, so nobody can drag a design past a signature.
- **A design that testing shows was wrong:** it goes back, and its old record is kept as superseded.
- **Register:** the Reviewer and Admin portals share one. An architect reads and exports it, and only a reviewer decides.

## Rationale

- The web app knows who's signed in.
- The same role answers for the design, the build and the plan.
- Some fixes have to wait, but not forever.
- Nobody signs off their own work, or their own risk.
- Some designs shouldn't go ahead at all, and the record has to say why.

## Implications

- A review done with the skills stops at a draft, and someone signs it in the web app.
- A design waits until a reviewer is free to sign.
- Every condition and exception needs someone to follow it up.

## Review

Look at this again if an organisation needs different people to sign the design, the go-live and the plan.

The levels are in [AI reviewers 4.1](../ai-reviewers.md#41-levels). Who can sign is in [0079](0079-identity.md).
