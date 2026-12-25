# 010. Sign-off

**Status:** Accepted, 25 December 2026

## Context

AI agents draft findings and a decision, but a person is accountable for it. We had to settle who decides, what holds up a signature and what happens afterwards.

## Risks

A design goes ahead with a serious problem, or nobody can show later who accepted it and why.

## Decision

A reviewer or Lead Reviewer signs the decision record, the go-live decision and the portfolio plan. Signing happens only in the web app.

- **Findings:** high, medium or low. A high one is fixed, or accepted by a reviewer, before signing.
- **Exceptions:** an accepted finding has an end date. Its risk owner is never the person who approved it.
- **Conditions:** one closes only when the requester's team gives evidence and a reviewer confirms it.
- **Rejecting:** a reviewer can reject a design, with a reason and a signature. It's separate from sending one back, and an agent never suggests it.
- **Design cards:** they move by themselves, so nobody can drag a design past a signature.
- **A design that testing shows was wrong:** it goes back, and its old record is kept as superseded.
- **Register:** every decision and exception is in one, in the Reviewer portal.

## Rationale

- The web app knows who's signed in.
- The same people answer for the design, the build and the plan.
- Some fixes have to wait, but not forever.
- Nobody signs off their own work, or their own risk.
- Some designs shouldn't go ahead at all, and the record has to say why.

## Implications

- A review done with the skills stops at a draft, and someone signs it in the web app.
- A design waits until a reviewer is free to sign.
- Every condition and exception needs someone to follow it up.

## Review

Look at this again if an organisation needs different people to sign the design, the go-live and the plan.

The levels are in [AI reviewers 4.1](../ai-reviewers.md#41-levels). Who can sign is in [004](004-identity.md).
